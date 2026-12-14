import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  ConfirmationResult,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  RecaptchaVerifier,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  Firestore,
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  Unsubscribe,
} from 'firebase/firestore';
import {
  BodyMeasurement,
  CoachMessage,
  NutritionLog,
  UserProfile,
  WorkoutLog,
  WorkoutPlan,
} from '../types/gym';

/**
 * Direct Firebase SDK Configuration exclusively for `gymaiq-app`
 * and named Firestore database `ai-studio-461122e1-bd04-4ccf-8918-5cf685cf54c8`.
 */
export const FIREBASE_PROJECT_ID = 'gymaiq-app' as const;
export const FIREBASE_DATABASE_ID = 'ai-studio-461122e1-bd04-4ccf-8918-5cf685cf54c8' as const;

const GYMAIQ_FIREBASE_CONFIG = {
  authDomain: 'gymaiq-app.firebaseapp.com',
  projectId: 'gymaiq-app',
  storageBucket: 'gymaiq-app.firebasestorage.app',
  messagingSenderId: '243591385163',
  appId: '1:243591385163:web:d171447dfaf96be5867dce',
} as const;

// Direct static Vite env access so Vite statically replaces it in production builds.
const VITE_API_KEY = (import.meta.env.VITE_FIREBASE_API_KEY ?? '').trim();

export const isFirebaseConfigured = VITE_API_KEY.length > 0;
export const MISSING_FIREBASE_ENV_VARS = isFirebaseConfigured ? [] : ['VITE_FIREBASE_API_KEY'];
export const IS_TARGET_GYMAIQ_PROJECT = true;

let app: FirebaseApp | null = null;
export let auth: Auth | null = null;
export let db: Firestore | null = null;

if (isFirebaseConfigured) {
  const firebaseOptions = {
    apiKey: VITE_API_KEY,
    ...GYMAIQ_FIREBASE_CONFIG,
  };
  app = getApps().length > 0 ? getApp() : initializeApp(firebaseOptions);
  auth = getAuth(app);
  void setPersistence(auth, browserLocalPersistence).catch(() => {});
  db = getFirestore(app, FIREBASE_DATABASE_ID);
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const PENDING_CONFIG_MESSAGE =
  'Cloud sign-in requires VITE_FIREBASE_API_KEY for gymaiq-app. Guest Mode keeps all workouts and AI Coach available locally.';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  // Verification happens via authenticated users/{uid} document operations.
}

export function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/not-configured') {
    return PENDING_CONFIG_MESSAGE;
  }
  if (code === 'auth/operation-not-allowed') {
    return `This sign-in method is not enabled yet on Firebase project "gymaiq-app". Enable it in Firebase Console > Authentication.`;
  }
  if (code === 'auth/unauthorized-domain') {
    return `This domain is not authorized yet in Firebase project "gymaiq-app". Add it under Authentication > Settings > Authorized domains.`;
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Sign-in popup was closed before completing authentication.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Invalid email or password. Double-check your details or reset your password.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with that email already exists. Switch to Sign In instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Please choose a stronger password (at least 6 characters).';
  }
  if (code === 'auth/invalid-phone-number') {
    return 'Enter a valid phone number including country code (for example, +91 98765 43210).';
  }
  if (code === 'auth/invalid-verification-code') {
    return 'That 6-digit SMS verification code did not match. Please try again.';
  }
  return err instanceof Error ? err.message : 'Sign-in could not be completed.';
}

function requireAuth(): Auth {
  if (!auth) {
    const err = new Error(PENDING_CONFIG_MESSAGE) as Error & { code?: string };
    err.code = 'auth/not-configured';
    throw err;
  }
  return auth;
}

export async function signInWithGoogle() {
  const activeAuth = requireAuth();
  await setPersistence(activeAuth, browserLocalPersistence).catch(() => {});
  return signInWithPopup(activeAuth, googleProvider);
}

export async function signInWithEmail(email: string, password: string) {
  const activeAuth = requireAuth();
  await setPersistence(activeAuth, browserLocalPersistence).catch(() => {});
  return signInWithEmailAndPassword(activeAuth, email.trim(), password);
}

export async function signUpWithEmail(email: string, password: string, displayName?: string) {
  const activeAuth = requireAuth();
  await setPersistence(activeAuth, browserLocalPersistence).catch(() => {});
  const cred = await createUserWithEmailAndPassword(activeAuth, email.trim(), password);
  if (displayName && displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 80) }).catch(() => {});
  }
  return cred;
}

export async function sendEmailPasswordReset(email: string) {
  return sendPasswordResetEmail(requireAuth(), email.trim());
}

export function createPhoneRecaptcha(containerId: string): RecaptchaVerifier {
  return new RecaptchaVerifier(requireAuth(), containerId, { size: 'invisible' });
}

export async function sendPhoneOtp(
  phoneNumber: string,
  verifier: RecaptchaVerifier
): Promise<ConfirmationResult> {
  const activeAuth = requireAuth();
  await setPersistence(activeAuth, browserLocalPersistence).catch(() => {});
  return signInWithPhoneNumber(activeAuth, phoneNumber.trim(), verifier);
}

export async function signOutUser() {
  if (!auth) return;
  return signOut(auth);
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  if (!db) return null;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function clampInt(val: unknown, min: number, max: number): number | undefined {
  const num = Number(val);
  if (!Number.isFinite(num)) return undefined;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function clampFloat(val: unknown, min: number, max: number): number | undefined {
  const num = Number(val);
  if (!Number.isFinite(num)) return undefined;
  return Math.max(min, Math.min(max, Number(num.toFixed(1))));
}

function sanitizeStringArray(arr: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim().slice(0, maxLen))
    .slice(0, maxItems);
}

const ALLOWED_EXPERIENCE_LEVELS = new Set(['Beginner', 'Intermediate', 'Advanced']);
const ALLOWED_PRIMARY_GOALS = new Set([
  'Build muscle',
  'Lose body fat',
  'Build strength',
  'Improve endurance',
  'Gain healthy weight',
  'General fitness',
]);
const ALLOWED_TRAINING_LOCATIONS = new Set(['Commercial gym', 'Home', 'Both']);

function coerceExperienceLevel(val: unknown): UserProfile['experienceLevel'] {
  return typeof val === 'string' && ALLOWED_EXPERIENCE_LEVELS.has(val)
    ? (val as UserProfile['experienceLevel'])
    : 'Intermediate';
}

function coercePrimaryGoal(val: unknown): UserProfile['primaryGoal'] {
  return typeof val === 'string' && ALLOWED_PRIMARY_GOALS.has(val)
    ? (val as UserProfile['primaryGoal'])
    : 'Build muscle';
}

function coerceTrainingLocation(val: unknown): UserProfile['trainingLocation'] {
  if (val === 'Gym') return 'Commercial gym';
  return typeof val === 'string' && ALLOWED_TRAINING_LOCATIONS.has(val)
    ? (val as UserProfile['trainingLocation'])
    : 'Both';
}

export async function createUserProfile(
  uid: string,
  profile: Omit<UserProfile, 'userId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}`;
  try {
    const daysPerWeek = clampInt(profile.daysPerWeek, 1, 7) ?? 4;
    const weeklyTarget = clampInt(profile.weeklyTarget ?? daysPerWeek, 1, 7) ?? daysPerWeek;
    const sessionDurationMin = clampInt(profile.sessionDurationMin, 10, 180) ?? 40;
    const xp = clampInt(profile.xp, 0, 10000000) ?? 0;
    const streakDays = clampInt(profile.streakDays, 0, 3650) ?? 0;

    const cleanPayload: Record<string, unknown> = {
      userId: uid,
      displayName: (profile.displayName || 'GYMAIQ Athlete').trim().slice(0, 80) || 'GYMAIQ Athlete',
      experienceLevel: coerceExperienceLevel(profile.experienceLevel),
      primaryGoal: coercePrimaryGoal(profile.primaryGoal),
      trainingLocation: coerceTrainingLocation(profile.trainingLocation),
      equipment: sanitizeStringArray(profile.equipment, 20, 50),
      daysPerWeek,
      weeklyTarget,
      sessionDurationMin,
      theme: profile.theme === 'light' ? 'light' : 'dark',
      xp,
      streakDays,
      savedExerciseIds: sanitizeStringArray(profile.savedExerciseIds, 100, 80),
      sorenessMap: profile.sorenessMap && typeof profile.sorenessMap === 'object' ? profile.sorenessMap : {},
      personalRecords: profile.personalRecords && typeof profile.personalRecords === 'object' ? profile.personalRecords : {},
      onboardingComplete: Boolean(profile.onboardingComplete),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (profile.photoUrl && profile.photoUrl.trim()) cleanPayload.photoUrl = profile.photoUrl.trim().slice(0, 500);
    const age = clampInt(profile.age, 13, 110);
    if (age !== undefined) cleanPayload.age = age;
    const heightCm = clampFloat(profile.heightCm, 90, 250);
    if (heightCm !== undefined) cleanPayload.heightCm = heightCm;
    const weightKg = clampFloat(profile.weightKg, 25, 350);
    if (weightKg !== undefined) cleanPayload.weightKg = weightKg;
    if (profile.gender) cleanPayload.gender = profile.gender.slice(0, 32);
    if (profile.dietaryPreference !== undefined) {
      cleanPayload.dietaryPreference = profile.dietaryPreference.slice(0, 64);
    }
    if (profile.allergies !== undefined) cleanPayload.allergies = profile.allergies.slice(0, 200);
    if (profile.limitations !== undefined) cleanPayload.limitations = profile.limitations.slice(0, 400);

    await setDoc(doc(db, 'users', uid), cleanPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function ensureUserProfile(
  uid: string,
  fallbackProfile: Omit<UserProfile, 'userId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) {
      await createUserProfile(uid, fallbackProfile);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateUserProfileFields(
  uid: string,
  updates: Partial<UserProfile>
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };

    for (const [key, value] of Object.entries(updates)) {
      if (key === 'userId' || key === 'createdAt' || key === 'updatedAt' || value === undefined) continue;
      if (key === 'displayName' && typeof value === 'string') {
        payload.displayName = value.trim().slice(0, 80) || 'GYMAIQ Athlete';
      } else if (key === 'photoUrl' && typeof value === 'string') {
        payload.photoUrl = value.trim().slice(0, 500);
      } else if (key === 'experienceLevel') {
        payload.experienceLevel = coerceExperienceLevel(value);
      } else if (key === 'primaryGoal') {
        payload.primaryGoal = coercePrimaryGoal(value);
      } else if (key === 'trainingLocation') {
        payload.trainingLocation = coerceTrainingLocation(value);
      } else if (key === 'theme') {
        payload.theme = value === 'light' ? 'light' : 'dark';
      } else if (key === 'age') {
        const clamped = clampInt(value, 13, 110);
        if (clamped !== undefined) payload.age = clamped;
      } else if (key === 'heightCm') {
        const clamped = clampFloat(value, 90, 250);
        if (clamped !== undefined) payload.heightCm = clamped;
      } else if (key === 'weightKg') {
        const clamped = clampFloat(value, 25, 350);
        if (clamped !== undefined) payload.weightKg = clamped;
      } else if (key === 'daysPerWeek') {
        const clamped = clampInt(value, 1, 7);
        if (clamped !== undefined) payload.daysPerWeek = clamped;
      } else if (key === 'weeklyTarget') {
        const clamped = clampInt(value, 1, 7);
        if (clamped !== undefined) payload.weeklyTarget = clamped;
      } else if (key === 'sessionDurationMin') {
        const clamped = clampInt(value, 10, 180);
        if (clamped !== undefined) payload.sessionDurationMin = clamped;
      } else if (key === 'xp') {
        const clamped = clampInt(value, 0, 10000000);
        if (clamped !== undefined) payload.xp = clamped;
      } else if (key === 'streakDays') {
        const clamped = clampInt(value, 0, 3650);
        if (clamped !== undefined) payload.streakDays = clamped;
      } else if (key === 'equipment') {
        payload.equipment = sanitizeStringArray(value, 20, 50);
      } else if (key === 'savedExerciseIds') {
        payload.savedExerciseIds = sanitizeStringArray(value, 100, 80);
      } else if (key === 'allergies' && typeof value === 'string') {
        payload.allergies = value.slice(0, 200);
      } else if (key === 'limitations' && typeof value === 'string') {
        payload.limitations = value.slice(0, 400);
      } else if (key === 'dietaryPreference' && typeof value === 'string') {
        payload.dietaryPreference = value.slice(0, 64);
      } else if (key === 'gender' && typeof value === 'string') {
        payload.gender = value.slice(0, 32);
      } else {
        payload[key] = value;
      }
    }

    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!db) return () => {};
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeWorkouts(
  uid: string,
  onData: (logs: WorkoutLog[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!db) return () => {};
  const path = `users/${uid}/workouts`;
  const q = query(
    collection(db, 'users', uid, 'workouts'),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as WorkoutLog) })));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function logWorkoutSession(
  uid: string,
  workout: Omit<WorkoutLog, 'id' | 'userId' | 'createdAt'>
): Promise<string | null> {
  if (!db) return null;
  const path = `users/${uid}/workouts`;
  try {
    const cleanTargetMuscles = sanitizeStringArray(workout.targetMuscles, 12, 40);
    const rawExercises = Array.isArray(workout.exercises) ? workout.exercises : [];
    const completedOnly = rawExercises.filter((ex) => Math.round(Number(ex.setsCompleted) || 0) >= 1);
    if (completedOnly.length === 0) {
      return null;
    }

    const cleanExercises = completedOnly.slice(0, 25).map((ex) => ({
      exerciseId: String(ex.exerciseId || 'custom').slice(0, 80),
      name: String(ex.name || 'Exercise').trim().slice(0, 100) || 'Exercise',
      setsCompleted: Math.max(1, Math.min(50, Math.round(Number(ex.setsCompleted)))),
      repsPerSet: Math.max(1, Math.min(200, Math.round(Number(ex.repsPerSet) || 1))),
      weightKg: Math.max(0, Math.min(1000, Number(ex.weightKg) || 0)),
      ...(ex.movementType ? { movementType: ex.movementType } : {}),
      ...(typeof ex.durationSeconds === 'number' && ex.durationSeconds > 0
        ? { durationSeconds: Math.round(ex.durationSeconds) }
        : {}),
      ...(typeof ex.isHold === 'boolean' ? { isHold: ex.isHold } : {}),
    }));

    const actualTotalSets = cleanExercises.reduce((sum, item) => sum + item.setsCompleted, 0);
    const actualTotalReps = cleanExercises.reduce(
      (sum, item) => sum + item.setsCompleted * item.repsPerSet,
      0
    );
    if (actualTotalSets < 1) return null;

    const cleanTitle = (workout.title || '').trim().slice(0, 100) || 'Workout Session';
    const cleanDateStr =
      (workout.dateStr || '').trim().length >= 4
        ? workout.dateStr.trim().slice(0, 20)
        : new Date().toISOString().slice(0, 10);

    const ref = await addDoc(collection(db, 'users', uid, 'workouts'), {
      userId: uid,
      title: cleanTitle,
      splitType: (workout.splitType || 'Custom').slice(0, 64),
      location: (workout.location || 'Gym').slice(0, 32),
      durationMinutes: Math.max(1, Math.min(360, Math.round(Number(workout.durationMinutes) || 1))),
      estimatedCalories: Math.max(0, Math.min(5000, Math.round(Number(workout.estimatedCalories) || 0))),
      totalSets: Math.max(1, Math.min(200, actualTotalSets)),
      totalReps: Math.max(1, Math.min(2000, actualTotalReps)),
      targetMuscles: cleanTargetMuscles.length > 0 ? cleanTargetMuscles : ['full body'],
      exercises: cleanExercises,
      dateStr: cleanDateStr,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWorkoutSession(
  uid: string,
  workoutId: string,
  updates: {
    title: string;
    durationMinutes: number;
    estimatedCalories: number;
    totalSets: number;
    totalReps: number;
    exercises: WorkoutLog['exercises'];
  }
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/workouts/${workoutId}`;
  try {
    const rawExercises = Array.isArray(updates.exercises) ? updates.exercises : [];
    const completedOnly = rawExercises.filter((ex) => Math.round(Number(ex.setsCompleted) || 0) >= 1);
    if (completedOnly.length === 0) return;

    const cleanExercises = completedOnly.slice(0, 25).map((ex) => ({
      exerciseId: String(ex.exerciseId || 'custom').slice(0, 80),
      name: String(ex.name || 'Exercise').trim().slice(0, 100) || 'Exercise',
      setsCompleted: Math.max(1, Math.min(50, Math.round(Number(ex.setsCompleted)))),
      repsPerSet: Math.max(1, Math.min(200, Math.round(Number(ex.repsPerSet) || 1))),
      weightKg: Math.max(0, Math.min(1000, Number(ex.weightKg) || 0)),
      ...(ex.movementType ? { movementType: ex.movementType } : {}),
      ...(typeof ex.durationSeconds === 'number' && ex.durationSeconds > 0
        ? { durationSeconds: Math.round(ex.durationSeconds) }
        : {}),
      ...(typeof ex.isHold === 'boolean' ? { isHold: ex.isHold } : {}),
    }));

    const actualTotalSets = cleanExercises.reduce((sum, item) => sum + item.setsCompleted, 0);
    const actualTotalReps = cleanExercises.reduce(
      (sum, item) => sum + item.setsCompleted * item.repsPerSet,
      0
    );

    await updateDoc(doc(db, 'users', uid, 'workouts', workoutId), {
      title: (updates.title || '').trim().slice(0, 100) || 'Workout Session',
      durationMinutes: Math.max(1, Math.min(360, Math.round(Number(updates.durationMinutes) || 1))),
      estimatedCalories: Math.max(0, Math.min(5000, Math.round(Number(updates.estimatedCalories) || 0))),
      totalSets: Math.max(1, Math.min(200, actualTotalSets)),
      totalReps: Math.max(1, Math.min(2000, actualTotalReps)),
      exercises: cleanExercises,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeWorkoutSession(uid: string, workoutId: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/workouts/${workoutId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'workouts', workoutId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeNutritionLogs(
  uid: string,
  onData: (logs: NutritionLog[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!db) return () => {};
  const path = `users/${uid}/nutritionLogs`;
  const q = query(
    collection(db, 'users', uid, 'nutritionLogs'),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as NutritionLog) })));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function addNutritionLog(
  uid: string,
  entry: Omit<NutritionLog, 'id' | 'userId' | 'createdAt'>
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/nutritionLogs`;
  try {
    await addDoc(collection(db, 'users', uid, 'nutritionLogs'), {
      userId: uid,
      dateStr: entry.dateStr.slice(0, 20),
      mealType: entry.mealType,
      foodName: entry.foodName.slice(0, 120),
      servingLabel: (entry.servingLabel || '').slice(0, 64),
      calories: Math.max(0, Math.min(5000, Math.round(entry.calories))),
      proteinG: Math.max(0, Math.min(500, Number(entry.proteinG))),
      carbsG: Math.max(0, Math.min(1000, Number(entry.carbsG))),
      fatsG: Math.max(0, Math.min(500, Number(entry.fatsG))),
      waterMl: Math.max(0, Math.min(5000, Math.round(entry.waterMl))),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeNutritionLog(uid: string, logId: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/nutritionLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'nutritionLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeMeasurements(
  uid: string,
  onData: (items: BodyMeasurement[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!db) return () => {};
  const path = `users/${uid}/measurements`;
  const q = query(
    collection(db, 'users', uid, 'measurements'),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as BodyMeasurement) })));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function addBodyMeasurement(
  uid: string,
  entry: Omit<BodyMeasurement, 'id' | 'userId' | 'createdAt'>
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/measurements`;
  try {
    const payload: Record<string, unknown> = {
      userId: uid,
      dateStr: entry.dateStr.slice(0, 20),
      weightKg: Number(entry.weightKg),
      createdAt: serverTimestamp(),
    };
    if (entry.waistCm) payload.waistCm = Number(entry.waistCm);
    if (entry.chestCm) payload.chestCm = Number(entry.chestCm);
    if (entry.armCm) payload.armCm = Number(entry.armCm);
    if (entry.notes) payload.notes = entry.notes.slice(0, 240);
    await addDoc(collection(db, 'users', uid, 'measurements'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeCoachMessages(
  uid: string,
  onData: (messages: CoachMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!db) return () => {};
  const path = `users/${uid}/coachMessages`;
  const q = query(
    collection(db, 'users', uid, 'coachMessages'),
    where('userId', '==', uid),
    orderBy('createdAt', 'asc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as CoachMessage) })));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function saveCoachMessage(
  uid: string,
  msg: Omit<CoachMessage, 'id' | 'userId' | 'createdAt'>
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/coachMessages`;
  try {
    const payload: Record<string, unknown> = {
      userId: uid,
      role: msg.role,
      content: msg.content.slice(0, 4000),
      createdAt: serverTimestamp(),
    };
    if (msg.exercises && msg.exercises.length > 0) {
      payload.exercises = msg.exercises.slice(0, 12);
    }
    await addDoc(collection(db, 'users', uid, 'coachMessages'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeWorkoutPlans(
  uid: string,
  onData: (plans: WorkoutPlan[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!db) return () => {};
  const path = `users/${uid}/plans`;
  const q = query(
    collection(db, 'users', uid, 'plans'),
    where('userId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(10)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as WorkoutPlan) })));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function saveWorkoutPlan(
  uid: string,
  plan: Omit<WorkoutPlan, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/plans`;
  try {
    await addDoc(collection(db, 'users', uid, 'plans'), {
      userId: uid,
      title: plan.title.slice(0, 100),
      splitType: plan.splitType.slice(0, 64),
      daysPerWeek: Math.max(1, Math.min(7, Number(plan.daysPerWeek))),
      schedule: plan.schedule.slice(0, 7),
      active: Boolean(plan.active),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
