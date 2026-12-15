import React, { useEffect, useRef, useState } from 'react';
import { lookupExerciseById, useGym } from '../../context/GymContext';
import { MUSCLE_METADATA } from '../../data/exercises';
import { askAiCoachStream, requestSmartSwap } from '../../services/aiClient';
import {
  BodyPartCategory,
  CoachMealItem,
  CoachStructuredExercise,
  EquipmentCategory,
  Exercise,
  MuscleId,
  MuscleRegion,
  NutritionLog,
  WorkoutSessionExercise,
} from '../../types/gym';
import { InlineExerciseDemo3D } from '../three/InlineExerciseDemo3D';
import { inferExerciseVisuals } from '../../utils/exerciseInference';
import {
  buildOfflineDatabaseCoachResponse,
  formatExercisePrescription,
  getTodayDateStr,
  isHoldLikeExercise,
  setSingleDayWorkoutPlan,
} from '../../utils/fitnessMath';
import { trackGymEvent } from '../../utils/analytics';
import { speakCue, stopSpeaking } from '../../utils/voiceFeedback';
import {
  Activity,
  AlertCircle,
  Bookmark,
  Camera,
  Check,
  Clock,
  Database,
  Droplets,
  Info,
  Loader2,
  Mic,
  MicOff,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Send,
  Sparkles,
  Square,
  TrendingUp,
  Utensils,
  Volume2,
  VolumeX,
} from 'lucide-react';

const STARTER_PROMPTS = [
  'What should I train today?',
  'Can you create a workout based on my goals?',
  'How can I build muscle at home?',
  'What should I eat before and after training?',
  'Can you create a weekly gym routine?',
  'How can I improve my exercise form?',
  'What can I train with only dumbbells?',
  'Can you suggest a 15-minute workout?',
  'How can I improve my strength and endurance?',
  'How should I plan my rest and recovery?',
];

const DEFAULT_GYM_EQUIPMENT = [
  'Bodyweight',
  'Dumbbells',
  'Barbell',
  'Cables',
  'Machines',
  'Pull-Up Bar',
  'Bench',
  'Kettlebell',
];

function shuffleIndices(list: number[]): number[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const FOLLOW_UP_CHIPS = [
  'Make it shorter',
  'Home no-gear swap',
  'Easier variation',
  'Nutrition tips',
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function muscleToBodyPart(m: MuscleId): BodyPartCategory {
  if (m === 'chest' || m === 'upper_chest' || m === 'lower_chest') return 'Chest';
  if (m === 'shoulders' || m === 'front_deltoids' || m === 'side_deltoids' || m === 'rear_deltoids') return 'Shoulders';
  if (m === 'biceps' || m === 'triceps' || m === 'forearms') return 'Arms';
  if (m === 'abs' || m === 'obliques') return 'Abs';
  if (m === 'upper_back' || m === 'lats' || m === 'traps' || m === 'lower_back') return 'Back';
  if (m === 'glutes') return 'Glutes';
  if (m === 'calves') return 'Calves';
  if (m === 'quadriceps' || m === 'hamstrings') return 'Legs';
  return 'Full Body';
}

function muscleToRegion(m: MuscleId): MuscleRegion {
  if (m === 'chest' || m === 'upper_chest' || m === 'lower_chest') return 'Chest';
  if (m === 'lats' || m === 'upper_back' || m === 'traps' || m === 'lower_back') return 'Back';
  if (m === 'shoulders' || m === 'front_deltoids' || m === 'side_deltoids' || m === 'rear_deltoids') return 'Shoulders';
  if (m === 'biceps') return 'Biceps';
  if (m === 'triceps') return 'Triceps';
  if (m === 'forearms') return 'Forearms & Grip';
  if (m === 'abs' || m === 'obliques') return 'Abs & Core';
  if (m === 'glutes') return 'Glutes';
  if (m === 'hamstrings') return 'Hamstrings';
  if (m === 'calves') return 'Calves';
  return 'Quads';
}

function toInspectableExercise(
  ex: CoachStructuredExercise,
  catalog?: Exercise
): Exercise {
  if (catalog) return catalog;
  const inferred = inferExerciseVisuals(ex.name, ex.targetMuscle);
  const isHold = isHoldLikeExercise({
    exerciseId: ex.exerciseId,
    name: ex.name,
    isHoldExercise: ex.isHoldExercise,
    movementType: ex.movementType,
  });
  const countVal = isHold
    ? Math.max(15, ex.durationSeconds || (ex.reps >= 10 ? ex.reps : 30))
    : Math.max(1, ex.reps || 12);

  return {
    id: ex.exerciseId,
    name: ex.name,
    animationKey: inferred.animationKey,
    bodyPart: muscleToBodyPart(inferred.muscleId),
    targetMuscle: inferred.muscleId,
    secondaryMuscles: [],
    equipment: [(ex.equipment as EquipmentCategory) || 'Bodyweight'],
    location: 'Both',
    goal: ['Build muscle'],
    difficulty: (ex.difficulty as Exercise['difficulty']) || 'Intermediate',
    startingPosition: `Set up safely with ${ex.equipment} and brace your core before starting.`,
    correctMovement: isHold
      ? `Perform ${ex.sets || 3} sets of ${countVal}-second steady holds focusing on ${ex.targetMuscle}.`
      : `Perform ${ex.sets || 3} sets of ${countVal} controlled reps focusing on ${ex.targetMuscle}.`,
    setsReps: formatExercisePrescription({
      name: ex.name,
      sets: ex.sets || 3,
      reps: countVal,
      isHoldExercise: isHold,
      durationSeconds: isHold ? countVal : undefined,
      movementType: isHold ? 'hold' : 'reps',
    }),
    defaultSets: ex.sets || 3,
    defaultReps: countVal,
    isHoldExercise: isHold,
    breathingTechnique: 'Exhale on the effort and inhale calmly on the return.',
    restSeconds: ex.restSeconds || 45,
    commonMistakes: [ex.commonMistake || 'Using momentum instead of steady muscle control.'],
    safetyInstructions: 'Keep spine neutral and stop if you feel sharp joint discomfort.',
    beginnerVariation: ex.alternative || 'Reduce weight or shorten the range cleanly.',
    advancedVariation: 'Pause 2 seconds at peak contraction.',
    homeAlternative: ex.alternative || 'Perform a controlled bodyweight variation.',
    visualCues: ['Brace core first', 'Smooth tempo', 'Full controlled range'],
    metValue: 5.5,
  };
}

export const AiCoachView: React.FC = () => {
  const {
    profile,
    theme,
    scannedEquipment,
    trainLocation,
    coachMessages,
    appendCoachMessage,
    openExerciseDemo,
    pendingCoachPrompt,
    pendingCoachExercise,
    clearPendingCoachPrompt,
    setActiveSection,
    setTrainSubMode,
    startQuickWorkout,
    jumpToMuscleExercises,
    workoutHistory,
    activeWorkoutPlan,
    applyCustomPlan,
    logNutritionEntry,
    setOpenFoodLogRequested,
    showToast,
    voiceCoachEnabled,
    setVoiceCoachEnabled,
    coachGender,
  } = useGym();

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [swappingId, setSwappingId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [visiblePromptIndices, setVisiblePromptIndices] = useState<number[]>([0, 1, 2, 3]);
  const remainingPromptDeckRef = useRef<number[]>([4, 5, 6, 7, 8, 9]);
  const [savingRoutineMsgIdx, setSavingRoutineMsgIdx] = useState<number | null>(null);
  const [loggedMealKeys, setLoggedMealKeys] = useState<Record<string, boolean>>({});
  const [speechSupported] = useState(() => Boolean(getSpeechRecognitionCtor()));
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const inFlightRef = useRef<boolean>(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const safeMessages = Array.isArray(coachMessages) ? coachMessages : [];
  const visibleStarterPrompts = visiblePromptIndices.map((idx) => STARTER_PROMPTS[idx]);
  const activeGearList = Array.isArray(scannedEquipment)
    ? scannedEquipment.filter((g) => g && g !== 'All equipment')
    : [];
  const safeEquipmentDisplay =
    activeGearList.length > 0
      ? activeGearList
      : trainLocation === 'Home'
        ? ['Bodyweight']
        : DEFAULT_GYM_EQUIPMENT;
  const safeHistory = Array.isArray(workoutHistory) ? workoutHistory : [];

  const handleShuffleStarterPrompts = () => {
    const currentSet = new Set(visiblePromptIndices);
    let queue = remainingPromptDeckRef.current.filter((idx) => !currentSet.has(idx));
    const nextBatch: number[] = [];

    while (nextBatch.length < 4 && queue.length > 0) {
      nextBatch.push(queue.shift()!);
    }

    if (nextBatch.length < 4) {
      const pickedSet = new Set(nextBatch);
      const freshPool = shuffleIndices(
        STARTER_PROMPTS.map((_, idx) => idx).filter((idx) => !pickedSet.has(idx))
      );
      const nonRepeatingFirst = freshPool.filter((idx) => !currentSet.has(idx));
      const remainingPool = freshPool.filter((idx) => currentSet.has(idx));
      queue = [...nonRepeatingFirst, ...remainingPool];
      while (nextBatch.length < 4 && queue.length > 0) {
        nextBatch.push(queue.shift()!);
      }
    }

    remainingPromptDeckRef.current = queue;
    setVisiblePromptIndices(nextBatch);
  };

  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return;
    const onResize = () => {
      setKeyboardOpen(window.innerHeight - vv.height > 140);
    };
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      recognitionRef.current?.stop();
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [safeMessages.length, streamingText, errorMsg]);

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    inFlightRef.current = false;
    setLoading(false);
    setStreamingText('');
  };

  const handleSend = async (
    promptText?: string,
    isRetry = false,
    exerciseCtx?: WorkoutSessionExercise | null
  ) => {
    const queryText = (promptText ?? input).trim();
    if (!queryText || inFlightRef.current) return;

    inFlightRef.current = true;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setErrorMsg(null);
    setVoiceNote(null);
    setLastFailedPrompt(null);
    setStreamingText('');
    const usedTypedDraft = !promptText;
    if (usedTypedDraft) setInput('');
    setLoading(true);

    const activeExerciseContext = exerciseCtx ?? pendingCoachExercise ?? null;

    try {
      const historySnapshot = safeMessages
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));

      if (!isRetry) {
        await appendCoachMessage({ role: 'user', content: queryText });
      }

      const res = await askAiCoachStream(
        {
          message: queryText,
          userProfile: {
            ...profile,
            equipment: trainLocation === 'Home' ? ['Bodyweight'] : safeEquipmentDisplay,
            trainingLocation: trainLocation === 'Home' ? 'Home' : profile.trainingLocation,
          },
          recentWorkouts: safeHistory.slice(0, 5),
          currentExercise: activeExerciseContext
            ? {
                name: activeExerciseContext.name,
                sets: activeExerciseContext.sets,
                reps: activeExerciseContext.reps,
              }
            : null,
          history: historySnapshot,
          language: 'en',
          signal: controller.signal,
        },
        {
          onDelta: (accumulated) => {
            setStreamingText(accumulated);
          },
        }
      );

      if (controller.signal.aborted) return;

      trackGymEvent('AI Coach Used');

      const replyContent = res.safetyNote
        ? `${res.reply}\n\nSafety Note: ${res.safetyNote}`
        : res.reply;

      await appendCoachMessage({
        role: 'assistant',
        content: replyContent,
        exercises: res.exercises,
        mealPlan: res.mealPlan,
        hydrationTip: res.hydrationTip,
        muscleFocus: res.muscleFocus,
      });

      if (voiceCoachEnabled) {
        speakCue(res.reply.slice(0, 280), true, coachGender);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      if (usedTypedDraft) {
        setInput((prev) => (prev.trim() ? prev : queryText));
      }
      setLastFailedPrompt(queryText);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach AI Coach.');
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      inFlightRef.current = false;
      setLoading(false);
      setStreamingText('');
    }
  };

  useEffect(() => {
    if (pendingCoachPrompt) {
      const prompt = pendingCoachPrompt;
      const exCtx = pendingCoachExercise;
      clearPendingCoachPrompt();
      void handleSend(prompt, false, exCtx);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCoachPrompt]);

  const handleToggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    setVoiceNote(null);
    try {
      const rec = new Ctor();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
          setVoiceNote('Transcript ready — edit if needed or tap Send.');
          inputRef.current?.focus();
        }
      };
      rec.onerror = () => {
        setListening(false);
        setVoiceNote('Could not capture audio. Please type your question or try again.');
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleOfflineDatabaseFallback = async () => {
    const prompt = lastFailedPrompt || input || 'Recommend a workout routine for my gear';
    const offlineResp = buildOfflineDatabaseCoachResponse(prompt, profile, safeEquipmentDisplay);
    setErrorMsg(null);
    setLastFailedPrompt(null);
    await appendCoachMessage(offlineResp);
    if (voiceCoachEnabled) {
      speakCue(offlineResp.content.slice(0, 240), true, coachGender);
    }
  };

  const handleReplaceExercise = async (ex: CoachStructuredExercise) => {
    if (swappingId) return;
    setSwappingId(ex.exerciseId);
    setErrorMsg(null);
    try {
      const swapRes = await requestSmartSwap({
        mode: 'swap',
        currentExerciseId: ex.exerciseId,
        situation: `Suggest an alternative for ${ex.name} targeting ${ex.targetMuscle}`,
        availableEquipment: safeEquipmentDisplay,
        userProfile: profile,
      });
      if (Array.isArray(swapRes.exercises) && swapRes.exercises.length > 0) {
        await appendCoachMessage({
          role: 'assistant',
          content: `Alternative for ${ex.name}: ${swapRes.rationale}`,
          exercises: swapRes.exercises,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not swap exercise.');
    } finally {
      setSwappingId(null);
    }
  };

  const handleStartCoachRoutine = (exercises: CoachStructuredExercise[]) => {
    const items: WorkoutSessionExercise[] = (Array.isArray(exercises) ? exercises : []).map((ex) => {
      const catalog = lookupExerciseById(ex.exerciseId);
      const inferred = inferExerciseVisuals(ex.name, ex.targetMuscle);
      const isHold = isHoldLikeExercise({
        exerciseId: catalog?.id || ex.exerciseId,
        name: ex.name,
        isHoldExercise: ex.isHoldExercise ?? catalog?.isHoldExercise,
        movementType: ex.movementType,
      });
      const repsVal = isHold
        ? Math.max(15, ex.durationSeconds || (ex.reps >= 10 ? ex.reps : catalog?.defaultReps || 30))
        : Math.max(1, ex.reps || catalog?.defaultReps || 10);

      return {
        exerciseId: catalog?.id || ex.exerciseId,
        name: ex.name,
        sets: ex.sets || 3,
        reps: repsVal,
        restSeconds: ex.restSeconds || 45,
        completedSets: 0,
        weightKg: (ex.equipment || '').toLowerCase().includes('bodyweight') ? 0 : 12,
        targetMuscle: catalog?.targetMuscle || inferred.muscleId,
        movementType: isHold ? 'hold' : 'reps',
        durationSeconds: isHold ? repsVal : undefined,
        isHoldExercise: isHold,
      };
    });
    if (items.length === 0) return;
    const isHomeRoutine = (exercises || []).every((e) =>
      ['bodyweight', 'no equipment', ''].includes((e.equipment || '').toLowerCase())
    );
    startQuickWorkout(
      items,
      'AI Coach Workout',
      isHomeRoutine ? 'Home' : 'Gym',
      'AI Coach'
    );
  };

  const handleSaveCoachRoutine = async (exercises: CoachStructuredExercise[], msgIdx: number) => {
    if (savingRoutineMsgIdx !== null) return;
    const ids = (Array.isArray(exercises) ? exercises : [])
      .map((ex) => lookupExerciseById(ex.exerciseId)?.id || ex.exerciseId)
      .filter(Boolean);
    if (ids.length === 0) return;

    setSavingRoutineMsgIdx(msgIdx);
    try {
      const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const todayLabel = dayLabels[new Date().getDay()] || 'Mon';
      const updatedPlan = setSingleDayWorkoutPlan(
        activeWorkoutPlan,
        todayLabel,
        'AI Coach Routine',
        ids,
        Math.max(15, ids.length * 8)
      );
      await applyCustomPlan(updatedPlan);
      trackGymEvent('Routine Saved', {
        source: 'ai_coach',
        exerciseCount: ids.length,
      });
      showToast(`Saved Coach Routine to your ${todayLabel} training plan.`);
    } finally {
      setSavingRoutineMsgIdx(null);
    }
  };

  const normalizeMealSlot = (rawType: string): NutritionLog['mealType'] => {
    const t = (rawType || '').toLowerCase();
    if (t.includes('breakfast')) return 'Breakfast';
    if (t.includes('lunch')) return 'Lunch';
    if (t.includes('pre')) return 'Pre-Workout';
    if (t.includes('post')) return 'Post-Workout';
    if (t.includes('dinner')) return 'Dinner';
    return 'Evening Snack';
  };

  const handleLogCoachMeal = async (meal: CoachMealItem, key: string) => {
    if (loggedMealKeys[key]) return;
    setLoggedMealKeys((prev) => ({ ...prev, [key]: true }));
    await logNutritionEntry({
      dateStr: getTodayDateStr(),
      mealType: normalizeMealSlot(meal.mealType),
      foodName: meal.dishName,
      servingLabel: meal.portionDescription || '1 serving',
      calories: Math.max(0, Math.round(Number(meal.estimatedCalories) || 0)),
      proteinG: Math.max(0, Math.round(Number(meal.estimatedProteinG) || 0)),
      carbsG: Math.max(0, Math.round(Number(meal.estimatedCarbsG) || 0)),
      fatsG: Math.max(0, Math.round(Number(meal.estimatedFatsG) || 0)),
      waterMl: 0,
    });
    showToast(`Logged ${meal.dishName} to Fuel tracker.`);
  };

  return (
    <div className="space-y-4 pb-4">
      {/* HEADER + LANGUAGE, VOICE COACH & GEAR BAR */}
      <div className="rounded-3xl bg-[#0B0F17] dark:bg-[#151C28] border border-white/10 text-[#F4F7FA] p-5 flex flex-wrap items-center justify-between gap-3 shadow-lg">
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#22D3EE] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>GYMAIQ Intelligence · Voice &amp; Chat</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold uppercase leading-none mt-1">
            AI Coach
          </h1>
          <p className="text-xs text-[#94A3B8] mt-1.5">
            Mode: <strong className="text-[#F4F7FA]">{trainLocation}</strong> · Active gear:{' '}
            <strong className="text-[#F4F7FA]">
              {trainLocation === 'Home'
                ? 'Bodyweight (no equipment)'
                : activeGearList.length === 0
                  ? 'All gym equipment'
                  : activeGearList.join(', ')}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !voiceCoachEnabled;
              setVoiceCoachEnabled(next);
              if (!next) stopSpeaking();
            }}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors ${
              voiceCoachEnabled
                ? 'bg-[#E11D48] text-white'
                : 'bg-[#151C28] dark:bg-[#0B0F17] hover:bg-white/15 text-[#F4F7FA]'
            }`}
          >
            {voiceCoachEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>{voiceCoachEnabled ? 'Voice On' : 'Voice Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTrainSubMode('scanner');
              setActiveSection('train');
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#151C28] dark:bg-[#0B0F17] hover:bg-white/15 border border-white/10 text-[#F4F7FA] text-xs font-extrabold cursor-pointer whitespace-nowrap flex items-center gap-1.5"
          >
            <Camera className="w-4 h-4 text-[#22D3EE]" />
            <span>Scan Gear</span>
          </button>
        </div>
      </div>

      {/* CONVERSATION FEED */}
      <div className="space-y-4 min-h-[250px]">
        {safeMessages.length === 0 && !loading ? (
          <div className="p-6 sm:p-8 rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 text-center space-y-4 shadow-sm">
            <div className="space-y-2">
              <Sparkles className="w-7 h-7 text-[#22D3EE] mx-auto" />
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight text-[#0B0F17] dark:text-[#F4F7FA]">
                WHAT ARE WE TRAINING TODAY?
              </h2>
              <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] max-w-md mx-auto leading-relaxed">
                Pick a suggestion or ask about workouts, form fixes, Jain/veg meals, or equipment swaps.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {visibleStarterPrompts.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSend(q)}
                  disabled={loading}
                  className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.08] dark:border-white/10 hover:border-[#22D3EE] text-xs font-bold text-left cursor-pointer transition-colors disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={handleShuffleStarterPrompts}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.08] dark:border-white/10 hover:border-[#E11D48] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer text-[#0B0F17] dark:text-[#F4F7FA]"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#22D3EE]" />
                <span>Shuffle Suggestions</span>
              </button>
            </div>
          </div>
        ) : (
          safeMessages.map((msg, i) => (
            <div
              key={msg.id || i}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} space-y-3`}
            >
              <div
                className={`max-w-[94%] sm:max-w-[82%] px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-line ${
                  msg.role === 'user'
                    ? 'bg-[#E11D48] text-white rounded-br-sm shadow-sm font-medium'
                    : 'bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 rounded-bl-sm shadow-sm text-[#0B0F17] dark:text-[#F4F7FA]'
                }`}
              >
                {msg.content}
              </div>

              {msg.muscleFocus && MUSCLE_METADATA[msg.muscleFocus.muscleId] && (
                <div className="w-full max-w-xl p-4 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-[#22D3EE]/35 shadow-sm flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0e7490] dark:text-[#22D3EE] flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5" />
                      <span>Target Muscle · {MUSCLE_METADATA[msg.muscleFocus.muscleId].regionLabel}</span>
                    </div>
                    <div className="font-display text-xl font-bold uppercase">
                      {MUSCLE_METADATA[msg.muscleFocus.muscleId].name}
                    </div>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                      {msg.muscleFocus.reason || MUSCLE_METADATA[msg.muscleFocus.muscleId].anatomyFunction}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      jumpToMuscleExercises(
                        muscleToRegion(msg.muscleFocus!.muscleId as MuscleId),
                        msg.muscleFocus!.muscleId as MuscleId
                      )
                    }
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold cursor-pointer shrink-0 shadow-sm"
                  >
                    View {muscleToRegion(msg.muscleFocus.muscleId as MuscleId)} Exercises
                  </button>
                </div>
              )}

              {Array.isArray(msg.mealPlan) && msg.mealPlan.length > 0 && (
                <div className="w-full space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-[#0e7490] dark:text-[#22D3EE] flex items-center gap-1.5">
                      <Utensils className="w-3.5 h-3.5" />
                      <span>Structured Meal Plan ({msg.mealPlan.length} Meals)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenFoodLogRequested(true);
                        setActiveSection('profile');
                      }}
                      className="min-h-[38px] px-3 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/15 hover:border-[#22D3EE] text-[11px] font-extrabold text-[#0B0F17] dark:text-[#F4F7FA] cursor-pointer"
                    >
                      Open Fuel Log →
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {msg.mealPlan.map((meal, mIdx) => {
                      const mealKey = `${i}-${mIdx}-${meal.dishName}`;
                      const isLogged = Boolean(loggedMealKeys[mealKey]);
                      return (
                        <div
                          key={`${meal.dishName}-${mIdx}`}
                          className="p-4 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 space-y-2.5 shadow-sm"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2.5 py-1 rounded-lg bg-[#E11D48]/15 text-[#E11D48] text-[10px] font-extrabold uppercase">
                              {meal.mealType}
                            </span>
                            <span className="font-mono-tabular text-xs font-extrabold">
                              {meal.estimatedCalories} kcal
                            </span>
                          </div>

                          <div>
                            <div className="font-display text-xl font-bold uppercase leading-tight">
                              {meal.dishName}
                            </div>
                            <div className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
                              {meal.portionDescription}
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-center">
                            <div className="p-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17]">
                              <div className="text-[10px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Protein</div>
                              <div className="font-mono-tabular text-xs font-extrabold text-[#10D98A]">
                                {meal.estimatedProteinG}g
                              </div>
                            </div>
                            <div className="p-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17]">
                              <div className="text-[10px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Carbs</div>
                              <div className="font-mono-tabular text-xs font-extrabold">
                                {meal.estimatedCarbsG}g
                              </div>
                            </div>
                            <div className="p-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17]">
                              <div className="text-[10px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Fats</div>
                              <div className="font-mono-tabular text-xs font-extrabold">
                                {meal.estimatedFatsG}g
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isLogged}
                            onClick={() => void handleLogCoachMeal(meal, mealKey)}
                            className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                              isLogged
                                ? 'bg-[#C6F432] text-[#0B0F17]'
                                : 'bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 hover:border-[#22D3EE] text-[#0B0F17] dark:text-[#F4F7FA]'
                            }`}
                          >
                            {isLogged ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5 text-[#E11D48]" />}
                            <span>{isLogged ? 'Logged Today' : 'Log Meal'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {msg.hydrationTip && (
                    <div className="p-3 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 text-xs flex items-center gap-2">
                      <Droplets className="w-4 h-4 text-[#22D3EE] shrink-0" />
                      <span>
                        <span className="font-extrabold">Hydration:</span> {msg.hydrationTip}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {Array.isArray(msg.exercises) && msg.exercises.length > 0 && (
                <div className="w-full space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#0e7490] dark:text-[#22D3EE]">
                      Workout Exercises ({msg.exercises.length})
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingRoutineMsgIdx !== null}
                        onClick={() => void handleSaveCoachRoutine(msg.exercises!, i)}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/15 hover:border-[#C6F432] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Bookmark className="w-3.5 h-3.5 text-[#3f6212] dark:text-[#C6F432]" />
                        <span>{savingRoutineMsgIdx === i ? 'Saving...' : 'Save Routine'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartCoachRoutine(msg.exercises!)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Start This Workout</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {msg.exercises.map((ex, idx) => {
                      const catalog = lookupExerciseById(ex.exerciseId);
                      const inferred = inferExerciseVisuals(ex.name, ex.targetMuscle);
                      const inspectable = toInspectableExercise(ex, catalog);
                      const prescription = formatExercisePrescription({
                        exerciseId: ex.exerciseId,
                        name: ex.name,
                        sets: ex.sets || 3,
                        reps: ex.reps || 10,
                        durationSeconds: ex.durationSeconds,
                        movementType: ex.movementType,
                        isHoldExercise: ex.isHoldExercise ?? catalog?.isHoldExercise,
                      });

                      return (
                        <div
                          key={`${ex.exerciseId}-${idx}`}
                          className="p-4 rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 space-y-3 shadow-sm"
                        >
                          <InlineExerciseDemo3D
                            animationKey={catalog?.animationKey || inferred.animationKey}
                            targetMuscle={catalog?.targetMuscle || inferred.muscleId}
                            secondaryMuscles={catalog?.secondaryMuscles || []}
                            theme={theme}
                            visualCue={catalog?.visualCues?.[0]}
                            heightClass="h-44 w-full"
                          />

                          <div>
                            <div className="text-xs font-bold text-[#0e7490] dark:text-[#22D3EE] capitalize">
                              {ex.targetMuscle} · {ex.equipment}
                            </div>
                            <div className="font-display text-2xl font-bold uppercase leading-tight mt-0.5">
                              {ex.name}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div className="p-2.5 rounded-xl bg-[#E11D48]/10 border border-[#E11D48]/25">
                              <div className="text-[10px] font-bold uppercase text-[#475569] dark:text-[#94A3B8] flex items-center gap-1">
                                <Repeat className="w-3 h-3 text-[#E11D48]" /> Prescription
                              </div>
                              <div className="text-xs font-extrabold text-[#E11D48] font-mono-tabular mt-0.5">
                                {prescription}
                              </div>
                            </div>

                            <div className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.06] dark:border-white/[0.08]">
                              <div className="text-[10px] font-bold uppercase text-[#475569] dark:text-[#94A3B8] flex items-center gap-1">
                                <Clock className="w-3 h-3 text-[#22D3EE]" /> Rest Time
                              </div>
                              <div className="text-xs font-extrabold font-mono-tabular mt-0.5">
                                {ex.restSeconds || 45} sec
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => openExerciseDemo(inspectable)}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/10 dark:hover:bg-white/15 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Info className="w-3.5 h-3.5 text-[#E11D48]" />
                              <span>Form Details</span>
                            </button>

                            <button
                              type="button"
                              disabled={swappingId === ex.exerciseId}
                              onClick={() => handleReplaceExercise(ex)}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/10 dark:hover:bg-white/15 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 text-[#22D3EE] ${
                                  swappingId === ex.exerciseId ? 'animate-spin' : ''
                                }`}
                              />
                              <span>Swap</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {msg.role === 'assistant' && !msg.isError && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {FOLLOW_UP_CHIPS.map((chip) => (
                    <button
                      key={`${i}-follow-${chip}`}
                      type="button"
                      disabled={loading}
                      onClick={() => handleSend(chip)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.08] dark:border-white/10 hover:border-[#22D3EE] text-[11px] font-bold text-[#0B0F17] dark:text-[#F4F7FA] cursor-pointer disabled:opacity-50"
                    >
                      {chip}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setActiveSection('progress')}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.08] dark:border-white/10 hover:border-[#C6F432] text-[11px] font-bold text-[#0e7490] dark:text-[#22D3EE] flex items-center gap-1 cursor-pointer"
                  >
                    <TrendingUp className="w-3 h-3" />
                    <span>View Progress</span>
                  </button>
                </div>
              )}
            </div>
          ))
        )}

        {/* STREAMING ASSISTANT BUBBLE */}
        {loading && (
          <div className="flex flex-col items-start space-y-2">
            <div className="max-w-[94%] sm:max-w-[82%] px-4 py-3 rounded-2xl rounded-bl-sm bg-[#FFFFFF] dark:bg-[#151C28] border border-[#22D3EE]/40 shadow-sm space-y-2">
              <div className="flex items-center justify-between gap-4 text-[11px] font-extrabold uppercase tracking-wider text-[#0e7490] dark:text-[#22D3EE]">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{streamingText ? 'Coach Responding...' : 'Thinking...'}</span>
                </span>
                <button
                  type="button"
                  onClick={handleStopStreaming}
                  className="px-2.5 py-1 rounded-md bg-black/5 dark:bg-white/10 text-[#475569] dark:text-[#94A3B8] hover:text-[#E11D48] flex items-center gap-1 cursor-pointer"
                >
                  <Square className="w-2.5 h-2.5 fill-current" /> Stop
                </button>
              </div>
              {streamingText && (
                <div className="text-sm leading-relaxed whitespace-pre-line">
                  {streamingText}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ERROR + RETRY + EXPLICIT OFFLINE FALLBACK */}
        {errorMsg && (
          <div className="p-4 rounded-2xl bg-[#E11D48]/10 border border-[#E11D48]/35 text-xs text-[#E11D48] space-y-3">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="font-semibold leading-relaxed">{errorMsg}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {lastFailedPrompt && (
                <button
                  type="button"
                  onClick={() => handleSend(lastFailedPrompt, true)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white font-extrabold cursor-pointer flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleOfflineDatabaseFallback}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-black/10 dark:bg-white/10 hover:bg-black/15 dark:hover:bg-white/15 text-[#0B0F17] dark:text-[#F4F7FA] font-extrabold cursor-pointer flex items-center gap-1.5"
              >
                <Database className="w-3.5 h-3.5 text-[#E11D48]" />
                <span>Offline Database Routine / Meal</span>
              </button>
            </div>
          </div>
        )}

        <div ref={feedEndRef} />
      </div>

      {voiceNote && (
        <div className="text-xs font-bold text-[#C6F432] bg-[#0B0F17] dark:bg-[#151C28] px-3 py-2 rounded-xl border border-white/10">
          {voiceNote}
        </div>
      )}

      {/* INPUT BAR + VOICE MIC */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className={`sticky ${
          keyboardOpen ? 'bottom-2' : 'bottom-[60px]'
        } md:bottom-4 z-20 flex items-center gap-2 p-2 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/15 dark:border-white/15 shadow-xl`}
      >
        {speechSupported && (
          <button
            type="button"
            onClick={handleToggleVoiceInput}
            disabled={loading}
            title={listening ? 'Stop listening' : 'Speak to AI Coach'}
            aria-label={listening ? 'Stop listening' : 'Speak to AI Coach'}
            className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
              listening
                ? 'bg-[#C6F432] text-[#0B0F17]'
                : 'bg-black/[0.05] dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/15 text-[#22D3EE]'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        )}

        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={listening ? 'Listening... speak your question' : 'Ask workouts, abs, meals, or form...'}
          className="flex-1 bg-transparent px-2 py-2.5 text-sm outline-none min-w-0 text-[#0B0F17] dark:text-[#F4F7FA]"
        />

        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-[#E11D48] hover:bg-[#be123c] disabled:opacity-40 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0 shadow-sm"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
};
