import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  addBodyMeasurement,
  addNutritionLog,
  auth,
  createUserProfile,
  ensureUserProfile,
  formatFirebaseAuthError,
  isFirebaseConfigured,
  logWorkoutSession,
  removeNutritionLog,
  removeWorkoutSession,
  saveCoachMessage,
  saveWorkoutPlan,
  sendEmailPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  subscribeCoachMessages,
  subscribeMeasurements,
  subscribeNutritionLogs,
  subscribeUserProfile,
  subscribeWorkoutPlans,
  subscribeWorkouts,
  updateUserProfileFields,
  updateWorkoutSession,
} from '../services/firebase';
import {
  ActiveWorkoutSession,
  AppSection,
  BodyMeasurement,
  CoachGender,
  CoachLanguage,
  CoachMealItem,
  CoachMessage,
  CoachMuscleFocus,
  Exercise,
  ExtraUserPrefs,
  MuscleId,
  MuscleRegion,
  NutritionLog,
  TrainLocationMode,
  TrainSubMode,
  UserProfile,
  WorkoutLog,
  WorkoutPlan,
  WorkoutSessionExercise,
} from '../types/gym';
import { resolveExerciseById } from '../data/exercises';
import {
  computeStreakDays,
  generateWeeklySchedule,
  getTodayDateStr,
  isHoldLikeExercise,
  isZeroEquipmentExercise,
  recomputePersonalRecordsFromHistory,
  rescheduleMissedDay,
} from '../utils/fitnessMath';
import { trackGymEvent } from '../utils/analytics';

const SECTION_TO_PATH: Record<AppSection, string> = {
  today: '/',
  train: '/train',
  coach: '/ai-coach',
  progress: '/progress',
  profile: '/profile',
};

function parseSectionFromPathname(pathname: string): AppSection {
  const clean = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/train') return 'train';
  if (clean === '/ai-coach' || clean === '/coach') return 'coach';
  if (clean === '/progress') return 'progress';
  if (clean === '/profile') return 'profile';
  return 'today';
}

export interface WorkoutCompletionSummary {
  completedSetsTotal: number;
  plannedSetsTotal: number;
  completedExercisesCount: number;
  skippedExercisesCount: number;
  totalExercisesCount: number;
  hasAnyCompletedSet: boolean;
  isFullyCompleted: boolean;
}

interface RichCoachExtras {
  mealPlan?: CoachMealItem[];
  hydrationTip?: string;
  muscleFocus?: CoachMuscleFocus;
  isError?: boolean;
}

interface NavSnapshot {
  section: AppSection;
  trainSubMode: TrainSubMode;
  trainLocation: TrainLocationMode;
  selectedMuscleRegion: MuscleRegion | 'All';
  selectedAnatomyMuscle: MuscleId;
  arenaSelectedMuscle: MuscleId | null;
  exerciseIndex?: number;
}

const DEFAULT_GUEST_PROFILE: UserProfile = {
  userId: 'guest-athlete',
  displayName: 'Athlete',
  age: 26,
  heightCm: 175,
  weightKg: 72,
  gender: 'Male',
  experienceLevel: 'Intermediate',
  primaryGoal: 'Build muscle',
  trainingLocation: 'Both',
  equipment: [],
  daysPerWeek: 4,
  weeklyTarget: 4,
  sessionDurationMin: 40,
  dietaryPreference: 'Balanced High-Protein',
  allergies: '',
  limitations: '',
  theme: 'dark',
  xp: 0,
  streakDays: 0,
  savedExerciseIds: [],
  sorenessMap: {},
  personalRecords: {},
  onboardingComplete: true,
};

const MAX_IDLE_ELAPSED_RECOVERY_SEC = 10 * 60;

interface GymContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  isFirebaseConfigured: boolean;
  isGuest: boolean;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  profile: UserProfile;
  coachMessages: CoachMessage[];
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  activeSection: AppSection;
  setActiveSection: (s: AppSection, options?: { pushHistory?: boolean }) => void;
  openProfileFromCurrent: () => void;
  trainSubMode: TrainSubMode;
  setTrainSubMode: (mode: TrainSubMode, options?: { pushHistory?: boolean }) => void;
  trainLocation: TrainLocationMode;
  setTrainLocation: (loc: TrainLocationMode) => void;
  selectedMuscleRegion: MuscleRegion | 'All';
  setSelectedMuscleRegion: (region: MuscleRegion | 'All') => void;
  selectedAnatomyMuscle: MuscleId;
  setSelectedAnatomyMuscle: (m: MuscleId) => void;
  arenaSelectedMuscle: MuscleId | null;
  setArenaSelectedMuscle: (m: MuscleId | null) => void;
  jumpToMuscleExercises: (region: MuscleRegion, muscleId?: MuscleId) => void;
  muscleFilterJumpNonce: number;
  openGoalLabRequested: boolean;
  setOpenGoalLabRequested: (v: boolean) => void;
  openFoodLogRequested: boolean;
  setOpenFoodLogRequested: (v: boolean) => void;
  inspectedExercise: Exercise | null;
  setInspectedExercise: (ex: Exercise | null) => void;
  openExerciseDemo: (ex: Exercise) => void;
  trainScrollTopRef: React.MutableRefObject<number>;
  canGoBack: boolean;
  goBack: () => boolean;
  registerBackDismissHandler: (id: string, handler: () => boolean) => () => void;
  scannedEquipment: string[];
  setScannedEquipment: (items: string[]) => void;
  detectedGearLabels: string[];
  setDetectedGearLabels: (labels: string[]) => void;
  pendingCoachPrompt: string | null;
  pendingCoachExercise: WorkoutSessionExercise | null;
  clearPendingCoachPrompt: () => void;
  openCoachWithPrompt: (prompt: string, currentExercise?: WorkoutSessionExercise | null) => void;
  voiceCoachEnabled: boolean;
  setVoiceCoachEnabled: (v: boolean) => void;
  coachGender: CoachGender;
  setCoachGender: (g: CoachGender) => void;
  coachLanguage: CoachLanguage;
  setCoachLanguage: (lang: CoachLanguage) => void;
  recentlyViewedExerciseIds: string[];
  loginWithGoogle: () => Promise<boolean>;
  loginWithEmail: (email: string, password: string) => Promise<boolean>;
  registerWithEmail: (email: string, password: string, displayName?: string) => Promise<boolean>;
  resetPassword: (email: string) => Promise<boolean>;
  logout: () => Promise<void>;
  toggleSavedExercise: (exerciseId: string) => Promise<void>;
  updateOnboardingProfile: (updates: Partial<UserProfile>) => Promise<void>;
  updateSoreness: (muscleId: MuscleId, level: number) => Promise<void>;
  appendCoachMessage: (msg: Omit<CoachMessage, 'id' | 'userId' | 'createdAt'>) => Promise<void>;
  activeWorkout: ActiveWorkoutSession | null;
  startQuickWorkout: (
    exercises: Array<Exercise | WorkoutSessionExercise>,
    title?: string,
    location?: 'Gym' | 'Home',
    splitType?: string
  ) => void;
  addExerciseToWorkout: (exercise: Exercise) => void;
  toggleWorkoutPause: () => void;
  setRestTimer: (seconds: number | null) => void;
  updateActiveWorkout: (updater: (prev: ActiveWorkoutSession) => ActiveWorkoutSession) => void;
  replaceExerciseInActiveWorkout: (index: number, replacement: Exercise) => void;
  discardActiveWorkout: () => void;
  getWorkoutCompletionSummary: () => WorkoutCompletionSummary;
  completeActiveWorkout: (summaryOverride?: {
    durationMinutes?: number;
    estimatedCalories?: number;
  }) => Promise<{ log: WorkoutLog; newPrs: string[]; earnedXp: number } | null>;
  workoutHistory: WorkoutLog[];
  editWorkoutSession: (
    id: string,
    updates: {
      title: string;
      durationMinutes: number;
      exercises: WorkoutLog['exercises'];
    }
  ) => Promise<void>;
  deleteWorkoutSession: (id: string) => Promise<void>;
  nutritionLogs: NutritionLog[];
  logNutritionEntry: (entry: Omit<NutritionLog, 'id' | 'userId' | 'createdAt'>) => Promise<void>;
  editNutritionEntry: (
    id: string,
    updates: Partial<
      Pick<
        NutritionLog,
        'foodName' | 'mealType' | 'servingLabel' | 'calories' | 'proteinG' | 'carbsG' | 'fatsG' | 'waterMl'
      >
    >
  ) => Promise<void>;
  deleteNutritionEntry: (id: string) => Promise<void>;
  measurements: BodyMeasurement[];
  logMeasurement: (entry: Omit<BodyMeasurement, 'id' | 'userId' | 'createdAt'>) => Promise<void>;
  activeWorkoutPlan: WorkoutPlan | null;
  regenerateWorkoutPlan: (customProfile?: UserProfile) => Promise<void>;
  applyCustomPlan: (plan: Omit<WorkoutPlan, 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  rescheduleMissedSession: (missedDayLabel: string, targetDayLabel: string) => Promise<void>;
  authError: string | null;
  setAuthError: (msg: string | null) => void;
  cloudSyncError: string | null;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  extraPrefs: ExtraUserPrefs;
  updateExtraPrefs: (updates: Partial<ExtraUserPrefs>) => void;
  toggleFoodPreference: (foodId: string, kind: 'like' | 'dislike' | 'favorite') => void;
}

const GymContext = createContext<GymContextValue | null>(null);

function scopedStorageKey(scope: string, name: string): string {
  const safeScope = (scope || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `gymaiq_${safeScope}_${name}`;
}

const DEFAULT_EXTRA_PREFS: ExtraUserPrefs = {
  likedFoodIds: [],
  dislikedFoodIds: [],
  favoriteFoodIds: [],
};

function normalizeExtraPrefs(raw: Partial<ExtraUserPrefs> | null | undefined): ExtraUserPrefs {
  const safe = raw && typeof raw === 'object' ? raw : {};
  const cleanIds = (arr: unknown) =>
    Array.isArray(arr) ? arr.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, 60) : [];
  return {
    likedFoodIds: cleanIds(safe.likedFoodIds),
    dislikedFoodIds: cleanIds(safe.dislikedFoodIds),
    favoriteFoodIds: cleanIds(safe.favoriteFoodIds),
    waterTargetMl:
      typeof safe.waterTargetMl === 'number' && safe.waterTargetMl >= 1200 && safe.waterTargetMl <= 6000
        ? Math.round(safe.waterTargetMl)
        : undefined,
    onboardingDismissed: Boolean(safe.onboardingDismissed),
  };
}

function readStoredJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : (parsed as T);
  } catch {
    return fallback;
  }
}

function writeStoredJson(key: string, value: unknown) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues
  }
}

function normalizeProfile(
  raw: Partial<UserProfile> | null | undefined,
  themeOverride?: 'dark' | 'light'
): UserProfile {
  const safe = raw && typeof raw === 'object' ? raw : {};
  const equipment = Array.isArray(safe.equipment)
    ? safe.equipment.filter((item): item is string => typeof item === 'string' && item.trim().length > 0 && item !== 'All equipment')
    : [];
  const savedExerciseIds = Array.isArray(safe.savedExerciseIds)
    ? safe.savedExerciseIds.filter((id): id is string => typeof id === 'string')
    : [];
  const sorenessMap =
    safe.sorenessMap && typeof safe.sorenessMap === 'object' && !Array.isArray(safe.sorenessMap)
      ? safe.sorenessMap
      : {};
  const personalRecords =
    safe.personalRecords && typeof safe.personalRecords === 'object' && !Array.isArray(safe.personalRecords)
      ? safe.personalRecords
      : {};

  const daysPerWeek = Number.isFinite(Number(safe.daysPerWeek))
    ? Math.max(1, Math.min(7, Number(safe.daysPerWeek)))
    : 4;

  const validExp = ['Beginner', 'Intermediate', 'Advanced'].includes(String(safe.experienceLevel))
    ? (safe.experienceLevel as UserProfile['experienceLevel'])
    : 'Intermediate';
  const validGoals = [
    'Build muscle',
    'Lose body fat',
    'Build strength',
    'Improve endurance',
    'Gain healthy weight',
    'General fitness',
  ];
  const validGoal = validGoals.includes(String(safe.primaryGoal))
    ? (safe.primaryGoal as UserProfile['primaryGoal'])
    : 'Build muscle';
  const rawLoc = String(safe.trainingLocation || '');
  const validLoc: UserProfile['trainingLocation'] =
    rawLoc === 'Home'
      ? 'Home'
      : rawLoc === 'Commercial gym' || rawLoc === 'Gym'
        ? 'Commercial gym'
        : 'Both';

  return {
    ...DEFAULT_GUEST_PROFILE,
    ...safe,
    displayName: typeof safe.displayName === 'string' && safe.displayName.trim() ? safe.displayName : 'Athlete',
    experienceLevel: validExp,
    primaryGoal: validGoal,
    trainingLocation: validLoc,
    equipment,
    savedExerciseIds,
    sorenessMap,
    personalRecords,
    allergies: typeof safe.allergies === 'string' ? safe.allergies : '',
    limitations: typeof safe.limitations === 'string' ? safe.limitations : '',
    xp: Number.isFinite(Number(safe.xp)) ? Math.max(0, Number(safe.xp)) : 0,
    streakDays: Number.isFinite(Number(safe.streakDays)) ? Math.max(0, Number(safe.streakDays)) : 0,
    daysPerWeek,
    weeklyTarget: Number.isFinite(Number(safe.weeklyTarget))
      ? Math.max(1, Math.min(7, Number(safe.weeklyTarget)))
      : daysPerWeek,
    sessionDurationMin: Number.isFinite(Number(safe.sessionDurationMin))
      ? Math.max(10, Math.min(180, Number(safe.sessionDurationMin)))
      : 40,
    theme: themeOverride || (safe.theme === 'light' ? 'light' : 'dark'),
  };
}

function normalizeWorkoutLogs(raw: unknown): WorkoutLog[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is WorkoutLog => Boolean(item && typeof item === 'object'))
    .map((w) => ({
      ...w,
      title: typeof w.title === 'string' && w.title ? w.title : 'Workout Session',
      durationMinutes: Math.max(1, Math.min(180, Number(w.durationMinutes) || 20)),
      estimatedCalories: Number(w.estimatedCalories) || 0,
      totalSets: Number(w.totalSets) || 1,
      totalReps: Number(w.totalReps) || 1,
      targetMuscles: Array.isArray(w.targetMuscles) ? w.targetMuscles : ['full body'],
      exercises: Array.isArray(w.exercises) ? w.exercises : [],
      dateStr: typeof w.dateStr === 'string' && w.dateStr ? w.dateStr : getTodayDateStr(),
    }));
}

function normalizeWorkoutPlans(raw: unknown): WorkoutPlan[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is WorkoutPlan => Boolean(item && typeof item === 'object'))
    .map((p) => ({
      ...p,
      title: typeof p.title === 'string' && p.title ? p.title : 'Training Split',
      splitType: typeof p.splitType === 'string' && p.splitType ? p.splitType : 'Custom',
      daysPerWeek: Number(p.daysPerWeek) || 4,
      active: Boolean(p.active ?? true),
      schedule: Array.isArray(p.schedule)
        ? p.schedule
            .filter((d) => Boolean(d && typeof d === 'object'))
            .map((d) => ({
              dayLabel: typeof d.dayLabel === 'string' ? d.dayLabel : 'Mon',
              focus: typeof d.focus === 'string' ? d.focus : 'Workout',
              isRest: Boolean(d.isRest),
              exerciseIds: Array.isArray(d.exerciseIds) ? d.exerciseIds : [],
              durationMinutes: typeof d.durationMinutes === 'number' ? d.durationMinutes : undefined,
            }))
        : [],
    }));
}

function normalizeNutritionLogs(raw: unknown): NutritionLog[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is NutritionLog => Boolean(item && typeof item === 'object'));
}

function normalizeMeasurements(raw: unknown): BodyMeasurement[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is BodyMeasurement => Boolean(item && typeof item === 'object'));
}

function normalizeActiveWorkout(raw: unknown): ActiveWorkoutSession | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Partial<ActiveWorkoutSession>;
  const exercises = Array.isArray(candidate.exercises) ? candidate.exercises : [];
  if (exercises.length === 0) return null;

  const now = Date.now();
  const baseElapsed = Math.max(0, Math.min(MAX_IDLE_ELAPSED_RECOVERY_SEC * 6, Number(candidate.activeElapsedSec) || 0));
  const isPaused = Boolean(candidate.isPaused);
  const lastResumedAtMs = typeof candidate.lastResumedAtMs === 'number' ? candidate.lastResumedAtMs : null;

  let recoveredElapsed = baseElapsed;
  if (!isPaused && lastResumedAtMs && now > lastResumedAtMs) {
    const deltaSec = Math.floor((now - lastResumedAtMs) / 1000);
    // Do not accumulate hours when the browser tab was closed or sleeping overnight
    if (deltaSec <= MAX_IDLE_ELAPSED_RECOVERY_SEC) {
      recoveredElapsed += deltaSec;
    }
  }

  const normalizedExercises: WorkoutSessionExercise[] = exercises.map((ex) => {
    const catalogMatch = resolveExerciseById(ex.exerciseId);
    const isHold = isHoldLikeExercise({
      exerciseId: ex.exerciseId,
      name: ex.name,
      isHoldExercise: ex.isHoldExercise ?? catalogMatch?.isHoldExercise,
      movementType: ex.movementType,
    });
    const safeReps = isHold
      ? Math.max(15, ex.durationSeconds || (ex.reps >= 10 ? ex.reps : catalogMatch?.defaultReps || 30))
      : Math.max(1, ex.reps || catalogMatch?.defaultReps || 10);
    return {
      ...ex,
      reps: safeReps,
      movementType: isHold ? 'hold' : 'reps',
      durationSeconds: isHold ? safeReps : undefined,
      isHoldExercise: isHold,
    };
  });

  const restEndAtMs =
    typeof candidate.restEndAtMs === 'number' && candidate.restEndAtMs > now ? candidate.restEndAtMs : null;

  return {
    id: typeof candidate.id === 'string' ? candidate.id : `ws-${now}`,
    title: typeof candidate.title === 'string' ? candidate.title : 'Workout Session',
    splitType: typeof candidate.splitType === 'string' ? candidate.splitType : 'Custom',
    location: candidate.location === 'Home' ? 'Home' : 'Gym',
    exercises: normalizedExercises,
    currentIndex: Math.max(0, Math.min(normalizedExercises.length - 1, Number(candidate.currentIndex) || 0)),
    startedAtMs: Number(candidate.startedAtMs) || now,
    activeElapsedSec: recoveredElapsed,
    lastResumedAtMs: isPaused ? null : now,
    isPaused,
    restEndAtMs,
    restTotalSec: Number(candidate.restTotalSec) || 45,
  };
}

export const GymProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(() => !isFirebaseConfigured);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile>(() => {
    const savedTheme =
      typeof window !== 'undefined' && window.localStorage.getItem('gymaiq_theme_v3') === 'light'
        ? 'light'
        : 'dark';
    const storedGuestProfile = readStoredJson<Partial<UserProfile>>('gymaiq_guest_profile', {});
    return normalizeProfile(storedGuestProfile, savedTheme);
  });

  const [coachMessages, setCoachMessages] = useState<CoachMessage[]>([]);
  const richExtrasByContentRef = useRef<Map<string, RichCoachExtras>>(new Map());
  const completingWorkoutRef = useRef(false);

  const [activeSection, setActiveSectionState] = useState<AppSection>(() => {
    if (typeof window === 'undefined') return 'today';
    return parseSectionFromPathname(window.location.pathname);
  });
  const [trainSubMode, setTrainSubModeState] = useState<TrainSubMode>('exercises');
  const [trainLocation, setTrainLocation] = useState<TrainLocationMode>(() =>
    profile.trainingLocation === 'Home' ? 'Home' : 'Gym'
  );
  const [selectedMuscleRegion, setSelectedMuscleRegion] = useState<MuscleRegion | 'All'>('All');
  const [selectedAnatomyMuscle, setSelectedAnatomyMuscle] = useState<MuscleId>('chest');
  const [arenaSelectedMuscle, setArenaSelectedMuscle] = useState<MuscleId | null>(null);
  const [muscleFilterJumpNonce, setMuscleFilterJumpNonce] = useState<number>(0);
  const [openGoalLabRequested, setOpenGoalLabRequested] = useState(false);
  const [openFoodLogRequested, setOpenFoodLogRequested] = useState(false);
  const [inspectedExercise, setInspectedExerciseState] = useState<Exercise | null>(null);
  const trainScrollTopRef = useRef<number>(0);

  const [navStack, setNavStack] = useState<NavSnapshot[]>([]);
  const backHandlersRef = useRef<Array<{ id: string; handler: () => boolean }>>([]);
  const ignorePopStateRef = useRef(false);

  const [voiceCoachEnabled, setVoiceCoachEnabled] = useState<boolean>(() =>
    Boolean(readStoredJson<boolean>('gymaiq_voice_coach', false))
  );
  const [coachGender, setCoachGenderState] = useState<CoachGender>(() => {
    if (typeof window === 'undefined') return 'male';
    return window.localStorage.getItem('gymaiq_coach_gender') === 'female' ? 'female' : 'male';
  });
  const [coachLanguage] = useState<CoachLanguage>('en');
  const storageScope = firebaseUser?.uid || 'guest';

  const [recentlyViewedExerciseIds, setRecentlyViewedExerciseIds] = useState<string[]>(() => {
    const parsed = readStoredJson<string[]>(scopedStorageKey('guest', 'recent_exercises'), []);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string').slice(0, 12) : [];
  });

  const [scannedEquipment, setScannedEquipmentState] = useState<string[]>(() => {
    const parsed = readStoredJson<string[]>(scopedStorageKey('guest', 'scanned_eq'), []);
    return Array.isArray(parsed)
      ? parsed.filter((item) => item && item !== 'All equipment')
      : [];
  });

  const [activeWorkout, setActiveWorkout] = useState<ActiveWorkoutSession | null>(() =>
    normalizeActiveWorkout(readStoredJson<unknown>(scopedStorageKey('guest', 'active_workout'), null))
  );

  const [workoutHistory, setWorkoutHistory] = useState<WorkoutLog[]>(() =>
    normalizeWorkoutLogs(readStoredJson<unknown>(scopedStorageKey('guest', 'workout_history'), []))
  );

  const [nutritionLogs, setNutritionLogs] = useState<NutritionLog[]>(() =>
    normalizeNutritionLogs(readStoredJson<unknown>(scopedStorageKey('guest', 'nutrition_logs'), []))
  );

  const [measurements, setMeasurements] = useState<BodyMeasurement[]>(() =>
    normalizeMeasurements(readStoredJson<unknown>(scopedStorageKey('guest', 'measurements'), []))
  );

  const [workoutPlans, setWorkoutPlans] = useState<WorkoutPlan[]>(() =>
    normalizeWorkoutPlans(readStoredJson<unknown>(scopedStorageKey('guest', 'plans'), []))
  );

  const [extraPrefs, setExtraPrefs] = useState<ExtraUserPrefs>(() =>
    normalizeExtraPrefs(readStoredJson<Partial<ExtraUserPrefs>>(scopedStorageKey('guest', 'extra_prefs'), DEFAULT_EXTRA_PREFS))
  );

  const [detectedGearLabels, setDetectedGearLabels] = useState<string[]>([]);
  const [pendingCoachPrompt, setPendingCoachPrompt] = useState<string | null>(null);
  const [pendingCoachExercise, setPendingCoachExercise] = useState<WorkoutSessionExercise | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const theme = profile.theme || 'dark';

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3400);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('gymaiq_theme_v3', theme);
  }, [theme]);

  useEffect(() => {
    writeStoredJson('gymaiq_voice_coach', voiceCoachEnabled);
  }, [voiceCoachEnabled]);

  useEffect(() => {
    trackGymEvent('Section Viewed', { section: activeSection });
  }, [activeSection]);

  const setCoachGender = (g: CoachGender) => {
    setCoachGenderState(g);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('gymaiq_coach_gender', g);
    }
  };

  const setCoachLanguage = (_lang: CoachLanguage) => {
    // App language is standardized on English
  };

  const updateExtraPrefs = useCallback(
    (updates: Partial<ExtraUserPrefs>) => {
      setExtraPrefs((prev) => {
        const next = normalizeExtraPrefs({ ...prev, ...updates });
        writeStoredJson(scopedStorageKey(storageScope, 'extra_prefs'), next);
        return next;
      });
    },
    [storageScope]
  );

  const toggleFoodPreference = useCallback(
    (foodId: string, kind: 'like' | 'dislike' | 'favorite') => {
      setExtraPrefs((prev) => {
        const liked = new Set(prev.likedFoodIds);
        const disliked = new Set(prev.dislikedFoodIds);
        const favs = new Set(prev.favoriteFoodIds);
        if (kind === 'like') {
          if (liked.has(foodId)) liked.delete(foodId);
          else {
            liked.add(foodId);
            disliked.delete(foodId);
          }
        } else if (kind === 'dislike') {
          if (disliked.has(foodId)) disliked.delete(foodId);
          else {
            disliked.add(foodId);
            liked.delete(foodId);
            favs.delete(foodId);
          }
        } else {
          if (favs.has(foodId)) favs.delete(foodId);
          else {
            favs.add(foodId);
            disliked.delete(foodId);
          }
        }
        const next = normalizeExtraPrefs({
          ...prev,
          likedFoodIds: Array.from(liked),
          dislikedFoodIds: Array.from(disliked),
          favoriteFoodIds: Array.from(favs),
        });
        writeStoredJson(scopedStorageKey(storageScope, 'extra_prefs'), next);
        return next;
      });
    },
    [storageScope]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const key = scopedStorageKey(storageScope, 'active_workout');
    if (activeWorkout) {
      window.localStorage.setItem(key, JSON.stringify(activeWorkout));
    } else {
      window.localStorage.removeItem(key);
    }
  }, [activeWorkout, storageScope]);

  //Foreground active workout timer safety (pause recovery gap when hidden > 2 min)
  useEffect(() => {
    const onVisibilityChange = () => {
      if (!activeWorkout || activeWorkout.isPaused) return;
      const now = Date.now();
      if (document.visibilityState === 'hidden') {
        const added = activeWorkout.lastResumedAtMs
          ? Math.max(0, Math.min(180, Math.floor((now - activeWorkout.lastResumedAtMs) / 1000)))
          : 0;
        setActiveWorkout((prev) =>
          prev
            ? {
                ...prev,
                activeElapsedSec: (prev.activeElapsedSec || 0) + added,
                lastResumedAtMs: now,
              }
            : prev
        );
      } else if (document.visibilityState === 'visible') {
        setActiveWorkout((prev) => (prev ? { ...prev, lastResumedAtMs: now } : prev));
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [activeWorkout]);

  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const buildInitialProfilePayload = useCallback(
    (user: User): Omit<UserProfile, 'userId' | 'createdAt' | 'updatedAt'> => ({
      displayName: user.displayName || 'GYMAIQ Athlete',
      photoUrl: user.photoURL || undefined,
      age: profile.age || 26,
      heightCm: profile.heightCm || 175,
      weightKg: profile.weightKg || 72,
      gender: profile.gender || 'Male',
      experienceLevel: profile.experienceLevel || 'Intermediate',
      primaryGoal: profile.primaryGoal || 'Build muscle',
      trainingLocation: profile.trainingLocation || 'Both',
      equipment: [],
      daysPerWeek: profile.daysPerWeek || 4,
      weeklyTarget: profile.weeklyTarget || profile.daysPerWeek || 4,
      sessionDurationMin: profile.sessionDurationMin || 40,
      dietaryPreference: profile.dietaryPreference || 'Balanced High-Protein',
      allergies: profile.allergies || '',
      limitations: profile.limitations || '',
      theme: profile.theme,
      xp: 0,
      streakDays: 0,
      savedExerciseIds: [],
      sorenessMap: {},
      personalRecords: {},
      onboardingComplete: true,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    if (!authReady) return;
    const scope = firebaseUser?.uid || 'guest';
    const parsedRecent = readStoredJson<string[]>(scopedStorageKey(scope, 'recent_exercises'), []);
    setRecentlyViewedExerciseIds(
      Array.isArray(parsedRecent) ? parsedRecent.filter((id) => typeof id === 'string').slice(0, 12) : []
    );
    setExtraPrefs(
      normalizeExtraPrefs(
        readStoredJson<Partial<ExtraUserPrefs>>(scopedStorageKey(scope, 'extra_prefs'), DEFAULT_EXTRA_PREFS)
      )
    );
    setActiveWorkout(
      normalizeActiveWorkout(readStoredJson<unknown>(scopedStorageKey(scope, 'active_workout'), null))
    );

    if (!firebaseUser) {
      setCloudSyncError(null);
      setCoachMessages([]);
      setWorkoutHistory(normalizeWorkoutLogs(readStoredJson<unknown>(scopedStorageKey('guest', 'workout_history'), [])));
      setNutritionLogs(normalizeNutritionLogs(readStoredJson<unknown>(scopedStorageKey('guest', 'nutrition_logs'), [])));
      setMeasurements(normalizeMeasurements(readStoredJson<unknown>(scopedStorageKey('guest', 'measurements'), [])));
      setWorkoutPlans(normalizeWorkoutPlans(readStoredJson<unknown>(scopedStorageKey('guest', 'plans'), [])));
      const guestEq = readStoredJson<string[]>(scopedStorageKey('guest', 'scanned_eq'), []);
      setScannedEquipmentState(Array.isArray(guestEq) ? guestEq.filter((item) => item && item !== 'All equipment') : []);
      setProfile((prev) =>
        normalizeProfile(readStoredJson<Partial<UserProfile>>('gymaiq_guest_profile', {}), prev.theme)
      );
      return;
    }

    const uid = firebaseUser.uid;
    let firstProfileCheck = true;

    // Reset transient local arrays before live Firestore snapshots populate for this account
    setCloudSyncError(null);
    setWorkoutHistory([]);
    setNutritionLogs([]);
    setMeasurements([]);
    setCoachMessages([]);
    setWorkoutPlans([]);
    setScannedEquipmentState([]);

    let syncErrorNotified = false;
    const handleSyncError = () => {
      if (syncErrorNotified) return;
      syncErrorNotified = true;
      setCloudSyncError(
        'Cloud sync returned permission-denied on gymaiq-app. Publish firestore.rules to database ai-studio-461122e1-bd04-4ccf-8918-5cf685cf54c8 in Firebase Console.'
      );
      showToast('Cloud sync is paused until Firestore rules are published on gymaiq-app; local progress remains saved.');
    };

    const unsubProfile = subscribeUserProfile(
      uid,
      (remoteProfile) => {
        if (remoteProfile) {
          setCloudSyncError(null);
          setProfile((prev) => normalizeProfile(remoteProfile, prev.theme));
          setScannedEquipmentState(Array.isArray(remoteProfile.equipment) ? remoteProfile.equipment : []);
        } else if (firstProfileCheck) {
          createUserProfile(uid, buildInitialProfilePayload(firebaseUser)).catch(() => {
            handleSyncError();
          });
        }
        firstProfileCheck = false;
      },
      () => {
        handleSyncError();
      }
    );

    const unsubCoach = subscribeCoachMessages(
      uid,
      (msgs) => {
        const safeMsgs = Array.isArray(msgs) ? msgs : [];
        const enriched = safeMsgs.map((m) => {
          const key = `${m.role}::${(m.content || '').slice(0, 120)}`;
          const extra = richExtrasByContentRef.current.get(key);
          return extra ? { ...m, ...extra } : m;
        });
        setCoachMessages(enriched);
      },
      () => {
        handleSyncError();
      }
    );

    const unsubWorkouts = subscribeWorkouts(
      uid,
      (logs) => setWorkoutHistory(normalizeWorkoutLogs(logs)),
      handleSyncError
    );
    const unsubNutrition = subscribeNutritionLogs(
      uid,
      (logs) => setNutritionLogs(normalizeNutritionLogs(logs)),
      handleSyncError
    );
    const unsubMeas = subscribeMeasurements(
      uid,
      (items) => setMeasurements(normalizeMeasurements(items)),
      handleSyncError
    );
    const unsubPlans = subscribeWorkoutPlans(
      uid,
      (plans) => setWorkoutPlans(normalizeWorkoutPlans(plans)),
      handleSyncError
    );

    return () => {
      unsubProfile();
      unsubCoach();
      unsubWorkouts();
      unsubNutrition();
      unsubMeas();
      unsubPlans();
    };
  }, [authReady, firebaseUser, showToast, buildInitialProfilePayload]);

  // --- Navigation History & Browser Back Behavior ---
  const pushBrowserHistoryMarker = useCallback((targetSection?: AppSection) => {
    if (typeof window === 'undefined') return;
    try {
      const nextUrl = targetSection ? SECTION_TO_PATH[targetSection] : window.location.pathname;
      window.history.pushState({ gymaiqNav: Date.now(), section: targetSection }, '', nextUrl);
    } catch {
      // Ignore sandbox history errors
    }
  }, []);

  const replaceBrowserHistoryUrl = useCallback((section: AppSection) => {
    if (typeof window === 'undefined') return;
    try {
      const targetUrl = SECTION_TO_PATH[section];
      if (window.location.pathname !== targetUrl) {
        window.history.replaceState({ gymaiqNav: Date.now(), section }, '', targetUrl);
      }
    } catch {
      // Ignore sandbox history errors
    }
  }, []);

  const currentSnapshot = useCallback(
    (): NavSnapshot => ({
      section: activeSection,
      trainSubMode,
      trainLocation,
      selectedMuscleRegion,
      selectedAnatomyMuscle,
      arenaSelectedMuscle,
      exerciseIndex: activeWorkout?.currentIndex,
    }),
    [activeSection, trainSubMode, trainLocation, selectedMuscleRegion, selectedAnatomyMuscle, arenaSelectedMuscle, activeWorkout?.currentIndex]
  );

  const registerBackDismissHandler = useCallback((id: string, handler: () => boolean) => {
    backHandlersRef.current = [...backHandlersRef.current.filter((h) => h.id !== id), { id, handler }];
    return () => {
      backHandlersRef.current = backHandlersRef.current.filter((h) => h.id !== id);
    };
  }, []);

  const setActiveSection = useCallback(
    (next: AppSection, options?: { pushHistory?: boolean }) => {
      const shouldPush = options?.pushHistory !== false && next !== activeSection;
      if (shouldPush) {
        setNavStack((prev) => [...prev.slice(-15), currentSnapshot()]);
        pushBrowserHistoryMarker(next);
      } else if (next !== activeSection) {
        replaceBrowserHistoryUrl(next);
      }
      setActiveSectionState(next);
    },
    [activeSection, currentSnapshot, pushBrowserHistoryMarker, replaceBrowserHistoryUrl]
  );

  const openProfileFromCurrent = useCallback(() => {
    if (activeSection === 'profile') return;
    setNavStack((prev) => [...prev.slice(-15), currentSnapshot()]);
    pushBrowserHistoryMarker('profile');
    setActiveSectionState('profile');
  }, [activeSection, currentSnapshot, pushBrowserHistoryMarker]);

  const setTrainSubMode = useCallback(
    (mode: TrainSubMode, options?: { pushHistory?: boolean }) => {
      const shouldPush = options?.pushHistory !== false && (mode !== trainSubMode || activeSection !== 'train');
      if (shouldPush) {
        setNavStack((prev) => [...prev.slice(-15), currentSnapshot()]);
        pushBrowserHistoryMarker(activeSection === 'train' ? 'train' : undefined);
      }
      setTrainSubModeState(mode);
    },
    [trainSubMode, activeSection, currentSnapshot, pushBrowserHistoryMarker]
  );

  const setInspectedExercise = useCallback((ex: Exercise | null) => {
    setInspectedExerciseState(ex);
  }, []);

  const openExerciseDemo = useCallback(
    (ex: Exercise) => {
      pushBrowserHistoryMarker();
      setInspectedExerciseState(ex);
      setRecentlyViewedExerciseIds((prev) => {
        const next = [ex.id, ...prev.filter((id) => id !== ex.id)].slice(0, 12);
        writeStoredJson(scopedStorageKey(storageScope, 'recent_exercises'), next);
        return next;
      });
      trackGymEvent('Exercise Viewed', {
        exerciseId: ex.id,
        muscle: ex.targetMuscle,
        difficulty: ex.difficulty,
      });
    },
    [pushBrowserHistoryMarker, storageScope]
  );

  const jumpToMuscleExercises = useCallback(
    (region: MuscleRegion, muscleId?: MuscleId) => {
      setNavStack((prev) => [...prev.slice(-15), currentSnapshot()]);
      pushBrowserHistoryMarker('train');
      if (muscleId) setSelectedAnatomyMuscle(muscleId);
      setSelectedMuscleRegion(region);
      setMuscleFilterJumpNonce((n) => n + 1);
      setTrainSubModeState('exercises');
      setActiveSectionState('train');
    },
    [currentSnapshot, pushBrowserHistoryMarker]
  );

  const goBack = useCallback(
    (fromPopState = false): boolean => {
      // 1. Dismiss topmost registered panel/overlay/modal handler
      for (let i = backHandlersRef.current.length - 1; i >= 0; i--) {
        if (backHandlersRef.current[i].handler()) {
          return true;
        }
      }
      // 2. Dismiss inspected exercise demo modal back to list at preserved scroll
      if (inspectedExercise) {
        setInspectedExerciseState(null);
        return true;
      }
      // 3. Dismiss Auth modal if open
      if (authModalOpen) {
        setAuthModalOpen(false);
        return true;
      }
      // 4. Pop navigation snapshot stack
      if (navStack.length > 0) {
        const prev = navStack[navStack.length - 1];
        setNavStack((s) => s.slice(0, -1));
        setActiveSectionState(prev.section);
        setTrainSubModeState(prev.trainSubMode);
        setTrainLocation(prev.trainLocation);
        setSelectedMuscleRegion(prev.selectedMuscleRegion);
        setSelectedAnatomyMuscle(prev.selectedAnatomyMuscle);
        setArenaSelectedMuscle(prev.arenaSelectedMuscle);
        if (!fromPopState) {
          replaceBrowserHistoryUrl(prev.section);
        }
        if (typeof prev.exerciseIndex === 'number') {
          setActiveWorkout((aw) =>
            aw ? { ...aw, currentIndex: Math.min(aw.exercises.length - 1, Math.max(0, prev.exerciseIndex!)) } : aw
          );
        }
        return true;
      }
      if (fromPopState && typeof window !== 'undefined') {
        const urlSection = parseSectionFromPathname(window.location.pathname);
        if (urlSection !== activeSection) {
          setActiveSectionState(urlSection);
          return true;
        }
      }
      if (activeSection !== 'today') {
        setActiveSectionState('today');
        if (!fromPopState) replaceBrowserHistoryUrl('today');
        return true;
      }
      return false;
    },
    [inspectedExercise, authModalOpen, navStack, activeSection, replaceBrowserHistoryUrl]
  );

  useEffect(() => {
    const onPopState = () => {
      if (ignorePopStateRef.current) {
        ignorePopStateRef.current = false;
        return;
      }
      goBack(true);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [goBack]);

  const canGoBack = Boolean(inspectedExercise || authModalOpen || navStack.length > 0 || activeSection !== 'today');

  const setScannedEquipment = (items: string[]) => {
    const clean = Array.isArray(items)
      ? items.filter((item) => item && item !== 'All equipment')
      : [];
    setScannedEquipmentState(clean);
    setProfile((prev) => {
      const next = { ...prev, equipment: clean };
      if (!firebaseUser) writeStoredJson('gymaiq_guest_profile', next);
      return next;
    });
    writeStoredJson(scopedStorageKey(storageScope, 'scanned_eq'), clean);
    if (firebaseUser) {
      updateUserProfileFields(firebaseUser.uid, { equipment: clean }).catch(() => {});
    }
  };

  const toggleTheme = async () => {
    const next: 'dark' | 'light' = theme === 'dark' ? 'light' : 'dark';
    setProfile((prev) => {
      const updated = { ...prev, theme: next };
      if (!firebaseUser) writeStoredJson('gymaiq_guest_profile', updated);
      return updated;
    });
    if (firebaseUser) {
      await updateUserProfileFields(firebaseUser.uid, { theme: next }).catch(() => {});
    }
  };

  const loginWithGoogle = async (): Promise<boolean> => {
    setAuthError(null);
    try {
      await signInWithGoogle();
      setAuthModalOpen(false);
      trackGymEvent('Sign In Completed', { method: 'google' });
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    }
  };

  const loginWithEmail = async (email: string, password: string): Promise<boolean> => {
    setAuthError(null);
    try {
      await signInWithEmail(email, password);
      setAuthModalOpen(false);
      trackGymEvent('Sign In Completed', { method: 'email' });
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    }
  };

  const registerWithEmail = async (
    email: string,
    password: string,
    displayName?: string
  ): Promise<boolean> => {
    setAuthError(null);
    try {
      await signUpWithEmail(email, password, displayName);
      setAuthModalOpen(false);
      trackGymEvent('Account Created', { method: 'email' });
      trackGymEvent('Sign In Completed', { method: 'register' });
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    }
  };

  const resetPassword = async (email: string): Promise<boolean> => {
    setAuthError(null);
    try {
      await sendEmailPasswordReset(email);
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    }
  };

  const logout = async () => {
    await signOutUser();
    setCloudSyncError(null);
    setCoachMessages([]);
    setWorkoutHistory(normalizeWorkoutLogs(readStoredJson<unknown>(scopedStorageKey('guest', 'workout_history'), [])));
    setNutritionLogs(normalizeNutritionLogs(readStoredJson<unknown>(scopedStorageKey('guest', 'nutrition_logs'), [])));
    setMeasurements(normalizeMeasurements(readStoredJson<unknown>(scopedStorageKey('guest', 'measurements'), [])));
    setWorkoutPlans(normalizeWorkoutPlans(readStoredJson<unknown>(scopedStorageKey('guest', 'plans'), [])));
    setExtraPrefs(
      normalizeExtraPrefs(
        readStoredJson<Partial<ExtraUserPrefs>>(scopedStorageKey('guest', 'extra_prefs'), DEFAULT_EXTRA_PREFS)
      )
    );
    setActiveWorkout(
      normalizeActiveWorkout(readStoredJson<unknown>(scopedStorageKey('guest', 'active_workout'), null))
    );
    setProfile((prev) =>
      normalizeProfile(readStoredJson<Partial<UserProfile>>('gymaiq_guest_profile', {}), prev.theme)
    );
    showToast('Signed out cleanly.');
  };

  const toggleSavedExercise = async (exerciseId: string) => {
    const current = Array.isArray(profile.savedExerciseIds) ? profile.savedExerciseIds : [];
    const exists = current.includes(exerciseId);
    const next = exists ? current.filter((id) => id !== exerciseId) : [...current, exerciseId].slice(0, 100);
    setProfile((prev) => {
      const updated = { ...prev, savedExerciseIds: next };
      if (!firebaseUser) writeStoredJson('gymaiq_guest_profile', updated);
      return updated;
    });
    if (firebaseUser) {
      await updateUserProfileFields(firebaseUser.uid, { savedExerciseIds: next }).catch(() => {});
    }
  };

  const updateOnboardingProfile = async (updates: Partial<UserProfile>) => {
    const nextProfile = normalizeProfile(
      {
        ...profile,
        ...updates,
        weeklyTarget: updates.weeklyTarget ?? updates.daysPerWeek ?? profile.weeklyTarget ?? profile.daysPerWeek,
        onboardingComplete: true,
      },
      profile.theme
    );
    setProfile(nextProfile);
    if (Array.isArray(updates.equipment)) {
      setScannedEquipmentState(nextProfile.equipment);
      writeStoredJson(scopedStorageKey(storageScope, 'scanned_eq'), nextProfile.equipment);
    }
    if (updates.trainingLocation === 'Home') {
      setTrainLocation('Home');
    } else if (updates.trainingLocation === 'Commercial gym') {
      setTrainLocation('Gym');
    }

    if (firebaseUser) {
      const allowedPayload: Partial<UserProfile> = {
        displayName: nextProfile.displayName,
        age: nextProfile.age,
        heightCm: nextProfile.heightCm,
        weightKg: nextProfile.weightKg,
        gender: nextProfile.gender,
        experienceLevel: nextProfile.experienceLevel,
        primaryGoal: nextProfile.primaryGoal,
        trainingLocation: nextProfile.trainingLocation,
        equipment: nextProfile.equipment,
        daysPerWeek: nextProfile.daysPerWeek,
        weeklyTarget: nextProfile.weeklyTarget,
        sessionDurationMin: nextProfile.sessionDurationMin,
        dietaryPreference: nextProfile.dietaryPreference,
        allergies: nextProfile.allergies,
        limitations: nextProfile.limitations,
        onboardingComplete: true,
      };
      if (nextProfile.photoUrl) allowedPayload.photoUrl = nextProfile.photoUrl;
      try {
        await ensureUserProfile(firebaseUser.uid, buildInitialProfilePayload(firebaseUser));
        await updateUserProfileFields(firebaseUser.uid, allowedPayload);
        setCloudSyncError(null);
      } catch {
        showToast('Could not sync profile changes to gymaiq-app cloud.');
      }
    } else {
      writeStoredJson('gymaiq_guest_profile', nextProfile);
    }
  };

  const updateSoreness = async (muscleId: MuscleId, level: number) => {
    const clamped = Math.max(0, Math.min(3, Math.round(level)));
    const nextMap = { ...(profile.sorenessMap || {}), [muscleId]: clamped };
    setProfile((prev) => {
      const updated = { ...prev, sorenessMap: nextMap };
      if (!firebaseUser) writeStoredJson('gymaiq_guest_profile', updated);
      return updated;
    });
    if (firebaseUser) {
      await updateUserProfileFields(firebaseUser.uid, { sorenessMap: nextMap }).catch(() => {});
    }
  };

  const applyCustomPlan = async (plan: Omit<WorkoutPlan, 'userId' | 'createdAt' | 'updatedAt'>) => {
    const localPlan: WorkoutPlan = {
      ...plan,
      id: `plan-${Date.now()}`,
      userId: firebaseUser?.uid || 'guest-athlete',
    };

    if (firebaseUser) {
      try {
        await ensureUserProfile(firebaseUser.uid, buildInitialProfilePayload(firebaseUser));
        await saveWorkoutPlan(firebaseUser.uid, plan);
        return;
      } catch {
        showToast('Could not save plan to gymaiq-app cloud. Kept locally on this device.');
      }
    }

    const nextPlans = [localPlan, ...workoutPlans].slice(0, 6);
    setWorkoutPlans(nextPlans);
    writeStoredJson(scopedStorageKey(storageScope, 'plans'), nextPlans);
  };

  const regenerateWorkoutPlan = async (customProfile?: UserProfile) => {
    const base = normalizeProfile(customProfile || { ...profile, equipment: scannedEquipment }, profile.theme);
    const generated = generateWeeklySchedule(base);
    await applyCustomPlan(generated);
  };

  const rescheduleMissedSession = async (missedDayLabel: string, targetDayLabel: string) => {
    const basePlan =
      workoutPlans[0] ||
      ({
        ...generateWeeklySchedule({ ...profile, equipment: scannedEquipment }),
        id: 'default-plan',
        userId: firebaseUser?.uid || 'guest-athlete',
      } as WorkoutPlan);
    const updated = rescheduleMissedDay(basePlan, missedDayLabel, targetDayLabel);
    await applyCustomPlan(updated);
  };

  const logNutritionEntry = async (entry: Omit<NutritionLog, 'id' | 'userId' | 'createdAt'>) => {
    const localItem: NutritionLog = {
      ...entry,
      id: `nut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: firebaseUser?.uid || 'guest-athlete',
    };
    if ((entry.waterMl || 0) > 0 && (entry.calories || 0) === 0) {
      trackGymEvent('Water Logged', { ml: Math.round(entry.waterMl || 0) });
    } else {
      trackGymEvent('Food Logged', { mealType: entry.mealType, calories: Math.round(entry.calories || 0) });
    }
    if (firebaseUser) {
      try {
        await ensureUserProfile(firebaseUser.uid, buildInitialProfilePayload(firebaseUser));
        await addNutritionLog(firebaseUser.uid, entry);
        return;
      } catch {
        showToast('Could not sync nutrition log to gymaiq-app cloud. Kept locally.');
      }
    }
    const next = [localItem, ...nutritionLogs].slice(0, 60);
    setNutritionLogs(next);
    writeStoredJson(scopedStorageKey(storageScope, 'nutrition_logs'), next);
  };

  const editNutritionEntry = async (
    id: string,
    updates: Partial<
      Pick<
        NutritionLog,
        'foodName' | 'mealType' | 'servingLabel' | 'calories' | 'proteinG' | 'carbsG' | 'fatsG' | 'waterMl'
      >
    >
  ) => {
    const existing = nutritionLogs.find((n) => n.id === id);
    if (!existing) return;
    const updatedPayload: Omit<NutritionLog, 'id' | 'userId' | 'createdAt'> = {
      dateStr: existing.dateStr,
      mealType: updates.mealType ?? existing.mealType,
      foodName: updates.foodName ?? existing.foodName,
      servingLabel: updates.servingLabel ?? existing.servingLabel,
      calories: updates.calories ?? existing.calories,
      proteinG: updates.proteinG ?? existing.proteinG,
      carbsG: updates.carbsG ?? existing.carbsG,
      fatsG: updates.fatsG ?? existing.fatsG,
      waterMl: updates.waterMl ?? existing.waterMl,
    };

    if (firebaseUser && !id.startsWith('nut-')) {
      try {
        await addNutritionLog(firebaseUser.uid, updatedPayload);
        await removeNutritionLog(firebaseUser.uid, id);
        return;
      } catch {
        showToast('Could not sync nutrition edit to gymaiq-app cloud. Updated locally.');
      }
    }

    const next = nutritionLogs.map((n) => (n.id === id ? { ...n, ...updatedPayload } : n));
    setNutritionLogs(next);
    writeStoredJson(scopedStorageKey(storageScope, 'nutrition_logs'), next);
  };

  const deleteNutritionEntry = async (id: string) => {
    if (firebaseUser && !id.startsWith('nut-')) {
      try {
        await removeNutritionLog(firebaseUser.uid, id);
        return;
      } catch {
        showToast('Could not remove cloud nutrition log. Updated locally.');
      }
    }
    const next = nutritionLogs.filter((n) => n.id !== id);
    setNutritionLogs(next);
    writeStoredJson(scopedStorageKey(storageScope, 'nutrition_logs'), next);
  };

  const logMeasurement = async (entry: Omit<BodyMeasurement, 'id' | 'userId' | 'createdAt'>) => {
    const localItem: BodyMeasurement = {
      ...entry,
      id: `meas-${Date.now()}`,
      userId: firebaseUser?.uid || 'guest-athlete',
    };
    if (firebaseUser) {
      try {
        await ensureUserProfile(firebaseUser.uid, buildInitialProfilePayload(firebaseUser));
        await addBodyMeasurement(firebaseUser.uid, entry);
        return;
      } catch {
        showToast('Could not sync measurement to gymaiq-app cloud. Kept locally.');
      }
    }
    const next = [localItem, ...measurements].slice(0, 30);
    setMeasurements(next);
    writeStoredJson(scopedStorageKey(storageScope, 'measurements'), next);
  };

  const appendCoachMessage = async (msg: Omit<CoachMessage, 'id' | 'userId' | 'createdAt'>) => {
    const key = `${msg.role}::${msg.content.slice(0, 120)}`;
    if (msg.mealPlan || msg.hydrationTip || msg.muscleFocus || msg.isError) {
      richExtrasByContentRef.current.set(key, {
        mealPlan: msg.mealPlan,
        hydrationTip: msg.hydrationTip,
        muscleFocus: msg.muscleFocus,
        isError: msg.isError,
      });
    }

    if (firebaseUser && !msg.isError) {
      try {
        await ensureUserProfile(firebaseUser.uid, buildInitialProfilePayload(firebaseUser));
        await saveCoachMessage(firebaseUser.uid, {
          role: msg.role,
          content: msg.content,
          exercises: msg.exercises,
        });
        return;
      } catch {
        showToast('Could not sync chat message to gymaiq-app cloud. Kept locally.');
      }
    }

    setCoachMessages((prev) => [
      ...prev,
      {
        ...msg,
        id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userId: firebaseUser?.uid || 'guest-athlete',
      },
    ]);
  };

  const openCoachWithPrompt = useCallback(
    (prompt: string, currentExercise?: WorkoutSessionExercise | null) => {
      setNavStack((prev) => [...prev.slice(-15), currentSnapshot()]);
      pushBrowserHistoryMarker('coach');
      setInspectedExerciseState(null);
      setPendingCoachPrompt(prompt);
      setPendingCoachExercise(currentExercise ?? null);
      setActiveSectionState('coach');
    },
    [currentSnapshot, pushBrowserHistoryMarker]
  );

  const clearPendingCoachPrompt = () => {
    setPendingCoachPrompt(null);
  };

  const startQuickWorkout = (
    exercisesInput: Array<Exercise | WorkoutSessionExercise>,
    title = 'Custom Workout Session',
    location: 'Gym' | 'Home' = 'Gym',
    splitType = 'Custom'
  ) => {
    const mapped: WorkoutSessionExercise[] = (Array.isArray(exercisesInput) ? exercisesInput : []).map((item) => {
      if ('exerciseId' in item) {
        const catalogMatch = resolveExerciseById(item.exerciseId);
        const isHold = isHoldLikeExercise({
          exerciseId: item.exerciseId,
          name: item.name,
          isHoldExercise: item.isHoldExercise ?? catalogMatch?.isHoldExercise,
          movementType: item.movementType,
        });
        const safeReps = isHold
          ? Math.max(15, item.durationSeconds || (item.reps >= 10 ? item.reps : catalogMatch?.defaultReps || 30))
          : Math.max(1, item.reps || catalogMatch?.defaultReps || 10);
        return {
          ...item,
          sets: item.sets || 3,
          reps: safeReps,
          restSeconds: item.restSeconds || 45,
          movementType: isHold ? 'hold' : 'reps',
          durationSeconds: isHold ? safeReps : undefined,
          isHoldExercise: isHold,
        };
      }
      const isHold = Boolean(item.isHoldExercise);
      return {
        exerciseId: item.id,
        name: item.name,
        sets: item.defaultSets || 3,
        reps: item.defaultReps || 10,
        restSeconds: item.restSeconds || 45,
        completedSets: 0,
        weightKg: isZeroEquipmentExercise(item) ? 0 : 12,
        targetMuscle: item.targetMuscle,
        movementType: isHold ? 'hold' : 'reps',
        durationSeconds: isHold ? item.defaultReps || 30 : undefined,
        isHoldExercise: isHold,
      };
    });

    if (mapped.length === 0) return;

    setNavStack((prev) => [...prev.slice(-15), currentSnapshot()]);
    pushBrowserHistoryMarker('train');
    const now = Date.now();
    setActiveWorkout({
      id: `ws-${now}`,
      title,
      splitType,
      location,
      exercises: mapped,
      currentIndex: 0,
      startedAtMs: now,
      activeElapsedSec: 0,
      lastResumedAtMs: now,
      isPaused: false,
      restEndAtMs: null,
      restTotalSec: mapped[0]?.restSeconds || 45,
    });
    setTrainLocation(location);
    setTrainSubModeState('live');
    setActiveSectionState('train');
    trackGymEvent('Workout Started', {
      location,
      splitType,
      exerciseCount: mapped.length,
    });
  };

  const addExerciseToWorkout = (exercise: Exercise) => {
    const zeroGear = isZeroEquipmentExercise(exercise);
    const inferredLocation: 'Gym' | 'Home' = zeroGear && trainLocation === 'Home' ? 'Home' : 'Gym';
    const isHold = Boolean(exercise.isHoldExercise);

    if (!activeWorkout) {
      startQuickWorkout([exercise], `${exercise.name} Session`, inferredLocation, exercise.bodyPart);
      return;
    }

    setActiveWorkout((prev) => {
      if (!prev) return prev;
      const existingIdx = prev.exercises.findIndex((e) => e.exerciseId === exercise.id);
      if (existingIdx >= 0) {
        return { ...prev, currentIndex: existingIdx };
      }
      const nextItem: WorkoutSessionExercise = {
        exerciseId: exercise.id,
        name: exercise.name,
        sets: exercise.defaultSets || 3,
        reps: exercise.defaultReps || 10,
        restSeconds: exercise.restSeconds || 45,
        completedSets: 0,
        weightKg: zeroGear ? 0 : 12,
        targetMuscle: exercise.targetMuscle,
        movementType: isHold ? 'hold' : 'reps',
        durationSeconds: isHold ? exercise.defaultReps || 30 : undefined,
        isHoldExercise: isHold,
      };
      return {
        ...prev,
        exercises: [...prev.exercises, nextItem],
        currentIndex: prev.exercises.length,
      };
    });
    showToast(`Added ${exercise.name} to active workout`);
  };

  const toggleWorkoutPause = () => {
    const now = Date.now();
    setActiveWorkout((prev) => {
      if (!prev) return prev;
      if (prev.isPaused) {
        return {
          ...prev,
          isPaused: false,
          lastResumedAtMs: now,
        };
      }
      const rawDelta = prev.lastResumedAtMs ? Math.floor((now - prev.lastResumedAtMs) / 1000) : 0;
      const added = Math.max(0, Math.min(MAX_IDLE_ELAPSED_RECOVERY_SEC, rawDelta));
      return {
        ...prev,
        isPaused: true,
        activeElapsedSec: (prev.activeElapsedSec || 0) + added,
        lastResumedAtMs: null,
      };
    });
  };

  const setRestTimer = (seconds: number | null) => {
    const now = Date.now();
    setActiveWorkout((prev) => {
      if (!prev) return prev;
      if (seconds === null || seconds <= 0) {
        return { ...prev, restEndAtMs: null };
      }
      return {
        ...prev,
        restEndAtMs: now + seconds * 1000,
        restTotalSec: Math.max(seconds, prev.restTotalSec || seconds),
      };
    });
  };

  const updateActiveWorkout = (updater: (prev: ActiveWorkoutSession) => ActiveWorkoutSession) => {
    setActiveWorkout((prev) => (prev ? updater(prev) : prev));
  };

  const replaceExerciseInActiveWorkout = (index: number, replacement: Exercise) => {
    const isHold = Boolean(replacement.isHoldExercise);
    setActiveWorkout((prev) => {
      if (!prev || index < 0 || index >= prev.exercises.length) return prev;
      const nextExercises = [...prev.exercises];
      nextExercises[index] = {
        exerciseId: replacement.id,
        name: replacement.name,
        sets: replacement.defaultSets || 3,
        reps: replacement.defaultReps || 10,
        restSeconds: replacement.restSeconds || 45,
        completedSets: 0,
        weightKg: isZeroEquipmentExercise(replacement) ? 0 : 12,
        targetMuscle: replacement.targetMuscle,
        movementType: isHold ? 'hold' : 'reps',
        durationSeconds: isHold ? replacement.defaultReps || 30 : undefined,
        isHoldExercise: isHold,
      };
      return { ...prev, exercises: nextExercises };
    });
  };

  const discardActiveWorkout = () => {
    setActiveWorkout(null);
  };

  const getWorkoutCompletionSummary = useCallback((): WorkoutCompletionSummary => {
    if (!activeWorkout || !Array.isArray(activeWorkout.exercises)) {
      return {
        completedSetsTotal: 0,
        plannedSetsTotal: 0,
        completedExercisesCount: 0,
        skippedExercisesCount: 0,
        totalExercisesCount: 0,
        hasAnyCompletedSet: false,
        isFullyCompleted: false,
      };
    }
    const completedSetsTotal = activeWorkout.exercises.reduce(
      (sum, ex) => sum + Math.max(0, Math.round(ex.completedSets || 0)),
      0
    );
    const plannedSetsTotal = activeWorkout.exercises.reduce(
      (sum, ex) => sum + Math.max(1, Math.round(ex.sets || 1)),
      0
    );
    const completedExercisesCount = activeWorkout.exercises.filter((ex) => (ex.completedSets || 0) > 0).length;
    const totalExercisesCount = activeWorkout.exercises.length;
    const skippedExercisesCount = totalExercisesCount - completedExercisesCount;
    const isFullyCompleted =
      totalExercisesCount > 0 &&
      activeWorkout.exercises.every((ex) => (ex.completedSets || 0) >= Math.max(1, ex.sets || 1));

    return {
      completedSetsTotal,
      plannedSetsTotal,
      completedExercisesCount,
      skippedExercisesCount,
      totalExercisesCount,
      hasAnyCompletedSet: completedSetsTotal > 0,
      isFullyCompleted,
    };
  }, [activeWorkout]);

  const completeActiveWorkout = async (summaryOverride?: {
    durationMinutes?: number;
    estimatedCalories?: number;
  }): Promise<{ log: WorkoutLog; newPrs: string[]; earnedXp: number } | null> => {
    if (!activeWorkout || completingWorkoutRef.current) return null;

    // Never log or fabricate sets when 0 sets were actually completed
    const completedEntries = activeWorkout.exercises.filter(
      (ex) => Math.round(Number(ex.completedSets) || 0) >= 1
    );
    if (completedEntries.length === 0) {
      return null;
    }

    completingWorkoutRef.current = true;

    try {
      const now = Date.now();
      const rawDelta =
        !activeWorkout.isPaused && activeWorkout.lastResumedAtMs
          ? Math.floor((now - activeWorkout.lastResumedAtMs) / 1000)
          : 0;
      const runningDelta = Math.max(0, Math.min(MAX_IDLE_ELAPSED_RECOVERY_SEC, rawDelta));
      const totalElapsedSec = (activeWorkout.activeElapsedSec || 0) + runningDelta;

      const loggedExercises = completedEntries.map((ex) => {
        const isHold = isHoldLikeExercise({
          exerciseId: ex.exerciseId,
          name: ex.name,
          isHoldExercise: ex.isHoldExercise,
          movementType: ex.movementType,
        });
        const setsCompleted = Math.max(1, Math.min(50, Math.round(ex.completedSets)));
        const repsPerSet = isHold
          ? Math.max(15, Math.round(ex.durationSeconds || ex.reps || 30))
          : Math.max(1, Math.round(ex.reps || 10));
        return {
          exerciseId: ex.exerciseId,
          name: ex.name,
          setsCompleted,
          repsPerSet,
          weightKg: Math.max(0, Number(ex.weightKg) || 0),
          movementType: isHold ? ('hold' as const) : ('reps' as const),
          ...(isHold ? { durationSeconds: repsPerSet, isHold: true } : {}),
        };
      });

      const totalSets = loggedExercises.reduce((sum, item) => sum + item.setsCompleted, 0);
      const totalReps = Math.min(
        2000,
        Math.max(
          1,
          loggedExercises.reduce((sum, item) => sum + item.setsCompleted * item.repsPerSet, 0)
        )
      );

      // Clean elapsed calculation capped realistically based ONLY on completed sets
      const computedMinutes =
        totalElapsedSec >= 60
          ? Math.max(1, Math.min(120, Math.round(totalElapsedSec / 60)))
          : Math.max(1, Math.round(totalSets * 1.5));

      const elapsedMinutes = Math.max(1, Math.min(180, summaryOverride?.durationMinutes ?? computedMinutes));

      const targetMuscles = Array.from(
        new Set(completedEntries.map((ex) => ex.targetMuscle.replace(/_/g, ' ')))
      ).slice(0, 12);

      const estimatedCalories =
        summaryOverride?.estimatedCalories ?? Math.max(15, Math.round(totalSets * 14 + elapsedMinutes * 4));

      const dateStr = getTodayDateStr();

      const nextPrsMap = { ...(profile.personalRecords || {}) };
      const newPrNames: string[] = [];
      for (const ex of loggedExercises) {
        const prevPr = nextPrsMap[ex.exerciseId];
        const weight = ex.weightKg || 0;
        const reps = ex.repsPerSet || 0;
        const isBetter =
          !prevPr ||
          weight > prevPr.weightKg ||
          (weight === prevPr.weightKg && reps > prevPr.reps);
        if (isBetter) {
          nextPrsMap[ex.exerciseId] = { weightKg: weight, reps, dateStr };
          newPrNames.push(ex.name);
        }
      }

      const logPayload: Omit<WorkoutLog, 'id' | 'userId' | 'createdAt'> = {
        title: activeWorkout.title.slice(0, 100),
        splitType: activeWorkout.splitType.slice(0, 64),
        location: activeWorkout.location,
        durationMinutes: elapsedMinutes,
        estimatedCalories,
        totalSets,
        totalReps,
        targetMuscles: targetMuscles.length > 0 ? targetMuscles : ['full body'],
        exercises: loggedExercises,
        dateStr,
      };

      const earnedXp = Math.max(15, totalSets * 15);
      const nextXp = (profile.xp || 0) + earnedXp;

      const localEntry: WorkoutLog = {
        ...logPayload,
        id: `local-${now}`,
        userId: firebaseUser?.uid || 'guest-athlete',
      };

      const nextHistory = [localEntry, ...workoutHistory].slice(0, 40);
      const nextStreak = computeStreakDays(nextHistory);

      if (firebaseUser) {
        try {
          await ensureUserProfile(firebaseUser.uid, buildInitialProfilePayload(firebaseUser));
          await logWorkoutSession(firebaseUser.uid, logPayload);
          await updateUserProfileFields(firebaseUser.uid, {
            xp: nextXp,
            streakDays: nextStreak,
            personalRecords: nextPrsMap,
          });
          setCloudSyncError(null);
        } catch {
          setWorkoutHistory(nextHistory);
          writeStoredJson(scopedStorageKey(storageScope, 'workout_history'), nextHistory);
          showToast('Cloud save to gymaiq-app failed; saved workout locally.');
        }
      } else {
        setWorkoutHistory(nextHistory);
        setProfile((prev) => {
          const updated = { ...prev, xp: nextXp, streakDays: nextStreak, personalRecords: nextPrsMap };
          writeStoredJson('gymaiq_guest_profile', updated);
          return updated;
        });
        writeStoredJson(scopedStorageKey('guest', 'workout_history'), nextHistory);
      }

      setActiveWorkout(null);
      trackGymEvent('Workout Completed', {
        location: activeWorkout.location,
        durationMinutes: elapsedMinutes,
        totalSets,
        prsHit: newPrNames.length,
      });
      return { log: localEntry, newPrs: newPrNames, earnedXp };
    } finally {
      completingWorkoutRef.current = false;
    }
  };

  const editWorkoutSession = async (
    id: string,
    updates: {
      title: string;
      durationMinutes: number;
      exercises: WorkoutLog['exercises'];
    }
  ) => {
    const existing = workoutHistory.find((w) => w.id === id);
    if (!existing) return;

    const cleanExercises = (Array.isArray(updates.exercises) ? updates.exercises : [])
      .filter((ex) => Math.round(Number(ex.setsCompleted) || 0) >= 1)
      .slice(0, 25)
      .map((ex) => ({
        ...ex,
        setsCompleted: Math.max(1, Math.min(50, Math.round(Number(ex.setsCompleted) || 1))),
        repsPerSet: Math.max(1, Math.min(200, Math.round(Number(ex.repsPerSet) || 1))),
        weightKg: Math.max(0, Math.min(1000, Number(ex.weightKg) || 0)),
      }));
    if (cleanExercises.length === 0) return;

    const cleanTitle = (updates.title || '').trim().slice(0, 100) || existing.title || 'Workout Session';
    const cleanDuration = Math.max(1, Math.min(360, Math.round(Number(updates.durationMinutes) || 1)));
    const totalSets = cleanExercises.reduce((sum, item) => sum + item.setsCompleted, 0);
    const totalReps = Math.min(
      2000,
      Math.max(1, cleanExercises.reduce((sum, item) => sum + item.setsCompleted * item.repsPerSet, 0))
    );
    const estimatedCalories = Math.max(15, Math.round(totalSets * 14 + cleanDuration * 4));

    const nextHistory = workoutHistory.map((w) =>
      w.id === id
        ? {
            ...w,
            title: cleanTitle,
            durationMinutes: cleanDuration,
            estimatedCalories,
            totalSets,
            totalReps,
            exercises: cleanExercises,
          }
        : w
    );

    const nextPrsMap = recomputePersonalRecordsFromHistory(nextHistory);
    const nextStreak = computeStreakDays(nextHistory);

    setWorkoutHistory(nextHistory);
    setProfile((prev) => {
      const updated = { ...prev, streakDays: nextStreak, personalRecords: nextPrsMap };
      if (!firebaseUser) writeStoredJson('gymaiq_guest_profile', updated);
      return updated;
    });
    writeStoredJson(scopedStorageKey(storageScope, 'workout_history'), nextHistory);

    trackGymEvent('Workout Edited', {
      exerciseCount: cleanExercises.length,
      durationMinutes: cleanDuration,
    });

    if (firebaseUser && !id.startsWith('local-')) {
      try {
        try {
          await updateWorkoutSession(firebaseUser.uid, id, {
            title: cleanTitle,
            durationMinutes: cleanDuration,
            estimatedCalories,
            totalSets,
            totalReps,
            exercises: cleanExercises,
          });
        } catch (updateErr) {
          const msg = updateErr instanceof Error ? updateErr.message : '';
          if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
            await logWorkoutSession(firebaseUser.uid, {
              title: cleanTitle,
              splitType: existing.splitType || 'Custom',
              location: existing.location || 'Gym',
              durationMinutes: cleanDuration,
              estimatedCalories,
              totalSets,
              totalReps,
              targetMuscles:
                Array.isArray(existing.targetMuscles) && existing.targetMuscles.length > 0
                  ? existing.targetMuscles
                  : ['full body'],
              exercises: cleanExercises,
              dateStr: existing.dateStr || getTodayDateStr(),
            });
            await removeWorkoutSession(firebaseUser.uid, id);
          } else {
            throw updateErr;
          }
        }
        await updateUserProfileFields(firebaseUser.uid, {
          streakDays: nextStreak,
          personalRecords: nextPrsMap,
        });
      } catch {
        showToast('Could not sync workout edit to gymaiq-app cloud. Kept locally.');
      }
    }
  };

  const deleteWorkoutSession = async (id: string) => {
    const existing = workoutHistory.find((w) => w.id === id);
    if (!existing) return;

    const nextHistory = workoutHistory.filter((w) => w.id !== id);
    const nextPrsMap = recomputePersonalRecordsFromHistory(nextHistory);
    const nextStreak = computeStreakDays(nextHistory);

    setWorkoutHistory(nextHistory);
    setProfile((prev) => {
      const updated = { ...prev, streakDays: nextStreak, personalRecords: nextPrsMap };
      if (!firebaseUser) writeStoredJson('gymaiq_guest_profile', updated);
      return updated;
    });
    writeStoredJson(scopedStorageKey(storageScope, 'workout_history'), nextHistory);

    trackGymEvent('Workout Deleted');

    if (firebaseUser && !id.startsWith('local-')) {
      try {
        await removeWorkoutSession(firebaseUser.uid, id);
        await updateUserProfileFields(firebaseUser.uid, {
          streakDays: nextStreak,
          personalRecords: nextPrsMap,
        });
      } catch {
        showToast('Could not delete workout from gymaiq-app cloud. Removed locally.');
      }
    }
  };

  const activeWorkoutPlan =
    workoutPlans[0] ||
    ({
      ...generateWeeklySchedule({ ...profile, equipment: scannedEquipment }),
      id: 'default-plan',
      userId: firebaseUser?.uid || 'guest-athlete',
    } as WorkoutPlan);

  const value: GymContextValue = {
    firebaseUser,
    authReady,
    isFirebaseConfigured,
    isGuest: !firebaseUser,
    authModalOpen,
    setAuthModalOpen,
    profile: { ...profile, equipment: scannedEquipment },
    coachMessages,
    theme,
    toggleTheme,
    activeSection,
    setActiveSection,
    openProfileFromCurrent,
    trainSubMode,
    setTrainSubMode,
    trainLocation,
    setTrainLocation,
    selectedMuscleRegion,
    setSelectedMuscleRegion,
    selectedAnatomyMuscle,
    setSelectedAnatomyMuscle,
    arenaSelectedMuscle,
    setArenaSelectedMuscle,
    jumpToMuscleExercises,
    muscleFilterJumpNonce,
    openGoalLabRequested,
    setOpenGoalLabRequested,
    openFoodLogRequested,
    setOpenFoodLogRequested,
    inspectedExercise,
    setInspectedExercise,
    openExerciseDemo,
    trainScrollTopRef,
    canGoBack,
    goBack,
    registerBackDismissHandler,
    scannedEquipment,
    setScannedEquipment,
    detectedGearLabels,
    setDetectedGearLabels,
    pendingCoachPrompt,
    pendingCoachExercise,
    clearPendingCoachPrompt,
    openCoachWithPrompt,
    voiceCoachEnabled,
    setVoiceCoachEnabled,
    coachGender,
    setCoachGender,
    coachLanguage,
    setCoachLanguage,
    recentlyViewedExerciseIds,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    resetPassword,
    logout,
    toggleSavedExercise,
    updateOnboardingProfile,
    updateSoreness,
    appendCoachMessage,
    activeWorkout,
    startQuickWorkout,
    addExerciseToWorkout,
    toggleWorkoutPause,
    setRestTimer,
    updateActiveWorkout,
    replaceExerciseInActiveWorkout,
    discardActiveWorkout,
    getWorkoutCompletionSummary,
    completeActiveWorkout,
    workoutHistory,
    editWorkoutSession,
    deleteWorkoutSession,
    nutritionLogs,
    logNutritionEntry,
    editNutritionEntry,
    deleteNutritionEntry,
    measurements,
    logMeasurement,
    activeWorkoutPlan,
    regenerateWorkoutPlan,
    applyCustomPlan,
    rescheduleMissedSession,
    authError,
    setAuthError,
    cloudSyncError,
    toastMessage,
    showToast,
    extraPrefs,
    updateExtraPrefs,
    toggleFoodPreference,
  };

  return <GymContext.Provider value={value}>{children}</GymContext.Provider>;
};

export function useGym() {
  const ctx = useContext(GymContext);
  if (!ctx) throw new Error('useGym must be used within GymProvider');
  return ctx;
}

export function lookupExerciseById(id: string): Exercise | undefined {
  return resolveExerciseById(id);
}
