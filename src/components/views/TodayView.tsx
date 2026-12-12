import React, { useMemo, useState } from 'react';
import { lookupExerciseById, useGym } from '../../context/GymContext';
import { EXERCISES } from '../../data/exercises';
import { AnatomyViewer3D } from '../three/AnatomyViewer3D';
import { ExercisePanelCard } from '../ExercisePanelCard';
import { Exercise, MuscleId, MuscleRegion } from '../../types/gym';
import {
  calculateNutritionTargets,
  computeCoachArenaInsight,
  computeMuscleRecovery,
  computeStreakDays,
  computeWeeklyMomentum,
  detectMissedWorkoutDay,
  generateQuickDurationWorkout,
  generateSmartDailyWorkout,
  getDailyFuelSuggestion,
  getLocalTimeGreeting,
  getTodayDateStr,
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
  Dumbbell,
  Flame,
  Play,
  RotateCw,
  Sparkles,
  Target,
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
    showToast,
  } = useGym();

  const [hasDragged3D, setHasDragged3D] = useState(false);
  const [musclePickerOpen, setMusclePickerOpen] = useState(false);
  const [quickMinutes, setQuickMinutes] = useState<10 | 20 | 30 | 40>(20);
  const [quickFocus, setQuickFocus] = useState<MuscleRegion | 'Full Body'>('Full Body');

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
    return EXERCISES.filter(
      (ex) => ex.animationKey !== 'idle' && matchesMuscleRegion(ex, selectedRegion)
    );
  }, [selectedRegion]);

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
      Recovering: 0,
      'Recently trained': 1,
      'Ready to train': 2,
      'Needs attention': 3,
    };
    return [...recoveryEntries]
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
            waterMl: acc.waterMl + (Number(item?.waterMl) || 0),
          }),
          { calories: 0, proteinG: 0, waterMl: 0 }
        ),
    [safeNutritionLogs, todayStr]
  );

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

  // Only show yesterday catch-up if user actually has logged workout history and a saved schedule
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

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* ==================== STUDIO ARENA HERO + INTERACTIVE 3D ATHLETE ==================== */}
      <section className="rounded-3xl bg-arena-studio border border-black/[0.08] dark:border-white/[0.08] text-[#101828] dark:text-[#F5F7FA] p-5 sm:p-7 shadow-xl overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-center">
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

              <h1 className="font-display text-[42px] sm:text-[56px] lg:text-[62px] font-extrabold uppercase tracking-tight leading-[0.94]">
                TRAIN SMARTER.
                <span className="block text-[#E11D48]">OWN EVERY REP.</span>
              </h1>
            </div>

            <p className="text-sm sm:text-[15px] text-[#475569] dark:text-[#94A3B8] max-w-lg leading-relaxed">
              Your AI-powered gym partner. Discover exercises, master your form and build workouts around you.
            </p>

            <p className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
              {localGreeting.line}
            </p>

            <div className="pt-1 flex flex-wrap items-center gap-2.5">
              {activeWorkout ? (
                <button
                  type="button"
                  onClick={() => {
                    setTrainSubMode('live');
                    setActiveSection('train');
                  }}
                  className="min-h-[48px] px-5 py-2.5 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs sm:text-sm font-extrabold uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-lg transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Resume Workout</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    startQuickWorkout(
                      smartDailyWorkout.exercises,
                      smartDailyWorkout.title,
                      trainLocation,
                      smartDailyWorkout.focusLabel
                    )
                  }
                  className="min-h-[48px] px-5 py-2.5 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs sm:text-sm font-extrabold uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-lg transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start Today&apos;s Session</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setMusclePickerOpen((v) => !v)}
                aria-expanded={musclePickerOpen}
                className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-black/[0.05] dark:bg-[#1D2738] hover:bg-black/10 dark:hover:bg-white/15 border border-black/[0.08] dark:border-white/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>{selectedRegion ? `Muscle: ${selectedRegion}` : 'Pick a muscle'}</span>
                {musclePickerOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Right: Open Studio 3D Interactive Athlete (Zero Clutter) */}
          <div className="lg:col-span-6 flex flex-col items-center">
            <div className="w-full h-[320px] sm:h-[380px] lg:h-[400px]">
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
              <span className="font-semibold">Tap a muscle to start training.</span>
              {!hasDragged3D && (
                <span className="inline-flex items-center gap-1 text-[11px] opacity-80">
                  <RotateCw className="w-3 h-3" />
                  <span>Drag to rotate 360°</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Accessible Non-Cluttered Muscle Disclosure */}
        {musclePickerOpen && (
          <div className="mt-4 pt-4 border-t border-black/[0.08] dark:border-white/[0.08] flex flex-wrap gap-1.5">
            {ARENA_MUSCLE_REGIONS.map((item) => {
              const active = selectedRegion === item.region;
              return (
                <button
                  key={item.region}
                  type="button"
                  onClick={() => {
                    setArenaSelectedMuscle(item.muscleId);
                    setMusclePickerOpen(false);
                  }}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#C6F432] text-[#101828]'
                      : 'bg-white/75 dark:bg-[#151D2B] text-[#101828] dark:text-[#F5F7FA] border border-black/[0.08] dark:border-white/[0.08] hover:border-[#E11D48]/60'
                  }`}
                >
                  {item.region}
                </button>
              );
            })}
          </div>
        )}

        {/* Selected Muscle Action & Exercise Preview Directly Below Studio Hero */}
        {selectedRegion && arenaSelectedMuscle && (
          <div className="mt-5 pt-4 border-t border-black/[0.08] dark:border-white/[0.08] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D48]">
                  Muscle Selected
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight">
                  {selectedRegion} Exercises ({muscleExercises.length})
                </h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => jumpToMuscleExercises(selectedRegion, arenaSelectedMuscle)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                >
                  <span>Open in Train ({trainLocation})</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setArenaSelectedMuscle(null)}
                  aria-label="Clear selected muscle"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-white/80 dark:bg-[#151D2B] border border-black/10 dark:border-white/10 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-2.5 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
              {muscleExercises.slice(0, 4).map((ex) => (
                <ExercisePanelCard
                  key={`arena-${selectedRegion}-${ex.id}`}
                  exercise={ex}
                  variant="row"
                  bodyweightOnly={trainLocation === 'Home'}
                />
              ))}
            </div>

            {muscleExercises.length > 4 && (
              <button
                type="button"
                onClick={() => jumpToMuscleExercises(selectedRegion, arenaSelectedMuscle)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white/80 dark:bg-[#151D2B] border border-black/10 dark:border-white/10 text-xs font-extrabold text-[#E11D48] flex items-center gap-1.5 cursor-pointer"
              >
                <span>View all {muscleExercises.length} {selectedRegion} exercises in Train</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </section>

      {/* ==================== (A) QUICK AI ACTIONS ==================== */}
      <section aria-label="Quick AI Actions" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            setTrainSubMode('scanner');
            setActiveSection('train');
          }}
          className="min-h-[68px] p-4 rounded-2xl bg-[#FFFFFF] dark:bg-[#151D2B] hover:border-[#22D3EE]/65 border border-black/[0.08] dark:border-white/[0.08] text-left flex items-center justify-between gap-3 cursor-pointer transition-colors shadow-sm"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#22D3EE]/12 border border-[#22D3EE]/30 flex items-center justify-center shrink-0">
              <Camera className="w-5 h-5 text-[#22D3EE]" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-lg font-extrabold uppercase tracking-tight text-[#101828] dark:text-[#F5F7FA]">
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
          className="min-h-[68px] p-4 rounded-2xl bg-[#FFFFFF] dark:bg-[#151D2B] hover:border-[#22D3EE]/65 border border-black/[0.08] dark:border-white/[0.08] text-left flex items-center justify-between gap-3 cursor-pointer transition-colors shadow-sm"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#22D3EE]/12 border border-[#22D3EE]/30 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#22D3EE]" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-lg font-extrabold uppercase tracking-tight text-[#101828] dark:text-[#F5F7FA]">
                Ask AI Coach
              </div>
              <div className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">
                Personalized workouts, swaps &amp; Indian fuel advice
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#22D3EE] shrink-0" />
        </button>
      </section>

      {/* ==================== (B) YOUR NEXT WORKOUT ==================== */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3 shadow-sm">
        {activeWorkout ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#C6F432] bg-[#101828] inline-block px-2 py-0.5 rounded-md">
                Active Session In Progress
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-[#101828] dark:text-[#F5F7FA] truncate">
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
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#10D98A]">
                <Award className="w-4 h-4" />
                <span>Completed Today</span>
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-[#101828] dark:text-[#F5F7FA]">
                {COMPLETION_GREETING}
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Logged {todaysCompletedWorkouts[0].title} ({todaysCompletedWorkouts[0].durationMinutes} min ·{' '}
                {todaysCompletedWorkouts[0].totalSets} sets). Prioritize protein and hydration now.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('progress')}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-2xl bg-[#F1F5F9] dark:bg-[#1D2738] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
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
                <span>Your Next Workout · {profile.trainingLocation === 'Home' ? 'Home' : 'Gym'}</span>
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-[#101828] dark:text-[#F5F7FA]">
                {smartDailyWorkout.title}
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                {smartDailyWorkout.focusLabel} ·{' '}
                <span className="font-mono-tabular">
                  ~{smartDailyWorkout.estimatedMinutes} min · {smartDailyWorkout.exercises.length} moves · ~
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
              <strong className="text-[#101828] dark:text-[#F5F7FA]">{missedSuggestion.missedDay.focus}</strong> to{' '}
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
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F1F5F9] dark:bg-[#1D2738] font-bold cursor-pointer"
              >
                Shift to {missedSuggestion.suggestedTargetDay.dayLabel}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ==================== (C) QUICK TRAIN (10 | 20 | 30 | 40 MIN) ==================== */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#FF8A34] flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5" />
              <span>Quick Train · {trainLocation} Mode</span>
            </div>
            <h2 className="font-display text-2xl font-extrabold uppercase text-[#101828] dark:text-[#F5F7FA]">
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
                  : 'bg-[#F1F5F9] dark:bg-[#0C111B] text-[#475569] dark:text-[#94A3B8] hover:text-[#101828] dark:hover:text-[#F5F7FA]'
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
                  ? 'bg-[#101828] dark:bg-[#F5F7FA] text-white dark:text-[#101828]'
                  : 'bg-[#F1F5F9] dark:bg-[#0C111B] text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              {focus}
            </button>
          ))}
        </div>

        <div className="p-3.5 rounded-2xl bg-[#F1F5F9] dark:bg-[#0C111B] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-sm font-extrabold text-[#101828] dark:text-[#F5F7FA]">
              {quickTrainPreview.title}
            </div>
            <div className="text-xs text-[#475569] dark:text-[#94A3B8] font-mono-tabular">
              ~{quickTrainPreview.estimatedMinutes} min · {quickTrainPreview.exercises.length} exercises · ~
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

      {/* ==================== (D) WEEKLY MOMENTUM + (E) MUSCLE RECOVERY ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* (D) Weekly Momentum */}
        <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#10D98A] flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5" />
                <span>Weekly Momentum</span>
              </div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-[#101828] dark:text-[#F5F7FA]">
                {weeklyMomentum.completedCount}/{weeklyMomentum.targetCount} Workouts This Week
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setActiveSection('progress')}
              className="min-h-[44px] px-3 rounded-xl bg-[#F1F5F9] dark:bg-[#0C111B] text-xs font-bold text-[#E11D48] flex items-center gap-1 cursor-pointer"
            >
              <span>Progress</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {weeklyMomentum.days.map((day) => {
              const isCompleted = day.status === 'completed';
              const isTodayPending = day.status === 'today-pending';
              return (
                <div
                  key={day.dateStr}
                  className={`p-2 rounded-xl text-center border ${
                    isCompleted
                      ? 'bg-[#10D98A]/15 border-[#10D98A]/45 text-[#101828] dark:text-[#F5F7FA]'
                      : isTodayPending
                        ? 'bg-[#E11D48]/12 border-[#E11D48]/45 text-[#101828] dark:text-[#F5F7FA]'
                        : 'bg-[#F1F5F9] dark:bg-[#0C111B] border-black/[0.05] dark:border-white/[0.06] text-[#475569] dark:text-[#94A3B8]'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase">{day.dayLabel}</div>
                  <div className="mt-1 flex items-center justify-center h-5">
                    {isCompleted ? (
                      <Check className="w-4 h-4 text-[#10D98A]" />
                    ) : isTodayPending ? (
                      <span className="text-[10px] font-extrabold text-[#E11D48]">TODAY</span>
                    ) : day.status === 'rest' ? (
                      <span className="text-[10px] opacity-70">Rest</span>
                    ) : (
                      <span className="text-[10px] opacity-40">–</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-[#F1F5F9] dark:bg-[#0C111B] flex items-center justify-between">
              <span className="text-[#475569] dark:text-[#94A3B8]">Minutes</span>
              <span className="font-mono-tabular font-extrabold">{weeklyMomentum.totalMinutes} min</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#F1F5F9] dark:bg-[#0C111B] flex items-center justify-between">
              <span className="text-[#475569] dark:text-[#94A3B8]">Streak</span>
              <span className="font-mono-tabular font-extrabold text-[#FF8A34]">
                {streakDays} {streakDays === 1 ? 'day' : 'days'}
              </span>
            </div>
          </div>
        </section>

        {/* (E) Muscle Recovery */}
        <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5 shadow-sm">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#8B5CF6] flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" />
              <span>Muscle Recovery</span>
            </div>
            <h2 className="font-display text-2xl font-extrabold uppercase text-[#101828] dark:text-[#F5F7FA]">
              Readiness Overview
            </h2>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              Based on logged workouts and soreness
            </p>
          </div>

          {keyRecoveryHighlights.length === 0 ? (
            <div className="p-4 rounded-2xl bg-[#F1F5F9] dark:bg-[#0C111B] space-y-2.5">
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                No workouts logged yet. Complete your first session to see which muscle groups are recovering and which are ready to push.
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
                  entry.status === 'Recovering'
                    ? 'text-[#FF8A34]'
                    : entry.status === 'Recently trained'
                      ? 'text-[#22D3EE]'
                      : 'text-[#10D98A]';
                return (
                  <button
                    key={entry.muscleId}
                    type="button"
                    onClick={() => jumpToMuscleExercises(muscleIdToRegion(entry.muscleId), entry.muscleId)}
                    className="min-h-[48px] p-2.5 rounded-xl bg-[#F1F5F9] dark:bg-[#0C111B] border border-transparent hover:border-[#E11D48]/50 text-left flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold truncate text-[#101828] dark:text-[#F5F7FA]">
                        {entry.name.split('(')[0].trim()}
                      </div>
                      <div className={`text-[11px] font-bold ${statusColor}`}>{entry.status}</div>
                    </div>
                    <span className="font-mono-tabular text-xs font-extrabold text-[#475569] dark:text-[#94A3B8] shrink-0">
                      {entry.readinessPct}%
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* ==================== (F) TODAY'S FUEL ==================== */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D48] flex items-center gap-1.5">
              <Utensils className="w-3.5 h-3.5" />
              <span>Today&apos;s Fuel · Daily Estimate</span>
            </div>
            <h2 className="font-display text-2xl font-extrabold uppercase text-[#101828] dark:text-[#F5F7FA]">
              Protein, Calories &amp; Indian Meal Swap
            </h2>
          </div>

          {!fuelSuggestion.hasMacroTargets ? (
            <button
              type="button"
              onClick={() => setActiveSection('profile')}
              className="min-h-[44px] text-xs font-bold text-[#E11D48] hover:underline cursor-pointer"
            >
              Add height, weight &amp; age in Profile →
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveSection('profile')}
              className="min-h-[44px] px-3 rounded-xl bg-[#F1F5F9] dark:bg-[#0C111B] text-xs font-bold cursor-pointer"
            >
              Log Food in Profile →
            </button>
          )}
        </div>

        {/* Logged vs Estimated Target Progress Bars */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-2xl bg-[#F1F5F9] dark:bg-[#0C111B] space-y-1.5">
            <div className="flex items-center justify-between font-bold">
              <span className="text-[#475569] dark:text-[#94A3B8]">Calories (Logged / Est. Target)</span>
              <span className="font-mono-tabular">
                {Math.round(todayFuelTotals.calories)} / {estimatedTargets.calories} kcal
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#E11D48] rounded-full transition-all"
                style={{
                  width: `${Math.min(100, Math.round((todayFuelTotals.calories / Math.max(1, estimatedTargets.calories)) * 100))}%`,
                }}
              />
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-[#F1F5F9] dark:bg-[#0C111B] space-y-1.5">
            <div className="flex items-center justify-between font-bold">
              <span className="text-[#475569] dark:text-[#94A3B8]">Protein (Logged / Est. Target)</span>
              <span className="font-mono-tabular text-[#10D98A]">
                {Math.round(todayFuelTotals.proteinG)}g / {estimatedTargets.proteinG}g
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#10D98A] rounded-full transition-all"
                style={{
                  width: `${Math.min(100, Math.round((todayFuelTotals.proteinG / Math.max(1, estimatedTargets.proteinG)) * 100))}%`,
                }}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-[#F1F5F9] dark:bg-[#0C111B] space-y-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#10D98A]">
              Good choice today ({profile.dietaryPreference || 'Balanced'})
            </div>
            <div className="font-bold text-sm text-[#101828] dark:text-[#F5F7FA]">
              {fuelSuggestion.mealName}
            </div>
            <div className="text-[#475569] dark:text-[#94A3B8]">
              {fuelSuggestion.servingLabel} ·{' '}
              <strong className="text-[#E11D48] font-mono-tabular">{fuelSuggestion.proteinG}g P</strong> ·{' '}
              <span className="font-mono-tabular">{fuelSuggestion.calories} kcal</span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F1F5F9] dark:bg-[#0C111B] space-y-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#FF8A34]">
              Consider limiting
            </div>
            <p className="text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              {fuelSuggestion.limitOrSwapTip}
            </p>
          </div>
        </div>
      </section>

      {/* ==================== (G) COACH'S INSIGHT (Deterministic — Zero AI Load Call) ==================== */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-[#22D3EE]/35 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#22D3EE] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>Coach&apos;s Insight</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold uppercase text-[#101828] dark:text-[#F5F7FA]">
            {coachInsight.headline}
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed max-w-2xl">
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
          className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl bg-[#22D3EE]/15 hover:bg-[#22D3EE]/25 border border-[#22D3EE]/40 text-[#0e7490] dark:text-[#22D3EE] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <span>{coachInsight.ctaLabel}</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </section>
    </div>
  );
};
