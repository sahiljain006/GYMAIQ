import {
  CoachLanguage,
  CoachMealItem,
  CoachMuscleFocus,
  CoachStructuredExercise,
  UserProfile,
  WorkoutLog,
} from '../types/gym';

export interface CoachAskResponse {
  reply: string;
  exercises: CoachStructuredExercise[];
  mealPlan?: CoachMealItem[];
  hydrationTip?: string;
  muscleFocus?: CoachMuscleFocus;
  safetyNote?: string;
}

export interface EquipmentScanExercise {
  exerciseId?: string;
  name: string;
  sets: number;
  reps: number;
  durationSeconds?: number;
  movementType?: 'reps' | 'hold';
  isHoldExercise?: boolean;
  restSeconds: number;
  equipment: string;
  targetMuscle: string;
  coachingCue: string;
  commonMistake: string;
}

export interface EquipmentScanResponse {
  detectedEquipmentName?: string;
  purpose?: string;
  musclesTrained?: string[];
  detectedItems: string[];
  matchedEquipmentCategories: string[];
  summary: string;
  isUncertain?: boolean;
  uncertaintyReason?: string;
  exercises: CoachStructuredExercise[];
  extraExercises: EquipmentScanExercise[];
}

export interface BodyPartMoreExercise {
  name: string;
  sets: number;
  reps: number;
  durationSeconds?: number;
  movementType?: 'reps' | 'hold';
  isHoldExercise?: boolean;
  restSeconds: number;
  equipment: string;
  difficulty: string;
  coachingCue: string;
  commonMistake: string;
}

export interface BodyPartMoreResponse {
  rationale: string;
  exercises: BodyPartMoreExercise[];
}

const DEFAULT_TIMEOUT_MS = 25000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  allowTransientRetry = true
): Promise<Response> {
  const maxAttempts = allowTransientRetry ? 2 : 1;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController();
    const externalSignal = init.signal;
    if (externalSignal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
      if (response.status === 503 && attempt + 1 < maxAttempts) {
        await new Promise((r) => window.setTimeout(r, 450));
        continue;
      }
      return response;
    } catch (err) {
      lastError = err;
      if (externalSignal?.aborted) {
        throw err;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Request timed out after 25 seconds. Please tap Retry.');
      }
      if (attempt + 1 < maxAttempts) {
        await new Promise((r) => window.setTimeout(r, 450));
        continue;
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Network request failed. Please tap Retry.');
}

async function parseApiResponse<T>(res: Response, fallbackError: string): Promise<T> {
  const rawText = await res.text();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const trimmed = rawText.trimStart();
  if (
    contentType.includes('text/html') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html')
  ) {
    throw new Error('Backend API returned HTML instead of JSON. Check server /api routing.');
  }

  let parsed: Record<string, unknown> = {};
  try {
    parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    throw new Error(fallbackError);
  }
  if (!res.ok) {
    const errMsg = typeof parsed.error === 'string' && parsed.error ? parsed.error : fallbackError;
    throw new Error(errMsg);
  }
  return parsed as T;
}

export async function scanEquipmentPhoto(params: {
  imageBase64: string;
  mimeType: string;
  targetBodyPart?: string;
}): Promise<EquipmentScanResponse> {
  const res = await fetchWithTimeout('/api/equipment/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseApiResponse<EquipmentScanResponse>(res, 'Could not identify equipment from this photo.');
}

export async function suggestMoreBodyPartExercises(params: {
  bodyPart: string;
  availableEquipment: string[];
  existingNames: string[];
}): Promise<BodyPartMoreResponse> {
  const res = await fetchWithTimeout('/api/bodypart/suggest-more', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseApiResponse<BodyPartMoreResponse>(res, 'Could not suggest more exercises.');
}

export async function askAiCoach(params: {
  message: string;
  userProfile?: UserProfile | null;
  recentWorkouts?: WorkoutLog[];
  history?: Array<{ role: string; content: string }>;
  currentExercise?: { name: string; sets: number; reps: number } | null;
  language?: CoachLanguage;
  signal?: AbortSignal;
}): Promise<CoachAskResponse> {
  const res = await fetchWithTimeout('/api/coach/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: params.message,
      userProfile: params.userProfile,
      recentWorkouts: params.recentWorkouts,
      history: params.history,
      currentExercise: params.currentExercise,
      language: params.language,
    }),
    signal: params.signal,
  });
  return parseApiResponse<CoachAskResponse>(res, 'AI Coach request failed.');
}

export async function askAiCoachStream(
  params: {
    message: string;
    userProfile?: UserProfile | null;
    recentWorkouts?: WorkoutLog[];
    history?: Array<{ role: string; content: string }>;
    currentExercise?: { name: string; sets: number; reps: number } | null;
    language?: CoachLanguage;
    signal?: AbortSignal;
  },
  callbacks: {
    onDelta?: (accumulatedText: string) => void;
  } = {}
): Promise<CoachAskResponse> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  params.signal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = window.setTimeout(() => controller.abort(), 26000);

  try {
    const res = await fetch('/api/coach/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: params.message,
        userProfile: params.userProfile,
        recentWorkouts: params.recentWorkouts,
        history: params.history,
        currentExercise: params.currentExercise,
        language: params.language,
      }),
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      return parseApiResponse<CoachAskResponse>(res, 'AI Coach stream failed.');
    }

    if (!contentType.includes('text/event-stream') || !res.body) {
      return parseApiResponse<CoachAskResponse>(res, 'AI Coach response failed.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulatedReply = '';
    let finalPayload: CoachAskResponse | null = null;

    const processSseEvent = (rawEvent: string) => {
      const lines = rawEvent.split('\n');
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        let evt: Record<string, unknown>;
        try {
          evt = JSON.parse(jsonStr) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (evt.type === 'delta' && typeof evt.text === 'string') {
          accumulatedReply += evt.text;
          callbacks.onDelta?.(accumulatedReply);
        } else if (evt.type === 'final') {
          finalPayload = {
            reply: typeof evt.reply === 'string' && evt.reply.trim() ? evt.reply : accumulatedReply,
            exercises: Array.isArray(evt.exercises) ? (evt.exercises as CoachStructuredExercise[]) : [],
            mealPlan: Array.isArray(evt.mealPlan) ? (evt.mealPlan as CoachMealItem[]) : [],
            hydrationTip: typeof evt.hydrationTip === 'string' ? evt.hydrationTip : undefined,
            muscleFocus: evt.muscleFocus ? (evt.muscleFocus as CoachMuscleFocus) : undefined,
            safetyNote: typeof evt.safetyNote === 'string' ? evt.safetyNote : undefined,
          };
        } else if (evt.type === 'error') {
          const status = typeof evt.status === 'number' ? evt.status : 500;
          const errMsg =
            typeof evt.error === 'string' && evt.error
              ? evt.error
              : 'AI Coach encountered an error. Tap Retry.';
          const streamErr = Object.assign(new Error(errMsg), {
            recoverableStreamError: status === 503 || status === 504 || status === 429,
          });
          throw streamErr;
        }
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }
      buffer += decoder.decode(value, { stream: true });

      const events = buffer.split('\n\n');
      buffer = events.pop() || '';
      for (const rawEvent of events) {
        processSseEvent(rawEvent);
      }
    }

    if (buffer.trim()) {
      processSseEvent(buffer);
    }

    if (finalPayload) {
      return finalPayload;
    }

    if (accumulatedReply.trim()) {
      return {
        reply: accumulatedReply.trim(),
        exercises: [],
      };
    }

    // Fallback to structured JSON endpoint if stream ended empty
    return await askAiCoach(params);
  } catch (err) {
    if (params.signal?.aborted) {
      throw err;
    }
    if ((err as { recoverableStreamError?: boolean })?.recoverableStreamError) {
      return await askAiCoach(params);
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('AI Coach timed out. Please tap Retry.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    params.signal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function requestSmartSwap(params: {
  mode: 'swap' | 'gym-assistant';
  currentExerciseId?: string;
  situation?: string;
  availableEquipment?: string[];
  userProfile?: UserProfile | null;
}) {
  const res = await fetchWithTimeout('/api/workout/smart-swap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseApiResponse<{ rationale: string; exercises: CoachStructuredExercise[] }>(
    res,
    'Smart workout swap failed.'
  );
}

export interface MealPlanApiResponse {
  summary: string;
  meals: CoachMealItem[];
  hydrationTip: string;
}

export async function requestAiMealPlan(params: {
  query?: string;
  budgetMode?: boolean;
  dietType: string;
  calorieTarget: number;
  proteinTargetG: number;
  allergies?: string;
}): Promise<MealPlanApiResponse> {
  const res = await fetchWithTimeout('/api/nutrition/meal-plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseApiResponse<MealPlanApiResponse>(res, 'Could not generate AI meal plan.');
}

