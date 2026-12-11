import { FirebaseApp, initializeApp } from 'firebase/app';
import {
  Auth,
  ConfirmationResult,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  RecaptchaVerifier,
  sendPasswordResetEmail,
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
  getDocFromServer,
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
 * Direct Firebase SDK Configuration for `gymaiq-app`.
 * Never falls back to legacy applet bindings or legacy project/database IDs.
 */
const LEGACY_BLOCKED_PROJECT_ID = 'natural-curve-7vr20';
const LEGACY_BLOCKED_DB_ID = 'ai-studio-799ad71f-0515-43d8-b68c-599e8e560bd4';

const GYMAIQ_PUBLIC_CONFIG = {
  projectId: 'gymaiq-app',
  authDomain: 'gymaiq-app.firebaseapp.com',
  storageBucket: 'gymaiq-app.firebasestorage.app',
  messagingSenderId: '243591385163',
  appId: '1:243591385163:web:d171447dfaf96be5867dce',
  firestoreDatabaseId: 'ai-studio-461122e1-bd04-4ccf-8918-5cf685cf54c8',
} as const;

export interface DirectFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  firestoreDatabaseId?: string;
}

function readDirectGymaiqConfig(): { config: DirectFirebaseConfig | null; missingEnvVars: string[] } {
  const env = import.meta.env as Record<string, string | undefined>;
  const apiKey = (env.VITE_FIREBASE_API_KEY || '').trim();
  const projectId = (env.VITE_FIREBASE_PROJECT_ID || GYMAIQ_PUBLIC_CONFIG.projectId).trim();
  const authDomain = (env.VITE_FIREBASE_AUTH_DOMAIN || GYMAIQ_PUBLIC_CONFIG.authDomain).trim();
  const storageBucket = (env.VITE_FIREBASE_STORAGE_BUCKET || GYMAIQ_PUBLIC_CONFIG.storageBucket).trim();
  const messagingSenderId = (env.VITE_FIREBASE_MESSAGING_SENDER_ID || GYMAIQ_PUBLIC_CONFIG.messagingSenderId).trim();
  const appId = (env.VITE_FIREBASE_APP_ID || GYMAIQ_PUBLIC_CONFIG.appId).trim();
  const databaseId = (env.VITE_FIREBASE_DATABASE_ID || GYMAIQ_PUBLIC_CONFIG.firestoreDatabaseId).trim();

  if (projectId === LEGACY_BLOCKED_PROJECT_ID || projectId !== 'gymaiq-app') {
    console.warn(`Blocked invalid Firebase projectId "${projectId}". Expected "gymaiq-app".`);
    return { config: null, missingEnvVars: ['VITE_FIREBASE_PROJECT_ID'] };
  }
  if (databaseId === LEGACY_BLOCKED_DB_ID || databaseId === '(default)' || !databaseId) {
    console.warn(`Blocked invalid Firestore database ID "${databaseId}". Expected "${GYMAIQ_PUBLIC_CONFIG.firestoreDatabaseId}".`);
    return { config: null, missingEnvVars: ['VITE_FIREBASE_DATABASE_ID'] };
  }
  if (!apiKey) {
    return { config: null, missingEnvVars: ['VITE_FIREBASE_API_KEY'] };
  }

  return {
    config: {
      apiKey,
      authDomain,
      projectId,
      storageBucket,
      messagingSenderId: messagingSenderId || undefined,
      appId,
      firestoreDatabaseId: databaseId,
    },
    missingEnvVars: [],
  };
}

const { config: directConfig, missingEnvVars } = readDirectGymaiqConfig();

export const isFirebaseConfigured = Boolean(directConfig);
export const MISSING_FIREBASE_ENV_VARS = missingEnvVars;
export const FIREBASE_PROJECT_ID = directConfig?.projectId || GYMAIQ_PUBLIC_CONFIG.projectId;
export const FIREBASE_DATABASE_ID =
  directConfig?.firestoreDatabaseId || GYMAIQ_PUBLIC_CONFIG.firestoreDatabaseId;
export const IS_TARGET_GYMAIQ_PROJECT = directConfig?.projectId === 'gymaiq-app';

let app: FirebaseApp | null = null;
export let auth: Auth | null = null;
export let db: Firestore | null = null;

if (directConfig) {
  app = initializeApp(directConfig);
  auth = getAuth(app);
  db = directConfig.firestoreDatabaseId
    ? getFirestore(app, directConfig.firestoreDatabaseId)
    : getFirestore(app);
}

const googleProvider = new GoogleAuthProvider();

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
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: client is offline.');
    }
  }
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
  return signInWithPopup(requireAuth(), googleProvider);
}

export async function signInWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(requireAuth(), email.trim(), password);
}

export async function signUpWithEmail(email: string, password: string, displayName?: string) {
  const cred = await createUserWithEmailAndPassword(requireAuth(), email.trim(), password);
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
  return signInWithPhoneNumber(requireAuth(), phoneNumber.trim(), verifier);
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
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}/workouts`;
  try {
    await addDoc(collection(db, 'users', uid, 'workouts'), {
      userId: uid,
      title: workout.title.slice(0, 100),
      splitType: (workout.splitType || 'Custom').slice(0, 64),
      location: (workout.location || 'Gym').slice(0, 32),
      durationMinutes: Math.max(1, Math.min(360, Math.round(workout.durationMinutes))),
      estimatedCalories: Math.max(0, Math.min(5000, Math.round(workout.estimatedCalories))),
      totalSets: Math.max(1, Math.min(200, Math.round(workout.totalSets))),
      totalReps: Math.max(1, Math.min(2000, Math.round(workout.totalReps))),
      targetMuscles: workout.targetMuscles.slice(0, 12),
      exercises: workout.exercises.slice(0, 25),
      dateStr: workout.dateStr.slice(0, 20),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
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
