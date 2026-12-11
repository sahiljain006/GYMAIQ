import React, { useEffect, useMemo, useState } from 'react';
import { lookupExerciseById, useGym } from '../../context/GymContext';
import { EXERCISES } from '../../data/exercises';
import { AnatomyViewer3D } from '../three/AnatomyViewer3D';
import { ExercisePanelCard } from '../ExercisePanelCard';
import { Exercise, MuscleId, MuscleRegion } from '../../types/gym';
import {
  detectMissedWorkoutDay,
  getDailyFuelSuggestion,
  matchesMuscleRegion,
} from '../../utils/fitnessMath';
import { getNextGreetingLine, playSessionGreetingOnce } from '../../utils/voiceFeedback';
import {
  Camera,
  Check,
  ChevronRight,
  Play,
  Sparkles,
  Utensils,
  X,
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
    activeWorkoutPlan,
    arenaSelectedMuscle,
    setArenaSelectedMuscle,
    startQuickWorkout,
    setActiveSection,
    setTrainSubMode,
    jumpToMuscleExercises,
    voiceCoachEnabled,
    coachGender,
    rescheduleMissedSession,
  } = useGym();

  const [greetingLine, setGreetingLine] = useState<string>('Grip tight. Lift like dynamite!');
  const [rescheduledToast, setRescheduledToast] = useState<string | null>(null);

  useEffect(() => {
    const spoken = playSessionGreetingOnce(voiceCoachEnabled, coachGender);
    if (spoken) {
      setGreetingLine(spoken);
    } else {
      setGreetingLine(getNextGreetingLine());
    }
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const missedSuggestion = useMemo(
    () => detectMissedWorkoutDay(activeWorkoutPlan, workoutHistory),
    [activeWorkoutPlan, workoutHistory]
  );

  const fuelSuggestion = useMemo(() => getDailyFuelSuggestion(profile), [profile]);

  const handleSelect3DMesh = (muscleId: MuscleId) => {
    setArenaSelectedMuscle(muscleId);
  };

  const handleDropdownSelect = (regionValue: string) => {
    if (!regionValue) {
      setArenaSelectedMuscle(null);
      return;
    }
    const found = ARENA_MUSCLE_REGIONS.find((r) => r.region === regionValue);
    if (found) {
      setArenaSelectedMuscle(found.muscleId);
    }
  };

  const handleMoveMissedSession = async () => {
    if (!missedSuggestion) return;
    await rescheduleMissedSession(
      missedSuggestion.missedDay.dayLabel,
      missedSuggestion.suggestedTargetDay.dayLabel
    );
    setRescheduledToast(
      `Moved ${missedSuggestion.missedDay.focus} to ${missedSuggestion.suggestedTargetDay.dayLabel}.`
    );
    window.setTimeout(() => setRescheduledToast(null), 3200);
  };

  return (
    <div className="space-y-4">
      {/* CLEAN ARENA HERO + INTERACTIVE 3D BODY MAP */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/10 text-[#142131] dark:text-[#F5F7FA] p-4 sm:p-6 shadow-xl space-y-4">
        <div className="space-y-1">
          <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#C91F46]">
            {greetingLine}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight leading-[1.05]">
            Work out smarter with AI.
          </h1>
          <p className="text-sm text-[#4B5B70] dark:text-[#B5C1D0]">
            Tap a muscle to explore exercises.
          </p>
        </div>

        {/* Whole Athlete Head-to-Shoes Framed on Rotating Platform */}
        <AnatomyViewer3D
          theme={theme === 'light' ? 'light' : 'dark'}
          selectedMuscle={arenaSelectedMuscle}
          onSelectMuscle={handleSelect3DMesh}
          heightClass="h-[310px] sm:h-[380px]"
          compact={false}
          autoRotatePlatform={true}
          highlightLime={false}
        />

        {/* Accessible Muscle Picker Dropdown Fallback */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <label
            htmlFor="arena-muscle-select"
            className="text-xs font-bold text-[#4B5B70] dark:text-[#B5C1D0] shrink-0"
          >
            Muscle map:
          </label>
          <select
            id="arena-muscle-select"
            value={selectedRegion || ''}
            onChange={(e) => handleDropdownSelect(e.target.value)}
            className="flex-1 min-w-[180px] min-h-[44px] px-3 rounded-xl bg-[#F1F4F8] dark:bg-[#101722] border border-black/10 dark:border-white/15 text-xs font-bold text-[#142131] dark:text-[#F5F7FA]"
          >
            <option value="">Tap athlete or choose a muscle...</option>
            {ARENA_MUSCLE_REGIONS.map((item) => (
              <option key={item.region} value={item.region}>
                {item.region}
              </option>
            ))}
          </select>
        </div>

        {/* Contextual Exercise List Directly Below Athlete When a Muscle is Selected */}
        {selectedRegion && arenaSelectedMuscle && (
          <div className="pt-3 border-t border-black/[0.08] dark:border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-2xl font-extrabold uppercase tracking-tight text-[#142131] dark:text-[#F5F7FA]">
                  {selectedRegion} exercises
                </h2>
                <p className="text-xs text-[#4B5B70] dark:text-[#B5C1D0]">
                  {muscleExercises.length} movements · Tap any exercise for the 3D demo
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => jumpToMuscleExercises(selectedRegion, arenaSelectedMuscle)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F1F4F8] dark:bg-[#101722] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-bold text-[#C91F46] flex items-center gap-1 cursor-pointer"
                >
                  <span>Filter in Train</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setArenaSelectedMuscle(null)}
                  aria-label="Clear selected muscle"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F1F4F8] dark:bg-[#101722] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-2.5 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
              {muscleExercises.map((ex) => (
                <ExercisePanelCard
                  key={`arena-${selectedRegion}-${ex.id}`}
                  exercise={ex}
                  variant="row"
                />
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ACTIVE WORKOUT RESUME CTA (Shown ONLY When a Live Session is Active) */}
      {activeWorkout && (
        <button
          type="button"
          onClick={() => {
            setTrainSubMode('live');
            setActiveSection('train');
          }}
          className="w-full min-h-[52px] px-5 py-3.5 rounded-2xl bg-[#C91F46] hover:bg-[#a9193a] text-white text-sm font-extrabold uppercase tracking-wider flex items-center justify-between gap-3 cursor-pointer shadow-lg transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Play className="w-4 h-4 fill-current shrink-0" />
            <span className="truncate">Resume workout · {activeWorkout.title}</span>
          </div>
          <span className="text-xs font-mono-tabular shrink-0 px-2 py-0.5 rounded-md bg-white/15">
            {activeWorkout.currentIndex + 1}/{activeWorkout.exercises.length}
          </span>
        </button>
      )}

      {/* CLEAN QUICK SHORTCUTS */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            setTrainSubMode('scanner');
            setActiveSection('train');
          }}
          className="min-h-[48px] px-4 py-3 rounded-2xl bg-[#FFFFFF] dark:bg-[#1B2736] hover:border-[#C91F46]/60 text-[#142131] dark:text-[#F5F7FA] border border-black/[0.08] dark:border-white/10 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <Camera className="w-4 h-4 text-[#C91F46]" />
          <span>Scan equipment</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('coach')}
          className="min-h-[48px] px-4 py-3 rounded-2xl bg-[#FFFFFF] dark:bg-[#1B2736] hover:border-[#C91F46]/60 text-[#142131] dark:text-[#F5F7FA] border border-black/[0.08] dark:border-white/10 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <Sparkles className="w-4 h-4 text-[#C91F46]" />
          <span>Ask AI Coach</span>
        </button>
      </div>

      {/* UNFINISHED PAST SESSION / OPT-IN RESCHEDULE BANNER */}
      {missedSuggestion && (
        <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-[#C91F46]/40 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            <span className="font-extrabold uppercase text-[#C91F46] block">Unfinished Session</span>
            <span className="text-[#4B5B70] dark:text-[#B5C1D0]">
              {missedSuggestion.missedDay.dayLabel} ({missedSuggestion.missedDay.focus}) was missed.
            </span>
          </div>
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
                    `Resume ${missedSuggestion.missedDay.dayLabel}’s workout`,
                    profile.trainingLocation === 'Home' ? 'Home' : 'Gym',
                    activeWorkoutPlan?.splitType || 'Catch-Up'
                  );
                }
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#C91F46] hover:bg-[#a9193a] text-white text-xs font-extrabold cursor-pointer"
            >
              Resume {missedSuggestion.missedDay.dayLabel}’s workout
            </button>
            <button
              type="button"
              onClick={handleMoveMissedSession}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F1F4F8] dark:bg-[#101722] text-xs font-bold cursor-pointer"
            >
              Move to {missedSuggestion.suggestedTargetDay.dayLabel}
            </button>
          </div>
        </div>
      )}

      {rescheduledToast && (
        <div className="p-3 rounded-xl bg-[#1B2736] border border-white/10 text-xs font-bold text-[#C4F451] flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{rescheduledToast}</span>
        </div>
      )}

      {/* COMPACT TODAY'S FUEL SUMMARY CARD */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Utensils className="w-4 h-4 text-[#C91F46]" />
            <h2 className="font-display text-xl font-extrabold uppercase text-[#142131] dark:text-[#F5F7FA]">
              Today&apos;s Fuel
            </h2>
          </div>

          {fuelSuggestion.hasMacroTargets && fuelSuggestion.targets ? (
            <div className="font-mono-tabular text-xs font-extrabold text-[#142131] dark:text-[#F5F7FA] flex items-center gap-2">
              <span>{fuelSuggestion.targets.calories} kcal</span>
              <span className="text-[#4B5B70] dark:text-[#B5C1D0]">·</span>
              <span className="text-[#C91F46]">{fuelSuggestion.targets.proteinG}g protein</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setActiveSection('profile')}
              className="min-h-[44px] text-xs font-bold text-[#C91F46] hover:underline cursor-pointer"
            >
              Add height, weight &amp; age in Profile →
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-[#F1F4F8] dark:bg-[#101722] space-y-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#C91F46]">
              Recommended Meal ({profile.dietaryPreference || 'Balanced'})
            </div>
            <div className="font-bold text-sm text-[#142131] dark:text-[#F5F7FA]">
              {fuelSuggestion.mealName}
            </div>
            <div className="text-[#4B5B70] dark:text-[#B5C1D0]">
              {fuelSuggestion.servingLabel} · <strong className="text-[#C91F46]">{fuelSuggestion.proteinG}g P</strong> · {fuelSuggestion.calories} kcal
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F1F4F8] dark:bg-[#101722] space-y-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#4B5B70] dark:text-[#B5C1D0]">
              Daily Swap &amp; Limit Tip
            </div>
            <p className="text-[#4B5B70] dark:text-[#B5C1D0] leading-relaxed">
              {fuelSuggestion.limitOrSwapTip}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
