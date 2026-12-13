import React, { useMemo, useRef, useState, useEffect } from 'react';
import { lookupExerciseById, useGym } from '../../context/GymContext';
import { EXERCISES } from '../../data/exercises';
import { AnatomyViewer3D } from '../three/AnatomyViewer3D';
import { ExercisePanelCard } from '../ExercisePanelCard';
import { Exercise, MuscleId, MuscleRegion, WorkoutLog } from '../../types/gym';
import {
  calculateNutritionTargets,
  computeCoachArenaInsight,
  computeDailyChallenge,
  computeMuscleRecovery,
  computePersonalRecordsList,
  computeStreakDays,
  computeWeeklyMomentum,
  computeWorkoutLogVolumeKg,
  detectMissedWorkoutDay,
  generateQuickDurationWorkout,
  generateSmartDailyWorkout,
  getDailyFuelSuggestion,
  getLocalTimeGreeting,
  getTodayDateStr,
  matchesEquipmentRequirements,
  matchesMuscleRegion,
} from '../../utils/fitnessMath';
import { COMPLETION_GREETING } from '../../utils/voiceFeedback';
import {
  Activity,
  Award,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Droplets,
  Flame,
  Play,
  Plus,
  RotateCw,
  Sparkles,
  Target,
  Trophy,
  Utensils,
  X,
  Zap,
} from 'lucide-react';

const ARENA_MUSCLE_REGIONS: Array<{ region: MuscleRegion; muscleId: MuscleId }> = [
  { region: 'Chest', muscleId: 'chest' },
  { region: 'Back', muscleId: 'lats' },
  { region: 'Shoulders', muscleId: 'side_deltoids' },
  { region: 'Biceps', muscleId: 'biceps' },
  { region: 'Triceps', muscleId: 'triceps' },
  { region: 'Forearms & Grip', muscleId: 'forearms' },
  { region: 'Abs & Core', muscleId: 'abs' },
  { region: 'Glutes', muscleId: 'glutes' },
  { region: 'Quads', muscleId: 'quadriceps' },
  { region: 'Hamstrings', muscleId: 'hamstrings' },
  { region: 'Calves', muscleId: 'calves' },
];

function muscleIdToRegion(muscleId: MuscleId): MuscleRegion {
  if (muscleId === 'chest' || muscleId === 'upper_chest' || muscleId === 'lower_chest') return 'Chest';
  if (muscleId === 'lats' || muscleId === 'upper_back' || muscleId === 'traps' || muscleId === 'lower_back') return 'Back';
  if (muscleId === 'shoulders' || muscleId === 'front_deltoids' || muscleId === 'side_deltoids' || muscleId === 'rear_deltoids') return 'Shoulders';
  if (muscleId === 'biceps') return 'Biceps';
  if (muscleId === 'triceps') return 'Triceps';
  if (muscleId === 'forearms') return 'Forearms & Grip';
  if (muscleId === 'abs' || muscleId === 'obliques') return 'Abs & Core';
  if (muscleId === 'glutes') return 'Glutes';
  if (muscleId === 'quadriceps') return 'Quads';
  if (muscleId === 'hamstrings') return 'Hamstrings';
  if (muscleId === 'calves') return 'Calves';
  return 'Chest';
}

export const TodayView: React.FC = () => {
  const {
    theme,
    profile,
    activeWorkout,
    workoutHistory,
    nutritionLogs,
    activeWorkoutPlan,
    arenaSelectedMuscle,
    setArenaSelectedMuscle,
    trainLocation,
    scannedEquipment,
    startQuickWorkout,
    setActiveSection,
    setTrainSubMode,
    jumpToMuscleExercises,
    rescheduleMissedSession,
    logNutritionEntry,
    updateSoreness,
    registerBackDismissHandler,
    showToast,
  } = useGym();

  const [hasDragged3D, setHasDragged3D] = useState(false);
  const [musclePickerOpen, setMusclePickerOpen] = useState(false);
  const [quickMinutes, setQuickMinutes] = useState<10 | 20 | 30 | 40>(20);
  const [quickFocus, setQuickFocus] = useState<MuscleRegion | 'Full Body'>('Full Body');
  const [selectedDayReview, setSelectedDayReview] = useState<{
    dayLabel: string;
    dateStr: string;
    logs: WorkoutLog[];
  } | null>(null);
  const [showAllPrDetails, setShowAllPrDetails] = useState(false);
  const musclePanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selectedDayReview) return;
    return registerBackDismissHandler('arena-day-review', () => {
      setSelectedDayReview(null);
      return true;
    });
  }, [selectedDayReview, registerBackDismissHandler]);

  const safeWorkouts = Array.isArray(workoutHistory) ? workoutHistory : [];
  const safeNutritionLogs = Array.isArray(nutritionLogs) ? nutritionLogs : [];
  const todayStr = getTodayDateStr();

  const localGreeting = useMemo(
    () => getLocalTimeGreeting(profile.displayName),
    [profile.displayName]
  );

  const selectedRegion: MuscleRegion | null = useMemo(
    () => (arenaSelectedMuscle ? muscleIdToRegion(arenaSelectedMuscle) : null),
    [arenaSelectedMuscle]
  );

  const muscleExercises = useMemo(() => {
    if (!selectedRegion) return [];
    const regionPool = EXERCISES.filter(
      (ex) => ex.animationKey !== 'idle' && matchesMuscleRegion(ex, selectedRegion)
    );
    const gearList = Array.isArray(scannedEquipment) ? scannedEquipment : [];
    const gearFiltered = regionPool.filter((ex) =>
      matchesEquipmentRequirements(ex, gearList, trainLocation)
    );
    return gearFiltered.length > 0 ? gearFiltered : regionPool;
  }, [selectedRegion, trainLocation, scannedEquipment]);

  const todaysCompletedWorkouts = useMemo(
    () => safeWorkouts.filter((w) => w.dateStr === todayStr),
    [safeWorkouts, todayStr]
  );
  const trainedToday = todaysCompletedWorkouts.length > 0;

  const smartDailyWorkout = useMemo(
    () => generateSmartDailyWorkout(profile, safeWorkouts),
    [profile, safeWorkouts]
  );

  const quickTrainPreview = useMemo(
    () =>
      generateQuickDurationWorkout({
        minutes: quickMinutes,
        location: trainLocation,
        equipment: Array.isArray(scannedEquipment) ? scannedEquipment : [],
        goal: profile.primaryGoal,
        experience: profile.experienceLevel,
        targetFocus: quickFocus,
      }),
    [quickMinutes, quickFocus, trainLocation, scannedEquipment, profile.primaryGoal, profile.experienceLevel]
  );

  const weeklyMomentum = useMemo(
    () => computeWeeklyMomentum(safeWorkouts, activeWorkoutPlan),
    [safeWorkouts, activeWorkoutPlan]
  );

  const streakDays = useMemo(() => computeStreakDays(safeWorkouts), [safeWorkouts]);

  const recoveryEntries = useMemo(
    () => computeMuscleRecovery(safeWorkouts, profile.sorenessMap),
    [safeWorkouts, profile.sorenessMap]
  );

  const keyRecoveryHighlights = useMemo(() => {
    if (safeWorkouts.length === 0) return [];
    const priorityOrder: Record<string, number> = {
      'Consider Rest': 0,
      Recovering: 1,
      Ready: 2,
      'Insufficient Data': 3,
    };
    return [...recoveryEntries]
      .filter((entry) => entry.status !== 'Insufficient Data')
      .sort((a, b) => (priorityOrder[a.status] ?? 9) - (priorityOrder[b.status] ?? 9))
      .slice(0, 6);
  }, [recoveryEntries, safeWorkouts.length]);

  const fuelSuggestion = useMemo(() => getDailyFuelSuggestion(profile), [profile]);
  const estimatedTargets = useMemo(
    () => fuelSuggestion.targets || calculateNutritionTargets(profile),
    [fuelSuggestion.targets, profile]
  );

  const todayFuelTotals = useMemo(
    () =>
      safeNutritionLogs
        .filter((n) => n?.dateStr === todayStr)
        .reduce(
          (acc, item) => ({
            calories: acc.calories + (Number(item?.calories) || 0),
            proteinG: acc.proteinG + (Number(item?.proteinG) || 0),
            carbsG: acc.carbsG + (Number(item?.carbsG) || 0),
            fatsG: acc.fatsG + (Number(item?.fatsG) || 0),
            waterMl: acc.waterMl + (Number(item?.waterMl) || 0),
          }),
          { calories: 0, proteinG: 0, carbsG: 0, fatsG: 0, waterMl: 0 }
        ),
    [safeNutritionLogs, todayStr]
  );

  const personalRecordsList = useMemo(
    () => computePersonalRecordsList(safeWorkouts, profile.personalRecords),
    [safeWorkouts, profile.personalRecords]
  );

  const dailyChallenge = useMemo(
    () => computeDailyChallenge(safeWorkouts, safeNutritionLogs),
    [safeWorkouts, safeNutritionLogs]
  );

  const recentAchievement = useMemo(() => {
    if (streakDays >= 7) return { title: '7-Day Consistency', detail: 'Trained across 7 active days' };
    if (safeWorkouts.length >= 10) return { title: 'Double-Digit Club', detail: `${safeWorkouts.length} sessions logged` };
    if (personalRecordsList.length > 0) {
      const top = personalRecordsList[0];
      const repLabel = top.isHold
        ? `${top.reps}s hold`
        : `${top.reps} ${top.reps === 1 ? 'rep' : 'reps'}`;
      return {
        title: `Top Lift: ${top.name}`,
        detail: top.weightKg > 0 ? `${top.weightKg} kg × ${repLabel}` : `${repLabel} best`,
      };
    }
    if (safeWorkouts.length >= 1) return { title: 'First Session Logged', detail: 'Momentum unlocked' };
    return null;
  }, [streakDays, safeWorkouts.length, personalRecordsList]);

  const coachInsight = useMemo(
    () =>
      computeCoachArenaInsight({
        profile,
        workouts: safeWorkouts,
        recoveryEntries,
        trainedToday,
        hasActiveWorkout: Boolean(activeWorkout),
      }),
    [profile, safeWorkouts, recoveryEntries, trainedToday, activeWorkout]
  );

  const missedSuggestion = useMemo(() => {
    if (safeWorkouts.length === 0 || trainedToday || activeWorkout) return null;
    return detectMissedWorkoutDay(activeWorkoutPlan, safeWorkouts);
  }, [safeWorkouts, trainedToday, activeWorkout, activeWorkoutPlan]);

  const activeCompletedSets = activeWorkout
    ? activeWorkout.exercises.reduce((sum, e) => sum + Math.max(0, e.completedSets || 0), 0)
    : 0;
  const activeTotalSets = activeWorkout
    ? activeWorkout.exercises.reduce((sum, e) => sum + Math.max(1, e.sets || 1), 0)
    : 0;

  const handleSelect3DMesh = (muscleId: MuscleId) => {
    setArenaSelectedMuscle(muscleId);
    window.setTimeout(() => {
      musclePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 80);
  };

  const handleMoveMissedSession = async () => {
    if (!missedSuggestion) return;
    await rescheduleMissedSession(
      missedSuggestion.missedDay.dayLabel,
      missedSuggestion.suggestedTargetDay.dayLabel
    );
    showToast(
      `Moved ${missedSuggestion.missedDay.focus} to ${missedSuggestion.suggestedTargetDay.dayLabel}.`
    );
  };

  const handleQuickWater = async (ml: number) => {
    await logNutritionEntry({
      dateStr: todayStr,
      mealType: 'Hydration',
      foodName: `Water +${ml}ml`,
      calories: 0,
      proteinG: 0,
      carbsG: 0,
      fatsG: 0,
      waterMl: ml,
    });
    showToast(`Logged +${ml}ml hydration`);
  };

  const handleQuickLogSuggestedMeal = async () => {
    await logNutritionEntry({
      dateStr: todayStr,
      mealType: 'Lunch',
      foodName: fuelSuggestion.mealName,
      servingLabel: fuelSuggestion.servingLabel,
      calories: fuelSuggestion.calories,
      proteinG: fuelSuggestion.proteinG,
      carbsG: fuelSuggestion.carbsG,
      fatsG: fuelSuggestion.fatsG,
      waterMl: 0,
    });
    showToast(`Logged ${fuelSuggestion.mealName} (${fuelSuggestion.proteinG}g protein)`);
  };

  const waterTargetMl = 2500;

  const waterPct = Math.min(100, Math.round((todayFuelTotals.waterMl / waterTargetMl) * 100));

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* ==================== (1) STUDIO ARENA HERO + INTERACTIVE 3D ATHLETE ==================== */}
      <section className="rounded-3xl bg-arena-studio border border-black/[0.08] dark:border-white/[0.08] text-[#0B0F17] dark:text-[#F4F7FA] p-4 sm:p-7 shadow-xl overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-center">
          {/* Left Studio Copy */}
          <div className="lg:col-span-6 space-y-3 sm:space-y-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#E11D48]">
                <span>GYMAIQ ARENA</span>
                <span aria-hidden="true" className="text-[#475569] dark:text-[#64748B]">·</span>
                <span className="text-[#475569] dark:text-[#94A3B8] normal-case tracking-normal font-semibold text-xs">
                  {localGreeting.greeting}
                </span>
              </div>

              <h1 className="font-display text-[36px] sm:text-[54px] lg:text-[62px] font-extrabold uppercase tracking-tight leading-[0.94]">
                TRAIN SMARTER.
                <span className="block text-[#E11D48]">OWN EVERY REP.</span>
              </h1>
            </div>

            <p className="text-sm sm:text-[15px] text-[#475569] dark:text-[#94A3B8] max-w-lg leading-relaxed">
              Personalised workouts, immersive 3D guidance and intelligent progress tracking — tailored to your fitness goals.
            </p>

            {/* Single Primary CTA ONLY */}
            <div className="pt-0.5">
              {activeWorkout ? (
                <button
                  type="button"
                  onClick={() => {
                    setTrainSubMode('live');
                    setActiveSection('train');
                  }}
                  className="min-h-[48px] px-6 py-3 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs sm:text-sm font-extrabold uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer shadow-lg transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>RESUME WORKOUT</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTrainSubMode('exercises');
                    setActiveSection('train');
                  }}
                  className="min-h-[48px] px-6 py-3 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs sm:text-sm font-extrabold uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer shadow-lg transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>START TRAINING</span>
                </button>
              )}
            </div>
          </div>

          {/* Right: Clean Interactive 3D Athlete (Zero Floating Button Clutter) */}
          <div className="lg:col-span-6 flex flex-col items-center">
            <div className="w-full h-[250px] sm:h-[360px] lg:h-[400px]">
              <AnatomyViewer3D
                heroMode={true}
                theme={theme === 'light' ? 'light' : 'dark'}
                selectedMuscle={arenaSelectedMuscle}
                onSelectMuscle={handleSelect3DMesh}
                heightClass="h-full"
                autoRotatePlatform={true}
                highlightLime={true}
                onFirstDrag={() => setHasDragged3D(true)}
              />
            </div>

            <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#475569] dark:text-[#94A3B8]">
              <span className="font-bold text-[#0B0F17] bg-[#C6F432] px-2.5 py-1 rounded-md">
                Tap a muscle to train.
              </span>
              {!hasDragged3D && (
                <span className="inline-flex items-center gap-1 text-[11px] opacity-85">
                  <RotateCw className="w-3 h-3" />
                  <span>Drag to rotate 360°</span>
                </span>
              )}
              <button
                type="button"
                onClick={() => setMusclePickerOpen((v) => !v)}
                aria-expanded={musclePickerOpen}
                className="min-h-[44px] px-2.5 text-xs font-bold underline decoration-dotted underline-offset-4 text-[#0B0F17] dark:text-[#F4F7FA] hover:text-[#E11D48] inline-flex items-center cursor-pointer"
              >
                {musclePickerOpen ? 'Hide muscle list' : 'Muscle list'}
              </button>
            </div>
          </div>
        </div>

        {/* Accessible Muscle Disclosure (Shown Only When Expanded) */}
        {musclePickerOpen && (
          <div className="mt-4 pt-4 border-t border-black/[0.08] dark:border-white/[0.08] flex flex-wrap gap-1.5">
            {ARENA_MUSCLE_REGIONS.map((item) => {
              const active = selectedRegion === item.region;
              return (
                <button
                  key={item.region}
                  type="button"
                  onClick={() => {
                    handleSelect3DMesh(item.muscleId);
                    setMusclePickerOpen(false);
                  }}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#C6F432] text-[#0B0F17]'
                      : 'bg-white/80 dark:bg-[#151C28] text-[#0B0F17] dark:text-[#F4F7FA] border border-black/[0.08] dark:border-white/[0.08] hover:border-[#E11D48]/60'
                  }`}
                >
                  {item.region}
                </button>
              );
            })}
          </div>
        )}

        {/* Selected Muscle Action & Exercise Preview */}
        {selectedRegion && arenaSelectedMuscle && (
          <div
            ref={musclePanelRef}
            className="mt-5 pt-4 border-t border-black/[0.08] dark:border-white/[0.08] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0B0F17] bg-[#C6F432] px-2.5 py-0.5 rounded-md">
                  <span>{selectedRegion} Selected</span>
                  <span>·</span>
                  <span>{trainLocation} Mode</span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight mt-1">
                  {selectedRegion} Exercises ({muscleExercises.length})
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {muscleExercises.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      startQuickWorkout(
                        muscleExercises.slice(0, 4),
                        `${selectedRegion} Focus (${trainLocation})`,
                        trainLocation,
                        selectedRegion
                      )
                    }
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#C6F432] hover:bg-[#b5e422] text-[#0B0F17] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Start {selectedRegion}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => jumpToMuscleExercises(selectedRegion, arenaSelectedMuscle)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                >
                  <span>View All</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setArenaSelectedMuscle(null)}
                  aria-label="Clear selected muscle"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-white/80 dark:bg-[#151C28] border border-black/10 dark:border-white/10 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-2.5 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
              {muscleExercises.slice(0, 4).map((ex: Exercise) => (
                <ExercisePanelCard
                  key={`arena-${selectedRegion}-${ex.id}`}
                  exercise={ex}
                  variant="row"
                  bodyweightOnly={trainLocation === 'Home'}
                />
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ==================== (B) QUICK ACTIONS ==================== */}
      <section aria-label="Quick AI Actions" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            setTrainSubMode('scanner');
            setActiveSection('train');
          }}
          className="min-h-[68px] p-4 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] hover:border-[#22D3EE]/65 border border-black/[0.08] dark:border-white/[0.08] text-left flex items-center justify-between gap-3 cursor-pointer transition-colors shadow-sm"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#22D3EE]/12 border border-[#22D3EE]/30 flex items-center justify-center shrink-0">
              <Camera className="w-5 h-5 text-[#22D3EE]" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-lg font-extrabold uppercase tracking-tight text-[#0B0F17] dark:text-[#F4F7FA]">
                Scan Equipment
              </div>
              <div className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">
                Identify any machine or weights with photo AI
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#22D3EE] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('coach')}
          className="min-h-[68px] p-4 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] hover:border-[#A78BFA]/65 border border-black/[0.08] dark:border-white/[0.08] text-left flex items-center justify-between gap-3 cursor-pointer transition-colors shadow-sm"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#A78BFA]/12 border border-[#A78BFA]/30 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#A78BFA]" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-lg font-extrabold uppercase tracking-tight text-[#0B0F17] dark:text-[#F4F7FA]">
                Ask AI Coach
              </div>
              <div className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">
                Personalised workouts, swaps &amp; nutrition help
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#A78BFA] shrink-0" />
        </button>
      </section>

      {/* ==================== (C) TODAY'S WORKOUT ==================== */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3 shadow-sm">
        {activeWorkout ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B0F17] bg-[#C6F432] inline-block px-2 py-0.5 rounded-md">
                Active Session In Progress
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA] truncate">
                {activeWorkout.title}
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] font-mono-tabular">
                {activeCompletedSets}/{activeTotalSets} sets done · Exercise {activeWorkout.currentIndex + 1} of{' '}
                {activeWorkout.exercises.length}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setTrainSubMode('live');
                setActiveSection('train');
              }}
              className="w-full sm:w-auto min-h-[48px] px-5 py-2.5 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Resume Workout</span>
            </button>
          </div>
        ) : trainedToday ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#3f6212] dark:text-[#C6F432]">
                <Award className="w-4 h-4" />
                <span>Completed Today</span>
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                {COMPLETION_GREETING}
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Logged {todaysCompletedWorkouts[0].title} ({todaysCompletedWorkouts[0].durationMinutes} min ·{' '}
                {todaysCompletedWorkouts[0].totalSets} {todaysCompletedWorkouts[0].totalSets === 1 ? 'set' : 'sets'}). Prioritise protein and hydration now.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('progress')}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>View Today&apos;s Log</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D48] flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5" />
                <span>Today&apos;s Workout · {profile.trainingLocation === 'Home' ? 'Home' : 'Gym'}</span>
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                {smartDailyWorkout.title}
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                {smartDailyWorkout.focusLabel} ·{' '}
                <span className="font-mono-tabular">
                  ~{smartDailyWorkout.estimatedMinutes} min · {smartDailyWorkout.exercises.length} moves · Est. ~
                  {smartDailyWorkout.estimatedCalories} kcal
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                startQuickWorkout(
                  smartDailyWorkout.exercises,
                  smartDailyWorkout.title,
                  profile.trainingLocation === 'Home' ? 'Home' : 'Gym',
                  smartDailyWorkout.focusLabel
                )
              }
              className="w-full sm:w-auto min-h-[48px] px-5 py-2.5 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start Workout</span>
            </button>
          </div>
        )}

        {missedSuggestion && (
          <div className="pt-3 mt-1 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#475569] dark:text-[#94A3B8]">
              Optional catch-up: move {missedSuggestion.missedDay.dayLabel}&apos;s{' '}
              <strong className="text-[#0B0F17] dark:text-[#F4F7FA]">{missedSuggestion.missedDay.focus}</strong> to{' '}
              {missedSuggestion.suggestedTargetDay.dayLabel}?
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const exs = (missedSuggestion.missedDay.exerciseIds || [])
                    .map((id) => lookupExerciseById(id))
                    .filter((e): e is Exercise => Boolean(e));
                  if (exs.length > 0) {
                    startQuickWorkout(
                      exs,
                      `${missedSuggestion.missedDay.dayLabel} Catch-Up`,
                      profile.trainingLocation === 'Home' ? 'Home' : 'Gym',
                      activeWorkoutPlan?.splitType || 'Catch-Up'
                    );
                  }
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#E11D48] text-white font-bold cursor-pointer"
              >
                Train Today
              </button>
              <button
                type="button"
                onClick={handleMoveMissedSession}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] font-bold cursor-pointer"
              >
                Shift to {missedSuggestion.suggestedTargetDay.dayLabel}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ==================== (D) QUICK TRAIN (10 | 20 | 30 | 40 MIN) ==================== */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#FF9F43] flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5" />
              <span>Quick Train · {trainLocation} Mode</span>
            </div>
            <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
              Fit a Session Into Any Schedule
            </h2>
          </div>

          <button
            type="button"
            onClick={() => {
              setTrainSubMode('quick');
              setActiveSection('train');
            }}
            className="min-h-[44px] px-3 text-xs font-bold text-[#E11D48] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>All Options</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {([10, 20, 30, 40] as const).map((min) => (
            <button
              key={min}
              type="button"
              onClick={() => setQuickMinutes(min)}
              className={`min-h-[44px] rounded-xl font-mono-tabular text-xs sm:text-sm font-extrabold cursor-pointer transition-colors ${
                quickMinutes === min
                  ? 'bg-[#E11D48] text-white'
                  : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#475569] dark:text-[#94A3B8] hover:text-[#0B0F17] dark:hover:text-[#F4F7FA]'
              }`}
            >
              {min} MIN
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['Full Body', 'Chest', 'Back', 'Abs & Core', 'Quads'] as const).map((focus) => (
            <button
              key={focus}
              type="button"
              onClick={() => setQuickFocus(focus)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                quickFocus === focus
                  ? 'bg-[#C6F432] text-[#0B0F17]'
                  : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              {focus}
            </button>
          ))}
        </div>

        <div className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0 flex-1">
            <div className="text-sm font-extrabold text-[#0B0F17] dark:text-[#F4F7FA]">
              {quickTrainPreview.title}
            </div>
            <div className="text-xs text-[#475569] dark:text-[#94A3B8] font-mono-tabular">
              ~{quickTrainPreview.estimatedMinutes} min · {quickTrainPreview.exercises.length} exercises · Est. ~
              {quickTrainPreview.estimatedCalories} kcal
            </div>
            <div className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">
              {quickTrainPreview.exercises.map((e) => e.name).join(' · ')}
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              startQuickWorkout(
                quickTrainPreview.exercises,
                quickTrainPreview.title,
                trainLocation,
                quickFocus
              )
            }
            className="w-full sm:w-auto min-h-[46px] px-5 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Start {quickMinutes}-Min</span>
          </button>
        </div>
      </section>

      {/* ==================== (5) INTERACTIVE WEEKLY MOMENTUM + (6) MUSCLE RECOVERY ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* (5) Interactive Weekly Momentum */}
        <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#3f6212] dark:text-[#C6F432] flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5" />
                <span>Weekly Momentum</span>
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                {weeklyMomentum.completedCount}/{weeklyMomentum.targetCount} {weeklyMomentum.targetCount === 1 ? 'Workout' : 'Workouts'} This Week
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setActiveSection('progress')}
              className="min-h-[44px] px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold text-[#E11D48] flex items-center gap-1 cursor-pointer"
            >
              <span>Progress</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {weeklyMomentum.days.map((day) => {
              const isCompleted = day.status === 'completed';
              const isTodayPending = day.status === 'today-pending';
              const dayLogs = safeWorkouts.filter((w) => w.dateStr === day.dateStr);
              const clickable = dayLogs.length > 0;
              const barPct = isCompleted ? Math.min(100, Math.max(30, Math.round((day.minutes / 45) * 100))) : isTodayPending ? 18 : 0;
              return (
                <button
                  key={day.dateStr}
                  type="button"
                  disabled={!clickable}
                  onClick={() =>
                    clickable &&
                    setSelectedDayReview({
                      dayLabel: day.dayLabel,
                      dateStr: day.dateStr,
                      logs: dayLogs,
                    })
                  }
                  title={clickable ? `Review ${day.dayLabel} workout` : undefined}
                  className={`p-2 rounded-xl text-center border transition-colors ${
                    clickable ? 'cursor-pointer hover:border-[#3f6212] dark:hover:border-[#C6F432]' : 'cursor-default'
                  } ${
                    isCompleted
                      ? 'bg-[#C6F432]/20 border-[#65a30d]/45 dark:border-[#C6F432]/55 text-[#0B0F17] dark:text-[#F4F7FA]'
                      : isTodayPending
                        ? 'bg-[#E11D48]/12 border-[#E11D48]/45 text-[#0B0F17] dark:text-[#F4F7FA]'
                        : 'bg-[#F4F7FA] dark:bg-[#0B0F17] border-black/[0.05] dark:border-white/[0.06] text-[#475569] dark:text-[#94A3B8]'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase">{day.dayLabel}</div>
                  <div className="mt-1 flex items-center justify-center h-5">
                    {isCompleted ? (
                      <Check className="w-4 h-4 text-[#3f6212] dark:text-[#C6F432]" />
                    ) : isTodayPending ? (
                      <span className="text-[10px] font-extrabold text-[#E11D48]">TODAY</span>
                    ) : day.status === 'rest' ? (
                      <span className="text-[10px] opacity-70">Rest</span>
                    ) : (
                      <span className="text-[10px] opacity-40">–</span>
                    )}
                  </div>
                  <div className="mt-1 w-full h-1 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                    {barPct > 0 && (
                      <div
                        className={`h-full rounded-full ${isCompleted ? 'bg-[#65a30d] dark:bg-[#C6F432]' : 'bg-[#E11D48]'}`}
                        style={{ width: `${barPct}%` }}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between">
              <span className="text-[#475569] dark:text-[#94A3B8]">Minutes</span>
              <span className="font-mono-tabular font-extrabold">{weeklyMomentum.totalMinutes} min</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between">
              <span className="text-[#475569] dark:text-[#94A3B8]">Streak</span>
              <span className="font-mono-tabular font-extrabold text-[#c2410c] dark:text-[#FF9F43]">
                {streakDays} {streakDays === 1 ? 'day' : 'days'}
              </span>
            </div>
          </div>
          {weeklyMomentum.completedCount > 0 && (
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              Tap any completed day above to review your logged exercises.
            </p>
          )}
        </section>

        {/* (6) Muscle Recovery */}
        <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#7c3aed] dark:text-[#A78BFA] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5" />
                <span>Muscle Recovery</span>
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                Readiness Estimate
              </h2>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                Estimated from your workout history &amp; soreness
              </p>
            </div>
          </div>

          {keyRecoveryHighlights.length === 0 ? (
            <div className="p-4 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] space-y-2.5">
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                Insufficient data yet. Log your first session to estimate muscle readiness, recovery windows, and suggested focus.
              </p>
              <button
                type="button"
                onClick={() => {
                  setTrainSubMode('exercises');
                  setActiveSection('train');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E11D48] text-white text-xs font-extrabold cursor-pointer"
              >
                Explore Exercises
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {keyRecoveryHighlights.map((entry) => {
                const statusColor =
                  entry.status === 'Consider Rest'
                    ? 'text-[#E11D48]'
                    : entry.status === 'Recovering'
                      ? 'text-[#c2410c] dark:text-[#FF9F43]'
                      : 'text-[#3f6212] dark:text-[#C6F432]';
                const ringStroke =
                  entry.status === 'Consider Rest'
                    ? '#E11D48'
                    : entry.status === 'Recovering'
                      ? '#FF9F43'
                      : '#C6F432';
                const currentSore = profile.sorenessMap?.[entry.muscleId] || 0;
                const radius = 14;
                const circ = 2 * Math.PI * radius;
                const offset = circ - (Math.max(0, Math.min(100, entry.readinessPct ?? 100)) / 100) * circ;
                return (
                  <div
                    key={entry.muscleId}
                    className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => jumpToMuscleExercises(muscleIdToRegion(entry.muscleId), entry.muscleId)}
                      className="min-w-0 text-left cursor-pointer flex items-center gap-2.5 flex-1"
                    >
                      <div className="relative w-9 h-9 shrink-0 flex items-center justify-center">
                        <svg className="w-9 h-9 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
                          <circle cx="18" cy="18" r={radius} fill="none" stroke="currentColor" strokeWidth="3" className="text-black/10 dark:text-white/10" />
                          <circle
                            cx="18"
                            cy="18"
                            r={radius}
                            fill="none"
                            stroke={ringStroke}
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeDasharray={circ}
                            strokeDashoffset={offset}
                          />
                        </svg>
                        <span className="absolute font-mono-tabular text-[9px] font-extrabold text-[#0B0F17] dark:text-[#F4F7FA]">
                          {entry.readinessPct}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold truncate text-[#0B0F17] dark:text-[#F4F7FA] hover:text-[#E11D48]">
                          {entry.name.split('(')[0].trim()}
                        </div>
                        <div className={`text-[11px] font-bold ${statusColor}`}>{entry.status}</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateSoreness(entry.muscleId, (currentSore + 1) % 3)}
                      title="Toggle soreness (Fresh / Mild / Sore)"
                      className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#151C28] border border-black/10 dark:border-white/10 text-[10px] font-bold cursor-pointer text-[#475569] dark:text-[#94A3B8] shrink-0"
                    >
                      {currentSore === 0 ? 'Fresh' : currentSore === 1 ? 'Mild' : 'Sore'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* ==================== (7) TODAY'S FUEL & HYDRATION ==================== */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="relative w-12 h-12 shrink-0 flex items-center justify-center" title={`Hydration ${waterPct}%`}>
              <svg className="w-12 h-12 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
                <circle cx="22" cy="22" r="17" fill="none" stroke="currentColor" strokeWidth="4" className="text-black/10 dark:text-white/10" />
                <circle
                  cx="22"
                  cy="22"
                  r="17"
                  fill="none"
                  stroke="#22D3EE"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 17}
                  strokeDashoffset={2 * Math.PI * 17 * (1 - waterPct / 100)}
                />
              </svg>
              <span className="absolute font-mono-tabular text-[10px] font-extrabold text-[#0e7490] dark:text-[#22D3EE]">
                {waterPct}%
              </span>
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D48] flex items-center gap-1.5">
                <Utensils className="w-3.5 h-3.5" />
                <span>Today&apos;s Fuel · Daily Estimate</span>
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                Macros, Hydration &amp; Meal Swap
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleQuickWater(250)}
              className="min-h-[44px] px-3 rounded-xl bg-[#22D3EE]/12 border border-[#22D3EE]/35 text-[#0e7490] dark:text-[#22D3EE] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Droplets className="w-3.5 h-3.5" />
              <span>+250ml</span>
            </button>
            <button
              type="button"
              onClick={() => handleQuickWater(500)}
              className="min-h-[44px] px-3 rounded-xl bg-[#22D3EE]/12 border border-[#22D3EE]/35 text-[#0e7490] dark:text-[#22D3EE] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Droplets className="w-3.5 h-3.5" />
              <span>+500ml</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('profile')}
              className="min-h-[44px] px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold cursor-pointer"
            >
              {fuelSuggestion.hasMacroTargets ? 'Full Food Log →' : 'Set Body Stats →'}
            </button>
          </div>
        </div>

        {/* Calories, Protein, Carbs, Fats, Hydration */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          {[
            {
              label: 'Calories',
              value: `${Math.round(todayFuelTotals.calories)} / ${estimatedTargets.calories} kcal`,
              pct: (todayFuelTotals.calories / Math.max(1, estimatedTargets.calories)) * 100,
              barClass: 'bg-[#E11D48]',
              textClass: 'text-[#E11D48]',
            },
            {
              label: 'Protein',
              value: `${Math.round(todayFuelTotals.proteinG)} / ${estimatedTargets.proteinG}g`,
              pct: (todayFuelTotals.proteinG / Math.max(1, estimatedTargets.proteinG)) * 100,
              barClass: 'bg-[#C6F432]',
              textClass: 'text-[#3f6212] dark:text-[#C6F432]',
            },
            {
              label: 'Carbs',
              value: `${Math.round(todayFuelTotals.carbsG)} / ${estimatedTargets.carbsG}g`,
              pct: (todayFuelTotals.carbsG / Math.max(1, estimatedTargets.carbsG)) * 100,
              barClass: 'bg-[#FF9F43]',
              textClass: 'text-[#c2410c] dark:text-[#FF9F43]',
            },
            {
              label: 'Fats',
              value: `${Math.round(todayFuelTotals.fatsG)} / ${estimatedTargets.fatsG}g`,
              pct: (todayFuelTotals.fatsG / Math.max(1, estimatedTargets.fatsG)) * 100,
              barClass: 'bg-[#A78BFA]',
              textClass: 'text-[#7c3aed] dark:text-[#A78BFA]',
            },
            {
              label: 'Hydration',
              value: `${todayFuelTotals.waterMl} / ${waterTargetMl} ml`,
              pct: (todayFuelTotals.waterMl / waterTargetMl) * 100,
              barClass: 'bg-[#22D3EE]',
              textClass: 'text-[#0e7490] dark:text-[#22D3EE]',
            },
          ].map((macro) => (
            <div key={macro.label} className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] space-y-1.5">
              <div className="flex items-center justify-between font-bold gap-1">
                <span className="text-[#475569] dark:text-[#94A3B8]">{macro.label}</span>
                <span className={`font-mono-tabular ${macro.textClass}`}>{macro.value}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className={`h-full ${macro.barClass} rounded-full transition-all`}
                  style={{ width: `${Math.min(100, Math.round(macro.pct))}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#3f6212] dark:text-[#C6F432]">
                Suggested choice ({profile.dietaryPreference || 'Balanced'})
              </div>
              <div className="font-bold text-sm text-[#0B0F17] dark:text-[#F4F7FA] truncate">
                {fuelSuggestion.mealName}
              </div>
              <div className="text-[#475569] dark:text-[#94A3B8]">
                {fuelSuggestion.servingLabel} ·{' '}
                <strong className="text-[#E11D48] font-mono-tabular">{fuelSuggestion.proteinG}g P</strong> ·{' '}
                <span className="font-mono-tabular">{fuelSuggestion.calories} kcal</span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleQuickLogSuggestedMeal}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log</span>
            </button>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] space-y-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#c2410c] dark:text-[#FF9F43]">
              Smart Nutrition Swap
            </div>
            <p className="text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              {fuelSuggestion.limitOrSwapTip}
            </p>
          </div>
        </div>
      </section>

      {/* ==================== (8) PERSONAL RECORDS & DAILY CHALLENGES ==================== */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#3f6212] dark:text-[#C6F432] flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5" />
              <span>Personal Records &amp; Daily Challenges</span>
            </div>
            <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
              Milestones &amp; Consistency
            </h2>
          </div>

          {personalRecordsList.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAllPrDetails((v) => !v)}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <span>{showAllPrDetails ? 'Hide PRs' : 'View PRs'}</span>
              {showAllPrDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {/* Today's Challenge */}
          <div className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0e7490] dark:text-[#22D3EE]">
                Daily Challenge
              </span>
              <span className="font-mono-tabular font-bold text-[#3f6212] dark:text-[#C6F432]">
                {dailyChallenge.completed ? 'Completed' : `${dailyChallenge.progress}/${dailyChallenge.target}`}
              </span>
            </div>
            <div className="font-bold text-sm text-[#0B0F17] dark:text-[#F4F7FA]">{dailyChallenge.title}</div>
            <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#C6F432] rounded-full transition-all"
                style={{
                  width: `${Math.min(100, Math.round((dailyChallenge.progress / Math.max(1, dailyChallenge.target)) * 100))}%`,
                }}
              />
            </div>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">{dailyChallenge.subtitle}</p>
          </div>

          {/* Weekly Consistency Challenge */}
          <div className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#c2410c] dark:text-[#FF9F43]">
                Weekly Goal
              </span>
              <span className="font-mono-tabular font-bold text-[#c2410c] dark:text-[#FF9F43]">
                {weeklyMomentum.completedCount}/{weeklyMomentum.targetCount}
              </span>
            </div>
            <div className="font-bold text-sm text-[#0B0F17] dark:text-[#F4F7FA]">
              Weekly Training Target
            </div>
            <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#FF9F43] rounded-full transition-all"
                style={{
                  width: `${Math.min(100, Math.round((weeklyMomentum.completedCount / Math.max(1, weeklyMomentum.targetCount)) * 100))}%`,
                }}
              />
            </div>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              {weeklyMomentum.completedCount >= weeklyMomentum.targetCount
                ? 'Target achieved this week!'
                : (() => {
                    const remaining = Math.max(0, weeklyMomentum.targetCount - weeklyMomentum.completedCount);
                    return `${remaining} more ${remaining === 1 ? 'workout' : 'workouts'} to hit target.`;
                  })()}
            </p>
          </div>

          {/* Recent Achievement / Best PR */}
          <div className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10 space-y-1.5">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#7c3aed] dark:text-[#A78BFA]">
              {recentAchievement ? 'Latest Milestone' : 'Personal Records'}
            </div>
            {recentAchievement ? (
              <>
                <div className="font-bold text-sm text-[#0B0F17] dark:text-[#F4F7FA]">
                  {recentAchievement.title}
                </div>
                <p className="text-xs text-[#3f6212] dark:text-[#C6F432] font-mono-tabular font-bold">{recentAchievement.detail}</p>
              </>
            ) : (
              <>
                <div className="font-bold text-sm text-[#0B0F17] dark:text-[#F4F7FA]">No Records Logged Yet</div>
                <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  Complete sets with weight or reps in Train to set your first verified personal record.
                </p>
              </>
            )}
          </div>
        </div>

        {/* Expanded Top Personal Records */}
        {showAllPrDetails && personalRecordsList.length > 0 && (
          <div className="pt-3 border-t border-black/5 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            {personalRecordsList.slice(0, 4).map((pr) => {
              const prRepText = pr.isHold
                ? `${pr.reps}s hold`
                : `${pr.reps} ${pr.reps === 1 ? 'rep' : 'reps'}`;
              return (
                <div key={pr.exerciseId} className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10">
                  <div className="font-bold truncate text-[#0B0F17] dark:text-[#F4F7FA]">{pr.name}</div>
                  <div className="font-mono-tabular font-extrabold text-[#3f6212] dark:text-[#C6F432] mt-0.5">
                    {pr.weightKg > 0 ? `${pr.weightKg} kg × ${prRepText}` : prRepText}
                  </div>
                  <div className="text-[10px] text-[#475569] dark:text-[#94A3B8]">{pr.dateStr}</div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ==================== (9) COACH'S INSIGHT ==================== */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-[#22D3EE]/30 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0e7490] dark:text-[#22D3EE] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>Coach&apos;s Insight</span>
          </div>
          <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
            {coachInsight.headline}
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
            {coachInsight.body}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (activeWorkout) {
              setTrainSubMode('live');
              setActiveSection('train');
            } else if (coachInsight.targetMuscle) {
              jumpToMuscleExercises(muscleIdToRegion(coachInsight.targetMuscle), coachInsight.targetMuscle);
            } else if (trainedToday) {
              setActiveSection('progress');
            } else {
              setActiveSection('coach');
            }
          }}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#22D3EE]/15 hover:bg-[#22D3EE]/25 border border-[#22D3EE]/40 text-[#0e7490] dark:text-[#22D3EE] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <span>{coachInsight.ctaLabel}</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </section>

      {/* ==================== WEEKLY MOMENTUM DAY SESSION REVIEW MODAL ==================== */}
      {selectedDayReview && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-6">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/15 p-5 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto text-[#0B0F17] dark:text-[#F4F7FA]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#3f6212] dark:text-[#C6F432]">
                  {selectedDayReview.dayLabel} · {selectedDayReview.dateStr}
                </div>
                <h3 className="font-display text-2xl font-extrabold uppercase">
                  Session Review
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDayReview(null)}
                aria-label="Close day review"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              {selectedDayReview.logs.map((log, idx) => {
                const volKg = computeWorkoutLogVolumeKg(log);
                return (
                  <div
                    key={log.id || `${log.dateStr}-${idx}`}
                    className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-bold text-sm">{log.title}</div>
                      <span className="font-mono-tabular font-bold text-[#E11D48]">
                        {log.durationMinutes} min · {log.totalSets} sets
                      </span>
                    </div>
                    {volKg > 0 && (
                      <div className="text-[11px] font-mono-tabular text-[#3f6212] dark:text-[#C6F432] font-bold">
                        Recorded Volume: {volKg.toLocaleString()} kg · Est. {log.estimatedCalories} kcal
                      </div>
                    )}
                    <ul className="space-y-1 text-[#475569] dark:text-[#94A3B8]">
                      {(log.exercises || []).map((ex, i) => (
                        <li key={`${ex.exerciseId}-${i}`} className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-[#0B0F17] dark:text-[#F4F7FA]">{ex.name}</span>
                          <span className="font-mono-tabular shrink-0">
                            {ex.setsCompleted}×{ex.repsPerSet}
                            {ex.isHold ? 's' : ex.weightKg ? ` @ ${ex.weightKg}kg` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
