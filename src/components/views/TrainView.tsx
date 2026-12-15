import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EXERCISES } from '../../data/exercises';
import { lookupExerciseById, useGym } from '../../context/GymContext';
import { DifficultyLevel, MuscleRegion, WorkoutLog } from '../../types/gym';
import { ExerciseStage3D } from '../three/ExerciseStage3D';
import { ExercisePanelCard } from '../ExercisePanelCard';
import { EquipmentScannerPanel } from '../EquipmentScannerPanel';
import {
  computeWorkoutLogVolumeKg,
  ELEVEN_MUSCLE_REGIONS,
  estimateSetDurationSeconds,
  estimateWorkoutDurationMinutes,
  filterExercisesByContext,
  formatExercisePrescription,
  generateQuickDurationWorkout,
  getSmartProgressionHint,
  isHoldLikeExercise,
  isZeroEquipmentExercise,
  matchesEquipmentRequirements,
  matchesMuscleRegion,
  setSingleDayWorkoutPlan,
} from '../../utils/fitnessMath';
import { trackGymEvent } from '../../utils/analytics';
import {
  COMPLETION_GREETING,
  playTimerBeep,
  speakCue,
  triggerHaptic,
} from '../../utils/voiceFeedback';
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  Award,
  Bookmark,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  Flame,
  History,
  Home,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  SunMedium,
  Timer,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';

const EQUIPMENT_GROUPS: Array<{ label: string; items: string[]; isCardio?: boolean }> = [
  {
    label: 'Bodyweight',
    items: ['Bodyweight', 'Pull-up bar'],
  },
  {
    label: 'Dumbbells',
    items: ['Dumbbells'],
  },
  {
    label: 'Barbells',
    items: ['Barbell'],
  },
  {
    label: 'Resistance Bands',
    items: ['Resistance bands'],
  },
  {
    label: 'Benches',
    items: ['Bench'],
  },
  {
    label: 'Cable Machines',
    items: ['Cable machine', 'Lat pulldown machine'],
  },
  {
    label: 'Gym Machines',
    items: ['Smith machine', 'Leg press'],
  },
  {
    label: 'Cardio Equipment',
    items: ['Treadmill', 'Stationary Bike', 'Rowing Machine'],
    isCardio: true,
  },
  {
    label: 'Other Equipment',
    items: ['Kettlebells', 'Hand gripper'],
  },
];

const CARDIO_EQUIPMENT_ITEMS = new Set(['Treadmill', 'Stationary Bike', 'Rowing Machine']);

const SEARCH_TERM_SYNONYMS: Record<string, string[]> = {
  rdl: ['romanian deadlift', 'hamstrings', 'hinge'],
  ohp: ['overhead press', 'shoulder press', 'front_deltoids'],
  db: ['dumbbell', 'dumbbells'],
  bb: ['barbell'],
  kb: ['kettlebell', 'kettlebells'],
  lat: ['lats', 'pulldown', 'pull-up', 'row'],
  lats: ['lats', 'pulldown', 'pull-up', 'row'],
  bi: ['biceps', 'curl'],
  bis: ['biceps', 'curl'],
  tri: ['triceps', 'pushdown', 'dip', 'skull crusher'],
  tris: ['triceps', 'pushdown', 'dip', 'skull crusher'],
  pec: ['chest', 'upper_chest', 'lower_chest', 'press', 'fly'],
  pecs: ['chest', 'upper_chest', 'lower_chest', 'press', 'fly'],
  delt: ['shoulders', 'front_deltoids', 'side_deltoids', 'rear_deltoids', 'raise'],
  delts: ['shoulders', 'front_deltoids', 'side_deltoids', 'rear_deltoids', 'raise'],
  quad: ['quadriceps', 'squat', 'lunge', 'leg press'],
  quads: ['quadriceps', 'squat', 'lunge', 'leg press'],
  ham: ['hamstrings', 'romanian deadlift', 'deadlift'],
  hams: ['hamstrings', 'romanian deadlift', 'deadlift'],
  glute: ['glutes', 'hip thrust', 'glute bridge', 'lunge'],
  glutes: ['glutes', 'hip thrust', 'glute bridge', 'lunge'],
  ab: ['abs', 'obliques', 'plank', 'crunch', 'core'],
  abs: ['abs', 'obliques', 'plank', 'crunch', 'core'],
  core: ['abs', 'obliques', 'plank', 'crunch'],
  calf: ['calves', 'calf raise'],
  calves: ['calves', 'calf raise'],
  bw: ['bodyweight', 'no equipment'],
};

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export const TrainView: React.FC = () => {
  const {
    theme,
    profile,
    activeSection,
    scannedEquipment,
    setScannedEquipment,
    trainSubMode,
    setTrainSubMode,
    trainLocation,
    setTrainLocation,
    selectedMuscleRegion,
    setSelectedMuscleRegion,
    muscleFilterJumpNonce,
    inspectedExercise,
    trainScrollTopRef,
    registerBackDismissHandler,
    goBack,
    activeWorkout,
    startQuickWorkout,
    toggleWorkoutPause,
    setRestTimer,
    updateActiveWorkout,
    discardActiveWorkout,
    getWorkoutCompletionSummary,
    completeActiveWorkout,
    voiceCoachEnabled,
    setVoiceCoachEnabled,
    coachGender,
    workoutHistory,
    recentlyViewedExerciseIds,
    activeWorkoutPlan,
    applyCustomPlan,
    openCoachWithPrompt,
    setActiveSection,
    showToast,
  } = useGym();

  const [searchQuery, setSearchQuery] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | DifficultyLevel>('All');
  const [libraryScope, setLibraryScope] = useState<'all' | 'saved' | 'recent'>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [gearModalOpen, setGearModalOpen] = useState(false);
  const [liveBrowseRegion, setLiveBrowseRegion] = useState<MuscleRegion | 'All'>('All');
  const [visibleCount, setVisibleCount] = useState(24);

  // Quick Train builder state (10 | 20 | 30 | 40 min)
  const [quickMinutes, setQuickMinutes] = useState<10 | 20 | 30 | 40>(20);
  const [quickFocus, setQuickFocus] = useState<MuscleRegion | 'Full Body'>('Full Body');
  const [quickSeed, setQuickSeed] = useState<number>(0);
  const [quickCustomExercises, setQuickCustomExercises] = useState<
    ReturnType<typeof generateQuickDurationWorkout>['exercises'] | null
  >(null);
  const [savingQuickRoutine, setSavingQuickRoutine] = useState(false);

  // Live Workout clocks derived from persistent ActiveWorkoutSession timestamps
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [restRemaining, setRestRemaining] = useState<number>(0);
  const [pausedRestRemainingSec, setPausedRestRemainingSec] = useState<number | null>(null);
  const restArmedRef = useRef<boolean>(false);
  const [savingWorkout, setSavingWorkout] = useState<boolean>(false);

  // Hold Countdown Timer State
  const [holdRemaining, setHoldRemaining] = useState<number>(0);
  const [holdRunning, setHoldRunning] = useState<boolean>(false);

  // Custom Finish Workout Confirmation Modal & Post-Workout Summary Modal
  const [finishModalOpen, setFinishModalOpen] = useState<boolean>(false);
  const [completionSummaryModal, setCompletionSummaryModal] = useState<{
    log: WorkoutLog;
    newPrs: string[];
    earnedXp: number;
  } | null>(null);

  // Screen Wake Lock State
  const [wakeLockSupported] = useState<boolean>(
    () => typeof navigator !== 'undefined' && 'wakeLock' in navigator
  );
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const prevInspectedRef = useRef(inspectedExercise);
  const exerciseResultsAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (muscleFilterJumpNonce === 0) return;
    setSearchQuery('');
    setDifficultyFilter('All');
    setLibraryScope('all');
    setFiltersOpen(false);
    setVisibleCount(24);
    const id = window.setTimeout(() => {
      exerciseResultsAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(id);
  }, [muscleFilterJumpNonce]);

  // Save/restore scroll position across exercise inspect modal
  useEffect(() => {
    const wasInspecting = Boolean(prevInspectedRef.current);
    const isInspecting = Boolean(inspectedExercise);
    if (!wasInspecting && isInspecting) {
      trainScrollTopRef.current = window.scrollY;
    } else if (wasInspecting && !isInspecting) {
      requestAnimationFrame(() => {
        window.scrollTo({ top: trainScrollTopRef.current || 0, behavior: 'auto' });
      });
    }
    prevInspectedRef.current = inspectedExercise;
  }, [inspectedExercise, trainScrollTopRef]);

  useEffect(() => {
    return registerBackDismissHandler('train-gear-modal', () => {
      if (gearModalOpen) {
        setGearModalOpen(false);
        return true;
      }
      return false;
    });
  }, [gearModalOpen, registerBackDismissHandler]);

  useEffect(() => {
    return registerBackDismissHandler('train-finish-modal', () => {
      if (finishModalOpen) {
        setFinishModalOpen(false);
        return true;
      }
      return false;
    });
  }, [finishModalOpen, registerBackDismissHandler]);

  useEffect(() => {
    return registerBackDismissHandler('train-completion-summary-modal', () => {
      if (completionSummaryModal) {
        setCompletionSummaryModal(null);
        return true;
      }
      return false;
    });
  }, [completionSummaryModal, registerBackDismissHandler]);

  // Clean up Wake Lock on unmount or leaving live workout
  useEffect(() => {
    if (trainSubMode !== 'live' || !activeWorkout) {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
        setWakeLockActive(false);
      }
    }
    return () => {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [trainSubMode, activeWorkout]);

  const toggleScreenWakeLock = async () => {
    if (!wakeLockSupported) return;
    if (wakeLockActive && wakeLockRef.current) {
      await wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
      setWakeLockActive(false);
      showToast('Screen wake lock turned off.');
      return;
    }
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      const sentinel = await nav.wakeLock?.request('screen');
      if (sentinel) {
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
        showToast('Screen will stay awake during your workout.');
      }
    } catch {
      showToast('Wake lock unavailable on this browser.');
    }
  };

  // Elapsed timer synchronized with persistent pause/resume state
  useEffect(() => {
    if (!activeWorkout) {
      setElapsedSec(0);
      return;
    }
    const computeElapsed = () => {
      const base = Math.max(0, activeWorkout.activeElapsedSec || 0);
      if (activeWorkout.isPaused || !activeWorkout.lastResumedAtMs) {
        return base;
      }
      const delta = Math.max(0, Math.floor((Date.now() - activeWorkout.lastResumedAtMs) / 1000));
      return base + delta;
    };
    setElapsedSec(computeElapsed());
    if (activeWorkout.isPaused) return;
    const id = window.setInterval(() => setElapsedSec(computeElapsed()), 1000);
    return () => window.clearInterval(id);
  }, [
    activeWorkout?.id,
    activeWorkout?.isPaused,
    activeWorkout?.activeElapsedSec,
    activeWorkout?.lastResumedAtMs,
  ]);

  // Persistent rest countdown synchronized with restEndAtMs (never wipes paused remaining time)
  useEffect(() => {
    if (!activeWorkout || !activeWorkout.restEndAtMs) {
      if (pausedRestRemainingSec === null) {
        setRestRemaining(0);
      }
      restArmedRef.current = false;
      return;
    }
    restArmedRef.current = true;
    const updateCountdown = () => {
      const endMs = activeWorkout.restEndAtMs;
      if (!endMs) return;
      const left = Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
      setRestRemaining(left);
      if (left <= 0 && restArmedRef.current) {
        restArmedRef.current = false;
        setPausedRestRemainingSec(null);
        setRestTimer(null);
        playTimerBeep(920, 220);
        triggerHaptic([60, 40, 60]);
        speakCue('Rest finished. Ready for your next set.', voiceCoachEnabled, coachGender);
      }
    };
    updateCountdown();
    const id = window.setInterval(updateCountdown, 250);
    return () => window.clearInterval(id);
  }, [
    activeWorkout?.id,
    activeWorkout?.restEndAtMs,
    pausedRestRemainingSec,
    voiceCoachEnabled,
    coachGender,
    setRestTimer,
  ]);

  const restActive = Boolean(activeWorkout?.restEndAtMs && restRemaining > 0);
  const restPaused = !restActive && pausedRestRemainingSec !== null && pausedRestRemainingSec > 0;
  const displayedRestSeconds = restActive
    ? restRemaining
    : restPaused
      ? pausedRestRemainingSec || 0
      : 0;
  const restTotal = activeWorkout?.restTotalSec || 45;

  const rawGearList = useMemo(
    () => (Array.isArray(scannedEquipment) ? scannedEquipment.filter((g) => g && g !== 'All equipment') : []),
    [scannedEquipment]
  );

  // Separate strength gear vs cardio stations so selecting Treadmill/Bike doesn't break strength exercise filtering
  const activeStrengthGear = useMemo(
    () => rawGearList.filter((item) => !CARDIO_EQUIPMENT_ITEMS.has(item)),
    [rawGearList]
  );
  const selectedCardioGear = useMemo(
    () => rawGearList.filter((item) => CARDIO_EQUIPMENT_ITEMS.has(item)),
    [rawGearList]
  );

  const myEquipmentSummary =
    rawGearList.length === 0 ? 'All gym gear' : rawGearList.join(', ');

  const activeFilterCount =
    (searchQuery.trim() ? 1 : 0) + (difficultyFilter !== 'All' ? 1 : 0);

  const savedIdsSet = useMemo(
    () => new Set(Array.isArray(profile.savedExerciseIds) ? profile.savedExerciseIds : []),
    [profile.savedExerciseIds]
  );

  const recentRankMap = useMemo(() => {
    const m = new Map<string, number>();
    recentlyViewedExerciseIds.forEach((id, idx) => m.set(id, idx));
    return m;
  }, [recentlyViewedExerciseIds]);

  const filteredExercises = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const list = EXERCISES.filter((ex) => {
      if (libraryScope === 'saved' && !savedIdsSet.has(ex.id)) return false;
      if (libraryScope === 'recent' && !recentRankMap.has(ex.id)) return false;
      if (!matchesEquipmentRequirements(ex, activeStrengthGear, trainLocation)) return false;
      if (selectedMuscleRegion !== 'All' && !matchesMuscleRegion(ex, selectedMuscleRegion)) return false;
      if (difficultyFilter !== 'All' && ex.difficulty !== difficultyFilter) return false;
      if (tokens.length === 0) return true;
      const searchable = [
        ex.name,
        ex.bodyPart,
        ex.targetMuscle,
        ex.targetMuscle.replace(/_/g, ' '),
        ex.movementPattern || '',
        ex.category || '',
        ex.variationFamily || '',
        ...ex.equipment,
        ...(ex.variations || []).map((v) => `${v.name} ${v.equipment || ''}`),
      ]
        .join(' ')
        .toLowerCase();

      return tokens.every((token) => {
        if (searchable.includes(token)) return true;
        const synonyms = SEARCH_TERM_SYNONYMS[token];
        return Boolean(synonyms && synonyms.some((syn) => searchable.includes(syn)));
      });
    });
    if (libraryScope === 'recent') {
      return [...list].sort((a, b) => (recentRankMap.get(a.id) ?? 999) - (recentRankMap.get(b.id) ?? 999));
    }
    return list;
  }, [
    libraryScope,
    savedIdsSet,
    recentRankMap,
    trainLocation,
    activeStrengthGear,
    selectedMuscleRegion,
    difficultyFilter,
    searchQuery,
  ]);

  const liveBrowseExercises = useMemo(() => {
    return EXERCISES.filter((ex) => {
      if (!matchesEquipmentRequirements(ex, activeStrengthGear, trainLocation)) return false;
      if (liveBrowseRegion !== 'All' && !matchesMuscleRegion(ex, liveBrowseRegion)) return false;
      return true;
    });
  }, [activeStrengthGear, trainLocation, liveBrowseRegion]);

  const recentQuickIds = useMemo(
    () =>
      (Array.isArray(workoutHistory) ? workoutHistory.slice(0, 2) : [])
        .flatMap((w) => (Array.isArray(w?.exercises) ? w.exercises.map((e) => e.exerciseId) : []))
        .filter(Boolean),
    [workoutHistory]
  );

  useEffect(() => {
    setVisibleCount(24);
  }, [trainLocation, libraryScope, selectedMuscleRegion, difficultyFilter, searchQuery, activeStrengthGear]);

  useEffect(() => {
    setQuickCustomExercises(null);
  }, [quickMinutes, quickFocus, trainLocation, activeStrengthGear, quickSeed]);

  const quickWorkoutPreview = useMemo(
    () =>
      generateQuickDurationWorkout({
        minutes: quickMinutes,
        location: trainLocation,
        equipment: activeStrengthGear,
        goal: profile.primaryGoal,
        experience: profile.experienceLevel,
        targetFocus: quickFocus,
        recentExerciseIds: recentQuickIds,
        seed: quickSeed,
      }),
    [
      quickMinutes,
      quickFocus,
      trainLocation,
      activeStrengthGear,
      profile.primaryGoal,
      profile.experienceLevel,
      recentQuickIds,
      quickSeed,
    ]
  );

  const displayedQuickExercises = useMemo(
    () =>
      quickCustomExercises ??
      (Array.isArray(quickWorkoutPreview.exercises) ? quickWorkoutPreview.exercises : []),
    [quickCustomExercises, quickWorkoutPreview.exercises]
  );

  const displayedQuickMinutes = useMemo(
    () =>
      quickCustomExercises
        ? estimateWorkoutDurationMinutes(displayedQuickExercises)
        : quickWorkoutPreview.estimatedMinutes,
    [quickCustomExercises, displayedQuickExercises, quickWorkoutPreview.estimatedMinutes]
  );

  const handleRegenerateQuickWorkout = () => {
    setQuickSeed((s) => s + 1);
    trackGymEvent('Quick Workout Generated', {
      minutes: quickMinutes,
      focus: quickFocus,
      location: trainLocation,
      regenerated: true,
    });
  };

  const handleSwapQuickExercise = (swapIdx: number) => {
    const currentList = displayedQuickExercises;
    const currentItem = currentList[swapIdx];
    if (!currentItem) return;

    const usedIds = new Set(currentList.map((e) => e.exerciseId));
    const focusCandidates = filterExercisesByContext({
      region: quickFocus === 'Full Body' ? 'All' : quickFocus,
      location: trainLocation,
      equipment: activeStrengthGear,
      experience: profile.experienceLevel,
    }).filter((ex) => !usedIds.has(ex.id));

    const broadCandidates =
      focusCandidates.length > 0
        ? focusCandidates
        : filterExercisesByContext({
            location: trainLocation,
            equipment: activeStrengthGear,
            experience: profile.experienceLevel,
          }).filter((ex) => !usedIds.has(ex.id));

    if (broadCandidates.length === 0) {
      showToast('No other exercises match your current equipment filter.');
      return;
    }

    const replacement = broadCandidates[0];
    const isHold = isHoldLikeExercise(replacement);
    const updatedList = currentList.map((item, idx) =>
      idx === swapIdx
        ? {
            exerciseId: replacement.id,
            name: replacement.name,
            sets: item.sets || replacement.defaultSets || 3,
            reps: isHold ? replacement.defaultReps : item.reps || replacement.defaultReps || 10,
            restSeconds: item.restSeconds || replacement.restSeconds || 45,
            completedSets: 0,
            weightKg: isZeroEquipmentExercise(replacement) ? 0 : item.weightKg || 12,
            targetMuscle: replacement.targetMuscle,
            movementType: isHold ? ('hold' as const) : ('reps' as const),
            durationSeconds: isHold ? replacement.defaultReps : undefined,
            isHoldExercise: isHold,
          }
        : item
    );
    setQuickCustomExercises(updatedList);
    showToast(`Swapped to ${replacement.name}`);
  };

  const handleSaveQuickRoutine = async () => {
    if (savingQuickRoutine || displayedQuickExercises.length === 0) return;
    setSavingQuickRoutine(true);
    try {
      const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const todayLabel = dayLabels[new Date().getDay()] || 'Mon';
      const updatedPlan = setSingleDayWorkoutPlan(
        activeWorkoutPlan,
        todayLabel,
        quickWorkoutPreview.title,
        displayedQuickExercises.map((e) => e.exerciseId),
        displayedQuickMinutes
      );
      await applyCustomPlan(updatedPlan);
      trackGymEvent('Routine Saved', {
        source: 'quick_train',
        minutes: quickMinutes,
        focus: quickFocus,
        location: trainLocation,
      });
      showToast(`Saved "${quickWorkoutPreview.title}" to your ${todayLabel} plan.`);
    } finally {
      setSavingQuickRoutine(false);
    }
  };

  const liveExercises = Array.isArray(activeWorkout?.exercises) ? activeWorkout.exercises : [];
  const currentIndex = activeWorkout
    ? Math.max(0, Math.min(activeWorkout.currentIndex, Math.max(0, liveExercises.length - 1)))
    : 0;
  const currentLiveItem = liveExercises[currentIndex] || null;
  const currentCatalogExercise = currentLiveItem ? lookupExerciseById(currentLiveItem.exerciseId) : undefined;
  const hasNextExercise = Boolean(activeWorkout && currentIndex < liveExercises.length - 1);

  const currentIsHold = currentLiveItem
    ? isHoldLikeExercise({
        exerciseId: currentLiveItem.exerciseId,
        name: currentLiveItem.name,
        isHoldExercise: currentLiveItem.isHoldExercise ?? currentCatalogExercise?.isHoldExercise,
        movementType: currentLiveItem.movementType,
      })
    : false;
  const targetHoldSeconds = currentIsHold
    ? Math.max(15, currentLiveItem?.durationSeconds || currentLiveItem?.reps || 30)
    : 0;

  // Reset hold countdown & paused rest whenever user moves to a new exercise/session
  useEffect(() => {
    setHoldRunning(false);
    setHoldRemaining(targetHoldSeconds);
    setPausedRestRemainingSec(null);
  }, [activeWorkout?.id, currentIndex, targetHoldSeconds]);

  // Active Hold Timer Interval
  useEffect(() => {
    if (!holdRunning || !currentIsHold) return;
    const id = window.setInterval(() => {
      setHoldRemaining((prev) => {
        if (prev <= 1) {
          setHoldRunning(false);
          playTimerBeep(960, 220);
          triggerHaptic([60, 40, 80]);
          speakCue('Hold complete! Great brace.', voiceCoachEnabled, coachGender);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [holdRunning, currentIsHold, voiceCoachEnabled, coachGender]);

  const handleToggleGearItem = (eq: string) => {
    const exists = rawGearList.includes(eq);
    const next = exists ? rawGearList.filter((item) => item !== eq) : [...rawGearList, eq];
    setScannedEquipment(next);
  };

  const handleStartOrPauseRest = (customSeconds?: number) => {
    if (!currentLiveItem) return;
    // Pause active rest while preserving exact remaining seconds
    if (restActive && customSeconds === undefined) {
      setPausedRestRemainingSec(restRemaining);
      setRestTimer(null);
      return;
    }
    // Resume paused rest from preserved remaining seconds
    if (restPaused && customSeconds === undefined) {
      const resumeSec = pausedRestRemainingSec || currentLiveItem.restSeconds || 45;
      setPausedRestRemainingSec(null);
      setRestTimer(resumeSec);
      playTimerBeep(660, 90);
      return;
    }
    const rSec = customSeconds ?? (currentLiveItem.restSeconds || 45);
    setPausedRestRemainingSec(null);
    setRestTimer(rSec);
    playTimerBeep(660, 100);
    triggerHaptic(30);
    speakCue(`Rest ${rSec} seconds.`, voiceCoachEnabled, coachGender);
  };

  const handleAddRestSeconds = (extraSec: number) => {
    if (restPaused) {
      const next = Math.max(10, (pausedRestRemainingSec || 0) + extraSec);
      setPausedRestRemainingSec(next);
      return;
    }
    if (restActive) {
      setRestTimer(Math.max(10, restRemaining + extraSec));
      return;
    }
    handleStartOrPauseRest(Math.max(10, (currentLiveItem?.restSeconds || 45) + extraSec));
  };

  const handleAdjustCurrentWeight = (deltaKg: number) => {
    if (!currentLiveItem) return;
    const nextWeight = Math.max(0, Math.round(((currentLiveItem.weightKg || 0) + deltaKg) * 2) / 2);
    updateActiveWorkout((prev) => ({
      ...prev,
      exercises: prev.exercises.map((item, idx) =>
        idx === currentIndex ? { ...item, weightKg: nextWeight } : item
      ),
    }));
  };

  const handleToggleCompletedSet = (setNumber: number) => {
    if (!currentLiveItem) return;
    const prevCompleted = currentLiveItem.completedSets || 0;
    const nextCompleted = prevCompleted === setNumber ? Math.max(0, setNumber - 1) : setNumber;
    updateActiveWorkout((prev) => ({
      ...prev,
      exercises: prev.exercises.map((item, idx) =>
        idx === currentIndex ? { ...item, completedSets: nextCompleted } : item
      ),
    }));
    if (currentIsHold) {
      setHoldRunning(false);
      setHoldRemaining(targetHoldSeconds);
    }
    if (nextCompleted > prevCompleted && nextCompleted < (currentLiveItem.sets || 3)) {
      handleStartOrPauseRest(currentLiveItem.restSeconds || 45);
    } else {
      triggerHaptic(25);
    }
  };

  const handleCompleteNextSet = () => {
    if (!currentLiveItem) return;
    const totalSets = Math.max(1, currentLiveItem.sets || 3);
    const done = currentLiveItem.completedSets || 0;
    if (done < totalSets) {
      handleToggleCompletedSet(done + 1);
      return;
    }
    if (hasNextExercise) {
      setPausedRestRemainingSec(null);
      setRestTimer(null);
      setRestRemaining(0);
      updateActiveWorkout((prev) => ({
        ...prev,
        currentIndex: Math.min(prev.exercises.length - 1, currentIndex + 1),
      }));
      return;
    }
    handleRequestFinishWorkout();
  };

  const handleFinishSession = async () => {
    if (!activeWorkout || savingWorkout) return;
    setSavingWorkout(true);
    try {
      const result = await completeActiveWorkout({
        durationMinutes: Math.max(1, Math.min(120, Math.round(elapsedSec / 60) || 1)),
      });
      setPausedRestRemainingSec(null);
      setRestTimer(null);
      setRestRemaining(0);
      setFinishModalOpen(false);
      if (result) {
        playTimerBeep(980, 220);
        triggerHaptic([60, 50, 90]);
        speakCue(COMPLETION_GREETING, voiceCoachEnabled, coachGender);
        setCompletionSummaryModal(result);
      }
      setTrainSubMode('exercises', { pushHistory: false });
    } finally {
      setSavingWorkout(false);
    }
  };

  const handleShareWorkoutSummary = async () => {
    if (!completionSummaryModal) return;
    const { log, newPrs } = completionSummaryModal;
    const vol = computeWorkoutLogVolumeKg(log);
    const lines = [
      `GYMAIQ Workout Complete — ${log.title}`,
      `Duration: ${log.durationMinutes} min · ${log.totalSets} sets · ~${log.estimatedCalories} kcal`,
      vol > 0 ? `Recorded Volume: ${vol.toLocaleString()} kg` : '',
      newPrs.length > 0 ? `New PRs: ${newPrs.join(', ')}` : '',
    ].filter(Boolean);
    try {
      await navigator.clipboard?.writeText(lines.join('\n'));
      showToast('Workout summary copied to clipboard.');
    } catch {
      showToast('Summary ready in Progress.');
    }
  };

  const handleRequestFinishWorkout = () => {
    const summary = getWorkoutCompletionSummary();
    if (summary.isFullyCompleted && summary.hasAnyCompletedSet) {
      void handleFinishSession();
      return;
    }
    setFinishModalOpen(true);
  };

  const handleDiscardSession = () => {
    setFinishModalOpen(false);
    setPausedRestRemainingSec(null);
    setRestRemaining(0);
    setHoldRunning(false);
    discardActiveWorkout();
    setTrainSubMode('exercises', { pushHistory: false });
    showToast('Workout session discarded.');
  };

  const completionSummary = getWorkoutCompletionSummary();

  const ringR = 24;
  const ringCirc = 2 * Math.PI * ringR;
  const restRatio = restTotal > 0 ? Math.max(0, Math.min(1, displayedRestSeconds / restTotal)) : 0;
  const ringOffset = ringCirc * (1 - restRatio);

  const formCue =
    currentCatalogExercise?.visualCues?.[0] ||
    currentCatalogExercise?.correctMovement ||
    'Keep shoulders packed, core braced, and move smoothly through every rep.';

  const prescriptionLabel = currentCatalogExercise
    ? formatExercisePrescription(currentCatalogExercise)
    : currentLiveItem
      ? formatExercisePrescription({
          exerciseId: currentLiveItem.exerciseId,
          name: currentLiveItem.name,
          reps: currentLiveItem.reps,
          sets: currentLiveItem.sets,
          durationSeconds: currentLiveItem.durationSeconds,
          movementType: currentLiveItem.movementType,
          isHoldExercise: currentIsHold,
        })
      : '';

  const estWorkSecPerSet = currentCatalogExercise
    ? estimateSetDurationSeconds(currentCatalogExercise)
    : currentLiveItem
      ? estimateSetDurationSeconds({
          exerciseId: currentLiveItem.exerciseId,
          name: currentLiveItem.name,
          reps: currentLiveItem.reps,
          durationSeconds: currentLiveItem.durationSeconds,
          movementType: currentLiveItem.movementType,
          isHoldExercise: currentIsHold,
        })
      : 36;

  // Build helpful zero-match guidance telling user which filter to relax
  const activeFilterReasons: string[] = [];
  if (selectedMuscleRegion !== 'All') activeFilterReasons.push(`Muscle: ${selectedMuscleRegion}`);
  if (difficultyFilter !== 'All') activeFilterReasons.push(`Level: ${difficultyFilter}`);
  if (trainLocation === 'Gym' && activeStrengthGear.length > 0) {
    activeFilterReasons.push(`Equipment: ${activeStrengthGear.join(', ')}`);
  }
  if (searchQuery.trim()) activeFilterReasons.push(`Search: "${searchQuery.trim()}"`);

  const liveSetsDone = currentLiveItem?.completedSets || 0;
  const liveTotalSets = Math.max(1, currentLiveItem?.sets || 3);
  const nextSetNum = Math.min(liveTotalSets, liveSetsDone + 1);
  const allCurrentSetsDone = liveSetsDone >= liveTotalSets;
  const nextLiveItem = hasNextExercise ? liveExercises[currentIndex + 1] : null;
  const progressionHint = currentLiveItem
    ? getSmartProgressionHint(
        currentLiveItem.exerciseId,
        currentLiveItem.reps || 10,
        workoutHistory,
        profile.personalRecords
      )
    : null;
  const currentIsBodyweightMove = currentCatalogExercise
    ? isZeroEquipmentExercise(currentCatalogExercise)
    : activeWorkout?.location === 'Home';

  return (
    <div className="space-y-4">
      {/* SUB-MODE SWITCHER HEADER (Hidden title clutter when inside dedicated Live runner) */}
      {trainSubMode !== 'live' && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#E11D48]">
                Train · {trainLocation} Mode
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight leading-none mt-0.5 text-[#0B0F17] dark:text-[#F4F7FA]">
                {trainSubMode === 'scanner'
                  ? 'Scan Equipment'
                  : trainSubMode === 'quick'
                    ? 'Quick Train'
                    : `${trainLocation} Exercises`}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeWorkout && (
                <button
                  type="button"
                  onClick={() => setTrainSubMode('live')}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#C6F432] text-[#0B0F17] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Resume Live</span>
                </button>
              )}
            </div>
          </div>

          {/* 3 Clean Single-Row Sub-Mode Tabs */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setTrainSubMode('exercises')}
              className={`min-h-[44px] min-w-0 px-2 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer border transition-colors whitespace-nowrap ${
                trainSubMode === 'exercises'
                  ? 'bg-[#E11D48] text-white border-[#E11D48]'
                  : 'bg-[#FFFFFF] dark:bg-[#151C28] border-black/[0.08] dark:border-white/[0.08] text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              <Dumbbell className="hidden min-[380px]:inline w-3.5 h-3.5 shrink-0" />
              <span>Exercises</span>
            </button>

            <button
              type="button"
              onClick={() => setTrainSubMode('quick')}
              className={`min-h-[44px] min-w-0 px-2 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer border transition-colors whitespace-nowrap ${
                trainSubMode === 'quick'
                  ? 'bg-[#E11D48] text-white border-[#E11D48]'
                  : 'bg-[#FFFFFF] dark:bg-[#151C28] border-black/[0.08] dark:border-white/[0.08] text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              <Zap className="hidden min-[380px]:inline w-3.5 h-3.5 shrink-0" />
              <span>Quick Train</span>
            </button>

            <button
              type="button"
              onClick={() => setTrainSubMode('scanner')}
              className={`min-h-[44px] min-w-0 px-2 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer border transition-colors whitespace-nowrap ${
                trainSubMode === 'scanner'
                  ? 'bg-[#E11D48] text-white border-[#E11D48]'
                  : 'bg-[#FFFFFF] dark:bg-[#151C28] border-black/[0.08] dark:border-white/[0.08] text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              <Camera className="hidden min-[380px]:inline w-3.5 h-3.5 shrink-0" />
              <span>Scan Gear</span>
            </button>
          </div>
        </section>
      )}

      {/* ==================== 1. EXERCISES LIBRARY ==================== */}
      {trainSubMode === 'exercises' && (
        <div className="space-y-3">
          {/* Step 1: Full-Width Home / Gym Switch */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setTrainLocation('Home')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                trainLocation === 'Home'
                  ? 'bg-[#E11D48] text-white'
                  : 'text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              <Home className="w-4 h-4" />
              <span>Home</span>
            </button>
            <button
              type="button"
              onClick={() => setTrainLocation('Gym')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                trainLocation === 'Gym'
                  ? 'bg-[#E11D48] text-white'
                  : 'text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              <Dumbbell className="w-4 h-4" />
              <span>Gym</span>
            </button>
          </div>

          {/* Step 2: Visible Search Bar Directly Below Home/Gym */}
          <div className="min-h-[44px] flex items-center gap-2 px-3.5 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08]">
            <Search className="w-4 h-4 text-[#E11D48] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${trainLocation.toLowerCase()} exercises...`}
              className="w-full bg-transparent text-sm outline-none text-[#0B0F17] dark:text-[#F4F7FA]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="p-1 text-[#475569] dark:text-[#94A3B8] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Step 3: Muscle Selector + Compact Filters Toggle */}
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <label htmlFor="train-muscle-filter" className="sr-only">
                Filter by muscle group
              </label>
              <select
                id="train-muscle-filter"
                value={selectedMuscleRegion}
                onChange={(e) => setSelectedMuscleRegion(e.target.value as MuscleRegion | 'All')}
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] text-xs font-extrabold text-[#0B0F17] dark:text-[#F4F7FA]"
              >
                <option value="All">All muscles</option>
                {ELEVEN_MUSCLE_REGIONS.map((region) => (
                  <option key={region} value={region}>
                    {region}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setFiltersOpen((o) => !o)}
              aria-expanded={filtersOpen}
              className={`min-h-[44px] px-3.5 rounded-2xl border text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                filtersOpen || activeFilterCount > 0
                  ? 'bg-[#E11D48] border-[#E11D48] text-white'
                  : 'bg-[#FFFFFF] dark:bg-[#151C28] border-black/[0.08] dark:border-white/[0.08] text-[#0B0F17] dark:text-[#F4F7FA]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
          </div>

          {/* Difficulty Filter Panel (Always visible on desktop, toggled on mobile) */}
          <div
            className={`${
              filtersOpen ? 'block' : 'hidden md:block'
            } p-3 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08]`}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {(['All', 'Beginner', 'Intermediate', 'Advanced'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDifficultyFilter(lvl)}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
                    difficultyFilter === lvl
                      ? 'bg-[#E11D48] text-white'
                      : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#475569] dark:text-[#94A3B8]'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          {/* All / Saved / Recently Viewed Scope Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLibraryScope('all')}
              className={`min-h-[38px] px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer border transition-colors ${
                libraryScope === 'all'
                  ? 'bg-[#0B0F17] dark:bg-[#F4F7FA] text-[#F4F7FA] dark:text-[#0B0F17] border-transparent'
                  : 'bg-[#FFFFFF] dark:bg-[#151C28] border-black/[0.08] dark:border-white/[0.08] text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              All ({EXERCISES.filter((e) => e.animationKey !== 'idle').length})
            </button>
            <button
              type="button"
              onClick={() => setLibraryScope('saved')}
              className={`min-h-[38px] px-3 py-1 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                libraryScope === 'saved'
                  ? 'bg-[#C6F432] text-[#0B0F17] border-[#C6F432]'
                  : 'bg-[#FFFFFF] dark:bg-[#151C28] border-black/[0.08] dark:border-white/[0.08] text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Saved ({savedIdsSet.size})</span>
            </button>
            <button
              type="button"
              onClick={() => setLibraryScope('recent')}
              className={`min-h-[38px] px-3 py-1 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                libraryScope === 'recent'
                  ? 'bg-[#22D3EE] text-[#0B0F17] border-[#22D3EE]'
                  : 'bg-[#FFFFFF] dark:bg-[#151C28] border-black/[0.08] dark:border-white/[0.08] text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Recent ({recentRankMap.size})</span>
            </button>
          </div>

          {/* Step 3: Equipment Summary + Edit Row (Shown in Gym Mode ONLY) */}
          {trainLocation === 'Gym' && (
            <div className="p-3 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="min-w-0 text-xs">
                <span className="font-extrabold text-[#E11D48]">Equipment</span>
                <span className="text-[#475569] dark:text-[#94A3B8]"> · {myEquipmentSummary}</span>
              </div>
              <button
                type="button"
                onClick={() => setGearModalOpen(true)}
                className="min-h-[44px] px-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-extrabold text-[#0B0F17] dark:text-[#F4F7FA] shrink-0 cursor-pointer"
              >
                Edit
              </button>
            </div>
          )}

          {/* Cardio Conditioning Guidance Banner When Cardio Station Selected */}
          {trainLocation === 'Gym' && selectedCardioGear.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-[#22D3EE]/10 border border-[#22D3EE]/35 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-extrabold text-[#0e7490] dark:text-[#22D3EE] block">
                  Cardio Station Ready · {selectedCardioGear.join(', ')}
                </span>
                <span className="text-[#475569] dark:text-[#94A3B8]">
                  Pair 10–20 min intervals or steady pace with your strength exercises below, or ask AI Coach for intervals.
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  openCoachWithPrompt(
                    `Create a 15-minute conditioning session on ${selectedCardioGear.join(' and ')} matching my ${profile.primaryGoal.toLowerCase()} goal.`
                  )
                }
                className="min-h-[40px] px-3 rounded-xl bg-[#22D3EE]/20 text-[#0e7490] dark:text-[#22D3EE] font-extrabold cursor-pointer"
              >
                Ask Coach Intervals
              </button>
            </div>
          )}

          {/* Exercise Count + Vertical Exercise List */}
          <div
            ref={exerciseResultsAnchorRef}
            className="scroll-mt-20 flex items-center justify-between px-1 text-xs text-[#475569] dark:text-[#94A3B8]"
          >
            <span>
              Showing{' '}
              <strong className="text-[#0B0F17] dark:text-[#F4F7FA]">
                {filteredExercises.length > visibleCount
                  ? `1–${visibleCount} of ${filteredExercises.length}`
                  : filteredExercises.length}
              </strong>{' '}
              {trainLocation.toLowerCase()} {filteredExercises.length === 1 ? 'exercise' : 'exercises'}
            </span>
            {selectedMuscleRegion !== 'All' && (
              <button
                type="button"
                onClick={() => setSelectedMuscleRegion('All')}
                className="text-xs font-bold text-[#E11D48] hover:underline cursor-pointer"
              >
                Show all muscles
              </button>
            )}
          </div>

          {filteredExercises.length === 0 ? (
            <div className="p-5 rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 space-y-3">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                  No Exercises Match
                </h2>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                  {activeFilterReasons.length > 0
                    ? `Active filters (${activeFilterReasons.join(' · ')}) returned 0 movements. Clear one of those filters or select additional equipment to see matches.`
                    : 'No exercises matched this combination. Tap Reset Filters to view all exercises.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {trainLocation === 'Gym' && activeStrengthGear.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setGearModalOpen(true)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold cursor-pointer"
                  >
                    Edit Equipment
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMuscleRegion('All');
                    setDifficultyFilter('All');
                    setLibraryScope('all');
                    setSearchQuery('');
                    if (trainLocation === 'Gym') setScannedEquipment([]);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E11D48] text-white text-xs font-extrabold cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-2.5 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
                {filteredExercises.slice(0, visibleCount).map((ex) => (
                  <ExercisePanelCard
                    key={`lib-${trainLocation}-${ex.id}`}
                    exercise={ex}
                    variant="row"
                    bodyweightOnly={trainLocation === 'Home'}
                  />
                ))}
              </div>

              {filteredExercises.length > visibleCount && (
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + 24)}
                    className="min-h-[44px] px-5 py-2 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/15 hover:border-[#E11D48] text-xs font-extrabold text-[#0B0F17] dark:text-[#F4F7FA] cursor-pointer transition-colors"
                  >
                    Show 24 More ({filteredExercises.length - visibleCount} remaining)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleCount(filteredExercises.length)}
                    className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.08] dark:border-white/[0.08] text-xs font-bold text-[#475569] dark:text-[#94A3B8] hover:text-[#0B0F17] dark:hover:text-[#F4F7FA] cursor-pointer"
                  >
                    Show All ({filteredExercises.length})
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ==================== 2. QUICK TRAIN (10 | 20 | 30 | 40 MIN) ==================== */}
      {trainSubMode === 'quick' && (
        <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#b45309] dark:text-[#FF9F43]">
                Quick Session Builder
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase mt-0.5 text-[#0B0F17] dark:text-[#F4F7FA]">
                {quickWorkoutPreview.title}
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] font-mono-tabular">
                ~{displayedQuickMinutes} min · {displayedQuickExercises.length}{' '}
                {displayedQuickExercises.length === 1 ? 'exercise' : 'exercises'} · ~
                {quickWorkoutPreview.estimatedCalories} kcal est. · {trainLocation}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleRegenerateQuickWorkout}
                className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 hover:border-[#22D3EE] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#22D3EE]" />
                <span>Regenerate</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveQuickRoutine()}
                disabled={savingQuickRoutine || displayedQuickExercises.length === 0}
                className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 hover:border-[#C6F432] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Bookmark className="w-3.5 h-3.5 text-[#3f6212] dark:text-[#C6F432]" />
                <span>{savingQuickRoutine ? 'Saving...' : 'Save Routine'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  startQuickWorkout(
                    displayedQuickExercises,
                    quickWorkoutPreview.title,
                    trainLocation,
                    quickFocus
                  )
                }
                disabled={displayedQuickExercises.length === 0}
                className="flex-1 sm:flex-none min-h-[48px] px-5 py-2.5 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Workout</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17]">
            {(['Home', 'Gym'] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => setTrainLocation(loc)}
                className={`min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                  trainLocation === loc ? 'bg-[#E11D48] text-white' : 'text-[#475569] dark:text-[#94A3B8]'
                }`}
              >
                {loc === 'Home' ? <Home className="w-3.5 h-3.5" /> : <Dumbbell className="w-3.5 h-3.5" />}
                <span>{loc}</span>
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Duration</div>
            <div className="grid grid-cols-4 gap-2">
              {([10, 20, 30, 40] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setQuickMinutes(m)}
                  className={`min-h-[44px] rounded-2xl font-mono-tabular text-sm font-extrabold cursor-pointer ${
                    quickMinutes === m
                      ? 'bg-[#E11D48] text-white'
                      : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#475569] dark:text-[#94A3B8]'
                  }`}
                >
                  {m} min
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Target Focus</div>
            <div className="flex flex-wrap gap-1.5">
              {(['Full Body', ...ELEVEN_MUSCLE_REGIONS] as const).map((focus) => (
                <button
                  key={focus}
                  type="button"
                  onClick={() => setQuickFocus(focus)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                    quickFocus === focus
                      ? 'bg-[#E11D48] text-white'
                      : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#475569] dark:text-[#94A3B8]'
                  }`}
                >
                  {focus}
                </button>
              ))}
            </div>
          </div>

          {quickWorkoutPreview.sparsePool && (
            <div className="p-3 rounded-2xl bg-[#FF9F43]/10 border border-[#FF9F43]/30 text-xs text-[#9a3412] dark:text-[#FF9F43] font-semibold">
              Limited compatible equipment selected — showing all matching {trainLocation.toLowerCase()} movements without adding unavailable gear.
            </div>
          )}

          <div className="space-y-2.5 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
            {displayedQuickExercises.map((item, idx) => {
              const ex = lookupExerciseById(item.exerciseId);
              if (!ex) return null;
              return (
                <div key={`quick-${ex.id}-${idx}`} className="space-y-1.5">
                  <ExercisePanelCard
                    exercise={ex}
                    variant="row"
                    bodyweightOnly={trainLocation === 'Home'}
                  />
                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.06] dark:border-white/[0.06] text-xs">
                    <span className="font-mono-tabular font-bold text-[#475569] dark:text-[#94A3B8]">
                      {formatExercisePrescription({
                        exerciseId: item.exerciseId,
                        name: item.name,
                        sets: item.sets,
                        reps: item.reps,
                        durationSeconds: item.durationSeconds,
                        movementType: item.movementType,
                        isHoldExercise: item.isHoldExercise ?? ex.isHoldExercise,
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSwapQuickExercise(idx)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/10 hover:border-[#22D3EE] text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3 h-3 text-[#22D3EE]" />
                      <span>Swap</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ==================== 3. EQUIPMENT SCANNER ==================== */}
      {trainSubMode === 'scanner' && <EquipmentScannerPanel />}

      {/* ==================== 4. LIVE WORKOUT RUNNER ==================== */}
      {trainSubMode === 'live' && (
        <div className="space-y-4">
          {activeWorkout && currentLiveItem ? (
            <div className="space-y-4">
              {/* Compact Session Top Bar */}
              <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-3 sm:p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => goBack()}
                      aria-label="Leave live workout"
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#E11D48]">
                        Exercise {currentIndex + 1} of {liveExercises.length} · {activeWorkout.location}
                      </div>
                      <h1 className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-tight text-[#0B0F17] dark:text-[#F4F7FA] truncate">
                        {activeWorkout.title}
                      </h1>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 font-mono-tabular text-xs font-bold shrink-0">
                    {wakeLockSupported && (
                      <button
                        type="button"
                        onClick={toggleScreenWakeLock}
                        aria-label={wakeLockActive ? 'Release screen wake lock' : 'Keep screen awake'}
                        title="Keep screen awake"
                        className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl flex items-center justify-center gap-1 cursor-pointer border ${
                          wakeLockActive
                            ? 'bg-[#C6F432] border-[#C6F432] text-[#0B0F17]'
                            : 'border-black/10 dark:border-white/15 text-[#475569] dark:text-[#94A3B8]'
                        }`}
                      >
                        <SunMedium className="w-4 h-4" />
                        <span className="hidden sm:inline">{wakeLockActive ? 'Awake' : 'Wake'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setVoiceCoachEnabled(!voiceCoachEnabled)}
                      aria-label={voiceCoachEnabled ? 'Mute voice cues' : 'Enable voice cues'}
                      className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl flex items-center justify-center gap-1 cursor-pointer border ${
                        voiceCoachEnabled
                          ? 'bg-[#E11D48] border-[#E11D48] text-white'
                          : 'border-black/10 dark:border-white/15 text-[#475569] dark:text-[#94A3B8]'
                      }`}
                    >
                      {voiceCoachEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      onClick={toggleWorkoutPause}
                      className="min-h-[44px] px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#0B0F17] dark:text-[#F4F7FA] flex items-center gap-1.5 cursor-pointer"
                    >
                      {activeWorkout.isPaused ? (
                        <Play className="w-3.5 h-3.5 fill-current text-[#E11D48]" />
                      ) : (
                        <Pause className="w-3.5 h-3.5 text-[#E11D48]" />
                      )}
                      <span>
                        {String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:
                        {String(elapsedSec % 60).padStart(2, '0')}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleRequestFinishWorkout}
                      className="min-h-[44px] px-3 rounded-xl bg-[#0B0F17] dark:bg-[#151C28] border border-black/10 dark:border-white/15 text-white font-extrabold cursor-pointer"
                    >
                      Finish
                    </button>
                  </div>
                </div>

                {/* Exercise Step Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {liveExercises.map((item, idx) => {
                    const isCurrent = idx === currentIndex;
                    const done = (item.completedSets || 0) >= (item.sets || 3);
                    const partial = !done && (item.completedSets || 0) > 0;
                    return (
                      <button
                        key={`${item.exerciseId}-${idx}`}
                        type="button"
                        onClick={() => updateActiveWorkout((prev) => ({ ...prev, currentIndex: idx }))}
                        className={`min-h-[38px] px-2.5 py-1 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer ${
                          isCurrent
                            ? 'bg-[#E11D48] text-white'
                            : done
                              ? 'bg-[#C6F432] text-[#0B0F17]'
                              : partial
                                ? 'bg-[#10D98A]/20 text-[#10D98A] border border-[#10D98A]/40'
                                : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#475569] dark:text-[#94A3B8]'
                        }`}
                      >
                        {done && <Check className="w-3.5 h-3.5 shrink-0" />}
                        <span className="truncate max-w-[140px]">
                          {idx + 1}. {item.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Unblocked 3D Movement Stage + Controls & Workout Panel Underneath */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-7 space-y-3">
                  {currentCatalogExercise ? (
                    <ExerciseStage3D
                      exercise={currentCatalogExercise}
                      active={activeSection === 'train' && trainSubMode === 'live' && !inspectedExercise}
                      theme={theme}
                      bodyweightOnly={activeWorkout.location === 'Home'}
                      heightClass="h-[270px] sm:h-[360px]"
                    />
                  ) : (
                    <div className="h-[270px] sm:h-[360px] rounded-2xl bg-[#0B0F17] text-[#F4F7FA] flex flex-col items-center justify-center p-6 text-center border border-white/10">
                      <Dumbbell className="w-10 h-10 text-[#E11D48] mb-2" />
                      <div className="font-display text-2xl font-bold uppercase">{currentLiveItem.name}</div>
                    </div>
                  )}

                  <div className="p-3.5 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] text-xs space-y-1">
                    <span className="font-extrabold uppercase tracking-wider text-[#E11D48] block">
                      Form Cue
                    </span>
                    <p className="text-[#0B0F17] dark:text-[#F4F7FA] font-medium leading-relaxed">
                      {formCue}
                    </p>
                  </div>
                </div>

                {/* Right Column (Desktop) / Below Stage (Mobile): Prescription, Progression Hint, Weight Stepper, Hold Timer, Set Tracking, Rest Timer, Next Up */}
                <div className="lg:col-span-5 rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-[#E11D48]">
                      {currentLiveItem.targetMuscle.replace(/_/g, ' ')}
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight mt-0.5 text-[#0B0F17] dark:text-[#F4F7FA]">
                      {currentLiveItem.name}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-[#0B0F17] dark:text-[#F4F7FA] font-mono-tabular">
                      <span>{prescriptionLabel}</span>
                      <span className="text-[#475569] dark:text-[#94A3B8]">·</span>
                      <span className="text-[#475569] dark:text-[#94A3B8]">
                        Rest {currentLiveItem.restSeconds || 45} sec
                      </span>
                      <span className="text-[#475569] dark:text-[#94A3B8]">·</span>
                      <span className="text-[#475569] dark:text-[#94A3B8]">~{estWorkSecPerSet}s/set</span>
                    </div>
                  </div>

                  {/* Previous Performance Hint + Working Load Stepper */}
                  {(progressionHint || !currentIsBodyweightMove) && (
                    <div className="rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.06] dark:border-white/10 p-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0e7490] dark:text-[#22D3EE]">
                          {progressionHint ? 'Previous Performance' : 'Working Load'}
                        </div>
                        <div className="text-xs font-semibold text-[#0B0F17] dark:text-[#F4F7FA] truncate">
                          {progressionHint ? progressionHint.label : 'Track load in kg to log training volume'}
                        </div>
                      </div>
                      {!currentIsBodyweightMove && (
                        <div className="flex items-center gap-1 font-mono-tabular shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAdjustCurrentWeight(-2.5)}
                            aria-label="Decrease weight 2.5 kg"
                            className="min-h-[38px] min-w-[38px] rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/10 flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="min-w-[60px] text-center text-xs font-extrabold text-[#0B0F17] dark:text-[#F4F7FA]">
                            {currentLiveItem.weightKg || 0} kg
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAdjustCurrentWeight(2.5)}
                            aria-label="Increase weight 2.5 kg"
                            className="min-h-[38px] min-w-[38px] rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/10 flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Dedicated Hold Countdown Timer for Isometric/Plank Holds */}
                  {currentIsHold && (
                    <div className="rounded-2xl bg-[#0B0F17] text-[#F4F7FA] border border-[#22D3EE]/35 p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-[#22D3EE]/15 border border-[#22D3EE]/40 flex items-center justify-center shrink-0">
                          <Timer className="w-5 h-5 text-[#22D3EE]" />
                        </div>
                        <div>
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#22D3EE]">
                            Hold Countdown
                          </div>
                          <div className="font-mono-tabular text-2xl font-extrabold leading-none">
                            {String(Math.floor(holdRemaining / 60)).padStart(2, '0')}:
                            {String(holdRemaining % 60).padStart(2, '0')}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (holdRemaining <= 0) setHoldRemaining(targetHoldSeconds);
                            setHoldRunning((r) => !r);
                          }}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#22D3EE] text-[#0B0F17] text-xs font-extrabold cursor-pointer"
                        >
                          {holdRunning ? 'Pause Hold' : holdRemaining === 0 ? 'Restart Hold' : 'Start Hold'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setHoldRunning(false);
                            setHoldRemaining(targetHoldSeconds);
                          }}
                          aria-label="Reset hold timer"
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#151C28] text-[#F4F7FA] flex items-center justify-center cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Single Primary Set Completion Action */}
                  <button
                    type="button"
                    onClick={handleCompleteNextSet}
                    disabled={savingWorkout}
                    className="w-full min-h-[54px] py-3 px-5 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white font-extrabold text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-lg"
                  >
                    {savingWorkout ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : allCurrentSetsDone ? (
                      hasNextExercise ? (
                        <ChevronRight className="w-5 h-5" />
                      ) : (
                        <Award className="w-5 h-5" />
                      )
                    ) : (
                      <Check className="w-5 h-5" />
                    )}
                    <span>
                      {allCurrentSetsDone
                        ? hasNextExercise
                          ? 'Next Exercise'
                          : 'Finish Workout'
                        : `Complete Set ${nextSetNum} of ${liveTotalSets} · ${
                            currentIsHold
                              ? `${targetHoldSeconds}s hold`
                              : `${currentLiveItem.reps} ${currentLiveItem.reps === 1 ? 'rep' : 'reps'}`
                          }`}
                    </span>
                  </button>

                  {/* Interactive Set Pills (Tap any completed pill to undo cleanly) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                      <span>Set Progress (tap to adjust)</span>
                      <span className="font-mono-tabular text-[#0B0F17] dark:text-[#F4F7FA]">
                        {liveSetsDone}/{liveTotalSets} done
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {Array.from({ length: Math.max(1, Math.min(6, liveTotalSets)) }).map((_, i) => {
                        const setNum = i + 1;
                        const isCompleted = liveSetsDone >= setNum;
                        return (
                          <button
                            key={`set-btn-${setNum}`}
                            type="button"
                            onClick={() => handleToggleCompletedSet(setNum)}
                            className={`min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                              isCompleted
                                ? 'bg-[#C6F432] text-[#0B0F17]'
                                : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#475569] dark:text-[#94A3B8] border border-black/[0.06] dark:border-white/10'
                            }`}
                          >
                            {isCompleted && <Check className="w-3.5 h-3.5" />}
                            <span>Set {setNum}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Running / Paused Rest Timer (Preserves remaining seconds + -15s/+15s + Presets) */}
                  <div className="rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.06] dark:border-white/10 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
                          <svg className="w-12 h-12 -rotate-90" viewBox="0 0 56 56">
                            <circle
                              cx="28"
                              cy="28"
                              r={ringR}
                              stroke="currentColor"
                              strokeWidth="4"
                              fill="none"
                              className="text-black/10 dark:text-white/10"
                            />
                            <circle
                              cx="28"
                              cy="28"
                              r={ringR}
                              stroke={restActive ? '#C6F432' : restPaused ? '#FF9F43' : '#E11D48'}
                              strokeWidth="4"
                              fill="none"
                              strokeLinecap="round"
                              strokeDasharray={ringCirc}
                              strokeDashoffset={ringOffset}
                            />
                          </svg>
                          <Clock
                            className={`w-4 h-4 absolute ${
                              restActive
                                ? 'text-[#3f6212] dark:text-[#C6F432]'
                                : restPaused
                                  ? 'text-[#b45309] dark:text-[#FF9F43]'
                                  : 'text-[#E11D48]'
                            }`}
                          />
                        </div>
                        <div>
                          <div className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                            {restActive ? 'Resting' : restPaused ? 'Rest Paused' : 'Rest Timer'}
                          </div>
                          <div
                            className={`font-mono-tabular text-2xl font-extrabold leading-none ${
                              restActive
                                ? 'text-[#3f6212] dark:text-[#C6F432]'
                                : restPaused
                                  ? 'text-[#b45309] dark:text-[#FF9F43]'
                                  : 'text-[#0B0F17] dark:text-[#F4F7FA]'
                            }`}
                          >
                            {String(Math.floor(displayedRestSeconds / 60)).padStart(2, '0')}:
                            {String(displayedRestSeconds % 60).padStart(2, '0')}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleStartOrPauseRest()}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold cursor-pointer"
                        >
                          {restActive ? 'Pause' : restPaused ? 'Resume' : 'Start Rest'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddRestSeconds(-15)}
                          className="min-h-[44px] px-2.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] text-xs font-bold cursor-pointer"
                        >
                          -15s
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddRestSeconds(15)}
                          className="min-h-[44px] px-2.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] text-xs font-bold cursor-pointer"
                        >
                          +15s
                        </button>
                        {(restActive || restPaused) && (
                          <button
                            type="button"
                            onClick={() => {
                              setPausedRestRemainingSec(null);
                              setRestTimer(null);
                              setRestRemaining(0);
                            }}
                            aria-label="Skip rest timer"
                            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] text-xs font-bold flex items-center justify-center cursor-pointer"
                          >
                            <SkipForward className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1 border-t border-black/[0.06] dark:border-white/[0.06]">
                      <span className="text-[10px] font-bold uppercase text-[#64748B] mr-1">Presets:</span>
                      {[30, 60, 90].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => handleStartOrPauseRest(sec)}
                          className="min-h-[32px] px-2.5 rounded-lg bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.06] dark:border-white/10 text-[11px] font-mono-tabular font-bold text-[#0B0F17] dark:text-[#F4F7FA] hover:border-[#E11D48] cursor-pointer"
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Next Exercise Preview */}
                  {nextLiveItem && (
                    <div className="rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.06] dark:border-white/10 p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B]">
                          Up Next ({currentIndex + 2}/{liveExercises.length})
                        </div>
                        <div className="text-xs font-bold text-[#0B0F17] dark:text-[#F4F7FA] truncate">
                          {nextLiveItem.name} · {nextLiveItem.sets}×{nextLiveItem.reps}
                          {nextLiveItem.isHoldExercise || nextLiveItem.movementType === 'hold' ? 's' : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPausedRestRemainingSec(null);
                          setRestTimer(null);
                          setRestRemaining(0);
                          updateActiveWorkout((prev) => ({
                            ...prev,
                            currentIndex: Math.min(prev.exercises.length - 1, currentIndex + 1),
                          }));
                        }}
                        className="min-h-[36px] px-2.5 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/10 text-[11px] font-extrabold text-[#E11D48] shrink-0 cursor-pointer"
                      >
                        Jump Next
                      </button>
                    </div>
                  )}

                  {/* Quieter Prev + Ask Coach + Discard */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/[0.07] dark:border-white/[0.08]">
                    <button
                      type="button"
                      disabled={currentIndex === 0}
                      onClick={() =>
                        updateActiveWorkout((prev) => ({
                          ...prev,
                          currentIndex: Math.max(0, currentIndex - 1),
                        }))
                      }
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] disabled:opacity-40 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Previous</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        openCoachWithPrompt(
                          `How should I perform ${currentLiveItem.name} safely with good form?`,
                          currentLiveItem
                        )
                      }
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#22D3EE]" />
                      <span>Ask Coach</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFinishModalOpen(true)}
                      aria-label="End or discard workout"
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] hover:text-[#E11D48] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-6 text-center space-y-3">
                <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                  No Workout Running
                </h2>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  Pick a muscle in Arena, build a Quick Train session, or tap an exercise below to begin.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTrainSubMode('quick')}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold cursor-pointer transition-colors"
                  >
                    Open Quick Train
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSection('today')}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#0B0F17] dark:text-[#F4F7FA] text-xs font-bold cursor-pointer"
                  >
                    Back to Arena
                  </button>
                </div>
              </div>

              {workoutHistory.length > 0 && (() => {
                const latestLog = workoutHistory[0];
                const repeatExercises = (Array.isArray(latestLog.exercises) ? latestLog.exercises : [])
                  .map((item) => lookupExerciseById(item.exerciseId))
                  .filter((ex): ex is NonNullable<typeof ex> => Boolean(ex));
                return (
                  <div className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#0e7490] dark:text-[#22D3EE]">
                        Recent Session
                      </div>
                      <h3 className="font-display text-xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA] truncate">
                        {latestLog.title}
                      </h3>
                      <p className="text-xs text-[#475569] dark:text-[#94A3B8] font-mono-tabular">
                        {latestLog.durationMinutes} min · {latestLog.totalSets}{' '}
                        {latestLog.totalSets === 1 ? 'set' : 'sets'} · {latestLog.location}
                      </p>
                    </div>
                    {repeatExercises.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          startQuickWorkout(
                            repeatExercises,
                            latestLog.title,
                            latestLog.location === 'Home' ? 'Home' : 'Gym',
                            latestLog.splitType || 'Full Body'
                          )
                        }
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#C6F432] hover:bg-[#b5e424] text-[#0B0F17] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Repeat Last Session</span>
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* Accessible Gym Exercise Sections directly below Live/Recent Workout */}
          <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#E11D48]">
                  {trainLocation} Library · {liveBrowseExercises.length}{' '}
                  {liveBrowseExercises.length === 1 ? 'Exercise' : 'Exercises'}
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                  Gym Exercise Sections
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setTrainSubMode('exercises')}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.08] dark:border-white/10 text-xs font-extrabold text-[#0B0F17] dark:text-[#F4F7FA] hover:border-[#E11D48] cursor-pointer transition-colors"
              >
                Open Full Filters
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {(['All', ...ELEVEN_MUSCLE_REGIONS] as const).map((region) => (
                <button
                  key={`live-sec-${region}`}
                  type="button"
                  onClick={() => setLiveBrowseRegion(region)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    liveBrowseRegion === region
                      ? 'bg-[#E11D48] text-white'
                      : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#475569] dark:text-[#94A3B8] hover:text-[#0B0F17] dark:hover:text-[#F4F7FA]'
                  }`}
                >
                  {region === 'All' ? 'All Muscles' : region}
                </button>
              ))}
            </div>

            <div className="space-y-2.5 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
              {liveBrowseExercises.slice(0, 12).map((ex) => (
                <ExercisePanelCard
                  key={`live-browse-${trainLocation}-${ex.id}`}
                  exercise={ex}
                  variant="row"
                  bodyweightOnly={trainLocation === 'Home'}
                />
              ))}
            </div>

            {liveBrowseExercises.length > 12 && (
              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMuscleRegion(liveBrowseRegion);
                    setTrainSubMode('exercises');
                  }}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.08] dark:border-white/10 text-xs font-extrabold text-[#0B0F17] dark:text-[#F4F7FA] hover:border-[#E11D48] cursor-pointer transition-colors"
                >
                  View all {liveBrowseExercises.length} {liveBrowseRegion === 'All' ? '' : `${liveBrowseRegion} `}exercises
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* CUSTOM FINISH WORKOUT CONFIRMATION MODAL */}
      {finishModalOpen && activeWorkout && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setFinishModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/15 p-5 pb-safe space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#E11D48]/15 border border-[#E11D48]/35 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5 text-[#E11D48]" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                  {completionSummary.hasAnyCompletedSet
                    ? 'Finish your workout?'
                    : 'No sets completed yet.'}
                </h2>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                  {completionSummary.hasAnyCompletedSet
                    ? `You completed ${completionSummary.completedSetsTotal} of ${completionSummary.plannedSetsTotal} sets across ${completionSummary.completedExercisesCount} ${
                        completionSummary.completedExercisesCount === 1 ? 'exercise' : 'exercises'
                      } (${completionSummary.skippedExercisesCount} skipped). Only exercises with completed sets will be saved.`
                    : 'Zero sets have been marked done yet. Empty workouts are not saved to your history.'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {completionSummary.hasAnyCompletedSet && (
                <button
                  type="button"
                  disabled={savingWorkout}
                  onClick={() => void handleFinishSession()}
                  className="w-full min-h-[48px] rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  {savingWorkout ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  <span>Save Completed Sets</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setFinishModalOpen(false)}
                className="w-full min-h-[46px] rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#0B0F17] dark:text-[#F4F7FA] text-xs font-extrabold cursor-pointer"
              >
                Continue Workout
              </button>

              <button
                type="button"
                onClick={handleDiscardSession}
                className="w-full min-h-[44px] rounded-2xl border border-[#E11D48]/35 text-[#E11D48] text-xs font-bold cursor-pointer"
              >
                Discard Session
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POST-WORKOUT COMPLETION SUMMARY MODAL */}
      {completionSummaryModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setCompletionSummaryModal(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/15 p-5 pb-safe space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#C6F432] text-[#0B0F17] flex items-center justify-center shrink-0">
                  <Trophy className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#3f6212] dark:text-[#C6F432]">
                    Session Saved · +{completionSummaryModal.earnedXp} XP
                  </div>
                  <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                    Workout Complete
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCompletionSummaryModal(null)}
                aria-label="Close workout summary"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
              {completionSummaryModal.log.title}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17]">
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Duration</div>
                <div className="font-mono-tabular text-xl font-extrabold text-[#0B0F17] dark:text-[#F4F7FA]">
                  {completionSummaryModal.log.durationMinutes} min
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17]">
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Total Sets</div>
                <div className="font-mono-tabular text-xl font-extrabold text-[#0B0F17] dark:text-[#F4F7FA]">
                  {completionSummaryModal.log.totalSets}{' '}
                  {completionSummaryModal.log.totalSets === 1 ? 'set' : 'sets'}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17]">
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Recorded Volume</div>
                <div className="font-mono-tabular text-xl font-extrabold text-[#0e7490] dark:text-[#22D3EE]">
                  {computeWorkoutLogVolumeKg(completionSummaryModal.log) > 0
                    ? `${computeWorkoutLogVolumeKg(completionSummaryModal.log).toLocaleString()} kg`
                    : 'Bodyweight'}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17]">
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Est. Burn</div>
                <div className="font-mono-tabular text-xl font-extrabold text-[#b45309] dark:text-[#FF9F43] flex items-center gap-1">
                  <Flame className="w-4 h-4" />
                  <span>~{completionSummaryModal.log.estimatedCalories} kcal</span>
                </div>
              </div>
            </div>

            {completionSummaryModal.newPrs.length > 0 && (
              <div className="p-3 rounded-2xl bg-[#C6F432]/15 border border-[#C6F432]/40 space-y-1.5">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#3f6212] dark:text-[#C6F432]">
                  New Personal Records Hit
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {completionSummaryModal.newPrs.map((prName) => (
                    <span
                      key={prName}
                      className="px-2.5 py-1 rounded-lg bg-[#C6F432] text-[#0B0F17] text-[11px] font-extrabold"
                    >
                      {prName}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleShareWorkoutSummary()}
                className="min-h-[44px] rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-extrabold text-[#0B0F17] dark:text-[#F4F7FA] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>Share Summary</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompletionSummaryModal(null);
                  setActiveSection('progress');
                }}
                className="min-h-[44px] rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-extrabold text-[#0e7490] dark:text-[#22D3EE] cursor-pointer"
              >
                View Progress
              </button>
            </div>

            <button
              type="button"
              onClick={() => setCompletionSummaryModal(null)}
              className="w-full min-h-[48px] rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* 9-CATEGORY EQUIPMENT BOTTOM SHEET (GYM MODE) */}
      {gearModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setGearModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/15 p-5 pb-safe space-y-4 max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#E11D48]">
                  Gym Equipment (9 Categories)
                </div>
                <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                  Select Available Gear
                </h2>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
                  {rawGearList.length === 0
                    ? 'Showing all gym equipment. Tap items to filter to exact gear matches.'
                    : `${rawGearList.length} selected — strength exercises match your selected gear.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGearModalOpen(false)}
                aria-label="Close equipment picker"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              {EQUIPMENT_GROUPS.map((group) => (
                <div key={group.label} className="space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] flex items-center justify-between">
                    <span>{group.label}</span>
                    {group.isCardio && (
                      <span className="text-[10px] font-semibold text-[#0e7490] dark:text-[#22D3EE]">Conditioning</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {group.items.map((eq) => {
                      const active = rawGearList.includes(eq);
                      return (
                        <button
                          key={eq}
                          type="button"
                          onClick={() => handleToggleGearItem(eq)}
                          className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-1.5 text-left cursor-pointer transition-colors ${
                            active
                              ? group.isCardio
                                ? 'bg-[#22D3EE] text-[#0B0F17]'
                                : 'bg-[#E11D48] text-white'
                              : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#0B0F17] dark:text-[#F4F7FA]'
                          }`}
                        >
                          <span className="leading-tight">{eq}</span>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => setScannedEquipment([])}
                className="min-h-[44px] rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold text-[#0B0F17] dark:text-[#F4F7FA] cursor-pointer"
              >
                Clear All
              </button>
              <button
                type="button"
                onClick={() => setGearModalOpen(false)}
                className="min-h-[44px] rounded-xl bg-[#E11D48] text-white text-xs font-extrabold cursor-pointer"
              >
                Done ({filteredExercises.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
