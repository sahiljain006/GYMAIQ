import React from 'react';
import { useGym } from '../context/GymContext';
import { Exercise } from '../types/gym';
import { InlineExerciseDemo3D } from './three/InlineExerciseDemo3D';
import { inferExerciseVisuals } from '../utils/exerciseInference';
import { formatExercisePrescription } from '../utils/fitnessMath';
import { ChevronRight } from 'lucide-react';

interface ExercisePanelCardProps {
  exercise?: Exercise;
  custom?: {
    name: string;
    sets: number;
    reps: number;
    restSeconds: number;
    equipment: string;
    targetMuscle: string;
    coachingCue: string;
    commonMistake?: string;
    difficulty?: string;
  };
  bodyweightOnly?: boolean;
  variant?: 'row' | 'card';
}

export const ExercisePanelCard: React.FC<ExercisePanelCardProps> = ({
  exercise,
  custom,
  bodyweightOnly = false,
  variant = 'row',
}) => {
  const { theme, openExerciseDemo, startQuickWorkout } = useGym();

  const title = exercise?.name || custom?.name || 'Exercise';
  const prescription = exercise
    ? formatExercisePrescription(exercise)
    : `${custom?.reps ?? 10} reps per set · ${custom?.sets ?? 3} sets`;

  const equipmentLabel = bodyweightOnly
    ? 'Bodyweight'
    : (Array.isArray(exercise?.equipment) ? exercise.equipment.join(', ') : undefined) ||
      custom?.equipment ||
      'Bodyweight';

  const muscleLabel = exercise?.bodyPart || custom?.targetMuscle || 'Full Body';
  const inferred = inferExerciseVisuals(title, muscleLabel);
  const animationKey = exercise?.animationKey || inferred.animationKey;
  const targetMuscleId = exercise?.targetMuscle || inferred.muscleId;
  const secondaryMuscles = Array.isArray(exercise?.secondaryMuscles) ? exercise.secondaryMuscles : [];

  const handleOpenDemo = () => {
    if (exercise) {
      openExerciseDemo(exercise);
      return;
    }
    const location =
      bodyweightOnly || equipmentLabel === 'Bodyweight' || equipmentLabel === 'No equipment'
        ? 'Home'
        : 'Gym';
    if (custom) {
      startQuickWorkout(
        [
          {
            exerciseId: `custom-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
            name: title,
            sets: custom.sets,
            reps: custom.reps,
            restSeconds: custom.restSeconds,
            completedSets: 0,
            weightKg: location === 'Home' ? 0 : 10,
            targetMuscle: targetMuscleId,
          },
        ],
        `${title} Session`,
        location,
        muscleLabel
      );
    }
  };

  if (variant === 'row') {
    return (
      <button
        type="button"
        onClick={handleOpenDemo}
        className="w-full min-h-[84px] text-left rounded-2xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/[0.08] p-2.5 sm:p-3 flex items-center gap-3 shadow-sm hover:border-[#C91F46]/60 transition-colors cursor-pointer group"
      >
        <InlineExerciseDemo3D
          animationKey={animationKey}
          targetMuscle={targetMuscleId}
          secondaryMuscles={secondaryMuscles}
          theme={theme}
          bodyweightOnly={bodyweightOnly}
          visualCue={exercise?.visualCues?.[0] || custom?.coachingCue}
          heightClass="h-20 w-24 sm:h-24 sm:w-28"
        />

        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="font-display text-lg sm:text-xl font-bold uppercase tracking-tight leading-snug text-[#142131] dark:text-[#F5F7FA] group-hover:text-[#C91F46] transition-colors">
            {title}
          </h3>
          <div className="text-xs font-medium text-[#4B5B70] dark:text-[#B5C1D0] truncate">
            {equipmentLabel}
          </div>
          <div className="text-[11px] font-semibold text-[#C91F46]">
            {prescription}
          </div>
        </div>

        <ChevronRight className="w-5 h-5 text-[#4B5B70] dark:text-[#B5C1D0] group-hover:text-[#C91F46] shrink-0" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleOpenDemo}
      className="w-full text-left rounded-2xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/[0.08] dark:border-white/[0.08] p-3 flex flex-col justify-between space-y-2.5 shadow-sm hover:border-[#C91F46]/60 transition-colors cursor-pointer group"
    >
      <InlineExerciseDemo3D
        animationKey={animationKey}
        targetMuscle={targetMuscleId}
        secondaryMuscles={secondaryMuscles}
        theme={theme}
        bodyweightOnly={bodyweightOnly}
        visualCue={exercise?.visualCues?.[0] || custom?.coachingCue}
        heightClass="h-40 sm:h-44 w-full"
      />
      <div className="space-y-1">
        <h3 className="font-display text-lg font-bold uppercase tracking-tight leading-snug text-[#142131] dark:text-[#F5F7FA] group-hover:text-[#C91F46] transition-colors">
          {title}
        </h3>
        <div className="text-xs text-[#4B5B70] dark:text-[#B5C1D0] flex items-center justify-between gap-2">
          <span className="truncate">{equipmentLabel}</span>
          <span className="font-semibold text-[#C91F46] shrink-0">{prescription}</span>
        </div>
      </div>
    </button>
  );
};
