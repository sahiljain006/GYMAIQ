import React, { useEffect, useMemo, useRef, useState } from 'react';
import { lookupExerciseById, useGym } from '../../context/GymContext';
import { EXERCISES } from '../../data/exercises';
import { DifficultyLevel, MuscleRegion } from '../../types/gym';
import { ExerciseStage3D } from '../three/ExerciseStage3D';
import { ExercisePanelCard } from '../ExercisePanelCard';
import { EquipmentScannerPanel } from '../EquipmentScannerPanel';
import {
  ELEVEN_MUSCLE_REGIONS,
  estimateSetDurationSeconds,
  formatExercisePrescription,
  generateQuickDurationWorkout,
  matchesEquipmentRequirements,
  matchesMuscleRegion,
} from '../../utils/fitnessMath';
import {
  COMPLETION_GREETING,
  playTimerBeep,
  speakCue,
  triggerHaptic,
} from '../../utils/voiceFeedback';
import {
  ArrowLeft,
  Award,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  Home,
  Loader2,
  Pause,
  Play,
  Search,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';

const EQUIPMENT_GROUPS: Array<{ label: string; items: string[] }> = [
  {
    label: 'Free weights',
    items: ['Barbell', 'Dumbbells', 'Kettlebells'],
  },
  {
    label: 'Machines and cables',
    items: ['Cable machine', 'Smith machine', 'Lat pulldown machine', 'Leg press'],
  },
  {
    label: 'Accessories',
    items: ['Bench', 'Pull-up bar', 'Resistance bands', 'Hand gripper'],
  },
];

export const TrainView: React.FC = () => {
  const {
    theme,
    profile,
    scannedEquipment,
    setScannedEquipment,
    trainSubMode,
    setTrainSubMode,
    trainLocation,
    setTrainLocation,
    selectedMuscleRegion,
    setSelectedMuscleRegion,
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
    completeActiveWorkout,
    voiceCoachEnabled,
    setVoiceCoachEnabled,
    coachGender,
    openCoachWithPrompt,
    setActiveSection,
    showToast,
  } = useGym();

  const [searchQuery, setSearchQuery] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | DifficultyLevel>('All');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [gearModalOpen, setGearModalOpen] = useState(false);

  // Quick Train builder state (10 | 20 | 30 | 40 min)
  const [quickMinutes, setQuickMinutes] = useState<10 | 20 | 30 | 40>(20);
  const [quickFocus, setQuickFocus] = useState<MuscleRegion | 'Full Body'>('Full Body');

  // Live Workout clocks derived from persistent ActiveWorkoutSession timestamps
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [restRemaining, setRestRemaining] = useState<number>(0);
  const restArmedRef = useRef<boolean>(false);
  const [savingWorkout, setSavingWorkout] = useState<boolean>(false);
  const prevInspectedRef = useRef(inspectedExercise);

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

  // Persistent rest countdown synchronized with restEndAtMs
  useEffect(() => {
    if (!activeWorkout || !activeWorkout.restEndAtMs) {
      setRestRemaining(0);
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
        setRestTimer(null);
        playTimerBeep(920, 220);
        triggerHaptic([60, 40, 60]);
        speakCue('Rest finished. Ready for your next exercise.', voiceCoachEnabled, coachGender);
      }
    };
    updateCountdown();
    const id = window.setInterval(updateCountdown, 300);
    return () => window.clearInterval(id);
  }, [activeWorkout?.id, activeWorkout?.restEndAtMs, voiceCoachEnabled, coachGender, setRestTimer]);

  const restActive = Boolean(activeWorkout?.restEndAtMs && restRemaining > 0);
  const restTotal = activeWorkout?.restTotalSec || 45;

  const activeGearList = useMemo(
    () => (Array.isArray(scannedEquipment) ? scannedEquipment.filter((g) => g && g !== 'All equipment') : []),
    [scannedEquipment]
  );

  const myEquipmentSummary =
    activeGearList.length === 0 ? 'All gym gear' : activeGearList.join(', ');

  const activeFilterCount =
    (searchQuery.trim() ? 1 : 0) + (difficultyFilter !== 'All' ? 1 : 0);

  const filteredExercises = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return EXERCISES.filter((ex) => {
      if (!matchesEquipmentRequirements(ex, activeGearList, trainLocation)) return false;
      if (selectedMuscleRegion !== 'All' && !matchesMuscleRegion(ex, selectedMuscleRegion)) return false;
      if (difficultyFilter !== 'All' && ex.difficulty !== difficultyFilter) return false;
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.bodyPart.toLowerCase().includes(q) ||
        ex.equipment.some((eq) => eq.toLowerCase().includes(q))
      );
    });
  }, [trainLocation, activeGearList, selectedMuscleRegion, difficultyFilter, searchQuery]);

  const quickWorkoutPreview = useMemo(
    () =>
      generateQuickDurationWorkout({
        minutes: quickMinutes,
        location: trainLocation,
        equipment: activeGearList,
        goal: profile.primaryGoal,
        experience: profile.experienceLevel,
        targetFocus: quickFocus,
      }),
    [quickMinutes, quickFocus, trainLocation, activeGearList, profile.primaryGoal, profile.experienceLevel]
  );

  const liveExercises = Array.isArray(activeWorkout?.exercises) ? activeWorkout.exercises : [];
  const currentIndex = activeWorkout
    ? Math.max(0, Math.min(activeWorkout.currentIndex, Math.max(0, liveExercises.length - 1)))
    : 0;
  const currentLiveItem = liveExercises[currentIndex] || null;
  const currentCatalogExercise = currentLiveItem ? lookupExerciseById(currentLiveItem.exerciseId) : undefined;
  const hasNextExercise = Boolean(activeWorkout && currentIndex < liveExercises.length - 1);

  const handleToggleGearItem = (eq: string) => {
    const exists = activeGearList.includes(eq);
    const next = exists ? activeGearList.filter((item) => item !== eq) : [...activeGearList, eq];
    setScannedEquipment(next);
  };

  const handleStartRest = (customSeconds?: number) => {
    if (!currentLiveItem) return;
    if (restActive && customSeconds === undefined) {
      setRestTimer(null);
      return;
    }
    const rSec = customSeconds ?? (currentLiveItem.restSeconds || 45);
    setRestTimer(rSec);
    playTimerBeep(660, 100);
    triggerHaptic(30);
    speakCue(`Rest ${rSec} seconds.`, voiceCoachEnabled, coachGender);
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
    if (nextCompleted > prevCompleted && nextCompleted < (currentLiveItem.sets || 3)) {
      handleStartRest(currentLiveItem.restSeconds || 45);
    } else {
      triggerHaptic(25);
    }
  };

  const handleFinishSession = async () => {
    if (!activeWorkout || savingWorkout) return;
    setSavingWorkout(true);
    try {
      const result = await completeActiveWorkout({
        durationMinutes: Math.max(1, Math.min(120, Math.round(elapsedSec / 60) || 1)),
      });
      setRestTimer(null);
      setRestRemaining(0);
      if (result) {
        playTimerBeep(980, 220);
        triggerHaptic([60, 50, 90]);
        speakCue(COMPLETION_GREETING, voiceCoachEnabled, coachGender);
        showToast(COMPLETION_GREETING);
      }
      setTrainSubMode('exercises', { pushHistory: false });
    } finally {
      setSavingWorkout(false);
    }
  };

  const handleNextOrFinish = () => {
    if (!currentLiveItem) return;
    if (hasNextExercise) {
      setRestTimer(null);
      setRestRemaining(0);
      updateActiveWorkout((prev) => ({
        ...prev,
        currentIndex: Math.min(prev.exercises.length - 1, currentIndex + 1),
      }));
      return;
    }
    void handleFinishSession();
  };

  const ringR = 24;
  const ringCirc = 2 * Math.PI * ringR;
  const restRatio = restTotal > 0 ? Math.max(0, Math.min(1, restRemaining / restTotal)) : 0;
  const ringOffset = ringCirc * (1 - restRatio);

  const formCue =
    currentCatalogExercise?.visualCues?.[0] ||
    currentCatalogExercise?.correctMovement ||
    'Keep shoulders packed, core braced, and move smoothly through every rep.';

  const prescriptionLabel = currentCatalogExercise
    ? formatExercisePrescription(currentCatalogExercise)
    : currentLiveItem
      ? formatExercisePrescription({
          reps: currentLiveItem.reps,
          sets: currentLiveItem.sets,
          isHoldExercise: false,
        })
      : '';

  const estWorkSecPerSet = currentCatalogExercise
    ? estimateSetDurationSeconds(currentCatalogExercise)
    : currentLiveItem
      ? estimateSetDurationSeconds({ reps: currentLiveItem.reps, isHoldExercise: false })
      : 36;

  // Build helpful zero-match guidance telling user which filter to relax
  const activeFilterReasons: string[] = [];
  if (selectedMuscleRegion !== 'All') activeFilterReasons.push(`Muscle: ${selectedMuscleRegion}`);
  if (difficultyFilter !== 'All') activeFilterReasons.push(`Level: ${difficultyFilter}`);
  if (trainLocation === 'Gym' && activeGearList.length > 0) {
    activeFilterReasons.push(`Equipment: ${activeGearList.join(', ')}`);
  }
  if (searchQuery.trim()) activeFilterReasons.push(`Search: "${searchQuery.trim()}"`);

  return (
    <div className="space-y-4">
      {/* SUB-MODE SWITCHER HEADER (Hidden title clutter when inside dedicated Live runner) */}
      {trainSubMode !== 'live' && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#C91F46]">
                Train · {trainLocation} Mode
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight leading-none mt-0.5 text-[#142131] dark:text-[#F5F7FA]">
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
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#C4F451] text-[#142131] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Resume Live</span>
                </button>
              )}
            </div>
          </div>

          {/* 3 Clean Wrapped Sub-Mode Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTrainSubMode('exercises')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                trainSubMode === 'exercises'
                  ? 'bg-[#C91F46] text-white border-[#C91F46]'
                  : 'bg-[#FFFFFF] dark:bg-[#1B2736] border-black/[0.08] dark:border-white/[0.08] text-[#4B5B70] dark:text-[#B5C1D0]'
              }`}
            >
              <Dumbbell className="w-3.5 h-3.5" />
              <span>Exercises</span>
            </button>

            <button
              type="button"
              onClick={() => setTrainSubMode('quick')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                trainSubMode === 'quick'
                  ? 'bg-[#C91F46] text-white border-[#C91F46]'
                  : 'bg-[#FFFFFF] dark:bg-[#1B2736] border-black/[0.08] dark:border-white/[0.08] text-[#4B5B70] dark:text-[#B5C1D0]'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Quick Train</span>
            </button>

            <button
              type="button"
              onClick={() => setTrainSubMode('scanner')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                trainSubMode === 'scanner'
                  ? 'bg-[#C91F46] text-white border-[#C91F46]'
                  : 'bg-[#FFFFFF] dark:bg-[#1B2736] border-black/[0.08] dark:border-white/[0.08] text-[#4B5B70] dark:text-[#B5C1D0]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Scan Gear</span>
            </button>
          </div>
        </section>
      )}

      {/* ==================== 1. EXERCISES LIBRARY ==================== */}
      {trainSubMode === 'exercises' && (
        <div className="space-y-3">
          {/* Step 1 (Mobile Vertical Order): Full-Width Home / Gym Switch */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setTrainLocation('Home')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                trainLocation === 'Home'
                  ? 'bg-[#C91F46] text-white'
                  : 'text-[#4B5B70] dark:text-[#B5C1D0]'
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
                  ? 'bg-[#C91F46] text-white'
                  : 'text-[#4B5B70] dark:text-[#B5C1D0]'
              }`}
            >
              <Dumbbell className="w-4 h-4" />
              <span>Gym</span>
            </button>
          </div>

          {/* Step 2: Compact Muscle Selector + Collapsed Filters Toggle */}
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <label htmlFor="train-muscle-filter" className="sr-only">
                Filter by muscle group
              </label>
              <select
                id="train-muscle-filter"
                value={selectedMuscleRegion}
                onChange={(e) => setSelectedMuscleRegion(e.target.value as MuscleRegion | 'All')}
                className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/[0.08] text-xs font-extrabold text-[#142131] dark:text-[#F5F7FA]"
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
                  ? 'bg-[#C91F46] border-[#C91F46] text-white'
                  : 'bg-[#FFFFFF] dark:bg-[#1B2736] border-black/[0.08] dark:border-white/[0.08] text-[#142131] dark:text-[#F5F7FA]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
          </div>

          {/* Collapsible Search & Level Panel (Collapsed by default on mobile; always open on md+ desktop or when expanded) */}
          <div
            className={`${
              filtersOpen ? 'block' : 'hidden md:block'
            } p-3.5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/[0.08] space-y-2.5`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex-1 min-w-[200px] min-h-[44px] flex items-center gap-2 px-3.5 rounded-xl bg-[#F1F4F8] dark:bg-[#101722]">
                <Search className="w-4 h-4 text-[#C91F46] shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`Search ${trainLocation.toLowerCase()} exercises...`}
                  className="w-full bg-transparent text-sm outline-none text-[#142131] dark:text-[#F5F7FA]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="p-1 text-[#4B5B70] dark:text-[#B5C1D0] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['All', 'Beginner', 'Intermediate', 'Advanced'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setDifficultyFilter(lvl)}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
                      difficultyFilter === lvl
                        ? 'bg-[#C91F46] text-white'
                        : 'bg-[#F1F4F8] dark:bg-[#101722] text-[#4B5B70] dark:text-[#B5C1D0]'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Step 3: Equipment Summary + Edit Row (Shown in Gym Mode ONLY) */}
          {trainLocation === 'Gym' && (
            <div className="p-3 rounded-2xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="min-w-0 text-xs">
                <span className="font-extrabold text-[#C91F46]">Equipment</span>
                <span className="text-[#4B5B70] dark:text-[#B5C1D0]"> · {myEquipmentSummary}</span>
              </div>
              <button
                type="button"
                onClick={() => setGearModalOpen(true)}
                className="min-h-[44px] px-4 rounded-xl bg-[#F1F4F8] dark:bg-[#101722] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-extrabold text-[#142131] dark:text-[#F5F7FA] shrink-0 cursor-pointer"
              >
                Edit
              </button>
            </div>
          )}

          {/* Exercise Count + Vertical Exercise List (Exercise #1 Visible Above the Fold on 360px/390px) */}
          <div className="flex items-center justify-between px-1 text-xs text-[#4B5B70] dark:text-[#B5C1D0]">
            <span>
              Showing <strong className="text-[#142131] dark:text-[#F5F7FA]">{filteredExercises.length}</strong>{' '}
              {trainLocation.toLowerCase()} exercises
            </span>
            {selectedMuscleRegion !== 'All' && (
              <button
                type="button"
                onClick={() => setSelectedMuscleRegion('All')}
                className="text-xs font-bold text-[#C91F46] hover:underline cursor-pointer"
              >
                Show all muscles
              </button>
            )}
          </div>

          {filteredExercises.length === 0 ? (
            <div className="p-5 rounded-3xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/10 space-y-3">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-extrabold uppercase text-[#142131] dark:text-[#F5F7FA]">
                  No Exercises Match
                </h2>
                <p className="text-xs text-[#4B5B70] dark:text-[#B5C1D0] leading-relaxed">
                  {activeFilterReasons.length > 0
                    ? `Active filters (${activeFilterReasons.join(' · ')}) returned 0 movements. Clear one of those filters or select additional equipment to see matches.`
                    : 'No exercises matched this combination. Tap Reset Filters to view all exercises.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {trainLocation === 'Gym' && activeGearList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setGearModalOpen(true)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F1F4F8] dark:bg-[#101722] text-xs font-bold cursor-pointer"
                  >
                    Edit Equipment
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMuscleRegion('All');
                    setDifficultyFilter('All');
                    setSearchQuery('');
                    if (trainLocation === 'Gym') setScannedEquipment([]);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#C91F46] text-white text-xs font-extrabold cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
              {filteredExercises.map((ex) => (
                <ExercisePanelCard
                  key={`lib-${trainLocation}-${ex.id}`}
                  exercise={ex}
                  variant="row"
                  bodyweightOnly={trainLocation === 'Home'}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== 2. QUICK TRAIN (10 | 20 | 30 | 40 MIN) ==================== */}
      {trainSubMode === 'quick' && (
        <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#C91F46]">
                Quick Session Builder
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase mt-0.5 text-[#142131] dark:text-[#F5F7FA]">
                {quickWorkoutPreview.title}
              </h2>
              <p className="text-xs text-[#4B5B70] dark:text-[#B5C1D0]">
                ~{quickWorkoutPreview.estimatedMinutes} min · {quickWorkoutPreview.exercises.length} exercises · {trainLocation}
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                startQuickWorkout(
                  quickWorkoutPreview.exercises,
                  quickWorkoutPreview.title,
                  trainLocation,
                  quickFocus
                )
              }
              className="w-full sm:w-auto min-h-[48px] px-5 py-2.5 rounded-2xl bg-[#C91F46] hover:bg-[#a9193a] text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start Workout</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F1F4F8] dark:bg-[#101722]">
            {(['Home', 'Gym'] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => setTrainLocation(loc)}
                className={`min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                  trainLocation === loc ? 'bg-[#C91F46] text-white' : 'text-[#4B5B70] dark:text-[#B5C1D0]'
                }`}
              >
                {loc === 'Home' ? <Home className="w-3.5 h-3.5" /> : <Dumbbell className="w-3.5 h-3.5" />}
                <span>{loc}</span>
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase text-[#4B5B70] dark:text-[#B5C1D0]">Duration</div>
            <div className="grid grid-cols-4 gap-2">
              {([10, 20, 30, 40] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setQuickMinutes(m)}
                  className={`min-h-[44px] rounded-2xl font-mono-tabular text-sm font-extrabold cursor-pointer ${
                    quickMinutes === m
                      ? 'bg-[#C91F46] text-white'
                      : 'bg-[#F1F4F8] dark:bg-[#101722] text-[#4B5B70] dark:text-[#B5C1D0]'
                  }`}
                >
                  {m} min
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase text-[#4B5B70] dark:text-[#B5C1D0]">Target Focus</div>
            <div className="flex flex-wrap gap-1.5">
              {(['Full Body', ...ELEVEN_MUSCLE_REGIONS] as const).map((focus) => (
                <button
                  key={focus}
                  type="button"
                  onClick={() => setQuickFocus(focus)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                    quickFocus === focus
                      ? 'bg-[#C91F46] text-white'
                      : 'bg-[#F1F4F8] dark:bg-[#101722] text-[#4B5B70] dark:text-[#B5C1D0]'
                  }`}
                >
                  {focus}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
            {(Array.isArray(quickWorkoutPreview.exercises) ? quickWorkoutPreview.exercises : []).map((item) => {
              const ex = lookupExerciseById(item.exerciseId);
              if (!ex) return null;
              return (
                <ExercisePanelCard
                  key={`quick-${ex.id}`}
                  exercise={ex}
                  variant="row"
                  bodyweightOnly={trainLocation === 'Home'}
                />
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
              {/* Compact Session Top Bar (Never Overlaps Athlete Stage) */}
              <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/[0.08] p-3 sm:p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => goBack()}
                      aria-label="Leave live workout"
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F1F4F8] dark:bg-[#101722] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#C91F46]">
                        Exercise {currentIndex + 1} of {liveExercises.length} · {activeWorkout.location}
                      </div>
                      <h1 className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-tight text-[#142131] dark:text-[#F5F7FA] truncate">
                        {activeWorkout.title}
                      </h1>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 font-mono-tabular text-xs font-bold shrink-0">
                    <button
                      type="button"
                      onClick={() => setVoiceCoachEnabled(!voiceCoachEnabled)}
                      aria-label={voiceCoachEnabled ? 'Mute voice cues' : 'Enable voice cues'}
                      className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl flex items-center justify-center gap-1 cursor-pointer border ${
                        voiceCoachEnabled
                          ? 'bg-[#C91F46] border-[#C91F46] text-white'
                          : 'border-black/10 dark:border-white/15 text-[#4B5B70] dark:text-[#B5C1D0]'
                      }`}
                    >
                      {voiceCoachEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                      <span className="hidden sm:inline">{voiceCoachEnabled ? 'Voice On' : 'Muted'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleWorkoutPause}
                      className="min-h-[44px] px-3 rounded-xl bg-[#F1F4F8] dark:bg-[#101722] text-[#142131] dark:text-[#F5F7FA] flex items-center gap-1.5 cursor-pointer"
                    >
                      {activeWorkout.isPaused ? (
                        <Play className="w-3.5 h-3.5 fill-current text-[#C91F46]" />
                      ) : (
                        <Pause className="w-3.5 h-3.5 text-[#C91F46]" />
                      )}
                      <span>
                        {String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:
                        {String(elapsedSec % 60).padStart(2, '0')}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Compact Step Pills (Wrapped on desktop, compact scrollable on tight screens) */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {liveExercises.map((item, idx) => {
                    const isCurrent = idx === currentIndex;
                    const done = (item.completedSets || 0) >= (item.sets || 3) || idx < currentIndex;
                    return (
                      <button
                        key={`${item.exerciseId}-${idx}`}
                        type="button"
                        onClick={() => updateActiveWorkout((prev) => ({ ...prev, currentIndex: idx }))}
                        className={`min-h-[38px] px-2.5 py-1 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer ${
                          isCurrent
                            ? 'bg-[#C91F46] text-white'
                            : done
                              ? 'bg-[#C4F451] text-[#142131]'
                              : 'bg-[#F1F4F8] dark:bg-[#101722] text-[#4B5B70] dark:text-[#B5C1D0]'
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
                      theme={theme}
                      bodyweightOnly={activeWorkout.location === 'Home'}
                      heightClass="h-[270px] sm:h-[360px]"
                    />
                  ) : (
                    <div className="h-[270px] sm:h-[360px] rounded-2xl bg-[#101722] text-[#F5F7FA] flex flex-col items-center justify-center p-6 text-center border border-white/10">
                      <Dumbbell className="w-10 h-10 text-[#C91F46] mb-2" />
                      <div className="font-display text-2xl font-bold uppercase">{currentLiveItem.name}</div>
                    </div>
                  )}

                  {/* Single Concise Form Cue Placed Below Stage */}
                  <div className="p-3.5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/[0.08] text-xs space-y-1">
                    <span className="font-extrabold uppercase tracking-wider text-[#C91F46] block">
                      Form Cue
                    </span>
                    <p className="text-[#142131] dark:text-[#F5F7FA] font-medium leading-relaxed">
                      {formCue}
                    </p>
                  </div>
                </div>

                {/* Right Column (Desktop) / Below Stage (Mobile): Prescription, Set Tracking, Rest Timer, Primary Action */}
                <div className="lg:col-span-5 rounded-3xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-[#C91F46]">
                      {currentLiveItem.targetMuscle.replace(/_/g, ' ')}
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight mt-0.5 text-[#142131] dark:text-[#F5F7FA]">
                      {currentLiveItem.name}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-[#142131] dark:text-[#F5F7FA] font-mono-tabular">
                      <span>{prescriptionLabel}</span>
                      <span className="text-[#4B5B70] dark:text-[#B5C1D0]">·</span>
                      <span className="text-[#4B5B70] dark:text-[#B5C1D0]">
                        Rest {currentLiveItem.restSeconds || 45} sec
                      </span>
                      <span className="text-[#4B5B70] dark:text-[#B5C1D0]">·</span>
                      <span className="text-[#4B5B70] dark:text-[#B5C1D0]">~{estWorkSecPerSet}s/set</span>
                    </div>
                  </div>

                  {/* Tap-to-Complete Sets (Completed sets highlighted in Volt Lime #C4F451) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase text-[#4B5B70] dark:text-[#B5C1D0]">
                      <span>Track Sets</span>
                      <span className="font-mono-tabular text-[#142131] dark:text-[#F5F7FA]">
                        {currentLiveItem.completedSets || 0}/{currentLiveItem.sets || 3} done
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {Array.from({ length: Math.max(1, Math.min(6, currentLiveItem.sets || 3)) }).map(
                        (_, i) => {
                          const setNum = i + 1;
                          const isCompleted = (currentLiveItem.completedSets || 0) >= setNum;
                          return (
                            <button
                              key={`set-btn-${setNum}`}
                              type="button"
                              onClick={() => handleToggleCompletedSet(setNum)}
                              className={`min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                                isCompleted
                                  ? 'bg-[#C4F451] text-[#142131]'
                                  : 'bg-[#F1F4F8] dark:bg-[#101722] text-[#4B5B70] dark:text-[#B5C1D0] border border-black/[0.06] dark:border-white/10'
                              }`}
                            >
                              {isCompleted && <Check className="w-3.5 h-3.5" />}
                              <span>Set {setNum}</span>
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>

                  {/* Running Rest Timer (#C4F451 when running) */}
                  <div className="rounded-2xl bg-[#F1F4F8] dark:bg-[#101722] border border-black/[0.06] dark:border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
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
                            stroke={restActive ? '#C4F451' : '#C91F46'}
                            strokeWidth="4"
                            fill="none"
                            strokeLinecap="round"
                            strokeDasharray={ringCirc}
                            strokeDashoffset={ringOffset}
                          />
                        </svg>
                        <Clock className={`w-4 h-4 absolute ${restActive ? 'text-[#C4F451]' : 'text-[#C91F46]'}`} />
                      </div>
                      <div>
                        <div className="text-[11px] font-bold uppercase text-[#4B5B70] dark:text-[#B5C1D0]">
                          {restActive ? 'Resting' : 'Rest Timer'}
                        </div>
                        <div
                          className={`font-mono-tabular text-2xl font-extrabold leading-none ${
                            restActive ? 'text-[#C4F451]' : 'text-[#142131] dark:text-[#F5F7FA]'
                          }`}
                        >
                          {String(Math.floor(restRemaining / 60)).padStart(2, '0')}:
                          {String(restRemaining % 60).padStart(2, '0')}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStartRest()}
                        className="min-h-[44px] px-3 py-2 rounded-xl bg-[#C91F46] hover:bg-[#a9193a] text-white text-xs font-extrabold cursor-pointer"
                      >
                        {restActive ? 'Pause' : 'Start Rest'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRestTimer((restRemaining || 0) + 15)}
                        className="min-h-[44px] px-2.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#1B2736] text-xs font-bold cursor-pointer"
                      >
                        +15s
                      </button>
                      {restActive && (
                        <button
                          type="button"
                          onClick={() => {
                            setRestTimer(null);
                            setRestRemaining(0);
                          }}
                          aria-label="Skip rest timer"
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFFFF] dark:bg-[#1B2736] text-xs font-bold flex items-center justify-center cursor-pointer"
                        >
                          <SkipForward className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Single Primary Action: Next Exercise or Finish Workout */}
                  <button
                    type="button"
                    onClick={handleNextOrFinish}
                    disabled={savingWorkout}
                    className="w-full min-h-[54px] py-3 px-5 rounded-2xl bg-[#C91F46] hover:bg-[#a9193a] text-white font-extrabold text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {savingWorkout ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : hasNextExercise ? (
                      <ChevronRight className="w-5 h-5" />
                    ) : (
                      <Award className="w-5 h-5" />
                    )}
                    <span>{hasNextExercise ? 'Next Exercise' : 'Finish Workout'}</span>
                  </button>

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
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F1F4F8] dark:bg-[#101722] disabled:opacity-40 text-xs font-bold flex items-center gap-1 cursor-pointer"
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
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F1F4F8] dark:bg-[#101722] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#C91F46]" />
                      <span>Ask Coach</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        discardActiveWorkout();
                        setTrainSubMode('exercises', { pushHistory: false });
                      }}
                      aria-label="Discard workout"
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F1F4F8] dark:bg-[#101722] hover:text-[#C91F46] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/[0.08] p-6 text-center space-y-3">
              <h2 className="font-display text-2xl font-extrabold uppercase">No Workout Running</h2>
              <p className="text-xs text-[#4B5B70] dark:text-[#B5C1D0]">
                Pick a muscle in Arena, build a Quick Train session, or tap an exercise to start.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setTrainSubMode('quick')}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#C91F46] text-white text-xs font-extrabold cursor-pointer"
                >
                  Open Quick Train
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSection('today')}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#F1F4F8] dark:bg-[#101722] text-xs font-bold cursor-pointer"
                >
                  Back to Arena
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2-COLUMN GROUPED EQUIPMENT BOTTOM SHEET (GYM MODE) */}
      {gearModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setGearModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/10 dark:border-white/15 p-5 pb-safe space-y-4 max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#C91F46]">
                  Gym Equipment
                </div>
                <h2 className="font-display text-2xl font-extrabold uppercase text-[#142131] dark:text-[#F5F7FA]">
                  Select Available Gear
                </h2>
                <p className="text-xs text-[#4B5B70] dark:text-[#B5C1D0] mt-0.5">
                  {activeGearList.length === 0
                    ? 'Showing all gym equipment. Tap items to filter to exact gear matches.'
                    : `${activeGearList.length} selected — showing exercises using only your selected equipment.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGearModalOpen(false)}
                aria-label="Close equipment picker"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F1F4F8] dark:bg-[#101722] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              {EQUIPMENT_GROUPS.map((group) => (
                <div key={group.label} className="space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#4B5B70] dark:text-[#B5C1D0]">
                    {group.label}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {group.items.map((eq) => {
                      const active = activeGearList.includes(eq);
                      return (
                        <button
                          key={eq}
                          type="button"
                          onClick={() => handleToggleGearItem(eq)}
                          className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-1.5 text-left cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#C91F46] text-white'
                              : 'bg-[#F1F4F8] dark:bg-[#101722] text-[#142131] dark:text-[#F5F7FA]'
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
                className="min-h-[44px] rounded-xl bg-[#F1F4F8] dark:bg-[#101722] text-xs font-bold text-[#142131] dark:text-[#F5F7FA] cursor-pointer"
              >
                Clear All
              </button>
              <button
                type="button"
                onClick={() => setGearModalOpen(false)}
                className="min-h-[44px] rounded-xl bg-[#C91F46] text-white text-xs font-extrabold cursor-pointer"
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
