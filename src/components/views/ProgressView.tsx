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
  computeLongestStreakDays,
  computeMuscleDistribution,
  computePersonalRecordsList,
  computeRecentlyTrainedMuscles,
  computeStreakDays,
  computeTotalVolumeKg,
  computeWeeklyMomentum,
  computeWorkoutLogVolumeKg,
  getDateStrOffset,
  getTodayDateStr,
  isHoldLikeExercise,
} from '../../utils/fitnessMath';
import { trackGymEvent } from '../../utils/analytics';
import {
  Award,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Dumbbell,
  Flame,
  History,
  Pencil,
  Play,
  Plus,
  Ruler,
  Share2,
  ShieldAlert,
  Target,
  Trash2,
  Trophy,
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
    inspectedExercise,
    workoutHistory,
    activeWorkoutPlan,
    measurements,
    logMeasurement,
    startQuickWorkout,
    jumpToMuscleExercises,
    openGoalLabRequested,
    setOpenGoalLabRequested,
    setTrainSubMode,
    setActiveSection,
    editWorkoutSession,
    deleteWorkoutSession,
    showToast,
    registerBackDismissHandler,
  } = useGym();

  const [tab, setTab] = useState<ProgressTab>(() => (openGoalLabRequested ? 'goallab' : 'analytics'));
  const [chartPeriod, setChartPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const [selectedGoalId, setSelectedGoalId] = useState<string>(GOAL_LAB_GUIDES[0].id);
  const [replayWorkout, setReplayWorkout] = useState<WorkoutLog | null>(null);
  const [editingWorkout, setEditingWorkout] = useState<WorkoutLog | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDuration, setEditDuration] = useState('30');
  const [editExercises, setEditExercises] = useState<WorkoutLog['exercises']>([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [selectedHistoryExerciseId, setSelectedHistoryExerciseId] = useState<string>('');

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
      if (editingWorkout) {
        setEditingWorkout(null);
        return true;
      }
      if (replayWorkout) {
        setReplayWorkout(null);
        return true;
      }
      return false;
    });
  }, [editingWorkout, replayWorkout, registerBackDismissHandler]);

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
  const longestStreakDays = useMemo(() => computeLongestStreakDays(safeWorkouts), [safeWorkouts]);
  const totalVolumeKg = useMemo(() => computeTotalVolumeKg(safeWorkouts), [safeWorkouts]);
  const muscleDistribution = useMemo(() => computeMuscleDistribution(safeWorkouts), [safeWorkouts]);
  const personalRecordsList = useMemo(
    () => computePersonalRecordsList(safeWorkouts, profile.personalRecords),
    [safeWorkouts, profile.personalRecords]
  );

  const weeklyMomentum = useMemo(
    () => computeWeeklyMomentum(safeWorkouts, activeWorkoutPlan),
    [safeWorkouts, activeWorkoutPlan]
  );
  const weeklyTarget = weeklyMomentum.targetCount;
  const weeklySessionsCount = weeklyMomentum.completedCount;
  const weeklyMinutesCount = weeklyMomentum.totalMinutes;
  const latestWorkout = safeWorkouts[0] || null;
  const weeklyPct = Math.min(100, Math.round((weeklySessionsCount / Math.max(1, weeklyTarget)) * 100));

  const consistencyCalendar30 = useMemo(() => {
    const minutesByDate = new Map<string, number>();
    for (const w of safeWorkouts) {
      if (!w?.dateStr) continue;
      minutesByDate.set(w.dateStr, (minutesByDate.get(w.dateStr) || 0) + (w.durationMinutes || 0));
    }
    const days: Array<{ dateStr: string; dayNum: string; minutes: number; isToday: boolean }> = [];
    const todayStr = getTodayDateStr();
    for (let offset = 29; offset >= 0; offset--) {
      const dateStr = getDateStrOffset(offset);
      days.push({
        dateStr,
        dayNum: dateStr.slice(8),
        minutes: minutesByDate.get(dateStr) || 0,
        isToday: dateStr === todayStr,
      });
    }
    return days;
  }, [safeWorkouts]);

  const chartWorkouts = useMemo(() => {
    if (chartPeriod === 'monthly') {
      const buckets = [
        { label: '3w ago', start: getDateStrOffset(27), end: getDateStrOffset(21) },
        { label: '2w ago', start: getDateStrOffset(20), end: getDateStrOffset(14) },
        { label: 'Last wk', start: getDateStrOffset(13), end: getDateStrOffset(7) },
        { label: 'This wk', start: getDateStrOffset(6), end: getTodayDateStr() },
      ];
      return buckets.map((b) => {
        const list = safeWorkouts.filter((w) => w.dateStr >= b.start && w.dateStr <= b.end);
        return {
          date: b.label,
          minutes: list.reduce((sum, w) => sum + Math.max(0, w.durationMinutes || 0), 0),
          exercises: list.length,
        };
      });
    }
    return safeWorkouts
      .slice(0, 8)
      .reverse()
      .map((w) => ({
        date: w.dateStr ? w.dateStr.slice(5) : 'Log',
        minutes: w.durationMinutes || 0,
        exercises: Array.isArray(w.exercises) ? w.exercises.length : 0,
      }));
  }, [safeWorkouts, chartPeriod]);

  const loggedExerciseOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const pr of personalRecordsList) {
      map.set(pr.exerciseId, pr.name);
    }
    for (const w of safeWorkouts) {
      for (const ex of Array.isArray(w.exercises) ? w.exercises : []) {
        if (!map.has(ex.exerciseId)) {
          map.set(ex.exerciseId, ex.name);
        }
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [personalRecordsList, safeWorkouts]);

  const activeLookupExerciseId =
    selectedHistoryExerciseId && loggedExerciseOptions.some((o) => o.id === selectedHistoryExerciseId)
      ? selectedHistoryExerciseId
      : loggedExerciseOptions[0]?.id || '';

  const exerciseLookupEntries = useMemo(() => {
    if (!activeLookupExerciseId) return [];
    const rows: Array<{
      dateStr: string;
      workoutTitle: string;
      setsCompleted: number;
      repsPerSet: number;
      weightKg: number;
      isHold: boolean;
    }> = [];
    for (const w of safeWorkouts) {
      for (const ex of Array.isArray(w.exercises) ? w.exercises : []) {
        if (ex.exerciseId === activeLookupExerciseId) {
          rows.push({
            dateStr: w.dateStr,
            workoutTitle: w.title,
            setsCompleted: ex.setsCompleted || 0,
            repsPerSet: ex.repsPerSet || 0,
            weightKg: ex.weightKg || 0,
            isHold: Boolean(ex.isHold || ex.movementType === 'hold'),
          });
        }
      }
    }
    return rows.slice(0, 8);
  }, [activeLookupExerciseId, safeWorkouts]);

  const activeLookupPr = useMemo(
    () => personalRecordsList.find((p) => p.exerciseId === activeLookupExerciseId) || null,
    [personalRecordsList, activeLookupExerciseId]
  );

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
        unlocked: longestStreakDays >= 3,
        detail: `${Math.min(3, longestStreakDays)}/3 days`,
      },
      {
        title: 'Weekly Target Hit',
        unlocked: weeklySessionsCount >= weeklyTarget,
        detail: `${Math.min(weeklySessionsCount, weeklyTarget)}/${weeklyTarget} this week`,
      },
    ];
  }, [safeWorkouts.length, longestStreakDays, weeklySessionsCount, weeklyTarget]);

  const handleShareWeek = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0B0F17';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#E11D48';
    ctx.fillRect(0, 0, canvas.width, 10);

    ctx.fillStyle = '#22D3EE';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('GYMAIQ · MY WEEK', 54, 72);

    ctx.fillStyle = '#F4F7FA';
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
        val: `${weeklySessionsCount} / ${weeklyTarget}`,
        accent: weeklyPct >= 100 ? '#C6F432' : '#F4F7FA',
      },
      { label: 'MINUTES THIS WEEK', val: `${weeklyMinutesCount} min`, accent: '#22D3EE' },
      {
        label: 'STREAK',
        val: `${streakDays} ${streakDays === 1 ? 'Day' : 'Days'}`,
        accent: '#E11D48',
      },
    ];

    cards.forEach((c, idx) => {
      const x = 54 + idx * 294;
      ctx.fillStyle = '#151C28';
      ctx.fillRect(x, 240, 268, 175);
      ctx.fillStyle = '#94A3B8';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(c.label, x + 22, 282);
      ctx.fillStyle = c.accent;
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText(c.val, x + 22, 355);
    });

    ctx.fillStyle = '#94A3B8';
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
            text: `Completed ${weeklySessionsCount}/${weeklyTarget} workouts this week on GYMAIQ.`,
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
      trackGymEvent('Progress Shared', { format: '16:9' });
      window.setTimeout(() => setShareNote(null), 2600);
    }, 'image/png');
  };

  const handleExportStoryCard = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 0, 1920);
    grad.addColorStop(0, '#0B0F17');
    grad.addColorStop(0.55, '#151C28');
    grad.addColorStop(1, '#0B0F17');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1920);

    ctx.fillStyle = '#E11D48';
    ctx.fillRect(0, 0, 1080, 18);

    ctx.fillStyle = '#22D3EE';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('GYMAIQ · TRAINING REPORT', 90, 140);

    ctx.fillStyle = '#F4F7FA';
    ctx.font = 'bold 88px sans-serif';
    ctx.fillText('TRAIN SMARTER.', 90, 260);
    ctx.fillStyle = '#E11D48';
    ctx.fillText('OWN EVERY REP.', 90, 360);

    const safeAthleteName =
      profile.displayName && !profile.displayName.includes('@')
        ? profile.displayName
        : 'GYMAIQ Athlete';
    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(`${safeAthleteName} · ${profile.primaryGoal}`, 90, 440);

    const stats = [
      { label: 'WEEKLY SESSIONS', val: `${weeklySessionsCount} / ${weeklyTarget}`, color: '#C6F432' },
      { label: 'STREAK / BEST', val: `${streakDays}d / ${longestStreakDays}d`, color: '#FF9F43' },
      { label: 'MINUTES THIS WEEK', val: `${weeklyMinutesCount} min`, color: '#22D3EE' },
      {
        label: 'RECORDED VOLUME',
        val: `${totalVolumeKg.toLocaleString()} kg`,
        color: '#F4F7FA',
      },
    ];

    stats.forEach((s, idx) => {
      const y = 560 + idx * 250;
      ctx.fillStyle = '#151C28';
      ctx.fillRect(90, y, 900, 210);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 3;
      ctx.strokeRect(90, y, 900, 210);
      ctx.fillStyle = '#94A3B8';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(s.label, 140, y + 74);
      ctx.fillStyle = s.color;
      ctx.font = 'bold 68px sans-serif';
      ctx.fillText(s.val, 140, y + 162);
    });

    ctx.fillStyle = '#F4F7FA';
    ctx.font = 'bold 32px sans-serif';
    ctx.fillText('TOP MUSCLE FOCUS', 90, 1630);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '30px sans-serif';
    const topMuscles =
      muscleDistribution.length > 0
        ? muscleDistribution.slice(0, 3).map((m) => `${m.region} (${m.pct}%)`).join('  ·  ')
        : 'Ready for your next training milestone';
    ctx.fillText(topMuscles, 90, 1690);

    ctx.fillStyle = '#64748B';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('gymaiq.vercel.app', 90, 1830);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'gymaiq-story-9x16.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setShareNote('Downloaded 9:16 Story PNG.');
      trackGymEvent('Progress Shared', { format: '9:16' });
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

  const openEditWorkout = (w: WorkoutLog) => {
    setDeleteConfirmId(null);
    setEditingWorkout(w);
    setEditTitle(w.title || 'Workout Session');
    setEditDuration(String(Math.max(1, w.durationMinutes || 30)));
    setEditExercises(
      (Array.isArray(w.exercises) ? w.exercises : []).map((ex) => ({
        ...ex,
        setsCompleted: Math.max(1, ex.setsCompleted || 1),
        repsPerSet: Math.max(1, ex.repsPerSet || 10),
        weightKg: Math.max(0, Number(ex.weightKg) || 0),
      }))
    );
  };

  const handleSaveWorkoutEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWorkout?.id || savingEdit || editExercises.length === 0) return;
    setSavingEdit(true);
    try {
      const durationVal = Math.max(1, Math.min(360, Math.round(Number(editDuration) || 30)));
      await editWorkoutSession(editingWorkout.id, {
        title: editTitle.trim() || editingWorkout.title,
        durationMinutes: durationVal,
        exercises: editExercises,
      });
      if (replayWorkout?.id === editingWorkout.id) {
        setReplayWorkout(null);
      }
      setEditingWorkout(null);
      showToast('Workout updated.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDeleteWorkout = async (workoutId: string) => {
    if (!workoutId) return;
    await deleteWorkoutSession(workoutId);
    setDeleteConfirmId(null);
    if (replayWorkout?.id === workoutId) {
      setReplayWorkout(null);
    }
    showToast('Workout deleted.');
  };

  return (
    <div className="space-y-4">
      {/* HEADER + KPI STRIP + SHARE / STORY EXPORT */}
      <section className="rounded-3xl bg-[#0B0F17] dark:bg-[#151C28] border border-white/10 text-[#F4F7FA] p-5 sm:p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#E11D48] flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Activity · Consistency · Personal Records</span>
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold uppercase leading-none mt-1">
              Progress
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportStoryCard}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#151C28] dark:bg-[#0B0F17] border border-white/15 hover:border-[#C6F432] text-[#F4F7FA] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#C6F432]" />
              <span>9:16 Story</span>
            </button>

            <button
              type="button"
              onClick={handleShareWeek}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>Share Week</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4">
          <div className="p-3 rounded-2xl bg-[#151C28] dark:bg-[#0B0F17] border border-white/10 text-center">
            <div className="text-[10px] font-bold uppercase text-[#94A3B8]">Sessions (This Wk)</div>
            <div
              className={`font-mono-tabular text-xl sm:text-2xl font-extrabold mt-0.5 ${
                weeklyPct >= 100 ? 'text-[#C6F432]' : 'text-[#F4F7FA]'
              }`}
            >
              {weeklySessionsCount}/{weeklyTarget}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#151C28] dark:bg-[#0B0F17] border border-white/10 text-center">
            <div className="text-[10px] font-bold uppercase text-[#94A3B8]">Total Workouts</div>
            <div className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#22D3EE] mt-0.5">
              {safeWorkouts.length}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#151C28] dark:bg-[#0B0F17] border border-white/10 text-center">
            <div className="text-[10px] font-bold uppercase text-[#94A3B8]">Streak / Best</div>
            <div className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#FF9F43] mt-0.5">
              {streakDays}d / {longestStreakDays}d
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#151C28] dark:bg-[#0B0F17] border border-white/10 text-center">
            <div className="text-[10px] font-bold uppercase text-[#94A3B8]">Recorded Volume</div>
            <div className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-[#F4F7FA] mt-0.5">
              {totalVolumeKg.toLocaleString()} kg
            </div>
          </div>
        </div>

        {/* Weekly Completion Bar (#C6F432 strictly on completed progress) */}
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#94A3B8]">
            <span>Weekly Training Completion</span>
            <span className={weeklyPct >= 100 ? 'text-[#C6F432]' : 'text-[#F4F7FA]'}>
              {weeklyPct}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#151C28] dark:bg-[#0B0F17] overflow-hidden">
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
                    : 'bg-[#151C28] dark:bg-[#0B0F17] text-[#94A3B8] hover:text-[#F4F7FA]'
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
              className="w-full text-left rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-[#E11D48]/40 hover:border-[#E11D48] p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm cursor-pointer transition-colors"
            >
              <div className="space-y-1 min-w-0">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D48]">
                  Latest Workout · {latestWorkout.dateStr}
                </div>
                <div className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA] truncate">
                  {latestWorkout.title}
                </div>
                <div className="text-xs text-[#475569] dark:text-[#94A3B8] font-mono-tabular">
                  {latestWorkout.durationMinutes} min · {Array.isArray(latestWorkout.exercises) ? latestWorkout.exercises.length : 0}{' '}
                  {(Array.isArray(latestWorkout.exercises) ? latestWorkout.exercises.length : 0) === 1 ? 'exercise' : 'exercises'} · {latestWorkout.totalSets || 0}{' '}
                  {(latestWorkout.totalSets || 0) === 1 ? 'set' : 'sets'}
                </div>
              </div>
              <span className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E11D48] text-white text-xs font-extrabold flex items-center gap-1.5 shrink-0">
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>View Breakdown</span>
              </span>
            </button>
          ) : (
            <div className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                  No Completed Workouts Yet
                </h2>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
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
          <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold uppercase">Recently Trained</h2>
              <span className="text-[11px] font-bold text-[#475569] dark:text-[#94A3B8]">
                {recentlyTrained.length} muscle groups logged
              </span>
            </div>

            {recentlyTrained.length === 0 ? (
              <div className="p-4 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs text-[#475569] dark:text-[#94A3B8] flex flex-wrap items-center justify-between gap-3">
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
                    className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/5 dark:border-white/10 hover:border-[#C6F432] text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <span className="w-2 h-2 rounded-full bg-[#C6F432]" />
                    <span>{entry.name}</span>
                    <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                      · {entry.dateStr}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 30-Day Consistency Calendar */}
            <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-bold uppercase">30-Day Consistency</h2>
                <span className="text-[11px] font-bold text-[#475569] dark:text-[#94A3B8]">
                  {consistencyCalendar30.filter((d) => d.minutes > 0).length} active days
                </span>
              </div>

              <div className="grid grid-cols-10 gap-1.5">
                {consistencyCalendar30.map((d) => (
                  <div
                    key={d.dateStr}
                    title={`${d.dateStr}: ${d.minutes > 0 ? `${d.minutes} min trained` : 'Rest / No log'}`}
                    className={`h-8 rounded-lg flex items-center justify-center font-mono-tabular text-[10px] font-extrabold transition-colors ${
                      d.minutes > 0
                        ? 'bg-[#C6F432] text-[#0B0F17]'
                        : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#64748B]'
                    } ${d.isToday ? 'ring-2 ring-[#E11D48]' : ''}`}
                  >
                    {d.dayNum}
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                <span>Past 30 days</span>
                <span className="flex items-center gap-3">
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#C6F432]" /> Trained
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm border border-[#E11D48]" /> Today
                  </span>
                </span>
              </div>
            </section>

            {/* Muscle-Group Distribution */}
            <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold uppercase">Muscle Distribution</h2>
                <span className="text-[11px] font-bold text-[#475569] dark:text-[#94A3B8]">
                  By completed sets
                </span>
              </div>

              {muscleDistribution.length === 0 ? (
                <div className="h-36 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex flex-col items-center justify-center text-center p-4 text-xs text-[#64748B]">
                  Complete workouts to see your balanced muscle split here.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {muscleDistribution.slice(0, 5).map((item, idx) => {
                    const colors = ['#E11D48', '#22D3EE', '#C6F432', '#FF9F43', '#A78BFA'];
                    const barColor = colors[idx % colors.length];
                    return (
                      <div key={item.region} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-[#0B0F17] dark:text-[#F4F7FA]">{item.region}</span>
                          <span className="font-mono-tabular text-[#64748B] dark:text-[#94A3B8]">
                            {item.sets} {item.sets === 1 ? 'set' : 'sets'} ({item.pct}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[#F4F7FA] dark:bg-[#0B0F17] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${item.pct}%`, backgroundColor: barColor }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-xl font-bold uppercase">Workout Duration</h2>
                <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17]">
                  {(['weekly', 'monthly'] as const).map((period) => (
                    <button
                      key={period}
                      type="button"
                      onClick={() => setChartPeriod(period)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold capitalize cursor-pointer ${
                        chartPeriod === period
                          ? 'bg-[#E11D48] text-white'
                          : 'text-[#64748B] dark:text-[#94A3B8]'
                      }`}
                    >
                      {period}
                    </button>
                  ))}
                </div>
              </div>

              {safeWorkouts.length === 0 ? (
                <div className="h-48 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex flex-col items-center justify-center text-center p-5 space-y-2.5">
                  <Dumbbell className="w-6 h-6 text-[#E11D48]" />
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8] max-w-xs">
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
                          backgroundColor: '#0B0F17',
                          borderColor: '#E11D48',
                          borderRadius: '12px',
                          color: '#F4F7FA',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="minutes" name="Minutes" fill="#E11D48" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  )}
                </ChartFrame>
              )}
            </section>

            <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 space-y-3">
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
                <div className="h-48 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex flex-col items-center justify-center text-center p-5 space-y-2.5">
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
                          backgroundColor: '#0B0F17',
                          borderColor: '#E11D48',
                          borderRadius: '12px',
                          color: '#F4F7FA',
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

          {/* Exercise History & Personal Records Lookup */}
          <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-bold uppercase flex items-center gap-2">
                <Trophy className="w-5 h-5 text-[#FF9F43]" />
                <span>Exercise History &amp; PRs</span>
              </h2>
              {loggedExerciseOptions.length > 0 && (
                <select
                  aria-label="Select exercise history"
                  value={activeLookupExerciseId}
                  onChange={(e) => setSelectedHistoryExerciseId(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-xs font-extrabold"
                >
                  {loggedExerciseOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {loggedExerciseOptions.length === 0 ? (
              <div className="p-4 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs text-[#64748B] flex items-center gap-2">
                <History className="w-4 h-4 text-[#22D3EE]" />
                <span>Log workouts to track personal records and exercise-by-exercise history.</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeLookupPr && (
                  <div className="p-3.5 rounded-2xl bg-[#C6F432]/15 border border-[#C6F432]/40 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#3f6212] dark:text-[#C6F432]">
                        Best Recorded Mark
                      </div>
                      <div className="font-display text-lg font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                        {activeLookupPr.name}
                      </div>
                    </div>
                    <div className="text-right font-mono-tabular">
                      <div className="text-base font-extrabold text-[#3f6212] dark:text-[#C6F432]">
                        {activeLookupPr.weightKg > 0
                          ? `${activeLookupPr.weightKg} kg × ${activeLookupPr.reps}`
                          : `${activeLookupPr.reps}${activeLookupPr.isHold ? 's hold' : activeLookupPr.reps === 1 ? ' rep' : ' reps'}`}
                      </div>
                      <div className="text-[10px] text-[#475569] dark:text-[#94A3B8]">{activeLookupPr.dateStr}</div>
                    </div>
                  </div>
                )}

                {exerciseLookupEntries.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {exerciseLookupEntries.map((entry, idx) => (
                      <div
                        key={`${entry.dateStr}-${idx}`}
                        className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold truncate">{entry.workoutTitle}</div>
                          <div className="text-[10px] text-[#475569] dark:text-[#94A3B8]">{entry.dateStr}</div>
                        </div>
                        <div className="font-mono-tabular font-extrabold text-[#0e7490] dark:text-[#22D3EE] shrink-0">
                          {entry.weightKg > 0 ? `${entry.weightKg} kg · ` : ''}
                          {entry.setsCompleted}×{entry.repsPerSet}
                          {entry.isHold ? 's' : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold uppercase flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[#E11D48]" />
                <span>Workout History</span>
              </h2>
              <span className="text-xs font-mono-tabular text-[#475569] dark:text-[#94A3B8]">
                {safeWorkouts.length} total
              </span>
            </div>

            {safeWorkouts.length === 0 ? (
              <div className="p-6 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-center text-xs text-[#475569] dark:text-[#94A3B8]">
                No completed workouts yet. Tap Quick Train or pick an exercise to record your first session.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {safeWorkouts.map((w, idx) => {
                  const vol = computeWorkoutLogVolumeKg(w);
                  const wId = w.id || '';
                  const confirmingDelete = Boolean(wId && deleteConfirmId === wId);
                  return (
                    <div
                      key={wId || `${w.dateStr}-${idx}`}
                      className="p-4 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.06] dark:border-white/10 hover:border-[#E11D48] space-y-2.5 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => setReplayWorkout(w)}
                        className="w-full text-left space-y-2 cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-[#E11D48] uppercase">
                            {w.dateStr} · {w.location || 'Gym'}
                          </span>
                          <span className="font-mono-tabular text-[#475569] dark:text-[#94A3B8]">
                            {w.durationMinutes} min{vol > 0 ? ` · ${vol.toLocaleString()} kg` : ''}
                          </span>
                        </div>
                        <div className="font-display text-xl font-bold uppercase leading-tight text-[#0B0F17] dark:text-[#F4F7FA]">
                          {w.title}
                        </div>
                        <div className="flex items-center justify-between text-xs text-[#475569] dark:text-[#94A3B8]">
                          <span>
                            {Array.isArray(w.exercises) ? w.exercises.length : 0}{' '}
                            {(Array.isArray(w.exercises) ? w.exercises.length : 0) === 1 ? 'exercise' : 'exercises'}
                          </span>
                          <span className="text-[#E11D48] font-bold">Tap for Breakdown →</span>
                        </div>
                      </button>

                      {wId && (
                        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] flex flex-wrap items-center justify-end gap-2">
                          {confirmingDelete ? (
                            <>
                              <span className="text-[11px] font-bold text-[#E11D48] mr-auto">
                                Delete workout?
                              </span>
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(null)}
                                className="min-h-[36px] px-3 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] text-xs font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleConfirmDeleteWorkout(wId)}
                                className="min-h-[36px] px-3 rounded-xl bg-[#E11D48] text-white text-xs font-extrabold cursor-pointer"
                              >
                                Confirm
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditWorkout(w)}
                                aria-label={`Edit ${w.title}`}
                                className="min-h-[36px] px-3 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/10 hover:border-[#22D3EE] text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5 text-[#22D3EE]" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(wId)}
                                aria-label={`Delete ${w.title}`}
                                className="min-h-[36px] px-3 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/10 hover:border-[#E11D48] text-xs font-bold text-[#E11D48] flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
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
                      : 'bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 hover:border-[#E11D48]'
                  }`}
                >
                  {goal.title}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-4 space-y-4">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#E11D48]">
                  Goal Guide
                </div>
                <h2 className="font-display text-3xl font-extrabold uppercase leading-none mt-1">
                  {selectedGoal.title}
                </h2>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
                  {selectedGoal.tagline}
                </p>
              </div>

              <div className="rounded-2xl overflow-hidden border border-black/10 dark:border-white/10">
                <AnatomyViewer3D
                  active={activeSection === 'progress' && tab === 'goallab' && !inspectedExercise}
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
                  className="flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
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
              <div className="p-4 rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#E11D48] flex items-center gap-1.5">
                  <Dumbbell className="w-4 h-4" />
                  <span>Train</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                  {(selectedGoal.train || []).map((t) => (
                    <li key={t}>• {t}</li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#E11D48] flex items-center gap-1.5">
                  <Utensils className="w-4 h-4" />
                  <span>Eat</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                  {(selectedGoal.eat || []).map((t) => (
                    <li key={t}>• {t}</li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#b45309] dark:text-[#FF9F43] flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Avoid</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                  {(selectedGoal.avoid || []).map((t) => (
                    <li key={t}>• {t}</li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#E11D48] flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-[#E11D48]" />
                  <span>Recover</span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                  {(selectedGoal.recover || []).map((t) => (
                    <li key={t}>• {t}</li>
                  ))}
                </ul>
              </div>

              <div className="sm:col-span-2 p-4 rounded-3xl bg-[#0B0F17] text-[#F4F7FA] border border-white/10 space-y-1.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#E11D48]">
                  Key Focus
                </div>
                <p className="text-xs text-[#94A3B8] leading-relaxed">{selectedGoal.expect}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BODY MEASUREMENTS & MILESTONES */}
      {tab === 'body' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-6 rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 space-y-4">
            <h2 className="font-display text-2xl font-bold uppercase flex items-center gap-2">
              <Ruler className="w-5 h-5 text-[#E11D48]" />
              <span>Body Measurements</span>
            </h2>

            <form onSubmit={handleSaveMeasurement} className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Weight (kg)*</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 py-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Waist (cm)</label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="Optional"
                  value={waistCm}
                  onChange={(e) => setWaistCm(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 py-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Chest (cm)</label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="Optional"
                  value={chestCm}
                  onChange={(e) => setChestCm(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 py-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Arm (cm)</label>
                <input
                  type="number"
                  step="0.5"
                  placeholder="Optional"
                  value={armCm}
                  onChange={(e) => setArmCm(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 py-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                />
              </div>
              <button
                type="submit"
                className="col-span-2 min-h-[46px] rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{measSaved ? 'Saved Today!' : 'Save Measurement'}</span>
              </button>
            </form>

            <div className="space-y-2 pt-2 border-t border-black/5 dark:border-white/10 max-h-48 overflow-y-auto">
              {safeMeasurements.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">No measurements saved yet.</p>
              ) : (
                safeMeasurements.slice(0, 6).map((m, i) => (
                  <div
                    key={m.id || i}
                    className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17]"
                  >
                    <span className="font-bold text-[#475569] dark:text-[#94A3B8]">{m.dateStr}</span>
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

          <section className="lg:col-span-6 rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 space-y-3">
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
                      : 'bg-[#F4F7FA] dark:bg-[#0B0F17] border-black/5 dark:border-white/10 opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    <CheckCircle2
                      className={`w-4 h-4 ${m.unlocked ? 'text-[#3f6212] dark:text-[#C6F432]' : 'text-[#475569] dark:text-[#94A3B8]'}`}
                    />
                    <span>{m.title}</span>
                  </div>
                  <span className="font-mono-tabular font-bold text-[#475569] dark:text-[#94A3B8]">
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
            className="w-full max-w-lg rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-white/15 p-5 sm:p-6 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto"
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
                <div className="text-xs text-[#475569] dark:text-[#94A3B8] flex items-center gap-3 mt-1">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#E11D48]" />
                    {replayWorkout.durationMinutes} min
                  </span>
                  <span>
                    {Array.isArray(replayWorkout.exercises) ? replayWorkout.exercises.length : 0}{' '}
                    {(Array.isArray(replayWorkout.exercises) ? replayWorkout.exercises.length : 0) === 1 ? 'exercise' : 'exercises'}
                  </span>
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
                    className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between gap-3 text-xs"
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

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => handleRepeatWorkout(replayWorkout)}
                className="w-full min-h-[48px] rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Repeat This Session</span>
              </button>

              {replayWorkout.id && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => openEditWorkout(replayWorkout)}
                    className="min-h-[44px] rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 text-[#22D3EE]" />
                    <span>Edit Workout</span>
                  </button>

                  {deleteConfirmId === replayWorkout.id ? (
                    <button
                      type="button"
                      onClick={() => void handleConfirmDeleteWorkout(replayWorkout.id!)}
                      className="min-h-[44px] rounded-xl bg-[#E11D48] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Confirm Delete</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(replayWorkout.id!)}
                      className="min-h-[44px] rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-xs font-extrabold text-[#E11D48] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* EDIT WORKOUT MODAL */}
      {editingWorkout && (
        <div
          className="fixed inset-0 z-50 bg-black/80 p-4 flex items-center justify-center"
          onClick={() => setEditingWorkout(null)}
        >
          <form
            onSubmit={handleSaveWorkoutEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-white/15 p-5 sm:p-6 space-y-4 shadow-2xl max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#22D3EE]">
                  Edit Completed Session · {editingWorkout.dateStr}
                </div>
                <h3 className="font-display text-2xl font-extrabold uppercase mt-0.5">
                  Update Workout Log
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingWorkout(null)}
                aria-label="Close edit workout modal"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                  Session Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                  Duration (min)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={360}
                  value={editDuration}
                  onChange={(e) => setEditDuration(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                Exercises ({editExercises.length})
              </div>
              {editExercises.map((ex, idx) => (
                <div
                  key={`${ex.exerciseId}-${idx}`}
                  className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.06] dark:border-white/10 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold truncate">{ex.name}</span>
                    {editExercises.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditExercises((prev) => prev.filter((_, rowIdx) => rowIdx !== idx))
                        }
                        aria-label={`Remove ${ex.name}`}
                        className="min-h-[32px] min-w-[32px] rounded-lg bg-[#E11D48]/10 text-[#E11D48] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#64748B]">Sets</label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={ex.setsCompleted}
                        onChange={(e) => {
                          const v = Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1)));
                          setEditExercises((prev) =>
                            prev.map((row, rIdx) => (rIdx === idx ? { ...row, setsCompleted: v } : row))
                          );
                        }}
                        className="w-full min-h-[38px] mt-0.5 px-2.5 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/10 text-xs font-mono-tabular font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#64748B]">
                        {ex.isHold || ex.movementType === 'hold' ? 'Sec' : 'Reps'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={ex.repsPerSet}
                        onChange={(e) => {
                          const v = Math.max(1, Math.min(200, Math.round(Number(e.target.value) || 1)));
                          setEditExercises((prev) =>
                            prev.map((row, rIdx) => (rIdx === idx ? { ...row, repsPerSet: v } : row))
                          );
                        }}
                        className="w-full min-h-[38px] mt-0.5 px-2.5 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/10 text-xs font-mono-tabular font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#64748B]">Weight (kg)</label>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        step={0.5}
                        value={ex.weightKg ?? 0}
                        onChange={(e) => {
                          const v = Math.max(0, Math.min(1000, Number(e.target.value) || 0));
                          setEditExercises((prev) =>
                            prev.map((row, rIdx) => (rIdx === idx ? { ...row, weightKg: v } : row))
                          );
                        }}
                        className="w-full min-h-[38px] mt-0.5 px-2.5 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/10 text-xs font-mono-tabular font-bold"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setEditingWorkout(null)}
                className="min-h-[46px] rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit || editExercises.length === 0}
                className="min-h-[46px] rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold uppercase tracking-wide cursor-pointer disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
