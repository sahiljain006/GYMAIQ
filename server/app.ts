import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { EXERCISE_ID_ALIASES, EXERCISES } from '../src/data/exercises.ts';
import { FOOD_DATABASE } from '../src/data/indianFoods.ts';

function cleanEnvSecret(rawValue: string | undefined, varName: string): string {
  let apiKey = (rawValue || '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();
  apiKey = apiKey.replace(new RegExp(`^${varName}\\s*=\\s*`, 'i'), '').trim();
  apiKey = apiKey.replace(/^Bearer\s+/i, '').trim();
  return apiKey;
}

function getGeminiApiConfig(): { apiKey: string; secretName: 'GEMINI_API_KEY' | 'GYMAIQ_GEMINI_API_KEY' } {
  const primary = cleanEnvSecret(process.env.GEMINI_API_KEY, 'GEMINI_API_KEY');
  if (primary && primary !== 'MY_GEMINI_API_KEY') {
    return { apiKey: primary, secretName: 'GEMINI_API_KEY' };
  }
  const fallback = cleanEnvSecret(process.env.GYMAIQ_GEMINI_API_KEY, 'GYMAIQ_GEMINI_API_KEY');
  if (fallback && fallback !== 'MY_GYMAIQ_GEMINI_API_KEY') {
    return { apiKey: fallback, secretName: 'GYMAIQ_GEMINI_API_KEY' };
  }
  throw new Error(
    'GEMINI_API_KEY_MISSING: Server environment variable GEMINI_API_KEY is not configured.'
  );
}

function getActiveSecretName(): 'GEMINI_API_KEY' | 'GYMAIQ_GEMINI_API_KEY' | 'NONE' {
  const primary = cleanEnvSecret(process.env.GEMINI_API_KEY, 'GEMINI_API_KEY');
  if (primary && primary !== 'MY_GEMINI_API_KEY') return 'GEMINI_API_KEY';
  const fallback = cleanEnvSecret(process.env.GYMAIQ_GEMINI_API_KEY, 'GYMAIQ_GEMINI_API_KEY');
  if (fallback && fallback !== 'MY_GYMAIQ_GEMINI_API_KEY') return 'GYMAIQ_GEMINI_API_KEY';
  return 'NONE';
}

function getApiKeyFingerprint(): string {
  const secretName = getActiveSecretName();
  if (secretName === 'NONE') return 'none';
  const apiKey = cleanEnvSecret(process.env[secretName], secretName);
  if (!apiKey) return 'none';
  return crypto.createHash('sha256').update(`${secretName}:${apiKey}`).digest('hex').slice(0, 10);
}

function getGeminiClient(useVertexAi = false): GoogleGenAI {
  const { apiKey } = getGeminiApiConfig();
  return new GoogleGenAI({
    apiKey,
    ...(useVertexAi ? { vertexai: true } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeSecrets(text: string): string {
  return text.replace(/(?:AIza|AQ\.|ya29\.)[0-9A-Za-z._-]{6,}/g, '[REDACTED_KEY]');
}

function parseJsonSafe<T = Record<string, unknown>>(rawText: string | undefined): T {
  const cleaned = (rawText ?? '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned || '{}') as T;
}

const modelQuotaCooldown = new Map<string, number>();
const keyRequiresVertexMap = new Map<string, boolean>();

function buildCandidatePlan(
  preferFastLite: boolean
): Array<{ model: string; thinking?: ThinkingLevel; delayMs: number }> {
  const keyHash = getApiKeyFingerprint();
  const now = Date.now();
  const isHydrogenCooling = (modelQuotaCooldown.get(`gemini-4-hydrogen:${keyHash}`) ?? 0) > now;
  const isLiteCooling = (modelQuotaCooldown.get(`gemini-3.5-flash-lite:${keyHash}`) ?? 0) > now;

  const plan: Array<{ model: string; thinking?: ThinkingLevel; delayMs: number }> = [];

  if (preferFastLite || isHydrogenCooling) {
    if (!isLiteCooling) {
      plan.push({ model: 'gemini-3.5-flash-lite', thinking: ThinkingLevel.MINIMAL, delayMs: 0 });
    }
    if (!isHydrogenCooling) {
      plan.push({ model: 'gemini-4-hydrogen', thinking: ThinkingLevel.LOW, delayMs: 250 });
    }
    if (!isLiteCooling) {
      plan.push({ model: 'gemini-3.5-flash-lite', thinking: ThinkingLevel.MINIMAL, delayMs: 650 });
    }
  } else {
    if (!isHydrogenCooling) {
      plan.push({ model: 'gemini-4-hydrogen', thinking: ThinkingLevel.LOW, delayMs: 0 });
    }
    if (!isLiteCooling) {
      plan.push({ model: 'gemini-3.5-flash-lite', thinking: ThinkingLevel.MINIMAL, delayMs: 250 });
      plan.push({ model: 'gemini-3.5-flash-lite', thinking: ThinkingLevel.MINIMAL, delayMs: 650 });
    }
  }

  if (plan.length === 0) {
    plan.push({ model: 'gemini-4-hydrogen', thinking: ThinkingLevel.LOW, delayMs: 0 });
    plan.push({ model: 'gemini-3.5-flash-lite', thinking: ThinkingLevel.MINIMAL, delayMs: 350 });
  }
  return plan;
}

function classifyGeminiError(err: unknown) {
  const raw = sanitizeSecrets(err instanceof Error ? err.message : String(err ?? ''));
  const name = err instanceof Error ? err.name : '';
  const isTokenUnsupported = raw.includes('ACCESS_TOKEN_TYPE_UNSUPPORTED');
  const isNotFound = raw.includes('NOT_FOUND') || raw.includes('404');
  const isQuotaError =
    raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED') || raw.toLowerCase().includes('quota');
  const isTransient =
    isQuotaError ||
    isNotFound ||
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('DEADLINE_EXCEEDED') ||
    raw.includes('aborted') ||
    raw.includes('Timeout') ||
    raw.includes('fetch failed');
  return { raw, isTokenUnsupported, isQuotaError, isTransient };
}

function buildConfigForAttempt(
  baseConfig: Record<string, unknown>,
  thinking: ThinkingLevel | undefined
): Record<string, unknown> {
  const next = { ...baseConfig };
  if (thinking) {
    next.thinkingConfig = { thinkingLevel: thinking };
  } else {
    delete next.thinkingConfig;
  }
  return next;
}

async function generateWithFallback(
  ai: GoogleGenAI,
  contents: string | { parts: Array<Record<string, unknown>> },
  config: Record<string, unknown>,
  preferFastLite = false,
  externalSignal?: AbortSignal
) {
  const keyHash = getApiKeyFingerprint();
  const useVertexFirst = keyRequiresVertexMap.get(keyHash) === true;
  const activeClient = useVertexFirst ? getGeminiClient(true) : ai;
  const candidatePlan = buildCandidatePlan(preferFastLite);

  let lastError: unknown = null;
  for (const attempt of candidatePlan) {
    if (externalSignal?.aborted) {
      throw new Error('Request cancelled.');
    }
    if (attempt.delayMs > 0) await sleep(attempt.delayMs);
    const timeoutSignal = AbortSignal.timeout(12000);
    const combinedSignal = externalSignal
      ? AbortSignal.any([externalSignal, timeoutSignal])
      : timeoutSignal;

    try {
      return await activeClient.models.generateContent({
        model: attempt.model,
        contents,
        config: {
          ...buildConfigForAttempt(config, attempt.thinking),
          abortSignal: combinedSignal,
        },
      });
    } catch (err) {
      lastError = err;
      if (externalSignal?.aborted) throw err;
      const { isTokenUnsupported, isQuotaError, isTransient } = classifyGeminiError(err);

      if (isTokenUnsupported && !useVertexFirst) {
        const vertexClient = getGeminiClient(true);
        const vertexModels: Array<{ model: string; thinking?: ThinkingLevel }> = [
          { model: 'gemini-4-hydrogen', thinking: ThinkingLevel.LOW },
          { model: 'gemini-3.5-flash-lite', thinking: ThinkingLevel.MINIMAL },
        ];
        const vertexErrors: string[] = [];
        for (const vm of vertexModels) {
          if (externalSignal?.aborted) throw new Error('Request cancelled.');
          try {
            const vRes = await vertexClient.models.generateContent({
              model: vm.model,
              contents,
              config: {
                ...buildConfigForAttempt(config, vm.thinking),
                abortSignal: AbortSignal.timeout(12000),
              },
            });
            keyRequiresVertexMap.set(keyHash, true);
            return vRes;
          } catch (vErr) {
            lastError = vErr;
            vertexErrors.push(
              `${vm.model}: ${sanitizeSecrets(vErr instanceof Error ? vErr.message : String(vErr)).slice(0, 140)}`
            );
          }
        }
        throw new Error(
          `STANDARD_AND_VERTEX_REJECTED: standard=ACCESS_TOKEN_TYPE_UNSUPPORTED | vertex=${vertexErrors.join(' ; ')}`
        );
      }

      if (isQuotaError) {
        modelQuotaCooldown.set(`${attempt.model}:${keyHash}`, Date.now() + 5 * 60 * 1000);
      }
      if (!isTransient) throw err;
    }
  }
  throw lastError;
}

function formatGeminiError(error: unknown, featureLabel: string): { status: number; message: string } {
  const rawMsg = sanitizeSecrets(error instanceof Error ? error.message : String(error ?? ''));
  console.warn(`[GYMAIQ Gemini Diagnostics] ${featureLabel}:`, rawMsg.slice(0, 400));

  if (rawMsg.includes('GEMINI_API_KEY_MISSING')) {
    return {
      status: 500,
      message:
        'AI Coach is not configured on this server yet. Add GEMINI_API_KEY in server environment settings.',
    };
  }
  if (rawMsg.includes('STANDARD_AND_VERTEX_REJECTED') || rawMsg.includes('ACCESS_TOKEN_TYPE_UNSUPPORTED')) {
    return {
      status: 401,
      message:
        'Server Gemini credentials were rejected (401 UNAUTHENTICATED). Verify GEMINI_API_KEY in your server environment.',
    };
  }
  if (
    rawMsg.includes('API_KEY_INVALID') ||
    rawMsg.includes('API key not valid') ||
    rawMsg.includes('PERMISSION_DENIED') ||
    rawMsg.includes('UNAUTHENTICATED') ||
    rawMsg.includes('401') ||
    rawMsg.includes('403')
  ) {
    let reason = 'authentication or permission failure';
    if (rawMsg.includes('API_KEY_HTTP_REFERRER_BLOCKED') || rawMsg.toLowerCase().includes('referer')) {
      reason = 'HTTP referrer restrictions block server-side requests';
    } else if (rawMsg.includes('SERVICE_DISABLED') || rawMsg.toLowerCase().includes('has not been used')) {
      reason = 'Generative Language API is not enabled on this Cloud project';
    } else if (rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('API key not valid')) {
      reason = 'invalid API key or API restriction mismatch';
    }
    return {
      status: rawMsg.includes('401') || rawMsg.includes('UNAUTHENTICATED') ? 401 : 403,
      message: `${featureLabel} authentication failed (${reason}). Check GEMINI_API_KEY configuration.`,
    };
  }
  if (rawMsg.includes('NOT_FOUND') || rawMsg.includes('404')) {
    return {
      status: 404,
      message: `${featureLabel} requested a Gemini model that is currently unavailable for this API key.`,
    };
  }
  if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.toLowerCase().includes('quota')) {
    return {
      status: 429,
      message: `${featureLabel} hit a Gemini rate or quota limit right now. Please retry shortly.`,
    };
  }
  if (
    rawMsg.includes('503') ||
    rawMsg.includes('UNAVAILABLE') ||
    rawMsg.includes('aborted') ||
    rawMsg.includes('Timeout')
  ) {
    return {
      status: 503,
      message: `${featureLabel} timed out or Gemini is experiencing temporary high demand. Tap Retry to try again.`,
    };
  }
  return {
    status: 503,
    message: `${featureLabel} could not complete that request right now. Please tap Retry.`,
  };
}

const COMPACT_EXERCISE_LIST = EXERCISES.map(
  (ex) =>
    `${ex.id} | ${ex.name} | ${ex.bodyPart} (${ex.targetMuscle}) | ${ex.equipment.join('/')}${
      ex.isHoldExercise ? ` | HOLD (${ex.defaultReps}s)` : ''
    }`
).join('\n');

const VERIFIED_FOOD_SUMMARY = FOOD_DATABASE.map((f) => ({
  id: f.id,
  name: f.name,
  dietType: f.dietType,
  vegan: Boolean(f.vegan),
  jain: Boolean(f.jain),
  allergens: f.allergens || [],
  servingSize: f.servingSize,
  calories: f.calories,
  proteinG: f.proteinG,
  carbsG: f.carbsG,
  fatsG: f.fatsG,
  budgetFriendly: f.budgetFriendly,
}));

function safeString(val: unknown, maxLen = 1000): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function shouldAllowNutritionOutput(
  message: string,
  history: Array<{ role?: unknown; content?: unknown }> = []
): boolean {
  const nutritionRegex =
    /\b(eat|food|meal|meals|diet|protein|calori|carb|fat|macro|nutrition|breakfast|lunch|dinner|snack|hydrat|water|paneer|dal|rajma|chicken|egg|vegetarian|vegan|weight\s*gain|weight\s*loss|cut|bulk|pre[-\s]?workout\s*meal|post[-\s]?workout\s*meal)\b/i;
  if (nutritionRegex.test(message)) return true;
  // Allow follow-up modifications (e.g. "Make it vegetarian") if recent context discussed food
  const isShortFollowUp = message.trim().split(/\s+/).length <= 12;
  if (isShortFollowUp) {
    const recentText = history
      .slice(-3)
      .map((h) => (typeof h?.content === 'string' ? h.content : ''))
      .join(' ');
    if (nutritionRegex.test(recentText)) return true;
  }
  return false;
}

function normalizeStructuredExercises(items: unknown) {
  if (!Array.isArray(items)) return [];
  const byId = new Map(EXERCISES.map((e) => [e.id, e]));
  const byName = new Map(EXERCISES.map((e) => [e.name.toLowerCase(), e]));
  const seen = new Set<string>();
  const result = [];
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const rawId = typeof item.exerciseId === 'string' ? item.exerciseId.trim() : '';
    const id = EXERCISE_ID_ALIASES[rawId] || rawId;
    const nameKey = typeof item.name === 'string' ? item.name.trim().toLowerCase() : '';
    const catalog = byId.get(id) ?? (nameKey ? byName.get(nameKey) : undefined);
    if (!catalog) continue;
    if (seen.has(catalog.id)) continue;
    seen.add(catalog.id);
    const isHold = Boolean(catalog.isHoldExercise);
    const sets =
      typeof item.sets === 'number' && item.sets >= 1 && item.sets <= 8 ? Math.round(item.sets) : catalog.defaultSets;

    let reps: number;
    let durationSeconds: number | undefined;
    if (isHold) {
      const candidateDuration =
        typeof item.durationSeconds === 'number' && item.durationSeconds >= 10
          ? item.durationSeconds
          : typeof item.reps === 'number' && item.reps >= 10
            ? item.reps
            : catalog.defaultReps;
      durationSeconds = Math.max(15, Math.min(180, Math.round(candidateDuration || catalog.defaultReps || 30)));
      reps = durationSeconds;
    } else {
      const candidateReps =
        typeof item.reps === 'number'
          ? item.reps
          : typeof item.repetitions === 'number'
            ? item.repetitions
            : catalog.defaultReps;
      reps = Math.max(4, Math.min(40, Math.round(candidateReps || catalog.defaultReps || 10)));
    }

    const restSeconds =
      typeof item.restSeconds === 'number' && item.restSeconds >= 15 && item.restSeconds <= 300
        ? Math.round(item.restSeconds)
        : catalog.restSeconds;
    const commonMistake =
      typeof item.commonMistake === 'string' && item.commonMistake.trim().length > 0 && item.commonMistake.length <= 120
        ? item.commonMistake.trim()
        : catalog.commonMistakes[0] || '';
    const alternative =
      typeof item.alternative === 'string' && item.alternative.trim().length > 0 && item.alternative.length <= 120
        ? item.alternative.trim()
        : catalog.homeAlternative;

    result.push({
      exerciseId: catalog.id,
      name: catalog.name,
      movementType: isHold ? ('hold' as const) : ('reps' as const),
      sets,
      reps,
      repetitions: reps,
      ...(isHold ? { durationSeconds, isHoldExercise: true } : { isHoldExercise: false }),
      restSeconds,
      difficulty: catalog.difficulty,
      equipment: catalog.equipment[0] || 'Bodyweight',
      targetMuscle: catalog.targetMuscle.replace(/_/g, ' '),
      commonMistake,
      alternative,
    });
  }
  return result.slice(0, 6);
}

const COMPACT_FOOD_LIST = FOOD_DATABASE
  .map((f) => {
    const tags = [
      f.dietType,
      f.vegan ? 'VEGAN' : null,
      f.jain ? 'JAIN' : null,
      f.allergens?.length ? `allergens:${f.allergens.join('/')}` : 'allergens:none',
    ]
      .filter(Boolean)
      .join(', ');
    return `${f.name} [${tags}] (${f.servingSize}): ${f.calories}kcal, P${f.proteinG}g C${f.carbsG}g F${f.fatsG}g`;
  })
  .join('\n');

const VALID_MUSCLE_IDS = new Set([
  'chest',
  'upper_chest',
  'lower_chest',
  'shoulders',
  'front_deltoids',
  'side_deltoids',
  'rear_deltoids',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'obliques',
  'upper_back',
  'lats',
  'traps',
  'lower_back',
  'glutes',
  'quadriceps',
  'hamstrings',
  'calves',
]);

function normalizeMealPlan(items: unknown) {
  if (!Array.isArray(items)) return [];
  const result = [];
  for (const raw of items.slice(0, 5)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const dishName = typeof item.dishName === 'string' ? item.dishName.trim().slice(0, 90) : '';
    if (!dishName) continue;
    result.push({
      mealType: typeof item.mealType === 'string' && item.mealType.trim() ? item.mealType.trim().slice(0, 32) : 'Meal',
      dishName,
      portionDescription:
        typeof item.portionDescription === 'string' && item.portionDescription.trim()
          ? item.portionDescription.trim().slice(0, 80)
          : '1 balanced serving',
      estimatedCalories:
        typeof item.estimatedCalories === 'number' && item.estimatedCalories > 0
          ? Math.min(2000, Math.round(item.estimatedCalories))
          : 350,
      estimatedProteinG:
        typeof item.estimatedProteinG === 'number' && item.estimatedProteinG >= 0
          ? Math.min(180, Math.round(item.estimatedProteinG))
          : 22,
      estimatedCarbsG:
        typeof item.estimatedCarbsG === 'number' && item.estimatedCarbsG >= 0
          ? Math.min(300, Math.round(item.estimatedCarbsG))
          : 35,
      estimatedFatsG:
        typeof item.estimatedFatsG === 'number' && item.estimatedFatsG >= 0
          ? Math.min(120, Math.round(item.estimatedFatsG))
          : 10,
      swapOption: typeof item.swapOption === 'string' ? item.swapOption.trim().slice(0, 90) : undefined,
    });
  }
  return result;
}

function normalizeMuscleFocus(raw: unknown) {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const muscleId = typeof obj.muscleId === 'string' ? obj.muscleId.trim().toLowerCase() : '';
  if (!VALID_MUSCLE_IDS.has(muscleId)) return undefined;
  return {
    muscleId,
    reason:
      typeof obj.reason === 'string' && obj.reason.trim()
        ? obj.reason.trim().slice(0, 180)
        : 'Key target muscle for balanced strength and visual definition.',
  };
}

async function runCoachStreamWithFallback(
  ai: GoogleGenAI,
  contents: string,
  config: Record<string, unknown>,
  onTextChunk: (piece: string) => void,
  externalSignal?: AbortSignal
): Promise<string> {
  const keyHash = getApiKeyFingerprint();
  const useVertexFirst = keyRequiresVertexMap.get(keyHash) === true;
  const activeClient = useVertexFirst ? getGeminiClient(true) : ai;
  const candidates = buildCandidatePlan(true);

  const streamWithClient = async (
    client: GoogleGenAI,
    model: string,
    thinking: ThinkingLevel | undefined
  ) => {
    const timeoutSignal = AbortSignal.timeout(10000);
    const combinedSignal = externalSignal
      ? AbortSignal.any([externalSignal, timeoutSignal])
      : timeoutSignal;

    let emittedAnyChunk = false;
    let accumulated = '';
    try {
      const stream = await client.models.generateContentStream({
        model,
        contents,
        config: {
          ...buildConfigForAttempt(config, thinking),
          abortSignal: combinedSignal,
        },
      });

      for await (const chunk of stream) {
        if (externalSignal?.aborted) {
          throw new Error('Request cancelled.');
        }
        const piece = chunk.text || '';
        if (!piece) continue;
        emittedAnyChunk = true;
        accumulated += piece;
        onTextChunk(piece);
      }

      if (accumulated.trim().length > 0) {
        return accumulated;
      }
      throw new Error('Empty stream response from Gemini.');
    } catch (err) {
      throw Object.assign(err instanceof Error ? err : new Error(String(err)), {
        emittedAnyChunk,
      });
    }
  };

  let lastError: unknown = null;
  for (const attempt of candidates) {
    if (externalSignal?.aborted) {
      throw new Error('Request cancelled.');
    }
    if (attempt.delayMs > 0) await sleep(attempt.delayMs);

    try {
      return await streamWithClient(activeClient, attempt.model, attempt.thinking);
    } catch (err) {
      lastError = err;
      if (externalSignal?.aborted) throw err;
      const emittedAnyChunk = Boolean((err as { emittedAnyChunk?: boolean })?.emittedAnyChunk);
      const { isTokenUnsupported, isQuotaError, isTransient } = classifyGeminiError(err);

      if (!emittedAnyChunk && isTokenUnsupported && !useVertexFirst) {
        const vertexClient = getGeminiClient(true);
        const vertexModels: Array<{ model: string; thinking?: ThinkingLevel }> = [
          { model: 'gemini-4-hydrogen', thinking: ThinkingLevel.LOW },
          { model: 'gemini-3.5-flash-lite', thinking: ThinkingLevel.MINIMAL },
        ];
        for (const vm of vertexModels) {
          if (externalSignal?.aborted) throw new Error('Request cancelled.');
          try {
            const out = await streamWithClient(vertexClient, vm.model, vm.thinking);
            keyRequiresVertexMap.set(keyHash, true);
            return out;
          } catch (vErr) {
            lastError = vErr;
            if ((vErr as { emittedAnyChunk?: boolean })?.emittedAnyChunk) throw vErr;
          }
        }
        throw lastError;
      }

      if (isQuotaError) {
        modelQuotaCooldown.set(`${attempt.model}:${keyHash}`, Date.now() + 5 * 60 * 1000);
      }
      if (emittedAnyChunk || !isTransient) {
        throw err;
      }
    }
  }
  throw lastError;
}

const CANONICAL_EQUIPMENT = [
  'Barbell',
  'Dumbbells',
  'Cable machine',
  'Smith machine',
  'Bench',
  'Resistance bands',
  'Pull-up bar',
  'Kettlebells',
  'Leg press',
  'Lat pulldown machine',
  'Hand gripper',
  'Treadmill',
  'Stationary Bike',
  'Rowing Machine',
  'Bodyweight',
  'No equipment',
];

function getCoachLanguageInstruction(rawLang: unknown): string {
  const lang = typeof rawLang === 'string' ? rawLang.trim().toLowerCase() : 'en';
  if (lang === 'hi') {
    return 'RESPONSE LANGUAGE: Write Part 1 / "reply", "safetyNote", and "hydrationTip" in clear, natural Hindi (everyday Devanagari Hindi or simple Hinglish understandable by Indian fitness users). Keep all JSON keys and catalog "exerciseId" values strictly in English.';
  }
  if (lang === 'ta') {
    return 'RESPONSE LANGUAGE: Write Part 1 / "reply", "safetyNote", and "hydrationTip" in clear, natural everyday Tamil for fitness users. Keep all JSON keys and catalog "exerciseId" values strictly in English.';
  }
  return 'RESPONSE LANGUAGE: Write all text naturally in clear English.';
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const activeSecretName = getActiveSecretName();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      ok: true,
      service: 'gymaiq-api',
      geminiConfigured: activeSecretName !== 'NONE',
      environment: process.env.VERCEL
        ? process.env.VERCEL_ENV || 'production'
        : process.env.NODE_ENV || 'development',
    });
  });

  app.post('/api/coach/stream', async (req: Request, res: Response) => {
    const message = safeString(req.body?.message, 1500);
    if (!message) {
      res.status(400).json({ error: 'Message is required.' });
      return;
    }

    const userProfile =
      req.body?.userProfile && typeof req.body.userProfile === 'object' ? req.body.userProfile : {};
    const recentWorkouts = Array.isArray(req.body?.recentWorkouts)
      ? req.body.recentWorkouts.slice(0, 5)
      : [];
    const conversationHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
    const currentExercise =
      req.body?.currentExercise && typeof req.body.currentExercise === 'object'
        ? req.body.currentExercise
        : null;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const requestAbort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        requestAbort.abort();
      }
    });

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const ai = getGeminiClient();
      const userGear = Array.isArray(userProfile.equipment) ? userProfile.equipment : [];
      const trainingLoc = userProfile.trainingLocation || 'Both';
      const languageInstruction = getCoachLanguageInstruction(req.body?.language);
      const systemInstruction = `You are GYMAIQ, an expert AI strength coach and sports nutritionist.
${languageInstruction}
OUTPUT FORMAT (STRICTLY FOLLOW THIS TWO-PART FORMAT):
Part 1: Write your crisp, science-backed coaching reply in 2-4 plain sentences (no markdown code blocks, no asterisks clutter).
Part 2: Immediately write the exact separator line:
---GYMAIQ_JSON---
followed by a single valid JSON object with:
{
  "recommendedExercises": [{ "exerciseId": "exact-id-from-catalog", "sets": 3, "reps": 10, "restSeconds": 60 }],
  "mealPlan": [{ "mealType": "Breakfast|Lunch|Post-Workout|Dinner", "dishName": "...", "portionDescription": "...", "estimatedCalories": 400, "estimatedProteinG": 30, "estimatedCarbsG": 45, "estimatedFatsG": 10, "swapOption": "..." }],
  "hydrationTip": "optional short tip if nutrition query",
  "muscleFocus": { "muscleId": "one of valid muscle IDs or omit", "reason": "short anatomical role" },
  "safetyNote": "optional brief safety reminder"
}

RULES:
- For workout requests or follow-up adjustments (e.g., "Make it easier", "Make the second exercise easier", "Only 15 minutes"): read CONVERSATION HISTORY carefully so your updated "recommendedExercises" preserves unaffected exercises and adjusts ONLY what the user requested.
- TIMED HOLD RULE: For any exercise marked "HOLD (Xs)" in CATALOG (such as forearm-plank, side-plank-hold, bodyweight-forearm-hold), output "movementType": "hold", "durationSeconds": 20..60 (realistic seconds, e.g. 30 or 45), and set "reps" equal to those hold seconds — NEVER output 1 for a hold!
- STRICT EQUIPMENT RULE: ONLY select "exerciseId" from CATALOG that the user can perform with their location/equipment (if home with no equipment, strictly choose Bodyweight / No equipment moves; if multi-equipment move needs Bench + Dumbbells, ensure user has all listed gear).
- NUTRITION STRICTNESS: Populate "mealPlan" ONLY when the user explicitly asks about diet, meals, protein, calories, nutrition, or food. For exercise-only or workout-only prompts, ALWAYS set "mealPlan": [].
- STRICT DIETARY & ALLERGY COMPLIANCE: Respect DIET and ALLERGIES with zero exceptions.
  * If DIET is Vegan: STRICTLY plant-based only (must match [VEGAN] items or 100% plant ingredients); NEVER suggest milk, curd/dahi, paneer, ghee, butter, cheese, whey, eggs, honey, meat, or fish.
  * If DIET is Jain: strictly vegetarian with ZERO onion, garlic, potato, sweet potato, or other root vegetables (prefer [JAIN] items); never eggs/meat/fish.
  * If DIET is Vegetarian: zero eggs, meat, poultry, or fish. If Eggetarian: zero meat/poultry/fish.
  * Never suggest any food matching ALLERGIES (e.g. dairy, nuts, peanuts, soy, gluten, eggs, fish).
- EVIDENCE & HONESTY RULES: Never claim "spot reduction" works (e.g. never say crunches burn belly fat locally; explain overall calorie deficit + core strength). Never fabricate or assume past workouts/PRs if RECENT WORKOUTS is "None".
- For muscle anatomy / body-part requests: populate "muscleFocus" using ONLY one of: ${Array.from(VALID_MUSCLE_IDS).join(', ')}.
- Leave unused arrays empty []. Never invent exerciseIds not in CATALOG.

CATALOG:
${COMPACT_EXERCISE_LIST}

FOODS:
${COMPACT_FOOD_LIST}`;

      const prompt = `LOCATION: ${trainingLoc}
USER GEAR: ${userGear.join(', ') || 'Bodyweight / No equipment'}
GOAL: ${userProfile.primaryGoal || 'Build muscle'} (${userProfile.experienceLevel || 'Intermediate'})
DIET: ${userProfile.dietaryPreference || 'Balanced'} | ALLERGIES: ${userProfile.allergies || 'None'}
CURRENT EXERCISE IN PLAYER: ${currentExercise ? `${currentExercise.name} (${currentExercise.sets}x${currentExercise.reps})` : 'None'}
RECENT WORKOUTS: ${recentWorkouts.map((w: Record<string, unknown>) => `${w.title || 'Workout'} (${w.dateStr || ''})`).join(', ') || 'None'}
CONVERSATION HISTORY: ${JSON.stringify(conversationHistory)}
USER QUESTION: ${message}`;

      const MARKER = '---GYMAIQ_JSON---';
      let fullText = '';
      let streamedReplyLen = 0;
      let markerReached = false;

      await runCoachStreamWithFallback(
        ai,
        prompt,
        { systemInstruction },
        (piece) => {
          fullText += piece;

          if (!markerReached) {
            const markerIdx = fullText.indexOf(MARKER);
            if (markerIdx !== -1) {
              markerReached = true;
              const cleanDelta = fullText.slice(streamedReplyLen, markerIdx);
              if (cleanDelta) {
                sendEvent({ type: 'delta', text: cleanDelta });
              }
              streamedReplyLen = markerIdx;
            } else {
              const safeEnd = Math.max(streamedReplyLen, fullText.length - (MARKER.length - 1));
              if (safeEnd > streamedReplyLen) {
                const safeDelta = fullText.slice(streamedReplyLen, safeEnd);
                sendEvent({ type: 'delta', text: safeDelta });
                streamedReplyLen = safeEnd;
              }
            }
          }
        },
        requestAbort.signal
      );

      if (requestAbort.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }

      let replyText = fullText;
      let parsedJson: Record<string, unknown> = {};

      const finalMarkerIdx = fullText.indexOf(MARKER);
      if (finalMarkerIdx !== -1) {
        replyText = fullText.slice(0, finalMarkerIdx).trim();
        const rawJsonPart = fullText.slice(finalMarkerIdx + MARKER.length).trim();
        try {
          parsedJson = parseJsonSafe<Record<string, unknown>>(rawJsonPart);
        } catch {
          parsedJson = {};
        }
      } else {
        const tail = fullText.slice(streamedReplyLen);
        if (tail) sendEvent({ type: 'delta', text: tail });
        replyText = fullText.trim();
      }

      const exercises = normalizeStructuredExercises(parsedJson.recommendedExercises);
      const allowNutrition = shouldAllowNutritionOutput(message, conversationHistory);
      const mealPlan = allowNutrition ? normalizeMealPlan(parsedJson.mealPlan) : [];
      const muscleFocus = normalizeMuscleFocus(parsedJson.muscleFocus);
      const hydrationTip =
        allowNutrition && typeof parsedJson.hydrationTip === 'string'
          ? parsedJson.hydrationTip.trim().slice(0, 180)
          : '';
      const safetyNote =
        typeof parsedJson.safetyNote === 'string' ? parsedJson.safetyNote.trim().slice(0, 180) : '';

      sendEvent({
        type: 'final',
        reply: replyText || 'Here is your personalized GYMAIQ recommendation.',
        exercises,
        mealPlan,
        hydrationTip,
        muscleFocus,
        safetyNote,
      });
      res.end();
    } catch (error) {
      if (requestAbort.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      const { status, message: errMsg } = formatGeminiError(error, 'AI Coach');
      console.warn(`GYMAIQ /api/coach/stream (${status}): ${errMsg}`);
      sendEvent({ type: 'error', status, error: errMsg });
      res.end();
    }
  });

  app.post('/api/coach/ask', async (req: Request, res: Response) => {
    try {
      const message = safeString(req.body?.message, 1500);
      if (!message) {
        res.status(400).json({ error: 'Message is required.' });
        return;
      }

      const userProfile =
        req.body?.userProfile && typeof req.body.userProfile === 'object' ? req.body.userProfile : {};
      const recentWorkouts = Array.isArray(req.body?.recentWorkouts)
        ? req.body.recentWorkouts.slice(0, 5)
        : [];
      const conversationHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
      const currentExercise =
        req.body?.currentExercise && typeof req.body.currentExercise === 'object'
          ? req.body.currentExercise
          : null;

      const ai = getGeminiClient();
      const languageInstruction = getCoachLanguageInstruction(req.body?.language);

      const systemInstruction = `You are GYMAIQ, a crisp, practical AI personal fitness coach & nutritionist grounded in sports science.
${languageInstruction}
RULES:
1. Give fast, direct, actionable coaching in 2-4 crisp plain sentences. Never promise guaranteed timelines.
2. When exercises apply, pick 2-5 matching IDs ONLY from CATALOG ("id | name | muscle | equipment") strictly respecting USER GEAR and location.
3. For timed HOLD exercises marked "HOLD (Xs)" in CATALOG (like forearm-plank, side-plank-hold, bodyweight-forearm-hold), set "reps" and "durationSeconds" to realistic seconds (e.g. 30 or 45), NEVER 1.
4. For follow-up adjustments (like making an exercise easier or shorter), refer to CONVERSATION HISTORY and adjust only the requested exercise.
5. ONLY populate "mealPlan" if the user explicitly asks about food, diet, meals, protein, or calories; for workout-only questions, set "mealPlan": [].
6. When diet/nutrition applies, strictly obey DIET & ALLERGIES: Vegan = ZERO dairy/curd/paneer/milk/ghee/whey/eggs/honey/meat/fish (only [VEGAN] plant foods); Jain = ZERO onion/garlic/root veg/eggs/meat/fish (prefer [JAIN] items); Vegetarian = zero eggs/meat/fish. Never include allergens listed in ALLERGIES.
7. Never claim spot reduction works (state that fat loss comes from overall energy balance, while targeted exercises build muscle) and never invent past workouts/PRs when RECENT WORKOUTS is "None".
8. When a specific muscle group or anatomy question is asked, set "muscleFocus" using ONLY one of: ${Array.from(VALID_MUSCLE_IDS).join(', ')}.

CATALOG:
${COMPACT_EXERCISE_LIST}

FOODS:
${COMPACT_FOOD_LIST}`;

      const prompt = `LOCATION: ${userProfile.trainingLocation || 'Both'}
USER GEAR: ${(userProfile.equipment || []).join(', ') || 'Bodyweight / No equipment'}
GOAL: ${userProfile.primaryGoal || 'Build muscle'} (${userProfile.experienceLevel || 'Intermediate'})
DIET: ${userProfile.dietaryPreference || 'Balanced'} | ALLERGIES: ${userProfile.allergies || 'None'}
CURRENT EXERCISE: ${currentExercise ? `${currentExercise.name} (${currentExercise.sets}x${currentExercise.reps})` : 'None'}
RECENT WORKOUTS: ${recentWorkouts.map((w: Record<string, unknown>) => `${w.title || 'Workout'} (${w.dateStr || ''})`).join(', ') || 'None'}
CONVERSATION HISTORY: ${JSON.stringify(conversationHistory)}
QUESTION: ${message}`;

      const response = await generateWithFallback(
        ai,
        prompt,
        {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description: 'Concise, direct coaching answer in 2-4 clear sentences.',
              },
              recommendedExercises: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    exerciseId: { type: Type.STRING, description: 'Exact ID from CATALOG' },
                    sets: { type: Type.INTEGER },
                    reps: { type: Type.INTEGER },
                    restSeconds: { type: Type.INTEGER },
                  },
                },
              },
              mealPlan: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    mealType: { type: Type.STRING },
                    dishName: { type: Type.STRING },
                    portionDescription: { type: Type.STRING },
                    estimatedCalories: { type: Type.INTEGER },
                    estimatedProteinG: { type: Type.INTEGER },
                    estimatedCarbsG: { type: Type.INTEGER },
                    estimatedFatsG: { type: Type.INTEGER },
                    swapOption: { type: Type.STRING },
                  },
                },
              },
              hydrationTip: { type: Type.STRING },
              muscleFocus: {
                type: Type.OBJECT,
                properties: {
                  muscleId: { type: Type.STRING },
                  reason: { type: Type.STRING },
                },
              },
              safetyNote: {
                type: Type.STRING,
              },
            },
            required: ['reply', 'recommendedExercises'],
          },
        },
        true
      );

      const parsed = parseJsonSafe<{
        reply?: string;
        recommendedExercises?: unknown;
        mealPlan?: unknown;
        hydrationTip?: string;
        muscleFocus?: unknown;
        safetyNote?: string;
      }>(response.text);
      const exercises = normalizeStructuredExercises(parsed.recommendedExercises);
      const allowNutrition = shouldAllowNutritionOutput(message, conversationHistory);
      const mealPlan = allowNutrition ? normalizeMealPlan(parsed.mealPlan) : [];
      const muscleFocus = normalizeMuscleFocus(parsed.muscleFocus);

      res.json({
        reply: parsed.reply || 'Here is a targeted recommendation based on your setup.',
        exercises,
        mealPlan,
        hydrationTip:
          allowNutrition && typeof parsed.hydrationTip === 'string' ? parsed.hydrationTip : '',
        muscleFocus,
        safetyNote: parsed.safetyNote || '',
      });
    } catch (error) {
      const { status, message } = formatGeminiError(error, 'AI Coach');
      console.warn(`GYMAIQ /api/coach/ask (${status}): ${message}`);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/workout/smart-swap', async (req: Request, res: Response) => {
    try {
      const mode = req.body?.mode === 'gym-assistant' ? 'gym-assistant' : 'swap';
      const currentExerciseId = safeString(req.body?.currentExerciseId, 100);
      const situation = safeString(req.body?.situation, 800);
      const availableEquipment = Array.isArray(req.body?.availableEquipment)
        ? req.body.availableEquipment.slice(0, 15)
        : [];
      const userProfile =
        req.body?.userProfile && typeof req.body.userProfile === 'object' ? req.body.userProfile : {};

      const ai = getGeminiClient();

      const systemInstruction = `You are GYMAIQ's Smart Gym Assistant.
Select ONLY exerciseIds present in CATALOG.
When mode is "swap", pick 2-3 alternatives targeting the same primary muscle using available equipment.
When mode is "gym-assistant", build a focused 3-5 exercise workout matching the user's exact equipment.`;

      const prompt = `MODE: ${mode}
CURRENT EXERCISE ID TO REPLACE: ${currentExerciseId || 'None'}
SITUATION / REQUEST: ${situation || 'Equipment is occupied, suggest best alternative.'}
AVAILABLE EQUIPMENT: ${JSON.stringify(availableEquipment)}
GOAL: ${userProfile.primaryGoal || 'Build muscle'}

CATALOG:
${COMPACT_EXERCISE_LIST}`;

      const response = await generateWithFallback(
        ai,
        prompt,
        {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              rationale: { type: Type.STRING },
              exercises: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    exerciseId: { type: Type.STRING },
                    name: { type: Type.STRING },
                    sets: { type: Type.INTEGER },
                    reps: { type: Type.INTEGER },
                    restSeconds: { type: Type.INTEGER },
                    difficulty: { type: Type.STRING },
                    equipment: { type: Type.STRING },
                    targetMuscle: { type: Type.STRING },
                    commonMistake: { type: Type.STRING },
                    alternative: { type: Type.STRING },
                  },
                },
              },
            },
            required: ['rationale', 'exercises'],
          },
        },
        false
      );

      const parsed = parseJsonSafe<{ rationale?: string; exercises?: unknown }>(response.text);
      const exercises = normalizeStructuredExercises(parsed.exercises);

      res.json({
        rationale: parsed.rationale || 'Matched alternatives targeting the same muscle mechanics.',
        exercises,
      });
    } catch (error) {
      const { status, message } = formatGeminiError(error, 'Smart Swap');
      console.warn(`GYMAIQ /api/workout/smart-swap (${status}): ${message}`);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/nutrition/meal-plan', async (req: Request, res: Response) => {
    try {
      const query = safeString(req.body?.query, 600);
      const budgetMode = Boolean(req.body?.budgetMode);
      const dietType = safeString(req.body?.dietType, 40) || 'Vegetarian';
      const allergies = safeString(req.body?.allergies, 120) || 'None';
      const calorieTarget = Number(req.body?.calorieTarget) || 2200;
      const proteinTargetG = Number(req.body?.proteinTargetG) || 130;

      const ai = getGeminiClient();

      const dietLower = dietType.toLowerCase();
      const budgetHint = dietLower.includes('vegan')
        ? 'YES (prioritize affordable 100% plant-based staples like soya chunks, tofu, dal, rajma, kala chana, idli, oats, peanuts, rice, chapati — ZERO dairy/curd/paneer/ghee/eggs/honey)'
        : dietLower.includes('jain')
          ? 'YES (prioritize Jain staples like moong dal, paneer, curd, idli, oats, makhana, chana, rice, chapati — ZERO onion, garlic, potato, sweet potato, root vegetables, eggs, meat)'
          : dietLower.includes('veg') && !dietLower.includes('non')
            ? 'YES (prioritize affordable vegetarian staples like soya chunks, dal, curd, paneer, idli, oats, peanuts, rice, chapati — ZERO eggs, meat, fish)'
            : 'YES (prioritize affordable staples like soya chunks, dal, eggs, curd, paneer, chicken, idli, oats, peanuts, rice, chapati)';

      const systemInstruction = `You are GYMAIQ's Sports Nutrition Planner.
Create practical, balanced, culturally authentic meal plans with realistic Indian and everyday whole foods.
STRICT DIETARY RULES:
- Vegan: 100% plant-based only. NEVER include milk, curd/dahi, paneer, ghee, butter, cheese, whey, eggs, honey, meat, poultry, or fish (choose foods with vegan: true).
- Jain: strictly vegetarian with ZERO onion, garlic, potato, sweet potato, or other root vegetables, and ZERO eggs/meat/fish (prefer foods with jain: true).
- Vegetarian: ZERO eggs, meat, poultry, or fish. Eggetarian: ZERO meat, poultry, or fish.
- Strictly exclude any ingredients matching ALLERGIES.
Use realistic nutritional values consistent with IFCT/USDA standards (label all numbers as estimates).
Never promote extreme starvation diets, unverified supplements, or unsafe rapid weight-loss claims.`;

      const prompt = `USER REQUEST: ${query || 'Create a balanced daily meal plan for my fitness goal.'}
DIETARY PREFERENCE: ${dietType}
ALLERGIES / AVOID: ${allergies}
BUDGET-FRIENDLY INDIAN MODE: ${budgetMode ? budgetHint : 'Balanced'}
ESTIMATED DAILY TARGETS: ${calorieTarget} kcal, ${proteinTargetG}g protein

REFERENCE FOODS:
${JSON.stringify(VERIFIED_FOOD_SUMMARY)}`;

      const response = await generateWithFallback(ai, prompt, {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            meals: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  mealType: {
                    type: Type.STRING,
                    description: 'One of: Breakfast, Lunch, Evening Snack, Pre-Workout, Post-Workout, Dinner',
                  },
                  dishName: { type: Type.STRING },
                  portionDescription: { type: Type.STRING },
                  estimatedCalories: { type: Type.INTEGER },
                  estimatedProteinG: { type: Type.INTEGER },
                  estimatedCarbsG: { type: Type.INTEGER },
                  estimatedFatsG: { type: Type.INTEGER },
                  swapOption: { type: Type.STRING },
                },
              },
            },
            hydrationTip: { type: Type.STRING },
          },
          required: ['summary', 'meals', 'hydrationTip'],
        },
      });

      const parsed = parseJsonSafe(response.text);
      res.json(parsed);
    } catch (error) {
      const { status, message } = formatGeminiError(error, 'Nutrition Planner');
      console.warn(`GYMAIQ /api/nutrition/meal-plan (${status}): ${message}`);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/myth-buster', async (req: Request, res: Response) => {
    try {
      const question = safeString(req.body?.question ?? req.body?.myth ?? req.body?.claim, 500);
      if (!question) {
        res.status(400).json({ error: 'Question is required.' });
        return;
      }

      const ai = getGeminiClient();

      const response = await generateWithFallback(
        ai,
        `Answer this fitness myth or question concisely using established exercise science (ACSM, NASM, WHO, ISSN): "${question}"`,
        {
          systemInstruction:
            'Provide an objective, evidence-based fitness verdict (Fact, Myth, or Nuanced) and a crisp 2-3 sentence scientific explanation without hype or medical diagnosis.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verdict: { type: Type.STRING },
              explanation: { type: Type.STRING },
              practicalTakeaway: { type: Type.STRING },
            },
            required: ['verdict', 'explanation', 'practicalTakeaway'],
          },
        }
      );

      const parsed = parseJsonSafe(response.text);
      res.json(parsed);
    } catch (error) {
      const { status, message } = formatGeminiError(error, 'Myth Buster');
      console.warn(`GYMAIQ /api/myth-buster (${status}): ${message}`);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/equipment/scan', async (req: Request, res: Response) => {
    try {
      const rawBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
      const mimeType = safeString(req.body?.mimeType, 50) || 'image/jpeg';
      const targetBodyPart = safeString(req.body?.targetBodyPart, 50);

      if (!rawBase64 || rawBase64.length < 32) {
        res.status(400).json({ error: 'Please capture or upload a photo of your workout equipment.' });
        return;
      }

      const allowedMime = ['image/jpeg', 'image/png', 'image/webp'];
      const safeMime = allowedMime.includes(mimeType) ? mimeType : 'image/jpeg';
      const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',')[1] : rawBase64;

      if (!cleanBase64 || cleanBase64.length < 24) {
        res.status(400).json({ error: 'Invalid image payload. Please upload a JPEG, PNG, or WebP photo.' });
        return;
      }

      if (cleanBase64.length > 5_200_000) {
        res.status(413).json({
          error: 'Photo is too large to analyze. Please retake or upload a smaller image (under 3.5 MB).',
        });
        return;
      }

      const ai = getGeminiClient();

      const systemInstruction = `You are GYMAIQ's visual gym & home equipment recognizer.
Look carefully at the image and accurately identify the equipment shown — including small tools such as adjustable hand grippers, dumbbells, kettlebells, barbells, weight benches, multi-function cable stations, pull-up bars, resistance bands, leg press, lat pulldown machine, or empty bodyweight floor.
- Set "detectedEquipmentName" to a clear plain-English name (e.g., "Adjustable Hand Gripper", "Pair of Dumbbells", "Cable Pulldown Machine").
- Set "purpose" to ONE crisp, helpful beginner sentence explaining what it is used for and which muscles it trains.
- Set "musclesTrained" to an array of 1-5 plain-English muscle groups trained by this equipment (e.g., ["Forearms", "Grip Strength"]).
- Map visible gear (all applicable attachments on multi-function machines) to exact categories in CANONICAL_EQUIPMENT: ${JSON.stringify(CANONICAL_EQUIPMENT)}.
- Only set "isUncertain": true if the photo is genuinely blurry, cropped, or shows non-fitness objects; explain briefly in "uncertaintyReason".
- Pick 3-5 verified exercises from CATALOG that can actually be performed using ONLY the identified equipment (plus Bodyweight if helpful).`;

      const promptText = `Identify the workout equipment in this photo.${
        targetBodyPart && targetBodyPart !== 'All'
          ? ` User wants to focus on: ${targetBodyPart}.`
          : ''
      }

CATALOG:
${COMPACT_EXERCISE_LIST}`;

      const response = await generateWithFallback(
        ai,
        {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: cleanBase64,
              },
            },
            { text: promptText },
          ],
        },
        {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedEquipmentName: { type: Type.STRING },
              purpose: { type: Type.STRING },
              musclesTrained: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              detectedItems: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              matchedEquipmentCategories: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              summary: { type: Type.STRING },
              isUncertain: { type: Type.BOOLEAN },
              uncertaintyReason: { type: Type.STRING },
              recommendedExercises: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    exerciseId: { type: Type.STRING },
                    name: { type: Type.STRING },
                    sets: { type: Type.INTEGER },
                    reps: { type: Type.INTEGER },
                    restSeconds: { type: Type.INTEGER },
                    difficulty: { type: Type.STRING },
                    equipment: { type: Type.STRING },
                    targetMuscle: { type: Type.STRING },
                    commonMistake: { type: Type.STRING },
                    alternative: { type: Type.STRING },
                  },
                },
              },
              extraExercises: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    sets: { type: Type.INTEGER },
                    reps: { type: Type.INTEGER },
                    restSeconds: { type: Type.INTEGER },
                    equipment: { type: Type.STRING },
                    targetMuscle: { type: Type.STRING },
                    coachingCue: { type: Type.STRING },
                    commonMistake: { type: Type.STRING },
                  },
                },
              },
            },
            required: [
              'detectedEquipmentName',
              'purpose',
              'musclesTrained',
              'detectedItems',
              'matchedEquipmentCategories',
              'summary',
              'isUncertain',
              'recommendedExercises',
            ],
          },
        },
        false
      );

      const parsed = parseJsonSafe<{
        detectedEquipmentName?: unknown;
        purpose?: unknown;
        musclesTrained?: unknown;
        detectedItems?: unknown;
        matchedEquipmentCategories?: unknown;
        summary?: unknown;
        isUncertain?: unknown;
        uncertaintyReason?: unknown;
        recommendedExercises?: unknown;
        extraExercises?: unknown;
      }>(response.text);

      const canonicalSet = new Set(CANONICAL_EQUIPMENT);
      const matchedEquipmentCategories = Array.isArray(parsed.matchedEquipmentCategories)
        ? parsed.matchedEquipmentCategories.filter((c: unknown): c is string => typeof c === 'string' && canonicalSet.has(c))
        : [];

      const exercises = normalizeStructuredExercises(parsed.recommendedExercises);

      const extraExercises = Array.isArray(parsed.extraExercises)
        ? parsed.extraExercises.slice(0, 3).map((ex: Record<string, unknown>) => ({
            name: typeof ex.name === 'string' ? ex.name.slice(0, 80) : 'Custom Exercise',
            sets: typeof ex.sets === 'number' ? Math.min(8, Math.max(1, Math.round(ex.sets))) : 3,
            reps: typeof ex.reps === 'number' ? Math.min(60, Math.max(1, Math.round(ex.reps))) : 12,
            restSeconds:
              typeof ex.restSeconds === 'number' ? Math.min(180, Math.max(20, Math.round(ex.restSeconds))) : 45,
            equipment: typeof ex.equipment === 'string' ? ex.equipment.slice(0, 50) : 'Detected Gear',
            targetMuscle:
              typeof ex.targetMuscle === 'string' ? ex.targetMuscle.slice(0, 40) : targetBodyPart || 'Full Body',
            coachingCue:
              typeof ex.coachingCue === 'string' ? ex.coachingCue.slice(0, 140) : 'Control the movement cleanly.',
            commonMistake: typeof ex.commonMistake === 'string' ? ex.commonMistake.slice(0, 120) : 'Using momentum.',
          }))
        : [];

      const detectedItems = Array.isArray(parsed.detectedItems)
        ? parsed.detectedItems.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 10)
        : [];
      const musclesTrained = Array.isArray(parsed.musclesTrained)
        ? parsed.musclesTrained.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 6)
        : [];
      const isUncertain =
        Boolean(parsed.isUncertain) || (detectedItems.length === 0 && matchedEquipmentCategories.length === 0);
      const detectedEquipmentName =
        typeof parsed.detectedEquipmentName === 'string' && parsed.detectedEquipmentName.trim()
          ? parsed.detectedEquipmentName.trim().slice(0, 90)
          : detectedItems[0] || matchedEquipmentCategories[0] || 'Equipment not clearly identified';
      const purpose =
        typeof parsed.purpose === 'string' && parsed.purpose.trim()
          ? parsed.purpose.trim().slice(0, 240)
          : typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim().slice(0, 240)
            : isUncertain && matchedEquipmentCategories.length === 0
              ? 'Could not clearly recognize workout equipment in this photo. Retake with better lighting or select your gear manually below.'
              : 'Builds strength and muscular control with guided resistance.';

      res.json({
        detectedEquipmentName,
        purpose,
        musclesTrained: isUncertain && matchedEquipmentCategories.length === 0 ? [] : musclesTrained,
        detectedItems:
          detectedItems.length > 0
            ? detectedItems
            : matchedEquipmentCategories.length > 0
              ? [detectedEquipmentName]
              : [],
        matchedEquipmentCategories,
        summary: typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary : purpose,
        isUncertain,
        uncertaintyReason:
          typeof parsed.uncertaintyReason === 'string' && parsed.uncertaintyReason.trim()
            ? parsed.uncertaintyReason.trim().slice(0, 180)
            : undefined,
        exercises,
        extraExercises,
      });
    } catch (error) {
      const { status, message } = formatGeminiError(error, 'Equipment Scanner');
      console.warn(`GYMAIQ /api/equipment/scan (${status}): ${message}`);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/bodypart/suggest-more', async (req: Request, res: Response) => {
    try {
      const bodyPart = safeString(req.body?.bodyPart, 60);
      if (!bodyPart) {
        res.status(400).json({ error: 'Body part is required.' });
        return;
      }

      const availableEquipment = Array.isArray(req.body?.availableEquipment)
        ? req.body.availableEquipment.slice(0, 15)
        : [];
      const existingNames = Array.isArray(req.body?.existingNames)
        ? req.body.existingNames.slice(0, 30)
        : [];

      const ai = getGeminiClient();

      const prompt = `TARGET MUSCLE / BODY PART TO BUILD: ${bodyPart}
USER AVAILABLE EQUIPMENT: ${availableEquipment.length > 0 ? availableEquipment.join(', ') : 'Any standard gym or home equipment'}
DO NOT REPEAT THESE ALREADY-SHOWN EXERCISES: ${existingNames.join(', ') || 'None'}

Suggest 4 distinct, highly effective exercises specifically to build ${bodyPart} using the user's available equipment. Make each cue practical and crisp (under 110 characters).`;

      const response = await generateWithFallback(
        ai,
        prompt,
        {
          systemInstruction:
            'You are GYMAIQ, an expert strength & hypertrophy specialist. Return 4 practical, safe exercises for the requested muscle group without duplicating existingNames.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              rationale: {
                type: Type.STRING,
                description: 'Crisp 1-sentence coaching tip for targeting this muscle group effectively.',
              },
              exercises: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    sets: { type: Type.INTEGER },
                    reps: { type: Type.INTEGER },
                    restSeconds: { type: Type.INTEGER },
                    equipment: { type: Type.STRING },
                    difficulty: { type: Type.STRING },
                    coachingCue: { type: Type.STRING },
                    commonMistake: { type: Type.STRING },
                  },
                  required: ['name', 'sets', 'reps', 'restSeconds', 'equipment', 'difficulty', 'coachingCue', 'commonMistake'],
                },
              },
            },
            required: ['rationale', 'exercises'],
          },
        },
        false
      );

      const parsed = parseJsonSafe<{ rationale?: unknown; exercises?: unknown }>(response.text);
      const exercises = Array.isArray(parsed.exercises)
        ? parsed.exercises.slice(0, 4).map((ex: Record<string, unknown>) => ({
            name: typeof ex.name === 'string' ? ex.name.slice(0, 80) : `${bodyPart} Variation`,
            sets: typeof ex.sets === 'number' ? Math.min(8, Math.max(1, Math.round(ex.sets))) : 3,
            reps: typeof ex.reps === 'number' ? Math.min(60, Math.max(1, Math.round(ex.reps))) : 12,
            restSeconds:
              typeof ex.restSeconds === 'number' ? Math.min(180, Math.max(20, Math.round(ex.restSeconds))) : 60,
            equipment: typeof ex.equipment === 'string' ? ex.equipment.slice(0, 50) : 'Bodyweight',
            difficulty: typeof ex.difficulty === 'string' ? ex.difficulty.slice(0, 20) : 'Intermediate',
            coachingCue:
              typeof ex.coachingCue === 'string' ? ex.coachingCue.slice(0, 140) : 'Control eccentric and squeeze at peak.',
            commonMistake: typeof ex.commonMistake === 'string' ? ex.commonMistake.slice(0, 120) : 'Using momentum.',
          }))
        : [];

      res.json({
        rationale:
          typeof parsed.rationale === 'string'
            ? parsed.rationale
            : `Additional variations to grow your ${bodyPart}.`,
        exercises,
      });
    } catch (error) {
      const { status, message } = formatGeminiError(error, 'AI Exercise Finder');
      console.warn(`GYMAIQ /api/bodypart/suggest-more (${status}): ${message}`);
      res.status(status).json({ error: message });
    }
  });

  // Always return JSON for unmatched /api/* routes (never fall through to HTML SPA fallback)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: 'API route not found.' });
  });

  return app;
}
