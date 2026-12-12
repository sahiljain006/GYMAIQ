import React from 'react';
import { useGym } from '../context/GymContext';
import { Exercise } from '../types/gym';
import { InlineExerciseDemo3D } from './three/InlineExerciseDemo3D';
import { inferExerciseVisuals } from '../utils/exerciseInference';
import { formatExercisePrescription, isHoldLikeExercise } from '../utils/fitnessMath';
import { ChevronRight } from 'lucide-react';

interface ExercisePanelCardProps {
  exercise?: Exercise;
  custom?: {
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
  const customIsHold = custom
    ? isHoldLikeExercise({
        name: custom.name,
        isHoldExercise: custom.isHoldExercise,
        movementType: custom.movementType,
      })
    : false;

  const prescription = exercise
    ? formatExercisePrescription(exercise)
    : formatExercisePrescription({
        name: title,
        sets: custom?.sets ?? 3,
        reps: custom?.reps ?? 10,
        durationSeconds: custom?.durationSeconds,
        movementType: custom?.movementType,
        isHoldExercise: customIsHold,
      });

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
      const holdSecs = customIsHold
        ? Math.max(15, custom.durationSeconds || custom.reps || 30)
        : undefined;
      startQuickWorkout(
        [
          {
            exerciseId: `custom-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
            name: title,
            sets: custom.sets,
            reps: holdSecs ?? custom.reps,
            restSeconds: custom.restSeconds,
            completedSets: 0,
            weightKg: location === 'Home' ? 0 : 10,
            targetMuscle: targetMuscleId,
            movementType: customIsHold ? 'hold' : 'reps',
            durationSeconds: holdSecs,
            isHoldExercise: customIsHold,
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
        className="w-full min-h-[84px] text-left rounded-2xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/[0.08] p-2.5 sm:p-3 flex items-center gap-3 shadow-sm hover:border-[#E11D48]/60 transition-colors cursor-pointer group"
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
          <h3 className="font-display text-lg sm:text-xl font-bold uppercase tracking-tight leading-snug text-[#101828] dark:text-[#F5F7FA] group-hover:text-[#E11D48] transition-colors">
            {title}
          </h3>
          <div className="text-xs font-medium text-[#475569] dark:text-[#94A3B8] truncate">
            {equipmentLabel}
          </div>
          <div className="text-[11px] font-semibold text-[#E11D48] font-mono-tabular">
            {prescription}
          </div>
        </div>

        <ChevronRight className="w-5 h-5 text-[#475569] dark:text-[#94A3B8] group-hover:text-[#E11D48] shrink-0" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleOpenDemo}
      className="w-full text-left rounded-2xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/[0.08] p-3 flex flex-col justify-between space-y-2.5 shadow-sm hover:border-[#E11D48]/60 transition-colors cursor-pointer group"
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
        <h3 className="font-display text-lg font-bold uppercase tracking-tight leading-snug text-[#101828] dark:text-[#F5F7FA] group-hover:text-[#E11D48] transition-colors">
          {title}
        </h3>
        <div className="text-xs text-[#475569] dark:text-[#94A3B8] flex items-center justify-between gap-2">
          <span className="truncate">{equipmentLabel}</span>
          <span className="font-semibold text-[#E11D48] font-mono-tabular shrink-0">{prescription}</span>
        </div>
      </div>
    </button>
  );
};
