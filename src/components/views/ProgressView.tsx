import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { lookupExerciseById, useGym } from '../../context/GymContext';
import { GOAL_LAB_GUIDES } from '../../data/knowledgeBase';
import { AnatomyViewer3D } from '../three/AnatomyViewer3D';
import { MuscleId, MuscleRegion, WorkoutLog } from '../../types/gym';
import {
  computeRecentlyTrainedMuscles,
  computeStreakDays,
  getDateStrOffset,
  getTodayDateStr,
  isHoldLikeExercise,
} from '../../utils/fitnessMath';
import {
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Dumbbell,
  Flame,
  Play,
  Plus,
  Ruler,
  Share2,
  ShieldAlert,
  Target,
  Utensils,
  X,
} from 'lucide-react';

type ProgressTab = 'analytics' | 'goallab' | 'body';

function muscleIdToRegion(m: MuscleId): MuscleRegion {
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

const ChartFrame: React.FC<{
  visible: boolean;
  children: (size: { width: number; height: number }) => React.ReactNode;
}> = ({ visible, children }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!visible) return;
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      if (w > 0 && h > 0) {
        setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible]);

  return (
    <div ref={hostRef} className="h-52 w-full">
      {visible && size.width > 0 && size.height > 0 ? children(size) : null}
    </div>
  );
};

export const ProgressView: React.FC = () => {
  const {
    profile,
    theme,
    activeSection,
    workoutHistory,
    measurements,
    logMeasurement,
    startQuickWorkout,
    jumpToMuscleExercises,
    openGoalLabRequested,
    setOpenGoalLabRequested,
    setTrainSubMode,
    setActiveSection,
    registerBackDismissHandler,
  } = useGym();

  const [tab, setTab] = useState<ProgressTab>(() => (openGoalLabRequested ? 'goallab' : 'analytics'));
  const [selectedGoalId, setSelectedGoalId] = useState<string>(GOAL_LAB_GUIDES[0].id);
  const [replayWorkout, setReplayWorkout] = useState<WorkoutLog | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const [weightKg, setWeightKg] = useState<string>(() => String(profile.weightKg || 72));
  const [waistCm, setWaistCm] = useState<string>('');
  const [chestCm, setChestCm] = useState<string>('');
  const [armCm, setArmCm] = useState<string>('');
  const [measSaved, setMeasSaved] = useState(false);

  const safeWorkouts = Array.isArray(workoutHistory) ? workoutHistory : [];
  const safeMeasurements = Array.isArray(measurements) ? measurements : [];

  useEffect(() => {
    if (openGoalLabRequested) {
      setTab('goallab');
      setOpenGoalLabRequested(false);
    }
  }, [openGoalLabRequested, setOpenGoalLabRequested]);

  useEffect(() => {
    return registerBackDismissHandler('progress-replay-modal', () => {
      if (replayWorkout) {
        setReplayWorkout(null);
        return true;
      }
      return false;
    });
  }, [replayWorkout, registerBackDismissHandler]);

  const selectedGoal = useMemo(
    () => GOAL_LAB_GUIDES.find((g) => g.id === selectedGoalId) || GOAL_LAB_GUIDES[0],
    [selectedGoalId]
  );

  const recentlyTrained = useMemo(
    () => computeRecentlyTrainedMuscles(safeWorkouts),
    [safeWorkouts]
  );

  const chartsVisible = activeSection === 'progress' && tab === 'analytics';

  const streakDays = useMemo(() => computeStreakDays(safeWorkouts), [safeWorkouts]);
  const weeklyTarget = Math.max(1, profile.weeklyTarget || profile.daysPerWeek || 4);
  const recent7Workouts = useMemo(() => {
    const startStr = getDateStrOffset(6);
    const todayStr = getTodayDateStr();
    return safeWorkouts.filter((w) => w.dateStr >= startStr && w.dateStr <= todayStr);
  }, [safeWorkouts]);

  const recent7Sessions = recent7Workouts.length;
  const recent7Minutes = useMemo(
    () => recent7Workouts.reduce((sum, w) => sum + Math.max(0, w.durationMinutes || 0), 0),
    [recent7Workouts]
  );
  const latestWorkout = safeWorkouts[0] || null;

  const weeklyPct = Math.min(100, Math.round((recent7Sessions / weeklyTarget) * 100));

  const chartWorkouts = useMemo(() => {
    return safeWorkouts
      .slice(0, 8)
      .reverse()
      .map((w) => ({
        date: w.dateStr ? w.dateStr.slice(5) : 'Log',
        minutes: w.durationMinutes || 0,
        exercises: Array.isArray(w.exercises) ? w.exercises.length : 0,
      }));
  }, [safeWorkouts]);

  const chartWeight = useMemo(() => {
    return safeMeasurements
      .slice(0, 12)
      .reverse()
      .map((m) => ({
        date: m.dateStr ? m.dateStr.slice(5) : 'Log',
        weight: m.weightKg,
        waist: m.waistCm,
      }));
  }, [safeMeasurements]);

  const milestones = useMemo(() => {
    return [
      {
        title: 'First Workout Completed',
        unlocked: safeWorkouts.length >= 1,
        detail: `${Math.min(1, safeWorkouts.length)}/1`,
      },
      {
        title: '5 Workouts Completed',
        unlocked: safeWorkouts.length >= 5,
        detail: `${Math.min(5, safeWorkouts.length)}/5`,
      },
      {
        title: '3-Day Streak',
        unlocked: streakDays >= 3,
        detail: `${Math.min(3, streakDays)}/3 days`,
      },
      {
        title: 'Weekly Target Hit',
        unlocked: recent7Sessions >= weeklyTarget,
        detail: `${Math.min(recent7Sessions, weeklyTarget)}/${weeklyTarget} this week`,
      },
    ];
  }, [safeWorkouts.length, streakDays, recent7Sessions, weeklyTarget]);

  const handleShareWeek = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0C111B';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#E11D48';
    ctx.fillRect(0, 0, canvas.width, 10);

    ctx.fillStyle = '#22D3EE';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('GYMAIQ · MY WEEK', 54, 72);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText('My Week at GYMAIQ', 54, 142);

    const safeAthleteName =
      profile.displayName && !profile.displayName.includes('@')
        ? profile.displayName
        : 'GYMAIQ Athlete';
    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(`${safeAthleteName} · ${profile.primaryGoal}`, 54, 184);

    const cards = [
      {
        label: 'WEEKLY SESSIONS',
        val: `${recent7Sessions} / ${weeklyTarget}`,
        accent: weeklyPct >= 100 ? '#C6F432' : '#F8FAFC',
      },
      { label: 'MINUTES THIS WEEK', val: `${recent7Minutes} min`, accent: '#22D3EE' },
      { label: 'STREAK', val: `${streakDays} Days`, accent: '#E11D48' },
    ];

    cards.forEach((c, idx) => {
      const x = 54 + idx * 294;
      ctx.fillStyle = '#151D2B';
      ctx.fillRect(x, 240, 268, 175);
      ctx.fillStyle = '#94A3B8';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(c.label, x + 22, 282);
      ctx.fillStyle = c.accent;
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText(c.val, x + 22, 355);
    });

    ctx.fillStyle = '#B5C1D0';
    ctx.font = '18px sans-serif';
    const musclesText =
      recentlyTrained.length > 0
        ? `Recently trained: ${recentlyTrained.map((m) => m.name).slice(0, 4).join(', ')}`
        : 'Ready for your next training session';
    ctx.fillText(musclesText, 54, 480);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'gymaiq-week.png', { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.share && nav.canShare?.({ files: [file] })) {
        try {
          await nav.share({
            title: 'My Week at GYMAIQ',
            text: `Completed ${recent7Sessions}/${weeklyTarget} workouts this week on GYMAIQ.`,
            files: [file],
          });
          setShareNote('Weekly card shared.');
          window.setTimeout(() => setShareNote(null), 2600);
          return;
        } catch {
          // Fall back to download
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'gymaiq-week.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setShareNote('Saved gymaiq-week.png.');
      window.setTimeout(() => setShareNote(null), 2600);
    }, 'image/png');
  };

  const handleSaveMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseFloat(weightKg);
    if (!Number.isFinite(w) || w <= 20 || w >= 350) return;
    await logMeasurement({
      dateStr: getTodayDateStr(),
      weightKg: Math.round(w * 10) / 10,
      waistCm: waistCm ? parseFloat(waistCm) : undefined,
      chestCm: chestCm ? parseFloat(chestCm) : undefined,
      armCm: armCm ? parseFloat(armCm) : undefined,
    });
    setWaistCm('');
    setChestCm('');
    setArmCm('');
    setMeasSaved(true);
    window.setTimeout(() => setMeasSaved(false), 2200);
  };

  const handleRepeatWorkout = (log: WorkoutLog) => {
    const mapped = (Array.isArray(log.exercises) ? log.exercises : []).map((ex) => {
      const cat = lookupExerciseById(ex.exerciseId);
      const isHold = isHoldLikeExercise({
        name: ex.name,
        isHoldExercise: cat?.isHoldExercise,
      });
      const val = ex.repsPerSet || cat?.defaultReps || (isHold ? 30 : 10);
      return {
        exerciseId: ex.exerciseId,
        name: ex.name,
        sets: ex.setsCompleted || cat?.defaultSets || 3,
        reps: val,
        movementType: isHold ? ('hold' as const) : ('reps' as const),
        durationSeconds: isHold ? val : undefined,
        isHoldExercise: isHold,
        restSeconds: cat?.restSeconds || 45,
        completedSets: 0,
        weightKg: ex.weightKg || 0,
        targetMuscle: cat?.targetMuscle || ('chest' as MuscleId),
      };
    });
    if (mapped.length === 0) return;
    setReplayWorkout(null);
    startQuickWorkout(
      mapped,
      log.title,
      log.location === 'Home' ? 'Home' : 'Gym',
      log.splitType || 'Replay'
    );
  };

  const handleStartGoalRoutine = () => {
    const exercises = (Array.isArray(selectedGoal.keyExerciseIds) ? selectedGoal.keyExerciseIds : [])
      .map((id) => lookupExerciseById(id))
      .filter((ex): ex is NonNullable<typeof ex> => Boolean(ex));
    if (exercises.length === 0) return;
    startQuickWorkout(
      exercises,
      `${selectedGoal.title} Blueprint`,
      profile.trainingLocation === 'Home' ? 'Home' : 'Gym',
      'Goal Lab'
    );
  };

  return (
    <div className="space-y-4">
      {/* HEADER + WEEKLY PROGRESS + SHARE MY WEEK */}
      <section className="rounded-3xl bg-[#0C111B] dark:bg-[#151D2B] border border-white/10 text-[#F5F7FA] p-5 sm:p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#E11D48] flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Activity · Consistency · Milestones</span>
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold uppercase leading-none mt-1">
              Progress
            </h1>
          </div>

          <button
            type="button"
            onClick={handleShareWeek}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#E11D48] hover:bg-[#a9193a] text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span>Share my week</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5 mt-4">
          <div className="p-3 rounded-2xl bg-[#151D2B] dark:bg-[#0C111B] border border-white/10 text-center">
            <div className="text-[10px] font-bold uppercase text-[#B5C1D0]">Sessions (7d)</div>
            <div
              className={`font-mono-tabular text-xl sm:text-2xl font-extrabold mt-0.5 ${
                weeklyPct >= 100 ? 'text-[#C6F432]' : 'text-[#F5F7FA]'
              }`}
            >
              {recent7Sessions}/{weeklyTarget}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#151D2B] dark:bg-[#0C111B] border border-white/10 text-center">
            <div className="text-[10px] font-bold uppercase text-[#B5C1D0]">Minutes (7d)</div>
            <div className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#F5F7FA] mt-0.5">
              {recent7Minutes}m
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#151D2B] dark:bg-[#0C111B] border border-white/10 text-center">
            <div className="text-[10px] font-bold uppercase text-[#B5C1D0]">Streak</div>
            <div className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#E11D48] mt-0.5">
              {streakDays}d
            </div>
          </div>
        </div>

        {/* Weekly Completion Bar (#C6F432 strictly on completed progress) */}
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#B5C1D0]">
            <span>Weekly Training Completion</span>
            <span className={weeklyPct >= 100 ? 'text-[#C6F432]' : 'text-[#F5F7FA]'}>
              {weeklyPct}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#151D2B] dark:bg-[#0C111B] overflow-hidden">
            <div
              className="h-full bg-[#C6F432] rounded-full transition-all duration-300"
              style={{ width: `${weeklyPct}%` }}
            />
          </div>
        </div>

        {shareNote && (
          <div className="mt-3 text-xs font-bold text-[#C6F432]">{shareNote}</div>
        )}

        {/* SUB-NAVIGATION */}
        <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-white/10">
          {(
            [
              { id: 'analytics', label: 'History & Activity', icon: BarChart3 },
              { id: 'goallab', label: 'Goal Guides', icon: Target },
              { id: 'body', label: 'Body & Milestones', icon: Award },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#E11D48] text-white'
                    : 'bg-[#151D2B] dark:bg-[#0C111B] text-[#B5C1D0] hover:text-[#F5F7FA]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* TAB 1: HISTORY, LATEST WORKOUT, RECENTLY TRAINED & CHARTS */}
      {tab === 'analytics' && (
        <div className="space-y-4">
          {/* Latest Workout Prominent Card or Clear Empty CTA */}
          {latestWorkout ? (
            <button
              type="button"
              onClick={() => setReplayWorkout(latestWorkout)}
              className="w-full text-left rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-[#E11D48]/40 hover:border-[#E11D48] p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm cursor-pointer transition-colors"
            >
              <div className="space-y-1 min-w-0">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D48]">
                  Latest Workout · {latestWorkout.dateStr}
                </div>
                <div className="font-display text-2xl font-extrabold uppercase text-[#142131] dark:text-[#F5F7FA] truncate">
                  {latestWorkout.title}
                </div>
                <div className="text-xs text-[#4B5B70] dark:text-[#B5C1D0] font-mono-tabular">
                  {latestWorkout.durationMinutes} min · {Array.isArray(latestWorkout.exercises) ? latestWorkout.exercises.length : 0} exercises · {latestWorkout.totalSets || 0} sets
                </div>
              </div>
              <span className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E11D48] text-white text-xs font-extrabold flex items-center gap-1.5 shrink-0">
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>View Breakdown</span>
              </span>
            </button>
          ) : (
            <div className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold uppercase text-[#142131] dark:text-[#F5F7FA]">
                  No Completed Workouts Yet
                </h2>
                <p className="text-xs text-[#4B5B70] dark:text-[#B5C1D0]">
                  Finish a session in Train to unlock real weekly metrics and session breakdowns.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTrainSubMode('quick');
                  setActiveSection('train');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E11D48] text-white text-xs font-extrabold cursor-pointer"
              >
                Start Quick Workout
              </button>
            </div>
          )}

          {/* Recently Trained Muscles (Real workout data only) */}
          <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold uppercase">Recently Trained</h2>
              <span className="text-[11px] font-bold text-[#4B5B70] dark:text-[#B5C1D0]">
                {recentlyTrained.length} muscle groups logged
              </span>
            </div>

            {recentlyTrained.length === 0 ? (
              <div className="p-4 rounded-2xl bg-[#F1F4F8] dark:bg-[#0C111B] text-xs text-[#4B5B70] dark:text-[#B5C1D0] flex flex-wrap items-center justify-between gap-3">
                <span>Complete a workout to see which muscles you trained recently.</span>
                <button
                  type="button"
                  onClick={() => {
                    setTrainSubMode('exercises');
                    setActiveSection('train');
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E11D48] text-white text-xs font-extrabold cursor-pointer"
                >
                  Browse Exercises
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {recentlyTrained.map((entry) => (
                  <button
                    key={entry.muscleId}
                    type="button"
                    onClick={() => jumpToMuscleExercises(muscleIdToRegion(entry.muscleId), entry.muscleId)}
                    className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#F1F4F8] dark:bg-[#0C111B] border border-black/5 dark:border-white/10 hover:border-[#C6F432] text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <span className="w-2 h-2 rounded-full bg-[#C6F432]" />
                    <span>{entry.name}</span>
                    <span className="text-[11px] text-[#4B5B70] dark:text-[#B5C1D0]">
                      · {entry.dateStr}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold uppercase">Workout Duration</h2>
                <span className="text-[11px] font-bold text-[#4B5B70] dark:text-[#B5C1D0]">
                  Last {chartWorkouts.length} sessions
                </span>
              </div>

              {chartWorkouts.length === 0 ? (
                <div className="h-48 rounded-2xl bg-[#F1F4F8] dark:bg-[#0C111B] flex flex-col items-center justify-center text-center p-5 space-y-2.5">
                  <Dumbbell className="w-6 h-6 text-[#E11D48]" />
                  <p className="text-xs text-[#4B5B70] dark:text-[#B5C1D0] max-w-xs">
                    Complete your first workout to track session minutes here.
                  </p>
                </div>
              ) : (
                <ChartFrame visible={chartsVisible}>
                  {({ width, height }) => (
                    <BarChart width={width} height={height} data={chartWorkouts}>
                      <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#334155' : '#cbd5e1'} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: theme === 'dark' ? '#94A3B8' : '#475569' }} />
                      <YAxis tick={{ fontSize: 11, fill: theme === 'dark' ? '#94A3B8' : '#475569' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0C111B',
                          borderColor: '#E11D48',
                          borderRadius: '12px',
                          color: '#F8FAFC',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="minutes" name="Minutes" fill="#E11D48" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  )}
                </ChartFrame>
              )}
            </section>

            <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold uppercase">Body Weight Trend</h2>
                <button
                  type="button"
                  onClick={() => setTab('body')}
                  className="text-xs font-bold text-[#E11D48] hover:underline cursor-pointer"
                >
                  + Log Weight
                </button>
              </div>

              {chartWeight.length === 0 ? (
                <div className="h-48 rounded-2xl bg-[#F1F4F8] dark:bg-[#0C111B] flex flex-col items-center justify-center text-center p-5 space-y-2.5">
                  <Ruler className="w-6 h-6 text-[#E11D48]" />
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8] max-w-xs">
                    Log weigh-ins under Body &amp; Milestones to visualize your trend.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('body')}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-black/10 dark:bg-white/10 text-xs font-extrabold cursor-pointer"
                  >
                    Log Measurement
                  </button>
                </div>
              ) : (
                <ChartFrame visible={chartsVisible}>
                  {({ width, height }) => (
                    <AreaChart width={width} height={height} data={chartWeight}>
                      <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#334155' : '#cbd5e1'} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: theme === 'dark' ? '#94A3B8' : '#475569' }} />
                      <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: theme === 'dark' ? '#94A3B8' : '#475569' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0C111B',
                          borderColor: '#E11D48',
                          borderRadius: '12px',
                          color: '#F8FAFC',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="weight"
                        name="Weight (kg)"
                        stroke="#E11D48"
                        fill="#E11D48"
                        fillOpacity={0.18}
                        strokeWidth={2.5}
                      />
                    </AreaChart>
                  )}
                </ChartFrame>
              )}
            </section>
          </div>

          <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold uppercase flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[#E11D48]" />
                <span>Workout History</span>
              </h2>
              <span className="text-xs font-mono-tabular text-[#4B5B70] dark:text-[#B5C1D0]">
                {safeWorkouts.length} total
              </span>
            </div>

            {safeWorkouts.length === 0 ? (
              <div className="p-6 rounded-2xl bg-[#F1F4F8] dark:bg-[#0C111B] text-center text-xs text-[#4B5B70] dark:text-[#B5C1D0]">
                No completed workouts yet. Tap Quick Train or pick an exercise to record your first session.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {safeWorkouts.map((w, idx) => (
                  <button
                    key={w.id || `${w.dateStr}-${idx}`}
                    type="button"
                    onClick={() => setReplayWorkout(w)}
                    className="p-4 rounded-2xl bg-[#F1F4F8] dark:bg-[#0C111B] border border-black/[0.06] dark:border-white/10 hover:border-[#E11D48] text-left space-y-2 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-[#E11D48] uppercase">
                        {w.dateStr} · {w.location || 'Gym'}
                      </span>
                      <span className="font-mono-tabular text-[#4B5B70] dark:text-[#B5C1D0]">
                        {w.durationMinutes} min
                      </span>
                    </div>
                    <div className="font-display text-xl font-bold uppercase leading-tight">
                      {w.title}
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#4B5B70] dark:text-[#B5C1D0]">
                      <span>{Array.isArray(w.exercises) ? w.exercises.length : 0} exercises</span>
                      <span className="text-[#E11D48] font-bold">Tap for Breakdown →</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: GOAL GUIDES */}
      {tab === 'goallab' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {GOAL_LAB_GUIDES.map((goal) => {
              const active = goal.id === selectedGoal.id;
              return (
                <button
                  key={goal.id}
                  type="button"
                  onClick={() => setSelectedGoalId(goal.id)}
                  className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-extrabold uppercase tracking-wide cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#E11D48] text-white shadow-sm'
                      : 'bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 hover:border-[#E11D48]'
                  }`}
                >
                  {goal.title}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 p-4 space-y-4">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#E11D48]">
                  Goal Guide
                </div>
                <h2 className="font-display text-3xl font-extrabold uppercase leading-none mt-1">
                  {selectedGoal.title}
                </h2>
                <p className="text-xs text-[#4B5B70] dark:text-[#B5C1D0] mt-1">
                  {selectedGoal.tagline}
                </p>
              </div>

              <div className="rounded-2xl overflow-hidden border border-black/10 dark:border-white/10">
                <AnatomyViewer3D
                  theme={theme}
                  selectedMuscle={selectedGoal.targetMuscles?.[0] || 'chest'}
                  onSelectMuscle={(m) => jumpToMuscleExercises(muscleIdToRegion(m), m)}
                  heightClass="h-[250px]"
                  compact={true}
                  highlightLime={false}
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleStartGoalRoutine}
                  className="flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#E11D48] hover:bg-[#a9193a] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start {selectedGoal.title}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const m = (selectedGoal.targetMuscles?.[0] || 'chest') as MuscleId;
                    jumpToMuscleExercises(muscleIdToRegion(m), m);
                  }}
                  className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-black/[0.06] dark:bg-white/10 text-xs font-bold cursor-pointer"
                >
                  View Exercises
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#E11D48] flex items-center gap-1.5">
                  <Dumbbell className="w-4 h-4" />
                  <span>Train</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#4B5B70] dark:text-[#B5C1D0] leading-relaxed">
                  {(selectedGoal.train || []).map((t) => (
                    <li key={t}>• {t}</li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#E11D48] flex items-center gap-1.5">
                  <Utensils className="w-4 h-4" />
                  <span>Eat</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#4B5B70] dark:text-[#B5C1D0] leading-relaxed">
                  {(selectedGoal.eat || []).map((t) => (
                    <li key={t}>• {t}</li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Avoid</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#4B5B70] dark:text-[#B5C1D0] leading-relaxed">
                  {(selectedGoal.avoid || []).map((t) => (
                    <li key={t}>• {t}</li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#E11D48] flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-[#E11D48]" />
                  <span>Recover</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#4B5B70] dark:text-[#B5C1D0] leading-relaxed">
                  {(selectedGoal.recover || []).map((t) => (
                    <li key={t}>• {t}</li>
                  ))}
                </ul>
              </div>

              <div className="sm:col-span-2 p-4 rounded-3xl bg-[#0C111B] text-[#F5F7FA] border border-white/10 space-y-1.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#E11D48]">
                  Key Focus
                </div>
                <p className="text-xs text-[#B5C1D0] leading-relaxed">{selectedGoal.expect}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BODY MEASUREMENTS & MILESTONES */}
      {tab === 'body' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-6 rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 p-5 space-y-4">
            <h2 className="font-display text-2xl font-bold uppercase flex items-center gap-2">
              <Ruler className="w-5 h-5 text-[#E11D48]" />
              <span>Body Measurements</span>
            </h2>

            <form onSubmit={handleSaveMeasurement} className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold uppercase text-[#4B5B70] dark:text-[#B5C1D0]">Weight (kg)*</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 py-2.5 rounded-xl bg-[#F1F4F8] dark:bg-[#0C111B] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-[#4B5B70] dark:text-[#B5C1D0]">Waist (cm)</label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="Optional"
                  value={waistCm}
                  onChange={(e) => setWaistCm(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 py-2.5 rounded-xl bg-[#F1F4F8] dark:bg-[#0C111B] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-[#4B5B70] dark:text-[#B5C1D0]">Chest (cm)</label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="Optional"
                  value={chestCm}
                  onChange={(e) => setChestCm(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 py-2.5 rounded-xl bg-[#F1F4F8] dark:bg-[#0C111B] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-[#4B5B70] dark:text-[#B5C1D0]">Arm (cm)</label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="Optional"
                  value={armCm}
                  onChange={(e) => setArmCm(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 py-2.5 rounded-xl bg-[#F1F4F8] dark:bg-[#0C111B] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                />
              </div>
              <button
                type="submit"
                className="col-span-2 min-h-[46px] rounded-2xl bg-[#E11D48] hover:bg-[#a9193a] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{measSaved ? 'Saved Today!' : 'Save Measurement'}</span>
              </button>
            </form>

            <div className="space-y-2 pt-2 border-t border-black/5 dark:border-white/10 max-h-48 overflow-y-auto">
              {safeMeasurements.length === 0 ? (
                <p className="text-xs text-[#4B5B70] dark:text-[#B5C1D0]">No measurements saved yet.</p>
              ) : (
                safeMeasurements.slice(0, 6).map((m, i) => (
                  <div
                    key={m.id || i}
                    className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-[#F1F4F8] dark:bg-[#0C111B]"
                  >
                    <span className="font-bold text-[#4B5B70] dark:text-[#B5C1D0]">{m.dateStr}</span>
                    <span className="font-mono-tabular font-extrabold">
                      {m.weightKg} kg
                      {m.waistCm ? ` · Waist ${m.waistCm}cm` : ''}
                      {m.armCm ? ` · Arm ${m.armCm}cm` : ''}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="lg:col-span-6 rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-black/[0.08] dark:border-white/10 p-5 space-y-3">
            <h2 className="font-display text-2xl font-bold uppercase flex items-center gap-2">
              <Award className="w-5 h-5 text-[#E11D48]" />
              <span>Milestones</span>
            </h2>
            <div className="space-y-2.5">
              {milestones.map((m) => (
                <div
                  key={m.title}
                  className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs ${
                    m.unlocked
                      ? 'bg-[#C6F432]/15 border-[#C6F432]/45'
                      : 'bg-[#F1F4F8] dark:bg-[#0C111B] border-black/5 dark:border-white/10 opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    <CheckCircle2
                      className={`w-4 h-4 ${m.unlocked ? 'text-[#C6F432]' : 'text-[#4B5B70] dark:text-[#B5C1D0]'}`}
                    />
                    <span>{m.title}</span>
                  </div>
                  <span className="font-mono-tabular font-bold text-[#4B5B70] dark:text-[#B5C1D0]">
                    {m.detail}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* WORKOUT BREAKDOWN / REPLAY MODAL */}
      {replayWorkout && (
        <div
          className="fixed inset-0 z-50 bg-black/80 p-4 flex items-center justify-center"
          onClick={() => setReplayWorkout(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-[#FFFFFF] dark:bg-[#151D2B] border border-white/15 p-5 sm:p-6 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D48]">
                  {replayWorkout.dateStr} · {replayWorkout.splitType || 'Workout Breakdown'}
                </div>
                <h3 className="font-display text-3xl font-extrabold uppercase leading-tight mt-0.5">
                  {replayWorkout.title}
                </h3>
                <div className="text-xs text-[#4B5B70] dark:text-[#B5C1D0] flex items-center gap-3 mt-1">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#E11D48]" />
                    {replayWorkout.durationMinutes} min
                  </span>
                  <span>{Array.isArray(replayWorkout.exercises) ? replayWorkout.exercises.length : 0} exercises</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReplayWorkout(null)}
                aria-label="Close breakdown modal"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {(Array.isArray(replayWorkout.exercises) ? replayWorkout.exercises : []).map((ex, idx) => {
                const cat = lookupExerciseById(ex.exerciseId);
                const isHold = isHoldLikeExercise({
                  name: ex.name,
                  isHoldExercise: cat?.isHoldExercise,
                });
                return (
                  <div
                    key={`${ex.exerciseId}-${idx}`}
                    className="p-3 rounded-2xl bg-[#F1F4F8] dark:bg-[#0C111B] flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="font-bold">{ex.name}</div>
                    <div className="font-mono-tabular font-extrabold text-[#E11D48] whitespace-nowrap">
                      {isHold
                        ? `${ex.setsCompleted} × ${ex.repsPerSet}s hold`
                        : `${ex.setsCompleted} × ${ex.repsPerSet} reps`}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => handleRepeatWorkout(replayWorkout)}
              className="w-full min-h-[48px] rounded-2xl bg-[#E11D48] hover:bg-[#a9193a] text-white text-xs font-extrabold uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Repeat This Session</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
