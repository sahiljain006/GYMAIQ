export type MuscleId =
  | 'chest'
  | 'upper_chest'
  | 'lower_chest'
  | 'shoulders'
  | 'front_deltoids'
  | 'side_deltoids'
  | 'rear_deltoids'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'abs'
  | 'obliques'
  | 'upper_back'
  | 'lats'
  | 'traps'
  | 'lower_back'
  | 'glutes'
  | 'quadriceps'
  | 'hamstrings'
  | 'calves';

export type BodyPartCategory =
  | 'Chest'
  | 'Shoulders'
  | 'Arms'
  | 'Back'
  | 'Abs'
  | 'Legs'
  | 'Glutes'
  | 'Calves'
  | 'Full Body';

export type MuscleRegion =
  | 'Chest'
  | 'Back'
  | 'Shoulders'
  | 'Biceps'
  | 'Triceps'
  | 'Forearms & Grip'
  | 'Abs & Core'
  | 'Glutes'
  | 'Quads'
  | 'Hamstrings'
  | 'Calves';

export type EquipmentCategory =
  | 'Barbell'
  | 'Dumbbells'
  | 'Cable machine'
  | 'Smith machine'
  | 'Bench'
  | 'Resistance bands'
  | 'Pull-up bar'
  | 'Kettlebells'
  | 'Leg press'
  | 'Lat pulldown machine'
  | 'Hand gripper'
  | 'Bodyweight'
  | 'No equipment';

export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export type FitnessGoal =
  | 'Build muscle'
  | 'Lose body fat'
  | 'Build strength'
  | 'Improve endurance'
  | 'Gain healthy weight'
  | 'General fitness';

export type TrainingLocation = 'Commercial gym' | 'Home' | 'Both';

export type ExerciseAnimationKey =
  | 'bench_press'
  | 'flat_db_press'
  | 'incline_db_press'
  | 'incline_barbell_press'
  | 'chest_press_machine'
  | 'band_chest_press'
  | 'floor_press'
  | 'pushup'
  | 'incline_pushup'
  | 'decline_pushup'
  | 'close_pushup'
  | 'cable_fly'
  | 'db_chest_fly'
  | 'chest_squeeze'
  | 'doorway_stretch'
  | 'overhead_press'
  | 'barbell_overhead_press'
  | 'arnold_press'
  | 'wall_slide'
  | 'lateral_raise'
  | 'front_raise'
  | 'rear_delt_fly'
  | 'cable_face_pull'
  | 'bicep_curl'
  | 'incline_db_curl'
  | 'concentration_curl'
  | 'cable_curl'
  | 'hammer_curl'
  | 'zottman_curl'
  | 'hand_gripper'
  | 'tricep_pushdown'
  | 'tricep_kickback'
  | 'skull_crusher'
  | 'cable_overhead_tricep'
  | 'bench_dip'
  | 'lat_pulldown'
  | 'straight_arm_pulldown'
  | 'pullup'
  | 'dead_hang'
  | 'barbell_row'
  | 'single_arm_db_row'
  | 'seated_cable_row'
  | 'resistance_band_row'
  | 'deadlift'
  | 'sumo_deadlift'
  | 'back_squat'
  | 'front_squat'
  | 'leg_press'
  | 'leg_extension'
  | 'leg_curl'
  | 'goblet_squat'
  | 'jump_squat'
  | 'romanian_deadlift'
  | 'standing_hamstring_stretch'
  | 'lunges'
  | 'bulgarian_split_squat'
  | 'step_up'
  | 'goblet_lunge'
  | 'calf_raise'
  | 'leg_press_calf_raise'
  | 'hip_thrust'
  | 'crunch'
  | 'cable_crunch'
  | 'bicycle_crunch'
  | 'plank'
  | 'side_plank'
  | 'mountain_climber'
  | 'shoulder_tap'
  | 'bird_dog'
  | 'cat_cow'
  | 'hanging_leg_raise'
  | 'lying_leg_raise'
  | 'dead_bug'
  | 'hollow_hold'
  | 'russian_twist'
  | 'cable_woodchopper'
  | 'thoracic_rotation'
  | 'band_pallof_press'
  | 'kettlebell_swing'
  | 'kb_clean_press'
  | 'thruster'
  | 'burpee'
  | 'high_knees'
  | 'jumping_jacks'
  | 'worlds_greatest_stretch'
  | 'pike_pushup'
  | 'hindu_pushup'
  | 'glute_bridge'
  | 'single_leg_bridge'
  | 'shrug'
  | 'upright_row'
  | 'farmers_walk'
  | 'wrist_curl'
  | 'isometric_bicep_curl'
  | 'prone_y_row'
  | 'idle';

export interface ExerciseVariation {
  name: string;
  equipment?: string;
  difficulty?: DifficultyLevel;
  note?: string;
  animationKey?: ExerciseAnimationKey;
}

export type ExerciseCategory = 'Strength' | 'Conditioning' | 'Mobility' | 'Stretch';

export type FuelDietFilter =
  | 'Auto'
  | 'Vegetarian'
  | 'Eggetarian'
  | 'Non-Vegetarian'
  | 'Vegan'
  | 'Jain';

export interface Exercise {
  id: string;
  name: string;
  animationKey: ExerciseAnimationKey;
  bodyPart: BodyPartCategory;
  targetMuscle: MuscleId;
  secondaryMuscles: MuscleId[];
  equipment: EquipmentCategory[];
  location: 'Gym' | 'Home' | 'Both';
  goal: FitnessGoal[];
  difficulty: DifficultyLevel;
  movementPattern?: string;
  category?: ExerciseCategory;
  suitableGoals?: FitnessGoal[];
  variationFamily?: string;
  variations?: ExerciseVariation[];
  startingPosition: string;
  correctMovement: string;
  setsReps: string;
  defaultSets: number;
  defaultReps: number;
  isHoldExercise?: boolean;
  breathingTechnique: string;
  restSeconds: number;
  commonMistakes: string[];
  safetyInstructions: string;
  beginnerVariation: string;
  advancedVariation: string;
  homeAlternative: string;
  visualCues: [string, string, string];
  metValue: number;
  demoType?: '3d' | 'guide';
}

export interface ExtraUserPrefs {
  likedFoodIds: string[];
  dislikedFoodIds: string[];
  favoriteFoodIds: string[];
  waterTargetMl?: number;
  onboardingDismissed?: boolean;
}

export interface MuscleMetadata {
  id: MuscleId;
  name: string;
  view: 'front' | 'back' | 'both';
  anatomyFunction: string;
  regionLabel: string;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  photoUrl?: string;
  age?: number;
  heightCm?: number;
  weightKg?: number;
  gender?: string;
  experienceLevel: DifficultyLevel;
  primaryGoal: FitnessGoal;
  trainingLocation: TrainingLocation;
  equipment: string[];
  daysPerWeek: number;
  weeklyTarget?: number;
  sessionDurationMin: number;
  dietaryPreference?: string;
  allergies?: string;
  limitations?: string;
  theme: 'dark' | 'light';
  xp: number;
  streakDays: number;
  savedExerciseIds: string[];
  sorenessMap: Record<string, number>;
  personalRecords: Record<string, { weightKg: number; reps: number; dateStr: string }>;
  onboardingComplete: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkoutSessionExercise {
  exerciseId: string;
  name: string;
  sets: number;
  reps: number;
  restSeconds: number;
  completedSets: number;
  weightKg?: number;
  targetMuscle: MuscleId;
  movementType?: 'reps' | 'hold';
  durationSeconds?: number;
  isHoldExercise?: boolean;
}

export type CoachGender = 'male' | 'female';
export type CoachLanguage = 'en' | 'hi' | 'ta';

export interface ActiveWorkoutSession {
  id: string;
  title: string;
  splitType: string;
  location: 'Gym' | 'Home';
  exercises: WorkoutSessionExercise[];
  currentIndex: number;
  startedAtMs: number;
  activeElapsedSec?: number;
  lastResumedAtMs?: number | null;
  isPaused?: boolean;
  restEndAtMs?: number | null;
  restTotalSec?: number;
}

export interface WorkoutLog {
  id?: string;
  userId: string;
  title: string;
  splitType?: string;
  location?: string;
  durationMinutes: number;
  estimatedCalories: number;
  totalSets: number;
  totalReps: number;
  targetMuscles: string[];
  exercises: Array<{
    exerciseId: string;
    name: string;
    setsCompleted: number;
    repsPerSet: number;
    weightKg?: number;
    movementType?: 'reps' | 'hold';
    durationSeconds?: number;
    isHold?: boolean;
  }>;
  dateStr: string;
  createdAt?: unknown;
}

export interface NutritionLog {
  id?: string;
  userId: string;
  dateStr: string;
  mealType:
    | 'Breakfast'
    | 'Lunch'
    | 'Evening Snack'
    | 'Pre-Workout'
    | 'Post-Workout'
    | 'Dinner'
    | 'Hydration';
  foodName: string;
  servingLabel?: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  waterMl: number;
  createdAt?: unknown;
}

export interface BodyMeasurement {
  id?: string;
  userId: string;
  dateStr: string;
  weightKg: number;
  waistCm?: number;
  chestCm?: number;
  armCm?: number;
  notes?: string;
  createdAt?: unknown;
}

export interface CoachStructuredExercise {
  exerciseId: string;
  name: string;
  sets: number;
  reps: number;
  repetitions?: number;
  durationSeconds?: number;
  movementType?: 'reps' | 'hold';
  isHoldExercise?: boolean;
  restSeconds: number;
  difficulty: string;
  equipment: string;
  targetMuscle: string;
  commonMistake: string;
  alternative: string;
}

export interface CoachMealItem {
  mealType: string;
  dishName: string;
  portionDescription: string;
  estimatedCalories: number;
  estimatedProteinG: number;
  estimatedCarbsG: number;
  estimatedFatsG: number;
  swapOption?: string;
}

export interface CoachMuscleFocus {
  muscleId: MuscleId;
  reason: string;
}

export interface CoachMessage {
  id?: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  exercises?: CoachStructuredExercise[];
  mealPlan?: CoachMealItem[];
  hydrationTip?: string;
  muscleFocus?: CoachMuscleFocus;
  isStreaming?: boolean;
  isError?: boolean;
  createdAt?: unknown;
}

export interface WorkoutPlanDay {
  dayLabel: string;
  focus: string;
  isRest: boolean;
  exerciseIds: string[];
  durationMinutes?: number;
}

export interface WorkoutPlan {
  id?: string;
  userId: string;
  title: string;
  splitType: string;
  daysPerWeek: number;
  schedule: WorkoutPlanDay[];
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppSection = 'today' | 'train' | 'coach' | 'progress' | 'profile';

export type TrainSubMode = 'exercises' | 'quick' | 'live' | 'scanner';

export type TrainLocationMode = 'Gym' | 'Home';

export interface GoalLabGuide {
  id: string;
  title: string;
  tagline: string;
  targetMuscles: MuscleId[];
  train: string[];
  eat: string[];
  avoid: string[];
  recover: string[];
  expect: string;
  keyExerciseIds: string[];
}

export interface SmartProgressionHint {
  lastWeightKg: number;
  lastReps: number;
  suggestedWeightKg: number;
  suggestedReps: number;
  label: string;
}


