import React from 'react';
import { useGym } from '../context/GymContext';
import { ExerciseStage3D } from './three/ExerciseStage3D';
import { EXERCISES, MUSCLE_METADATA } from '../data/exercises';
import { EquipmentCategory, Exercise } from '../types/gym';
import {
  estimateSetDurationSeconds,
  formatExercisePrescription,
  getExerciseMuscleRegions,
} from '../utils/fitnessMath';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Bookmark,
  ChevronRight,
  Clock,
  Dumbbell,
  Play,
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
    openExerciseDemo,
    goBack,
    theme,
    profile,
    toggleSavedExercise,
    openCoachWithPrompt,
    addExerciseToWorkout,
    jumpToMuscleExercises,
    trainLocation,
    activeWorkout,
    startQuickWorkout,
    setActiveSection,
    setTrainSubMode,
    updateActiveWorkout,
  } = useGym();

  const [selectedVariationName, setSelectedVariationName] = React.useState<string | null>(null);

  React.useEffect(() => {
    setSelectedVariationName(null);
  }, [inspectedExercise?.id]);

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
  const commonMistakes = Array.isArray(inspectedExercise.commonMistakes)
    ? inspectedExercise.commonMistakes.filter(Boolean)
    : [];

  const primaryMatches = EXERCISES.filter(
    (ex) => ex.id !== inspectedExercise.id && ex.targetMuscle === inspectedExercise.targetMuscle
  );
  const secondaryBodyPartMatches = EXERCISES.filter(
    (ex) =>
      ex.id !== inspectedExercise.id &&
      ex.targetMuscle !== inspectedExercise.targetMuscle &&
      ex.bodyPart === inspectedExercise.bodyPart
  );
  const similarAlternatives = [...primaryMatches, ...secondaryBodyPartMatches].slice(0, 3);
  const variations = Array.isArray(inspectedExercise.variations) ? inspectedExercise.variations : [];
  const activeVariation = variations.find((v) => v.name === selectedVariationName) || null;
  const effectiveExercise: Exercise = activeVariation
    ? {
        ...inspectedExercise,
        name: activeVariation.name,
        difficulty: activeVariation.difficulty || inspectedExercise.difficulty,
        equipment: activeVariation.equipment
          ? (activeVariation.equipment
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean) as EquipmentCategory[])
          : inspectedExercise.equipment,
        animationKey: activeVariation.animationKey || inspectedExercise.animationKey,
      }
    : inspectedExercise;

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

  const handleStartExercise = () => {
    const ex = inspectedExercise;
    const loc: 'Gym' | 'Home' =
      trainLocation === 'Home' && ex.equipment.every((eq) => /bodyweight|no equipment/i.test(eq))
        ? 'Home'
        : 'Gym';
    setInspectedExercise(null);
    startQuickWorkout([ex], `${ex.name} Session`, loc, primaryRegion);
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
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-5xl rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden max-h-[94vh] flex flex-col text-[#0B0F17] dark:text-[#F4F7FA]"
      >
        {/* Header with explicit Back + Save + Close */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-black/[0.08] dark:border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => goBack()}
              aria-label="Back to exercise list"
              className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center gap-1 text-xs font-bold shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Back</span>
            </button>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#475569] dark:text-[#94A3B8]">
                <span className="font-bold text-[#E11D48] whitespace-nowrap shrink-0">{primaryRegion}</span>
                <span aria-hidden="true" className="shrink-0">·</span>
                <span className="whitespace-nowrap shrink-0">{effectiveExercise.difficulty}</span>
                {inspectedExercise.demoType === 'guide' && (
                  <>
                    <span aria-hidden="true" className="shrink-0">·</span>
                    <span className="px-2 py-0.5 rounded-md bg-[#22D3EE]/15 text-[#0e7490] dark:text-[#22D3EE] text-[10px] font-extrabold uppercase tracking-wider shrink-0">
                      Guided Form &amp; Mobility
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="shrink-0">·</span>
                <span className="truncate">{(effectiveExercise.equipment || []).join(', ')}</span>
              </div>
              <h2 className="font-display text-xl sm:text-3xl font-bold uppercase tracking-tight mt-0.5 line-clamp-2 leading-tight">
                {effectiveExercise.name}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => toggleSavedExercise(inspectedExercise.id)}
              className={`min-h-[44px] px-3 sm:px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                isSaved
                  ? 'bg-[#C6F432] border-[#C6F432] text-[#0B0F17]'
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
              exercise={effectiveExercise}
              theme={theme}
              bodyweightOnly={
                trainLocation === 'Home' &&
                effectiveExercise.equipment.every((eq) => /bodyweight|no equipment/i.test(eq))
              }
              heightClass="h-[270px] sm:h-[360px]"
            />

            {/* Quick Facts Below Player */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={handleFilterSameMuscle}
                className="min-h-[44px] p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10 text-left hover:border-[#E11D48]/50 transition-colors cursor-pointer"
              >
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8] flex items-center gap-1">
                  <Activity className="w-3 h-3 text-[#3f6212] dark:text-[#C6F432]" />
                  <span>Target Muscle</span>
                </div>
                <div className="text-xs font-bold mt-0.5 text-[#E11D48] truncate">
                  {targetMeta?.name || inspectedExercise.targetMuscle} →
                </div>
              </button>

              <div className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10">
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8] flex items-center gap-1">
                  <Dumbbell className="w-3 h-3 text-[#22D3EE]" />
                  <span>Prescription</span>
                </div>
                <div className="text-xs font-bold mt-0.5 text-[#0B0F17] dark:text-[#F4F7FA] font-mono-tabular">
                  {prescription}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10">
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8] flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#FF9F43]" />
                  <span>Rest &amp; Pace</span>
                </div>
                <div className="text-xs font-bold mt-0.5 text-[#0B0F17] dark:text-[#F4F7FA] font-mono-tabular">
                  Rest {inspectedExercise.restSeconds} sec · ~{estSetSeconds}s/set
                </div>
              </div>
            </div>

            {secondaryNames.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10 text-xs text-[#475569] dark:text-[#94A3B8]">
                <strong className="text-[#FF9F43]">Also trains:</strong>{' '}
                {secondaryNames.join(', ')}
              </div>
            )}

            {/* Alternatives & Progressions */}
            <div className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0e7490] dark:text-[#22D3EE]">
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Exercise Alternatives &amp; Variations</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-white dark:bg-[#151C28] border border-black/5 dark:border-white/10">
                  <div className="text-[10px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Home Option</div>
                  <div className="font-semibold mt-0.5 text-[#0B0F17] dark:text-[#F4F7FA]">{inspectedExercise.homeAlternative}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-[#151C28] border border-black/5 dark:border-white/10">
                  <div className="text-[10px] font-bold uppercase text-[#3f6212] dark:text-[#C6F432]">Easier</div>
                  <div className="font-semibold mt-0.5 text-[#0B0F17] dark:text-[#F4F7FA]">{inspectedExercise.beginnerVariation}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-[#151C28] border border-black/5 dark:border-white/10">
                  <div className="text-[10px] font-bold uppercase text-[#FF9F43]">Harder</div>
                  <div className="font-semibold mt-0.5 text-[#0B0F17] dark:text-[#F4F7FA]">{inspectedExercise.advancedVariation}</div>
                </div>
              </div>
              {variations.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                      Equipment &amp; Technique Variations (Tap to preview)
                    </div>
                    {activeVariation && (
                      <button
                        type="button"
                        onClick={() => setSelectedVariationName(null)}
                        className="text-[11px] font-bold text-[#E11D48] hover:underline cursor-pointer"
                      >
                        Reset to {inspectedExercise.name}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {variations.map((v) => {
                      const isSelected = selectedVariationName === v.name;
                      return (
                        <button
                          key={v.name}
                          type="button"
                          onClick={() => setSelectedVariationName(isSelected ? null : v.name)}
                          className={`p-2.5 rounded-xl border text-xs text-left cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#E11D48]/10 border-[#E11D48] dark:bg-[#E11D48]/15'
                              : 'bg-white dark:bg-[#151C28] border-black/5 dark:border-white/10 hover:border-[#E11D48]/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#0B0F17] dark:text-[#F4F7FA]">{v.name}</span>
                            {v.difficulty && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[#475569] dark:text-[#94A3B8] shrink-0">
                                {v.difficulty}
                              </span>
                            )}
                          </div>
                          {v.equipment && (
                            <div className="text-[11px] text-[#0e7490] dark:text-[#22D3EE] mt-0.5 font-medium">
                              Gear: {v.equipment}
                            </div>
                          )}
                          {v.note && (
                            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-1 leading-snug">
                              {v.note}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {similarAlternatives.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8] mr-1">Swap to:</span>
                  {similarAlternatives.map((alt) => (
                    <button
                      key={alt.id}
                      type="button"
                      onClick={() => openExerciseDemo(alt)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#151C28] border border-black/10 dark:border-white/10 hover:border-[#E11D48]/60 text-[11px] font-bold text-[#0B0F17] dark:text-[#F4F7FA] cursor-pointer transition-colors"
                    >
                      {alt.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Clear Form Steps, Common Mistakes & Primary Action */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-4 text-sm">
            <div className="space-y-4">
              {inspectedExercise.visualCues?.[0] && (
                <div className="p-3.5 rounded-2xl bg-[#E11D48]/10 border border-[#E11D48]/30 text-xs space-y-1">
                  <div className="font-extrabold uppercase tracking-wider text-[#E11D48]">
                    Key Form Cue
                  </div>
                  <p className="font-semibold text-[#0B0F17] dark:text-[#F4F7FA] leading-relaxed">
                    {inspectedExercise.visualCues[0]}
                  </p>
                </div>
              )}

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#E11D48]">
                  Setup
                </h3>
                <p className="mt-1 text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                  {inspectedExercise.startingPosition}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#E11D48]">
                  How To Do It
                </h3>
                <p className="mt-1 text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                  {inspectedExercise.correctMovement}
                </p>
                <ol className="mt-2.5 space-y-1.5 text-xs text-[#475569] dark:text-[#94A3B8]">
                  {(Array.isArray(inspectedExercise.visualCues) ? inspectedExercise.visualCues : []).map(
                    (cue, idx) => (
                      <li key={cue} className="flex items-start gap-2">
                        <span className="w-5 h-5 rounded-md bg-[#E11D48]/15 text-[#E11D48] font-mono-tabular font-bold text-[11px] flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="pt-0.5 font-medium">{cue}</span>
                      </li>
                    )
                  )}
                </ol>
              </div>

              {commonMistakes.length > 0 && (
                <div className="p-3 rounded-2xl bg-[#E11D48]/[0.07] border border-[#E11D48]/25 text-xs space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[#E11D48]">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Common Mistakes to Avoid</span>
                  </div>
                  <ul className="space-y-1 text-[#475569] dark:text-[#94A3B8] list-disc pl-4">
                    {commonMistakes.map((mistake) => (
                      <li key={mistake}>{mistake}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Wind className="w-3.5 h-3.5 text-[#22D3EE]" />
                  <span>Breathing</span>
                </div>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
                  {inspectedExercise.breathingTechnique}
                </p>
              </div>

              <div className="flex items-start gap-2 text-xs text-[#475569] dark:text-[#94A3B8] p-3 rounded-2xl bg-[#FF9F43]/10 border border-[#FF9F43]/25">
                <ShieldAlert className="w-4 h-4 shrink-0 text-[#FF9F43] mt-0.5" />
                <div>
                  <span className="font-bold block text-[#0B0F17] dark:text-[#F4F7FA]">Safety &amp; Form Tip</span>
                  <span>{inspectedExercise.safetyInstructions}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {isCurrentActiveExercise ? (
                <button
                  type="button"
                  onClick={handlePrimaryAction}
                  className="min-h-[48px] py-3 px-4 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                  <span>{hasNextInSession ? 'Next Exercise' : 'Resume Workout'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleStartExercise}
                    className="min-h-[48px] py-3 px-4 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Start Exercise</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrimaryAction}
                    className="min-h-[48px] py-3 px-4 rounded-2xl bg-[#C6F432] hover:bg-[#b5e424] text-[#0B0F17] font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add to Workout</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleAskCoach}
                className={`${
                  isCurrentActiveExercise ? '' : 'sm:col-span-2 '
                }min-h-[48px] py-3 px-4 rounded-2xl bg-black/[0.06] dark:bg-[#0B0F17] hover:bg-black/10 dark:hover:bg-white/10 text-[#0B0F17] dark:text-[#F4F7FA] border border-black/10 dark:border-white/10 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer`}
              >
                <Sparkles className="w-4 h-4 text-[#7c3aed] dark:text-[#A78BFA]" />
                <span>Ask Coach</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
