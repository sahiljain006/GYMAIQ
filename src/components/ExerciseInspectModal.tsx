import React from 'react';
import { useGym } from '../context/GymContext';
import { ExerciseStage3D } from './three/ExerciseStage3D';
import { MUSCLE_METADATA } from '../data/exercises';
import {
  estimateSetDurationSeconds,
  formatExercisePrescription,
  getExerciseMuscleRegions,
} from '../utils/fitnessMath';
import {
  Activity,
  ArrowLeft,
  Bookmark,
  ChevronRight,
  Clock,
  Dumbbell,
  Plus,
  ShieldAlert,
  Sparkles,
  Wind,
  X,
} from 'lucide-react';

export const ExerciseInspectModal: React.FC = () => {
  const {
    inspectedExercise,
    setInspectedExercise,
    goBack,
    theme,
    profile,
    toggleSavedExercise,
    openCoachWithPrompt,
    addExerciseToWorkout,
    jumpToMuscleExercises,
    trainLocation,
    activeWorkout,
    setActiveSection,
    setTrainSubMode,
    updateActiveWorkout,
  } = useGym();

  if (!inspectedExercise) return null;

  const isSaved = (Array.isArray(profile.savedExerciseIds) ? profile.savedExerciseIds : []).includes(
    inspectedExercise.id
  );
  const targetMeta = MUSCLE_METADATA[inspectedExercise.targetMuscle];
  const secondaryNames = (Array.isArray(inspectedExercise.secondaryMuscles)
    ? inspectedExercise.secondaryMuscles
    : []
  )
    .map((m) => MUSCLE_METADATA[m]?.name || m.replace(/_/g, ' '))
    .filter(Boolean);

  const primaryRegion = getExerciseMuscleRegions(inspectedExercise)[0] || 'Chest';
  const prescription = formatExercisePrescription(inspectedExercise);
  const estSetSeconds = estimateSetDurationSeconds(inspectedExercise);

  const isCurrentActiveExercise = Boolean(
    activeWorkout &&
      activeWorkout.exercises[activeWorkout.currentIndex]?.exerciseId === inspectedExercise.id
  );
  const hasNextInSession = Boolean(
    activeWorkout && activeWorkout.currentIndex < activeWorkout.exercises.length - 1
  );

  const handleAskCoach = () => {
    const name = inspectedExercise.name;
    openCoachWithPrompt(`Give me form cues, breathing tips, and progressions for ${name} using my equipment.`);
  };

  const handlePrimaryAction = () => {
    if (isCurrentActiveExercise && activeWorkout) {
      if (hasNextInSession) {
        updateActiveWorkout((prev) => ({
          ...prev,
          currentIndex: Math.min(prev.exercises.length - 1, prev.currentIndex + 1),
        }));
      }
      setInspectedExercise(null);
      setTrainSubMode('live');
      setActiveSection('train');
      return;
    }
    const ex = inspectedExercise;
    setInspectedExercise(null);
    addExerciseToWorkout(ex);
  };

  const handleFilterSameMuscle = () => {
    const mId = inspectedExercise.targetMuscle;
    setInspectedExercise(null);
    jumpToMuscleExercises(primaryRegion, mId);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-5xl rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#1B2736] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden max-h-[94vh] flex flex-col text-[#142131] dark:text-[#F5F7FA]">
        {/* Header with explicit Back + Save + Close */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-black/[0.08] dark:border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => goBack()}
              aria-label="Back to exercise list"
              className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-[#F1F4F8] dark:bg-[#101722] hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center gap-1 text-xs font-bold shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Back</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-[#4B5B70] dark:text-[#B5C1D0]">
                <span className="font-bold text-[#C91F46] whitespace-nowrap shrink-0">{primaryRegion}</span>
                <span aria-hidden="true" className="shrink-0">·</span>
                <span className="whitespace-nowrap shrink-0">{inspectedExercise.difficulty}</span>
                <span aria-hidden="true" className="shrink-0">·</span>
                <span className="truncate">{(inspectedExercise.equipment || []).join(', ')}</span>
              </div>
              <h2 className="font-display text-xl sm:text-3xl font-bold uppercase tracking-tight mt-0.5 truncate">
                {inspectedExercise.name}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => toggleSavedExercise(inspectedExercise.id)}
              className={`min-h-[44px] px-3 sm:px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                isSaved
                  ? 'bg-[#C91F46] border-transparent text-white'
                  : 'border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Bookmark className="w-4 h-4" />
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              onClick={() => setInspectedExercise(null)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Close exercise modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto p-4 sm:p-6 pb-safe grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Unblocked 3D Stage & Quick Facts */}
          <div className="lg:col-span-7 space-y-4">
            <ExerciseStage3D
              exercise={inspectedExercise}
              theme={theme}
              bodyweightOnly={trainLocation === 'Home'}
              heightClass="h-[270px] sm:h-[360px]"
            />

            {/* Quick Facts Below Player */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={handleFilterSameMuscle}
                className="min-h-[44px] p-3 rounded-2xl bg-[#F1F4F8] dark:bg-[#101722] border border-black/5 dark:border-white/10 text-left hover:border-[#C91F46]/50 transition-colors cursor-pointer"
              >
                <div className="text-[11px] text-[#4B5B70] dark:text-[#B5C1D0] flex items-center gap-1">
                  <Activity className="w-3 h-3 text-[#C91F46]" />
                  <span>Target Muscle</span>
                </div>
                <div className="text-xs font-bold mt-0.5 text-[#C91F46] truncate">
                  {targetMeta?.name || inspectedExercise.targetMuscle} →
                </div>
              </button>

              <div className="p-3 rounded-2xl bg-[#F1F4F8] dark:bg-[#101722] border border-black/5 dark:border-white/10">
                <div className="text-[11px] text-[#4B5B70] dark:text-[#B5C1D0] flex items-center gap-1">
                  <Dumbbell className="w-3 h-3 text-[#C91F46]" />
                  <span>Prescription</span>
                </div>
                <div className="text-xs font-bold mt-0.5 text-[#142131] dark:text-[#F5F7FA] font-mono-tabular">
                  {prescription}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-[#F1F4F8] dark:bg-[#101722] border border-black/5 dark:border-white/10">
                <div className="text-[11px] text-[#4B5B70] dark:text-[#B5C1D0] flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#C91F46]" />
                  <span>Rest &amp; Pace</span>
                </div>
                <div className="text-xs font-bold mt-0.5 text-[#142131] dark:text-[#F5F7FA] font-mono-tabular">
                  Rest {inspectedExercise.restSeconds} sec · ~{estSetSeconds}s/set
                </div>
              </div>
            </div>

            {secondaryNames.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-[#F1F4F8] dark:bg-[#101722] border border-black/5 dark:border-white/10 text-xs text-[#4B5B70] dark:text-[#B5C1D0]">
                <strong className="text-[#142131] dark:text-[#F5F7FA]">Also trains:</strong>{' '}
                {secondaryNames.join(', ')}
              </div>
            )}
          </div>

          {/* Right Column: Clear Form Steps & Primary Action */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-4 text-sm">
            <div className="space-y-4">
              {inspectedExercise.visualCues?.[0] && (
                <div className="p-3.5 rounded-2xl bg-[#C91F46]/10 border border-[#C91F46]/30 text-xs space-y-1">
                  <div className="font-extrabold uppercase tracking-wider text-[#C91F46]">
                    Key Form Cue
                  </div>
                  <p className="font-semibold text-[#142131] dark:text-[#F5F7FA] leading-relaxed">
                    {inspectedExercise.visualCues[0]}
                  </p>
                </div>
              )}

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#C91F46]">
                  Setup
                </h3>
                <p className="mt-1 text-[#4B5B70] dark:text-[#B5C1D0] leading-relaxed">
                  {inspectedExercise.startingPosition}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#C91F46]">
                  How To Do It
                </h3>
                <p className="mt-1 text-[#4B5B70] dark:text-[#B5C1D0] leading-relaxed">
                  {inspectedExercise.correctMovement}
                </p>
                <ol className="mt-2.5 space-y-1.5 text-xs text-[#4B5B70] dark:text-[#B5C1D0]">
                  {(Array.isArray(inspectedExercise.visualCues) ? inspectedExercise.visualCues : []).map(
                    (cue, idx) => (
                      <li key={cue} className="flex items-start gap-2">
                        <span className="w-5 h-5 rounded-md bg-[#C91F46]/15 text-[#C91F46] font-mono-tabular font-bold text-[11px] flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="pt-0.5 font-medium">{cue}</span>
                      </li>
                    )
                  )}
                </ol>
              </div>

              <div className="p-3 rounded-2xl bg-[#F1F4F8] dark:bg-[#101722] border border-black/5 dark:border-white/10">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Wind className="w-3.5 h-3.5 text-[#C91F46]" />
                  <span>Breathing</span>
                </div>
                <p className="text-xs text-[#4B5B70] dark:text-[#B5C1D0] mt-1">
                  {inspectedExercise.breathingTechnique}
                </p>
              </div>

              <div className="flex items-start gap-2 text-xs text-[#4B5B70] dark:text-[#B5C1D0] p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25">
                <ShieldAlert className="w-4 h-4 shrink-0 text-amber-500 mt-0.5" />
                <div>
                  <span className="font-bold block text-[#142131] dark:text-[#F5F7FA]">Form Tip</span>
                  <span>{inspectedExercise.safetyInstructions}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={handlePrimaryAction}
                className="min-h-[48px] py-3 px-4 rounded-2xl bg-[#C91F46] hover:bg-[#a9193a] text-white font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isCurrentActiveExercise ? (
                  <>
                    <ChevronRight className="w-4 h-4" />
                    <span>{hasNextInSession ? 'Next Exercise' : 'Resume Workout'}</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>Add to Workout</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleAskCoach}
                className="min-h-[48px] py-3 px-4 rounded-2xl bg-black/[0.06] dark:bg-[#101722] hover:bg-black/10 dark:hover:bg-white/10 text-[#142131] dark:text-[#F5F7FA] border border-black/10 dark:border-white/10 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#C91F46]" />
                <span>Ask Coach</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
