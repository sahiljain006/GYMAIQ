import { EXERCISES, MUSCLE_METADATA, resolveExerciseById } from '../data/exercises';
import { FOOD_DATABASE, FoodItem } from '../data/indianFoods';
import {
  CoachMessage,
  DifficultyLevel,
  Exercise,
  ExtraUserPrefs,
  FitnessGoal,
  FuelDietFilter,
  MuscleId,
  MuscleRegion,
  SmartProgressionHint,
  UserProfile,
  WorkoutLog,
  WorkoutPlan,
  WorkoutPlanDay,
  WorkoutSessionExercise,
} from '../types/gym';
export type { FuelDietFilter };

export const ELEVEN_MUSCLE_REGIONS: MuscleRegion[] = [
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Forearms & Grip',
  'Abs & Core',
  'Glutes',
  'Quads',
  'Hamstrings',
  'Calves',
];

const KNOWN_HOLD_IDS = new Set([
  'forearm-plank',
  'side-plank-hold',
  'bodyweight-forearm-hold',
  'self-resisted-bicep-hold',
  'isometric-chest-squeeze',
  'dead-hang-grip-hold',
  'hollow-body-hold',
  'pallof-band-anti-rotation',
  'dumbbell-farmers-walk',
  'high-knees-conditioning',
  'jumping-jacks-warmup',
  'worlds-greatest-stretch',
  'standing-hamstring-stretch',
  'doorway-pec-stretch',
]);

export function isHoldLikeExercise(ex: {
  id?: string;
  exerciseId?: string;
  name?: string;
  isHoldExercise?: boolean;
  movementType?: 'reps' | 'hold';
}): boolean {
  if (ex.isHoldExercise === true || ex.movementType === 'hold') return true;
  const id = ex.exerciseId || ex.id || '';
  if (id && KNOWN_HOLD_IDS.has(id)) return true;
  if (ex.name && /\b(plank|isometric.*hold|static\s*hold)\b/i.test(ex.name)) return true;
  return false;
}

export function formatExercisePrescription(
  ex:
    | (Pick<Exercise, 'id' | 'name' | 'defaultReps' | 'defaultSets' | 'isHoldExercise'> & {
        durationSeconds?: number;
        movementType?: 'reps' | 'hold';
      })
    | {
        exerciseId?: string;
        name?: string;
        reps: number;
        sets: number;
        isHoldExercise?: boolean;
        movementType?: 'reps' | 'hold';
        durationSeconds?: number;
      }
): string {
  const sets = 'defaultSets' in ex ? ex.defaultSets : ex.sets;
  const rawReps = 'defaultReps' in ex ? ex.defaultReps : ex.reps;
  const isHold = isHoldLikeExercise(ex);
  if (isHold) {
    const secs = Math.max(15, ex.durationSeconds || rawReps || 30);
    return `${sets} ${sets === 1 ? 'set' : 'sets'} × ${secs} sec hold`;
  }
  return `${sets} ${sets === 1 ? 'set' : 'sets'} × ${rawReps} reps`;
}

export function estimateSetDurationSeconds(
  ex:
    | (Pick<Exercise, 'id' | 'name' | 'defaultReps' | 'isHoldExercise'> & {
        durationSeconds?: number;
        movementType?: 'reps' | 'hold';
      })
    | {
        exerciseId?: string;
        name?: string;
        reps: number;
        isHoldExercise?: boolean;
        movementType?: 'reps' | 'hold';
        durationSeconds?: number;
      }
): number {
  const rawReps = 'defaultReps' in ex ? ex.defaultReps : ex.reps;
  if (isHoldLikeExercise(ex)) {
    return Math.max(15, ex.durationSeconds || rawReps || 30);
  }
  return Math.max(25, Math.min(60, Math.round(rawReps * 3)));
}

export function getExerciseMuscleRegions(ex: Exercise): MuscleRegion[] {
  const regions = new Set<MuscleRegion>();
  const all = [ex.targetMuscle, ...(ex.secondaryMuscles || [])];
  for (const m of all) {
    if (m === 'chest' || m === 'upper_chest' || m === 'lower_chest') regions.add('Chest');
    else if (m === 'lats' || m === 'upper_back' || m === 'traps' || m === 'lower_back') regions.add('Back');
    else if (m === 'shoulders' || m === 'front_deltoids' || m === 'side_deltoids' || m === 'rear_deltoids') regions.add('Shoulders');
    else if (m === 'biceps') regions.add('Biceps');
    else if (m === 'triceps') regions.add('Triceps');
    else if (m === 'forearms') regions.add('Forearms & Grip');
    else if (m === 'abs' || m === 'obliques') regions.add('Abs & Core');
    else if (m === 'glutes') regions.add('Glutes');
    else if (m === 'quadriceps') regions.add('Quads');
    else if (m === 'hamstrings') regions.add('Hamstrings');
    else if (m === 'calves') regions.add('Calves');
  }
  return Array.from(regions);
}

export function matchesMuscleRegion(ex: Exercise, region: MuscleRegion | 'All'): boolean {
  if (region === 'All') return true;
  if (region === 'Forearms & Grip' && ex.targetMuscle === 'forearms') return true;
  return getExerciseMuscleRegions({ ...ex, secondaryMuscles: [] }).includes(region);
}

export interface MacroTargets {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  waterMl: number;
}

const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function getTodayDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDateStrOffset(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function calculateNutritionTargets(profile: UserProfile): MacroTargets {
  const weightKg = profile.weightKg || 72;
  const heightCm = profile.heightCm || 174;
  const age = profile.age || 26;
  const isFemale = profile.gender?.toLowerCase() === 'female';

  const bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + (isFemale ? -161 : 5);
  const days = profile.daysPerWeek || 4;
  const activityMultiplier = days <= 2 ? 1.35 : days <= 4 ? 1.5 : 1.65;
  const tdee = Math.round(bmr * activityMultiplier);

  let calories = tdee;
  if (profile.primaryGoal === 'Lose body fat') calories = Math.max(1400, tdee - 400);
  else if (profile.primaryGoal === 'Build muscle' || profile.primaryGoal === 'Gain healthy weight')
    calories = tdee + 250;

  const proteinFactor =
    profile.primaryGoal === 'Build muscle' ||
    profile.primaryGoal === 'Lose body fat' ||
    profile.primaryGoal === 'Build strength'
      ? 1.8
      : 1.5;

  const proteinG = Math.round(weightKg * proteinFactor);
  const fatsG = Math.round((calories * 0.27) / 9);
  const remainingKcal = Math.max(200, calories - proteinG * 4 - fatsG * 9);
  const carbsG = Math.round(remainingKcal / 4);
  const waterMl = Math.round(weightKg * 38);

  return { calories, proteinG, carbsG, fatsG, waterMl };
}

export type MuscleRecoveryStatus =
  | 'Ready'
  | 'Recovering'
  | 'Consider Rest'
  | 'Insufficient Data';

export interface MuscleRecoveryEntry {
  muscleId: MuscleId;
  name: string;
  status: MuscleRecoveryStatus;
  readinessPct: number | null;
  hoursSinceTrained: number | null;
  sorenessLevel: number;
  isEstimated: boolean;
}

export function hasCompleteMacroProfile(profile: UserProfile): boolean {
  return Boolean(
    profile?.weightKg &&
      profile.weightKg > 25 &&
      profile?.heightCm &&
      profile.heightCm > 90 &&
      profile?.age &&
      profile.age > 12
  );
}

export interface DailyFuelSuggestion {
  hasMacroTargets: boolean;
  targets: MacroTargets | null;
  foodId: string;
  mealName: string;
  servingLabel: string;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  calories: number;
  dietNote: string;
  limitOrSwapTip: string;
}

export function getFuelMealOptions(
  profile: UserProfile,
  extraPrefs?: Partial<ExtraUserPrefs>,
  dietOverride: FuelDietFilter = 'Auto',
  dateKey: string = getTodayDateStr()
): FoodItem[] {
  const diet = (
    dietOverride !== 'Auto' ? dietOverride : profile?.dietaryPreference || 'Balanced'
  ).toLowerCase();
  const allergiesRaw = (profile?.allergies || '').toLowerCase();
  const allergyTokens = allergiesRaw
    .split(/[,;/]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const isVegan = diet.includes('vegan');
  const isJain = diet.includes('jain');
  const isVeg = !isVegan && !isJain && diet.includes('veg') && !diet.includes('non');
  const isEgg = diet.includes('egg');

  const dislikedSet = new Set(extraPrefs?.dislikedFoodIds || []);
  const likedSet = new Set(extraPrefs?.likedFoodIds || []);
  const favoriteSet = new Set(extraPrefs?.favoriteFoodIds || []);

  const compatible = FOOD_DATABASE.filter((f) => {
    if (isVegan && !f.vegan) return false;
    if (isJain && !f.jain) return false;
    if (isVeg && f.dietType !== 'Vegetarian') return false;
    if (isEgg && f.dietType === 'Non-Vegetarian') return false;
    const itemAllergens = (f.allergens || []).map((a) => a.toLowerCase());
    const nameLower = f.name.toLowerCase();
    for (const token of allergyTokens) {
      if (token.length < 2) continue;
      if (itemAllergens.some((a) => a.includes(token) || token.includes(a)) || nameLower.includes(token)) {
        return false;
      }
    }
    return true;
  });

  // Only exclude disliked meals if at least 1 compatible option remains; never leak incompatible diets
  const nonDisliked = compatible.filter((f) => !dislikedSet.has(f.id));
  const pool = nonDisliked.length > 0 ? nonDisliked : compatible;

  const goal = profile?.primaryGoal || 'General fitness';
  const scoreFood = (f: FoodItem): number => {
    let score = 0;
    if (favoriteSet.has(f.id)) score += 100;
    if (likedSet.has(f.id)) score += 20;
    // Prefer composed balanced meals over raw single ingredients in top suggestions
    if (f.category === 'Indian Staple' || f.category === 'High-Protein') score += 12;
    if (f.calories >= 210 && f.calories <= 520) score += 10;

    const proteinPer100Kcal = f.calories > 0 ? (f.proteinG / f.calories) * 100 : 0;
    if (goal === 'Lose body fat') {
      score += proteinPer100Kcal * 3.5;
      if (f.calories <= 360) score += 12;
      if (f.fiberG >= 5) score += 8;
    } else if (goal === 'Build muscle' || goal === 'Build strength') {
      score += f.proteinG * 1.1;
      if (f.proteinG >= 18) score += 12;
    } else if (goal === 'Gain healthy weight') {
      score += f.calories * 0.05 + f.proteinG * 0.7;
    } else if (goal === 'Improve endurance') {
      score += f.carbsG * 0.35 + f.proteinG * 0.8;
    } else {
      score += f.proteinG * 0.9 + f.fiberG * 0.7;
    }

    // Gentle preference when diet is Non-Veg / Egg to highlight those staples fairly too
    if (diet.includes('non') && f.dietType === 'Non-Vegetarian') score += 8;
    if (isEgg && f.dietType === 'Eggetarian') score += 8;
    return score;
  };

  const baseRanked = [...pool].sort((a, b) => scoreFood(b) - scoreFood(a));
  const favorites = baseRanked.filter((f) => favoriteSet.has(f.id));
  const nonFavorites = baseRanked.filter((f) => !favoriteSet.has(f.id));
  if (nonFavorites.length <= 1) {
    return [...favorites, ...nonFavorites];
  }

  // Rotate top compatible composed meals cleanly by calendar day so users see fresh daily variety
  const topSliceCount = Math.min(5, nonFavorites.length);
  const parsedDay = Date.parse(`${dateKey}T00:00:00Z`);
  const dayNumber = Number.isFinite(parsedDay) ? Math.floor(parsedDay / 86400000) : 0;
  const shift = ((dayNumber % topSliceCount) + topSliceCount) % topSliceCount;
  const topSlice = nonFavorites.slice(0, topSliceCount);
  const rotatedTop = [...topSlice.slice(shift), ...topSlice.slice(0, shift)];

  return [...favorites, ...rotatedTop, ...nonFavorites.slice(topSliceCount)];
}

export function getDailyFuelSuggestion(
  profile: UserProfile,
  extraPrefs?: Partial<ExtraUserPrefs>,
  mealIndex = 0,
  dietOverride: FuelDietFilter = 'Auto',
  portionMultiplier = 1
): DailyFuelSuggestion {
  const hasMacros = hasCompleteMacroProfile(profile);
  const targets = hasMacros ? calculateNutritionTargets(profile) : null;
  const allergiesRaw = (profile?.allergies || '').toLowerCase();
  const allergyTokens = allergiesRaw
    .split(/[,;/]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const effectiveDiet = (
    dietOverride && dietOverride !== 'Auto'
      ? dietOverride
      : profile?.dietaryPreference || 'Balanced'
  ).toLowerCase();
  const isVegan = effectiveDiet.includes('vegan');
  const isJain = effectiveDiet.includes('jain');

  const ranked = getFuelMealOptions(profile, extraPrefs, dietOverride);
  if (ranked.length === 0) {
    return {
      hasMacroTargets: hasMacros,
      targets,
      foodId: 'none',
      mealName: 'No matching meals for active filter',
      servingLabel: 'Adjust allergies or diet filter',
      proteinG: 0,
      carbsG: 0,
      fatsG: 0,
      calories: 0,
      dietNote: 'Relax one allergy keyword or switch diet filter to view verified meal options.',
      limitOrSwapTip: 'Tap Edit Diet in Profile to refine excluded ingredients.',
    };
  }
  const safeIdx = ((mealIndex % ranked.length) + ranked.length) % ranked.length;
  const preferred = ranked[safeIdx];

  const hasDairyAllergy = allergyTokens.some((t) => ['dairy', 'milk', 'lactose', 'curd', 'paneer'].includes(t));
  const hasSoyAllergy = allergyTokens.some((t) => ['soy', 'soya'].includes(t));

  let limitOrSwapTip: string;
  if (isVegan || hasDairyAllergy) {
    limitOrSwapTip = hasSoyAllergy
      ? 'Plant-only tip: swap fried tea snacks for roasted chana, green moong sprouts chaat, or pesarattu for clean dairy-free protein.'
      : 'Plant-only tip: swap sugary snacks or fried pakoras for roasted chana, sprouts chaat, tofu, or soya chunks (100% dairy-free).';
  } else if (isJain) {
    limitOrSwapTip =
      'Jain-safe tip: swap fried snacks for roasted chana, sprouted moong chaat, makhana, or plain curd (no onion, garlic, or root vegetables).';
  } else if (profile?.primaryGoal === 'Lose body fat') {
    limitOrSwapTip =
      'Keep added cooking oil to 1 tsp and fill half your plate with high-fiber vegetables.';
  } else {
    limitOrSwapTip =
      'Swap sugary tea snacks or fried pakoras for roasted chana, sprouts chaat, or curd.';
  }

  const safeMult = Number.isFinite(portionMultiplier) && portionMultiplier > 0 ? portionMultiplier : 1;

  return {
    hasMacroTargets: hasMacros,
    targets,
    foodId: preferred.id,
    mealName: preferred.name,
    servingLabel: preferred.servingSize,
    proteinG: Math.round(preferred.proteinG * safeMult),
    carbsG: Math.round(preferred.carbsG * safeMult),
    fatsG: Math.round(preferred.fatsG * safeMult),
    calories: Math.round(preferred.calories * safeMult),
    dietNote: preferred.notes,
    limitOrSwapTip,
  };
}

export interface FuelSwapOption {
  food: FoodItem;
  optionIndex: number;
  calories: number;
  proteinG: number;
  caloriesDelta: number;
  proteinDeltaG: number;
  reason: string;
}

export function getFuelSwapSuggestions(
  profile: UserProfile,
  extraPrefs: Partial<ExtraUserPrefs> | undefined,
  currentFoodId: string,
  dietOverride: FuelDietFilter = 'Auto',
  portionMultiplier = 1
): FuelSwapOption[] {
  const ranked = getFuelMealOptions(profile, extraPrefs, dietOverride);
  if (ranked.length <= 1) return [];
  const currentIdx = Math.max(
    0,
    ranked.findIndex((f) => f.id === currentFoodId)
  );
  const currentFood = ranked[currentIdx] || ranked[0];
  const safeMult = Number.isFinite(portionMultiplier) && portionMultiplier > 0 ? portionMultiplier : 1;
  const currentKcal = Math.round(currentFood.calories * safeMult);
  const currentProt = Math.round(currentFood.proteinG * safeMult);

  // Build rotated pool starting after currentIdx so cycling "Next Meal" rotates swaps instead of repeating top 3
  const rotated: Array<{ food: FoodItem; optionIndex: number }> = [];
  for (let offset = 1; offset < ranked.length; offset++) {
    const optionIndex = (currentIdx + offset) % ranked.length;
    rotated.push({ food: ranked[optionIndex], optionIndex });
  }

  const pickedIds = new Set<string>();
  const chosen: Array<{ food: FoodItem; optionIndex: number }> = [];

  const highProtCandidate = rotated.find(({ food }) => food.proteinG > currentFood.proteinG + 2);
  if (highProtCandidate) {
    pickedIds.add(highProtCandidate.food.id);
    chosen.push(highProtCandidate);
  }

  const lighterCandidate = rotated.find(
    ({ food }) => !pickedIds.has(food.id) && food.calories <= currentFood.calories - 50
  );
  if (lighterCandidate) {
    pickedIds.add(lighterCandidate.food.id);
    chosen.push(lighterCandidate);
  }

  for (const cand of rotated) {
    if (chosen.length >= 3) break;
    if (!pickedIds.has(cand.food.id)) {
      pickedIds.add(cand.food.id);
      chosen.push(cand);
    }
  }

  return chosen.slice(0, 3).map(({ food, optionIndex }) => {
    const calories = Math.round(food.calories * safeMult);
    const proteinG = Math.round(food.proteinG * safeMult);
    const caloriesDelta = calories - currentKcal;
    const proteinDeltaG = proteinG - currentProt;

    let reason = 'Balanced macro swap';
    if (proteinDeltaG >= 4) {
      reason = `+${proteinDeltaG}g protein swap`;
    } else if (caloriesDelta <= -50) {
      reason = `Lighter (-${Math.abs(caloriesDelta)} kcal)`;
    } else if (food.vegan && !currentFood.vegan) {
      reason = 'Dairy-free vegan swap';
    } else if (food.jain) {
      reason = 'Jain-compatible swap';
    }

    return {
      food,
      optionIndex,
      calories,
      proteinG,
      caloriesDelta,
      proteinDeltaG,
      reason,
    };
  });
}

export interface RecentlyTrainedMuscleSummary {
  muscleId: MuscleId;
  name: string;
  dateStr: string;
  sessionsCount: number;
}

export function computeRecentlyTrainedMuscles(workouts: WorkoutLog[] = []): RecentlyTrainedMuscleSummary[] {
  const safeWorkouts = Array.isArray(workouts) ? workouts : [];
  if (safeWorkouts.length === 0) return [];
  const map = new Map<MuscleId, { dateStr: string; count: number }>();
  for (const w of safeWorkouts) {
    for (const rawM of Array.isArray(w?.targetMuscles) ? w.targetMuscles : []) {
      const mId = String(rawM).replace(/\s+/g, '_') as MuscleId;
      if (!MUSCLE_METADATA[mId]) continue;
      const existing = map.get(mId);
      if (!existing) {
        map.set(mId, { dateStr: w.dateStr || getTodayDateStr(), count: 1 });
      } else {
        existing.count += 1;
        if (w.dateStr && w.dateStr > existing.dateStr) existing.dateStr = w.dateStr;
      }
    }
  }
  return Array.from(map.entries())
    .map(([muscleId, info]) => ({
      muscleId,
      name: MUSCLE_METADATA[muscleId]?.name || muscleId.replace(/_/g, ' '),
      dateStr: info.dateStr,
      sessionsCount: info.count,
    }))
    .sort((a, b) => (b.dateStr > a.dateStr ? 1 : -1))
    .slice(0, 6);
}

export function computeStreakDays(workouts: WorkoutLog[] = []): number {
  const safeWorkouts = Array.isArray(workouts) ? workouts : [];
  const uniqueDates = new Set(safeWorkouts.map((w) => w.dateStr).filter(Boolean));
  if (uniqueDates.size === 0) return 0;

  let streak = 0;
  let offset = 0;
  const today = getTodayDateStr();
  const yesterday = getDateStrOffset(1);
  if (!uniqueDates.has(today) && uniqueDates.has(yesterday)) {
    offset = 1;
  }
  while (uniqueDates.has(getDateStrOffset(offset))) {
    streak += 1;
    offset += 1;
  }
  return streak;
}

export function recomputePersonalRecordsFromHistory(
  logs: WorkoutLog[]
): UserProfile['personalRecords'] {
  const nextPrs: UserProfile['personalRecords'] = {};
  for (const w of Array.isArray(logs) ? logs : []) {
    const dateStr = w.dateStr || getTodayDateStr();
    for (const ex of Array.isArray(w.exercises) ? w.exercises : []) {
      if (!ex?.exerciseId) continue;
      const weightKg = Math.max(0, Number(ex.weightKg) || 0);
      const reps = Math.max(0, Math.round(Number(ex.repsPerSet) || 0));
      const existing = nextPrs[ex.exerciseId];
      const isBetter =
        !existing ||
        weightKg > existing.weightKg ||
        (weightKg === existing.weightKg && reps > existing.reps) ||
        (weightKg === existing.weightKg && reps === existing.reps && dateStr > existing.dateStr);
      if (isBetter) {
        nextPrs[ex.exerciseId] = { weightKg, reps, dateStr };
      }
    }
  }
  return nextPrs;
}

export function isZeroEquipmentExercise(ex: Exercise): boolean {
  return ex.equipment.some((e) => e === 'Bodyweight' || e === 'No equipment');
}

function parseEquipmentList(raw: string | undefined): string[] {
  return (raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function matchesEquipmentRequirements(
  ex: Exercise,
  selectedEquipment: string[],
  location: 'Gym' | 'Home'
): boolean {
  if (ex.animationKey === 'idle') return false;
  if (location === 'Home') {
    if (ex.location === 'Gym') return false;
    return isZeroEquipmentExercise(ex);
  }
  // Gym mode: empty selection means "All equipment"
  const safeSelected = (Array.isArray(selectedEquipment) ? selectedEquipment : []).filter(
    (s) => s && s !== 'All equipment'
  );
  if (safeSelected.length === 0) return true;
  const eqSet = new Set(safeSelected);
  if (isZeroEquipmentExercise(ex)) return true;
  // Require ALL non-trivial equipment items listed on the base exercise OR on any variation to be available
  const baseMatch = ex.equipment.every(
    (reqItem) => eqSet.has(reqItem) || reqItem === 'Bodyweight' || reqItem === 'No equipment'
  );
  if (baseMatch) return true;
  if (Array.isArray(ex.variations) && ex.variations.length > 0) {
    return ex.variations.some((v) => {
      const items = parseEquipmentList(v.equipment);
      if (items.length === 0) return false;
      return items.every(
        (reqItem) => eqSet.has(reqItem) || reqItem === 'Bodyweight' || reqItem === 'No equipment'
      );
    });
  }
  return false;
}

function sameMovementFamily(a: Exercise, b: Exercise): boolean {
  if (a.id === b.id) return true;
  return Boolean(a.variationFamily && b.variationFamily && a.variationFamily === b.variationFamily);
}

export function computeMuscleRecovery(
  workouts: WorkoutLog[] = [],
  sorenessMap: Record<string, number> = {}
): MuscleRecoveryEntry[] {
  const safeWorkouts = Array.isArray(workouts) ? workouts : [];
  const safeSoreness = sorenessMap && typeof sorenessMap === 'object' ? sorenessMap : {};
  const now = Date.now();
  const lastTrainedMs: Partial<Record<MuscleId, number>> = {};

  for (const w of safeWorkouts) {
    const ts = w?.dateStr ? new Date(w.dateStr).getTime() : now - 48 * 3600 * 1000;
    const validTs = Number.isNaN(ts) ? now - 48 * 3600 * 1000 : ts;
    for (const m of Array.isArray(w?.targetMuscles) ? w.targetMuscles : []) {
      const key = String(m).replace(/\s+/g, '_') as MuscleId;
      if (!lastTrainedMs[key] || validTs > (lastTrainedMs[key] || 0)) {
        lastTrainedMs[key] = validTs;
      }
    }
  }

  return (Object.keys(MUSCLE_METADATA) as MuscleId[]).map((muscleId) => {
    const soreness = safeSoreness[muscleId] ?? 0;
    const lastMs = lastTrainedMs[muscleId];
    const hours = lastMs ? Math.max(0, Math.round((now - lastMs) / 3600000)) : null;

    let status: MuscleRecoveryStatus = 'Ready';
    let readinessPct: number | null = 95;

    if (soreness >= 3) {
      status = 'Consider Rest';
      readinessPct = 35;
    } else if (soreness === 2 || (hours !== null && hours < 24)) {
      status = 'Recovering';
      readinessPct = 55;
    } else if (soreness === 1 || (hours !== null && hours < 48)) {
      status = 'Recovering';
      readinessPct = 78;
    } else if (hours === null) {
      status = 'Insufficient Data';
      readinessPct = null;
    } else {
      status = 'Ready';
      readinessPct = hours >= 72 ? 98 : 90;
    }

    return {
      muscleId,
      name: MUSCLE_METADATA[muscleId].name,
      status,
      readinessPct,
      hoursSinceTrained: hours,
      sorenessLevel: soreness,
      isEstimated: true,
    };
  });
}

export function estimateWorkoutDurationMinutes(
  exercises: Array<{
    exerciseId?: string;
    name?: string;
    sets?: number;
    reps?: number;
    restSeconds?: number;
    isHoldExercise?: boolean;
    movementType?: 'reps' | 'hold';
    durationSeconds?: number;
  }>
): number {
  const safeList = Array.isArray(exercises) ? exercises : [];
  if (safeList.length === 0) return 10;
  // Dynamic warmup + setup + post-workout mobility buffer scales cleanly with session size
  const warmUpAndMobilitySec = safeList.length <= 2 ? 120 : safeList.length === 3 ? 210 : 270;
  const totalSec = safeList.reduce((sum, ex, idx) => {
    const sets = Math.max(1, ex?.sets || 3);
    const rest = Math.max(20, ex?.restSeconds || 45);
    const workPerSetSec = estimateSetDurationSeconds({
      exerciseId: ex.exerciseId,
      name: ex.name,
      reps: ex.reps || 10,
      isHoldExercise: ex.isHoldExercise,
      movementType: ex.movementType,
      durationSeconds: ex.durationSeconds,
    });
    // Include breathing setup + inter-set reset overhead (~20s per set) and equipment change (~60s)
    const setSetupOverhead = sets * 22;
    const restCount = Math.max(0, sets - 1);
    const transitionSec = idx > 0 ? 60 : 0;
    return sum + sets * workPerSetSec + setSetupOverhead + restCount * rest + transitionSec;
  }, warmUpAndMobilitySec);
  return Math.max(8, Math.min(90, Math.round(totalSec / 60)));
}

export function filterExercisesByContext(params: {
  parts?: string[];
  region?: MuscleRegion | 'All';
  location: 'Gym' | 'Home';
  equipment: string[];
  experience: DifficultyLevel;
}): Exercise[] {
  const { parts, region, location, equipment, experience } = params;

  return EXERCISES.filter((ex) => {
    if (ex.animationKey === 'idle') return false;
    if (parts && parts.length > 0 && !parts.includes(ex.bodyPart)) return false;
    if (region && region !== 'All' && !matchesMuscleRegion(ex, region)) return false;
    if (experience === 'Beginner' && ex.difficulty === 'Advanced') return false;
    return matchesEquipmentRequirements(ex, equipment, location);
  });
}

export function generateSmartDailyWorkout(
  profile: UserProfile,
  workouts: WorkoutLog[] = []
): {
  title: string;
  focusLabel: string;
  estimatedMinutes: number;
  estimatedCalories: number;
  exercises: WorkoutSessionExercise[];
} {
  const recovery = computeMuscleRecovery(workouts, profile?.sorenessMap);
  const readySet = new Set(
    recovery
      .filter((r) => r.status === 'Ready' || r.status === 'Insufficient Data')
      .map((r) => r.muscleId)
  );

  const pushReady = ['chest', 'upper_chest', 'front_deltoids', 'triceps'].filter((m) =>
    readySet.has(m as MuscleId)
  ).length;
  const pullReady = ['lats', 'upper_back', 'biceps', 'rear_deltoids'].filter((m) =>
    readySet.has(m as MuscleId)
  ).length;
  const legsReady = ['quadriceps', 'hamstrings', 'glutes', 'calves'].filter((m) =>
    readySet.has(m as MuscleId)
  ).length;

  let focusBodyParts: string[] = ['Chest', 'Shoulders', 'Arms'];
  let title = 'Upper Push Strength';
  let focusLabel = 'Chest, Shoulders & Triceps';

  if (legsReady >= pushReady && legsReady >= pullReady) {
    focusBodyParts = ['Legs', 'Glutes', 'Calves', 'Abs'];
    title = 'Lower Power & Core';
    focusLabel = 'Quads, Hamstrings, Glutes & Abs';
  } else if (pullReady > pushReady) {
    focusBodyParts = ['Back', 'Arms', 'Abs'];
    title = 'Upper Pull & Arms';
    focusLabel = 'Lats, Upper Back, Biceps & Core';
  }

  const location: 'Gym' | 'Home' = profile?.trainingLocation === 'Home' ? 'Home' : 'Gym';
  const countTarget =
    (profile?.sessionDurationMin || 45) <= 25 ? 3 : (profile?.sessionDurationMin || 45) <= 40 ? 4 : 5;

  const recentLoggedIds = new Set(
    (Array.isArray(workouts) ? workouts.slice(0, 2) : [])
      .flatMap((w) => (Array.isArray(w?.exercises) ? w.exercises.map((e) => e.exerciseId) : []))
      .filter(Boolean)
  );

  const candidates = filterExercisesByContext({
    parts: focusBodyParts,
    location,
    equipment: Array.isArray(profile?.equipment) ? profile.equipment : ['Bodyweight'],
    experience: profile?.experienceLevel || 'Intermediate',
  });

  const fallbackPool =
    candidates.length >= countTarget
      ? candidates
      : filterExercisesByContext({
          location,
          equipment: Array.isArray(profile?.equipment) ? profile.equipment : ['Bodyweight'],
          experience: profile?.experienceLevel || 'Intermediate',
        });

  const basePool = fallbackPool.length > 0 ? fallbackPool : EXERCISES;
  // Deprioritize exercises from the last 2 sessions while keeping movement balance across focusBodyParts
  const freshFirst = basePool.filter((ex) => !recentLoggedIds.has(ex.id));
  const orderedPool = freshFirst.concat(basePool.filter((ex) => recentLoggedIds.has(ex.id)));

  const selected: Exercise[] = [];
  for (const part of focusBodyParts) {
    if (selected.length >= countTarget) break;
    const match = orderedPool.find((ex) => ex.bodyPart === part && !selected.some((s) => sameMovementFamily(s, ex)));
    if (match) selected.push(match);
  }
  for (const ex of orderedPool) {
    if (selected.length >= countTarget) break;
    if (!selected.some((s) => sameMovementFamily(s, ex))) selected.push(ex);
  }
  for (const ex of orderedPool) {
    if (selected.length >= countTarget) break;
    if (!selected.some((s) => s.id === ex.id)) selected.push(ex);
  }

  const exercises: WorkoutSessionExercise[] = selected.map((ex) => {
    const isHold = isHoldLikeExercise(ex);
    return {
      exerciseId: ex.id,
      name: ex.name,
      sets: ex.defaultSets,
      reps: ex.defaultReps,
      restSeconds: ex.restSeconds,
      completedSets: 0,
      weightKg: isZeroEquipmentExercise(ex) ? 0 : 12,
      targetMuscle: ex.targetMuscle,
      movementType: isHold ? 'hold' : 'reps',
      durationSeconds: isHold ? ex.defaultReps : undefined,
      isHoldExercise: isHold,
    };
  });

  const duration = Math.min(profile?.sessionDurationMin || 45, estimateWorkoutDurationMinutes(exercises));
  const weightKg = profile?.weightKg || 72;
  const avgMet = selected.reduce((acc, e) => acc + e.metValue, 0) / Math.max(1, selected.length);
  const estimatedCalories = Math.round(((avgMet * 3.5 * weightKg) / 200) * duration);

  return {
    title,
    focusLabel,
    estimatedMinutes: duration,
    estimatedCalories,
    exercises,
  };
}

export function generateWeeklySchedule(
  profile: UserProfile
): Omit<WorkoutPlan, 'userId' | 'createdAt' | 'updatedAt'> {
  return buildGoalWorkoutPlan({
    goal: profile?.primaryGoal || 'Build muscle',
    location: profile?.trainingLocation === 'Home' ? 'Home' : 'Gym',
    equipment: Array.isArray(profile?.equipment) ? profile.equipment : ['Bodyweight'],
    daysPerWeek: profile?.daysPerWeek || 4,
    durationMin: profile?.sessionDurationMin || 40,
    experienceLevel: profile?.experienceLevel || 'Intermediate',
  });
}

export function buildGoalWorkoutPlan(params: {
  goal: FitnessGoal;
  location: 'Gym' | 'Home';
  equipment: string[];
  daysPerWeek: number;
  durationMin: number;
  experienceLevel: DifficultyLevel;
}): Omit<WorkoutPlan, 'userId' | 'createdAt' | 'updatedAt'> {
  const daysPerWeek = Math.max(2, Math.min(6, params.daysPerWeek || 4));
  const exCount = params.durationMin <= 20 ? 3 : params.durationMin <= 35 ? 4 : 5;

  const pickForParts = (parts: string[], count: number): string[] => {
    const primary = filterExercisesByContext({
      parts,
      location: params.location,
      equipment: params.equipment,
      experience: params.experienceLevel,
    });
    const backup = filterExercisesByContext({
      parts,
      location: params.location,
      equipment: ['Bodyweight'],
      experience: params.experienceLevel,
    });
    const source = primary.length >= count ? primary : primary.concat(backup);
    const unique: Exercise[] = [];
    for (const ex of source) {
      if (unique.length >= count) break;
      if (!unique.some((u) => sameMovementFamily(u, ex))) unique.push(ex);
    }
    for (const ex of source) {
      if (unique.length >= count) break;
      if (!unique.some((u) => u.id === ex.id)) unique.push(ex);
    }
    return unique.map((e) => e.id);
  };

  let splitType = 'Upper / Lower';
  let templates: Array<{ focus: string; parts: string[] }> = [];

  if (params.goal === 'Lose body fat' || params.goal === 'Improve endurance') {
    splitType = daysPerWeek <= 3 ? 'Metabolic Full Body' : 'Push / Pull / Legs';
    templates = [
      { focus: 'Full Body Conditioning', parts: ['Legs', 'Chest', 'Back'] },
      { focus: 'Core & Glutes Burn', parts: ['Abs', 'Glutes', 'Legs'] },
      { focus: 'Upper Strength & Arms', parts: ['Chest', 'Shoulders', 'Arms'] },
      { focus: 'Posterior & Cardio Base', parts: ['Back', 'Glutes', 'Abs'] },
      { focus: 'Legs & Core Stamina', parts: ['Legs', 'Calves', 'Abs'] },
      { focus: 'Total Body Finisher', parts: ['Shoulders', 'Back', 'Abs'] },
    ];
  } else if (daysPerWeek <= 3) {
    splitType = 'Full Body 3×';
    templates = [
      { focus: 'Full Body Strength A', parts: ['Chest', 'Back', 'Legs'] },
      { focus: 'Shoulders, Arms & Core', parts: ['Shoulders', 'Arms', 'Abs'] },
      { focus: 'Full Body Posterior', parts: ['Back', 'Glutes', 'Legs'] },
    ];
  } else if (daysPerWeek === 4) {
    splitType = 'Upper / Lower';
    templates = [
      { focus: 'Upper Push & Arms', parts: ['Chest', 'Shoulders', 'Arms'] },
      { focus: 'Lower Power & Core', parts: ['Legs', 'Glutes', 'Calves', 'Abs'] },
      { focus: 'Upper Pull & Shoulders', parts: ['Back', 'Shoulders', 'Arms'] },
      { focus: 'Lower Posterior & Abs', parts: ['Legs', 'Glutes', 'Abs'] },
    ];
  } else {
    splitType = 'Push / Pull / Legs';
    templates = [
      { focus: 'Push (Chest & Delts)', parts: ['Chest', 'Shoulders', 'Arms'] },
      { focus: 'Pull (Lats & Biceps)', parts: ['Back', 'Arms'] },
      { focus: 'Legs & Core', parts: ['Legs', 'Glutes', 'Calves', 'Abs'] },
      { focus: 'Upper Hypertrophy', parts: ['Chest', 'Back', 'Shoulders'] },
      { focus: 'Lower & Core Conditioning', parts: ['Legs', 'Glutes', 'Abs'] },
      { focus: 'Arms & Core Focus', parts: ['Arms', 'Shoulders', 'Abs'] },
    ];
  }

  const trainingDayIndices =
    daysPerWeek === 2
      ? new Set([0, 3])
      : daysPerWeek === 3
        ? new Set([0, 2, 4])
        : daysPerWeek === 4
          ? new Set([0, 1, 3, 4])
          : daysPerWeek === 5
            ? new Set([0, 1, 2, 4, 5])
            : new Set([0, 1, 2, 3, 4, 5]);

  let tIdx = 0;
  const schedule: WorkoutPlanDay[] = WEEK_DAYS.map((dayLabel, idx) => {
    if (!trainingDayIndices.has(idx) || tIdx >= templates.length) {
      return {
        dayLabel,
        focus: 'Active Recovery & Walk',
        isRest: true,
        exerciseIds: [],
        durationMinutes: 20,
      };
    }
    const tpl = templates[tIdx++];
    return {
      dayLabel,
      focus: tpl.focus,
      isRest: false,
      exerciseIds: pickForParts(tpl.parts, exCount),
      durationMinutes: params.durationMin,
    };
  });

  return {
    title: `${params.goal} · ${splitType}`,
    splitType,
    daysPerWeek,
    schedule,
    active: true,
  };
}

export function setSingleDayWorkoutPlan(
  currentPlan: WorkoutPlan | null | undefined,
  dayLabel: string,
  focus: string,
  exerciseIds: string[],
  durationMinutes = 30
): Omit<WorkoutPlan, 'userId' | 'createdAt' | 'updatedAt'> {
  const baseSchedule =
    Array.isArray(currentPlan?.schedule) && currentPlan.schedule.length > 0
      ? currentPlan.schedule
      : WEEK_DAYS.map((d) => ({
          dayLabel: d,
          focus: 'Active Recovery & Walk',
          isRest: true,
          exerciseIds: [],
          durationMinutes: 20,
        }));
  return {
    title: currentPlan?.title || 'Custom Training Split',
    splitType: currentPlan?.splitType || 'Custom',
    daysPerWeek: currentPlan?.daysPerWeek || 4,
    active: true,
    schedule: baseSchedule.map((d) =>
      d.dayLabel === dayLabel
        ? {
            dayLabel,
            focus,
            isRest: false,
            exerciseIds,
            durationMinutes,
          }
        : d
    ),
  };
}

export function detectMissedWorkoutDay(
  plan: WorkoutPlan | null,
  workoutHistory: WorkoutLog[] = []
): { missedDay: WorkoutPlanDay; suggestedTargetDay: WorkoutPlanDay } | null {
  if (!plan || !Array.isArray(plan.schedule) || plan.schedule.length === 0) return null;
  const jsDayToLabel = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const yesterdayIdx = (new Date().getDay() + 6) % 7;
  const yesterdayLabel = jsDayToLabel[yesterdayIdx];
  const yesterdayDate = getDateStrOffset(1);
  const todayLabel = jsDayToLabel[new Date().getDay()];

  const missedDay = plan.schedule.find(
    (d) => d.dayLabel === yesterdayLabel && !d.isRest && Array.isArray(d.exerciseIds) && d.exerciseIds.length > 0
  );
  if (!missedDay) return null;

  const safeWorkouts = Array.isArray(workoutHistory) ? workoutHistory : [];
  const trainedYesterday = safeWorkouts.some((w) => w.dateStr === yesterdayDate);
  if (trainedYesterday) return null;

  const todayEntry = plan.schedule.find((d) => d.dayLabel === todayLabel);
  if (todayEntry && todayEntry.isRest) {
    return { missedDay, suggestedTargetDay: todayEntry };
  }

  const nextRest = plan.schedule.find((d) => d.isRest);
  if (nextRest) {
    return { missedDay, suggestedTargetDay: nextRest };
  }

  return null;
}

export function rescheduleMissedDay(
  plan: WorkoutPlan,
  missedDayLabel: string,
  targetDayLabel: string
): Omit<WorkoutPlan, 'userId' | 'createdAt' | 'updatedAt'> {
  const safeSchedule = Array.isArray(plan.schedule) ? plan.schedule : [];
  const missedEntry = safeSchedule.find((d) => d.dayLabel === missedDayLabel);
  if (!missedEntry) {
    return {
      title: plan.title,
      splitType: plan.splitType,
      daysPerWeek: plan.daysPerWeek,
      schedule: safeSchedule,
      active: true,
    };
  }

  return {
    title: plan.title,
    splitType: plan.splitType,
    daysPerWeek: plan.daysPerWeek,
    active: true,
    schedule: safeSchedule.map((day) => {
      if (day.dayLabel === targetDayLabel) {
        return {
          ...day,
          focus: missedEntry.focus,
          isRest: false,
          exerciseIds: [...missedEntry.exerciseIds],
          durationMinutes: missedEntry.durationMinutes || 35,
        };
      }
      if (day.dayLabel === missedDayLabel) {
        return {
          ...day,
          focus: 'Moved / Recovery',
          isRest: true,
          exerciseIds: [],
        };
      }
      return day;
    }),
  };
}

export function generateQuickDurationWorkout(params: {
  minutes: 10 | 20 | 30 | 40 | 45 | 60;
  location: 'Gym' | 'Home';
  equipment: string[];
  goal: FitnessGoal;
  experience: DifficultyLevel;
  targetFocus?: MuscleRegion | 'Full Body';
  recentExerciseIds?: string[];
  seed?: number;
}): {
  title: string;
  exercises: WorkoutSessionExercise[];
  estimatedCalories: number;
  estimatedMinutes: number;
  sparsePool: boolean;
} {
  const {
    minutes,
    location,
    equipment,
    goal,
    experience,
    targetFocus = 'Full Body',
    recentExerciseIds = [],
    seed = 0,
  } = params;
  const targetCount = minutes <= 10 ? 2 : minutes <= 20 ? 3 : minutes <= 30 ? 4 : minutes <= 40 ? 5 : 6;
  const recentSet = new Set(recentExerciseIds);

  const pool = filterExercisesByContext({
    region: targetFocus === 'Full Body' ? 'All' : targetFocus,
    location,
    equipment,
    experience,
  });

  const broadPool = filterExercisesByContext({ location, equipment, experience });
  const combined =
    pool.length >= targetCount
      ? pool
      : pool.concat(broadPool.filter((b) => !pool.some((p) => p.id === b.id)));
  const sparsePool = combined.length < targetCount;

  // Deprioritize recently used exercises and rotate deterministically when seed > 0 (Regenerate)
  const freshPool = combined.filter((ex) => !recentSet.has(ex.id));
  const usedPool = combined.filter((ex) => recentSet.has(ex.id));
  const ordered = freshPool.concat(usedPool);
  const rotateBy = ordered.length > 1 ? ((seed % ordered.length) + ordered.length) % ordered.length : 0;
  const source = rotateBy > 0 ? ordered.slice(rotateBy).concat(ordered.slice(0, rotateBy)) : ordered;

  const picked: Exercise[] = [];
  if (targetFocus === 'Full Body') {
    const fullBodySlots: Array<(ex: Exercise) => boolean> = [
      (ex) => ex.bodyPart === 'Legs' && ex.targetMuscle === 'quadriceps',
      (ex) => ex.bodyPart === 'Chest' || ex.bodyPart === 'Shoulders',
      (ex) => ex.bodyPart === 'Back',
      (ex) => ex.bodyPart === 'Glutes' || ex.targetMuscle === 'hamstrings',
      (ex) => ex.bodyPart === 'Abs' || ex.bodyPart === 'Arms',
      (ex) => ex.bodyPart === 'Full Body' || ex.bodyPart === 'Shoulders',
    ];
    for (const slotPredicate of fullBodySlots) {
      if (picked.length >= targetCount) break;
      const match = source.find((ex) => slotPredicate(ex) && !picked.some((p) => sameMovementFamily(p, ex)));
      if (match) picked.push(match);
    }
  } else {
    const seenMuscles = new Set<string>();
    for (const ex of source) {
      if (picked.length >= targetCount) break;
      if (!seenMuscles.has(ex.targetMuscle) && !picked.some((p) => sameMovementFamily(p, ex))) {
        picked.push(ex);
        seenMuscles.add(ex.targetMuscle);
      }
    }
  }
  for (const ex of source) {
    if (picked.length >= targetCount) break;
    if (!picked.some((p) => sameMovementFamily(p, ex))) picked.push(ex);
  }
  for (const ex of source) {
    if (picked.length >= targetCount) break;
    if (!picked.some((p) => p.id === ex.id)) picked.push(ex);
  }

  // Calibrate sets and rest so estimated duration matches 10 / 20 / 30 / 40 min faithfully
  const setsPerEx = minutes <= 10 ? 2 : minutes <= 20 ? 3 : minutes <= 30 ? 4 : 4;
  const restSeconds = minutes <= 10 ? 40 : minutes <= 20 ? 55 : minutes <= 30 ? 60 : 70;

  let exercises: WorkoutSessionExercise[] = picked.map((ex) => {
    const isHold = Boolean(ex.isHoldExercise);
    const reps = isHold
      ? ex.defaultReps
      : goal === 'Lose body fat' || goal === 'Improve endurance'
        ? Math.max(ex.defaultReps, 12)
        : goal === 'Build strength'
          ? Math.min(ex.defaultReps, 8)
          : ex.defaultReps;

    return {
      exerciseId: ex.id,
      name: ex.name,
      sets: setsPerEx,
      reps,
      restSeconds,
      completedSets: 0,
      weightKg: isZeroEquipmentExercise(ex) ? 0 : 12,
      targetMuscle: ex.targetMuscle,
      movementType: isHold ? 'hold' : 'reps',
      durationSeconds: isHold ? reps : undefined,
      isHoldExercise: isHold,
    };
  });

  // Fine-tune sets or rest until duration is within +/- 2 min of target
  let est = estimateWorkoutDurationMinutes(exercises);
  let guard = 0;
  while (est > minutes + 2 && guard < 8) {
    guard += 1;
    const canLowerRest = exercises.some((e) => e.restSeconds > 35);
    if (canLowerRest) {
      exercises = exercises.map((e) => ({ ...e, restSeconds: Math.max(30, e.restSeconds - 10) }));
    } else {
      exercises = exercises.map((e, i) => (i >= exercises.length - 2 ? { ...e, sets: Math.max(2, e.sets - 1) } : e));
    }
    est = estimateWorkoutDurationMinutes(exercises);
  }
  while (est < minutes - 2 && guard < 16) {
    guard += 1;
    const canRaiseSets = exercises.some((e) => e.sets < 5);
    if (canRaiseSets && est < minutes - 4) {
      exercises = exercises.map((e, i) => (i < 2 ? { ...e, sets: Math.min(5, e.sets + 1) } : e));
    } else {
      exercises = exercises.map((e) => ({ ...e, restSeconds: Math.min(90, e.restSeconds + 10) }));
    }
    est = estimateWorkoutDurationMinutes(exercises);
  }

  return {
    title: `${minutes}-Min ${location} ${targetFocus === 'Full Body' ? 'Full Body' : targetFocus}`,
    exercises,
    estimatedMinutes: est,
    estimatedCalories: Math.round(est * (goal === 'Lose body fat' ? 8.2 : 6.8)),
    sparsePool,
  };
}

export function getSmartProgressionHint(
  exerciseId: string,
  defaultReps: number,
  workoutHistory: WorkoutLog[] = [],
  personalRecords: UserProfile['personalRecords'] = {}
): SmartProgressionHint | null {
  const safeWorkouts = Array.isArray(workoutHistory) ? workoutHistory : [];
  const safePrs = personalRecords && typeof personalRecords === 'object' ? personalRecords : {};
  const catalogMatch = resolveExerciseById(exerciseId);

  for (const w of safeWorkouts) {
    const match = Array.isArray(w?.exercises) ? w.exercises.find((e) => e.exerciseId === exerciseId) : undefined;
    if (match) {
      const lastW = match.weightKg || 0;
      const lastR = match.repsPerSet || defaultReps;
      const isHold = Boolean(match.isHold || match.movementType === 'hold' || catalogMatch?.isHoldExercise);
      if (isHold) {
        const nextHold = lastR + 5;
        return {
          lastWeightKg: lastW,
          lastReps: lastR,
          suggestedWeightKg: lastW,
          suggestedReps: nextHold,
          label: `Last: ${lastR}s hold · Aim ${nextHold}s hold`,
        };
      }
      if (lastW > 0) {
        const hitTarget = lastR >= defaultReps;
        const suggestedWeightKg = hitTarget ? Math.round((lastW + 2.5) * 2) / 2 : lastW;
        const suggestedReps = hitTarget ? defaultReps : Math.min(20, lastR + 1);
        return {
          lastWeightKg: lastW,
          lastReps: lastR,
          suggestedWeightKg,
          suggestedReps,
          label: hitTarget
            ? `Last: ${lastW} kg × ${lastR} · Try ${suggestedWeightKg} kg`
            : `Last: ${lastW} kg × ${lastR} · Aim ${suggestedReps} ${suggestedReps === 1 ? 'rep' : 'reps'}`,
        };
      }
      const nextReps = lastR + 1;
      return {
        lastWeightKg: 0,
        lastReps: lastR,
        suggestedWeightKg: 0,
        suggestedReps: nextReps,
        label: `Last: ${lastR} ${lastR === 1 ? 'rep' : 'reps'} · Aim ${nextReps} clean ${nextReps === 1 ? 'rep' : 'reps'}`,
      };
    }
  }
  const pr = safePrs[exerciseId];
  if (pr) {
    const isHold = Boolean(catalogMatch?.isHoldExercise);
    if (isHold) {
      return {
        lastWeightKg: pr.weightKg,
        lastReps: pr.reps,
        suggestedWeightKg: pr.weightKg,
        suggestedReps: pr.reps + 5,
        label: `PR ${pr.reps}s hold · +5s`,
      };
    }
    return {
      lastWeightKg: pr.weightKg,
      lastReps: pr.reps,
      suggestedWeightKg: pr.weightKg > 0 ? pr.weightKg + 2.5 : 0,
      suggestedReps: pr.reps + 1,
      label: pr.weightKg > 0 ? `PR ${pr.weightKg} kg × ${pr.reps} · Beat it` : `PR ${pr.reps} ${pr.reps === 1 ? 'rep' : 'reps'} · +1 rep`,
    };
  }
  return null;
}

export function buildOfflineDatabaseCoachResponse(
  prompt: string,
  profile: UserProfile,
  equipment: string[]
): Omit<CoachMessage, 'id' | 'userId' | 'createdAt'> {
  const lower = prompt.toLowerCase();
  const wantsMeal =
    lower.includes('eat') || lower.includes('meal') || lower.includes('food') || lower.includes('protein') || lower.includes('diet');

  if (wantsMeal) {
    const targets = calculateNutritionTargets(profile);
    const compatible = getFuelMealOptions(profile, undefined, 'Auto');
    const highProtein = compatible.filter((f) => f.proteinG >= 6);
    const meals = (highProtein.length >= 2 ? highProtein : compatible).slice(0, 4);

    return {
      role: 'assistant',
      content: `Database Nutrition Reference (Offline Fallback — AI Coach Unavailable):\nBased on your ${profile.primaryGoal.toLowerCase()} target and ${profile.dietaryPreference || 'balanced'} preference, aim for ~${targets.proteinG}g protein and ~${targets.calories} kcal/day across whole-food meals below.`,
      mealPlan: meals.map((m, idx) => ({
        mealType: ['Breakfast', 'Lunch', 'Post-Workout', 'Dinner'][idx] || 'Meal',
        dishName: m.name,
        portionDescription: m.servingSize,
        estimatedCalories: Math.round(m.calories),
        estimatedProteinG: Math.round(m.proteinG),
        estimatedCarbsG: Math.round(m.carbsG),
        estimatedFatsG: Math.round(m.fatsG),
        swapOption: m.notes,
      })),
      hydrationTip: `Target ~${(targets.waterMl / 1000).toFixed(1)}L water daily.`,
    };
  }

  const wantsAbs = lower.includes('abs') || lower.includes('core') || lower.includes('belly');
  const isHome = profile.trainingLocation === 'Home' || lower.includes('home') || lower.includes('no equipment');
  const minutes: 10 | 20 | 30 | 45 | 60 = lower.includes('10') ? 10 : lower.includes('20') ? 20 : lower.includes('45') ? 45 : 30;
  const safeEquipment = isHome
    ? Array.isArray(equipment) && equipment.length > 0
      ? equipment
      : ['Bodyweight']
    : Array.isArray(equipment) && equipment.length > 0
      ? equipment
      : [];

  let chosen: Exercise[] = [];
  if (wantsAbs) {
    const abPool = EXERCISES.filter(
      (e) =>
        (e.bodyPart === 'Abs' || e.targetMuscle === 'abs' || e.targetMuscle === 'obliques') &&
        matchesEquipmentRequirements(e, safeEquipment, isHome ? 'Home' : 'Gym')
    );
    chosen = (abPool.length > 0 ? abPool : EXERCISES.filter((e) => e.bodyPart === 'Abs' && e.equipment.includes('Bodyweight'))).slice(0, 4);
  } else {
    const quick = generateQuickDurationWorkout({
      minutes,
      location: isHome ? 'Home' : 'Gym',
      equipment: safeEquipment,
      goal: profile.primaryGoal,
      experience: profile.experienceLevel,
    });
    chosen = quick.exercises
      .map((item) => resolveExerciseById(item.exerciseId))
      .filter((e): e is Exercise => Boolean(e));
  }

  return {
    role: 'assistant',
    content: `Database Workout Reference (Offline Fallback — Live AI Unavailable):\nHere is a structured ${chosen.length}-exercise routine matched from GYMAIQ's verified exercise library for your goal (${profile.primaryGoal}) and gear (${safeEquipment.join(', ')}).`,
    exercises: chosen.map((ex) => ({
      exerciseId: ex.id,
      name: ex.name,
      sets: ex.defaultSets,
      reps: ex.defaultReps,
      restSeconds: ex.restSeconds,
      difficulty: ex.difficulty,
      equipment: ex.equipment[0] || 'Bodyweight',
      targetMuscle: ex.targetMuscle,
      commonMistake: ex.commonMistakes[0] || 'Using momentum',
      alternative: ex.homeAlternative,
    })),
    muscleFocus: chosen[0]
      ? {
          muscleId: chosen[0].targetMuscle,
          reason: chosen[0].correctMovement,
        }
      : undefined,
  };
}

export function computeWorkoutDNA(profile: UserProfile, workouts: WorkoutLog[] = []) {
  const safeWorkouts = Array.isArray(workouts) ? workouts : [];
  const bodyPartCounts: Record<string, number> = {};
  let totalMinutes = 0;

  for (const w of safeWorkouts) {
    totalMinutes += w?.durationMinutes || 0;
    for (const m of Array.isArray(w?.targetMuscles) ? w.targetMuscles : []) {
      bodyPartCounts[m] = (bodyPartCounts[m] || 0) + 1;
    }
  }

  const topMuscles = Object.entries(bodyPartCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([m]) => m.replace(/_/g, ' '));

  const avgDuration =
    safeWorkouts.length > 0 ? Math.round(totalMinutes / safeWorkouts.length) : profile?.sessionDurationMin || 40;
  const weeklyTarget = profile?.daysPerWeek || 4;
  const sevenDaysAgo = Date.now() - 7 * 86400000;
  const recent7 = safeWorkouts.filter((w) => new Date(w.dateStr).getTime() >= sevenDaysAgo).length;
  const consistencyPct = Math.min(100, Math.round((recent7 / Math.max(1, weeklyTarget)) * 100));

  return {
    topMuscles: topMuscles.length > 0 ? topMuscles : ['Chest', 'Back', 'Quads'],
    avgDuration,
    consistencyPct,
    recent7,
    weeklyTarget,
    totalWorkouts: safeWorkouts.length,
  };
}

export function getLocalTimeGreeting(displayName?: string): { greeting: string; line: string } {
  const hour = new Date().getHours();
  const rawName = (displayName || '').trim();
  const firstName = rawName && rawName !== 'Athlete' && rawName !== 'GYMAIQ Athlete' ? rawName.split(/\s+/)[0] : '';
  const suffix = firstName ? `, ${firstName}` : '';

  const dayOfYear = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000
  );

  const lines = [
    'Sharp focus on form makes every set count.',
    'One deliberate session today moves the needle.',
    'Controlled reps build muscle and protect joints.',
    'Show up ready, track each set, leave stronger.',
    'Consistency beats intensity when building real strength.',
    'Clean technique turns minutes into measurable gains.',
  ];

  let greeting = `Ready to train${suffix}?`;
  if (hour >= 4 && hour < 12) greeting = `Good morning${suffix}`;
  else if (hour >= 12 && hour < 17) greeting = `Good afternoon${suffix}`;
  else if (hour >= 17 && hour < 22) greeting = `Good evening${suffix}`;

  return {
    greeting,
    line: lines[dayOfYear % lines.length],
  };
}

export interface WeeklyMomentumDay {
  dayLabel: string;
  dateStr: string;
  status: 'completed' | 'today-pending' | 'rest' | 'scheduled-future' | 'past-rest';
  minutes: number;
}

export function computeWeeklyMomentum(
  workouts: WorkoutLog[] = [],
  plan: WorkoutPlan | null = null
): {
  days: WeeklyMomentumDay[];
  completedCount: number;
  targetCount: number;
  totalMinutes: number;
} {
  const safeWorkouts = Array.isArray(workouts) ? workouts : [];
  const today = new Date();
  const jsDay = today.getDay(); // 0=Sun..6=Sat
  const mondayOffset = (jsDay + 6) % 7; // 0 for Mon .. 6 for Sun
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const scheduleByLabel = new Map(
    (plan?.schedule || []).map((d) => [d.dayLabel, d])
  );

  const todayStr = getTodayDateStr();
  let completedCount = 0;
  let totalMinutes = 0;

  const days: WeeklyMomentumDay[] = labels.map((label, idx) => {
    const dateObj = new Date(today);
    dateObj.setDate(today.getDate() - mondayOffset + idx);
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    const dateStr = `${y}-${m}-${d}`;

    const dayWorkouts = safeWorkouts.filter((w) => w.dateStr === dateStr);
    const minutes = dayWorkouts.reduce((sum, w) => sum + (Number(w.durationMinutes) || 0), 0);
    const sched = scheduleByLabel.get(label);

    if (dayWorkouts.length > 0) {
      completedCount += 1;
      totalMinutes += minutes;
      return { dayLabel: label, dateStr, status: 'completed', minutes };
    }
    if (dateStr === todayStr) {
      return {
        dayLabel: label,
        dateStr,
        status: sched?.isRest ? 'rest' : 'today-pending',
        minutes: 0,
      };
    }
    if (dateStr > todayStr) {
      return {
        dayLabel: label,
        dateStr,
        status: sched?.isRest ? 'rest' : 'scheduled-future',
        minutes: 0,
      };
    }
    return {
      dayLabel: label,
      dateStr,
      status: sched?.isRest ? 'rest' : 'past-rest',
      minutes: 0,
    };
  });

  const targetCount = Math.max(1, Math.min(7, plan?.daysPerWeek || 4));
  return { days, completedCount, targetCount, totalMinutes };
}

export function computeCoachArenaInsight(params: {
  profile: UserProfile;
  workouts: WorkoutLog[];
  recoveryEntries: MuscleRecoveryEntry[];
  trainedToday: boolean;
  hasActiveWorkout: boolean;
}): { headline: string; body: string; ctaLabel: string; targetMuscle?: MuscleId } {
  const { profile, workouts, recoveryEntries, trainedToday, hasActiveWorkout } = params;
  if (hasActiveWorkout) {
    return {
      headline: 'Session in progress',
      body: 'Jump straight back into your active sets with your timer and 3D cues ready.',
      ctaLabel: 'Resume session',
    };
  }
  if (trainedToday) {
    return {
      headline: 'Solid work completed today',
      body: 'Prioritize hydration, 25–35g protein in your next meal, and light mobility before sleep.',
      ctaLabel: 'Review Fuel & Progress',
    };
  }
  if (!Array.isArray(workouts) || workouts.length === 0) {
    const loc = profile.trainingLocation === 'Home' ? 'at home' : 'in your setup';
    return {
      headline: 'Start your baseline session',
      body: `Pick a 10–30 minute routine tailored to ${profile.primaryGoal.toLowerCase()} ${loc} to start building streaks, weekly momentum, and personal records.`,
      ctaLabel: 'Ask AI Coach',
    };
  }
  const recovering = recoveryEntries.filter((r) => r.status === 'Recovering' || r.status === 'Consider Rest');
  const readyPrimary = recoveryEntries.find((r) => r.status === 'Ready');
  const untrainedPrimary = recoveryEntries.find((r) => r.status === 'Insufficient Data');
  const nextFocus = readyPrimary || untrainedPrimary;
  if (recovering.length > 0 && nextFocus) {
    return {
      headline: `Shift focus to ${nextFocus.name.split('(')[0].trim()}`,
      body: `${recovering[0].name.split('(')[0].trim()} is still recovering from recent sets. Training fresh muscles protects output and recovery.`,
      ctaLabel: `Train ${nextFocus.name.split('(')[0].trim()}`,
      targetMuscle: nextFocus.muscleId,
    };
  }
  return {
    headline: `Keep ${profile.primaryGoal.toLowerCase()} momentum steady`,
    body: `Aim for ${profile.sessionDurationMin || 35} focused minutes with 1–2 reps left in reserve and clean tempo.`,
    ctaLabel: 'Open AI Coach',
  };
}

export function computeLongestStreakDays(workouts: WorkoutLog[] = []): number {
  const safeWorkouts = Array.isArray(workouts) ? workouts : [];
  const sortedDates = Array.from(new Set(safeWorkouts.map((w) => w.dateStr).filter(Boolean))).sort();
  if (sortedDates.length === 0) return 0;

  let longest = 1;
  let current = 1;
  for (let i = 1; i < sortedDates.length; i++) {
    const prevMs = new Date(`${sortedDates[i - 1]}T00:00:00`).getTime();
    const currMs = new Date(`${sortedDates[i]}T00:00:00`).getTime();
    const diffDays = Math.round((currMs - prevMs) / 86400000);
    if (diffDays === 1) {
      current += 1;
      if (current > longest) longest = current;
    } else if (diffDays > 1) {
      current = 1;
    }
  }
  return longest;
}

export function computeWorkoutLogVolumeKg(log: WorkoutLog | null | undefined): number {
  if (!log || !Array.isArray(log.exercises)) return 0;
  return log.exercises.reduce((sum, ex) => {
    const w = Math.max(0, Number(ex.weightKg) || 0);
    const sets = Math.max(0, Number(ex.setsCompleted) || 0);
    const reps = ex.isHold || ex.movementType === 'hold' ? 1 : Math.max(0, Number(ex.repsPerSet) || 0);
    return sum + w * sets * reps;
  }, 0);
}

export function computeTotalVolumeKg(workouts: WorkoutLog[] = []): number {
  const safeWorkouts = Array.isArray(workouts) ? workouts : [];
  return Math.round(safeWorkouts.reduce((sum, w) => sum + computeWorkoutLogVolumeKg(w), 0));
}

export function computeMuscleDistribution(
  workouts: WorkoutLog[] = []
): Array<{ region: string; sets: number; sessions: number; pct: number }> {
  const safeWorkouts = Array.isArray(workouts) ? workouts : [];
  if (safeWorkouts.length === 0) return [];

  const counts = new Map<string, { sets: number; sessions: number }>();
  for (const w of safeWorkouts) {
    const sessionRegions = new Set<string>();
    const exercises = Array.isArray(w?.exercises) ? w.exercises : [];
    for (const ex of exercises) {
      const cat = resolveExerciseById(ex.exerciseId);
      const region = cat?.bodyPart || 'Full Body';
      const entry = counts.get(region) || { sets: 0, sessions: 0 };
      entry.sets += Math.max(1, ex.setsCompleted || 1);
      counts.set(region, entry);
      sessionRegions.add(region);
    }
    for (const r of sessionRegions) {
      const entry = counts.get(r) || { sets: 0, sessions: 0 };
      entry.sessions += 1;
      counts.set(r, entry);
    }
  }

  const totalSets = Array.from(counts.values()).reduce((acc, v) => acc + v.sets, 0);
  if (totalSets === 0) return [];

  return Array.from(counts.entries())
    .map(([region, stats]) => ({
      region,
      sets: stats.sets,
      sessions: stats.sessions,
      pct: Math.round((stats.sets / totalSets) * 100),
    }))
    .sort((a, b) => b.sets - a.sets);
}

export interface PersonalRecordDisplay {
  exerciseId: string;
  name: string;
  weightKg: number;
  reps: number;
  dateStr: string;
  isHold: boolean;
}

export function computePersonalRecordsList(
  workouts: WorkoutLog[] = [],
  profilePrs: UserProfile['personalRecords'] = {}
): PersonalRecordDisplay[] {
  const merged = new Map<string, PersonalRecordDisplay>();
  const safePrs = profilePrs && typeof profilePrs === 'object' ? profilePrs : {};

  for (const [exerciseId, pr] of Object.entries(safePrs)) {
    const cat = resolveExerciseById(exerciseId);
    if (!pr || typeof pr.reps !== 'number') continue;
    merged.set(exerciseId, {
      exerciseId,
      name: cat?.name || exerciseId.replace(/-/g, ' '),
      weightKg: Math.max(0, pr.weightKg || 0),
      reps: Math.max(1, pr.reps || 1),
      dateStr: pr.dateStr || getTodayDateStr(),
      isHold: Boolean(cat?.isHoldExercise),
    });
  }

  for (const w of Array.isArray(workouts) ? workouts : []) {
    for (const ex of Array.isArray(w?.exercises) ? w.exercises : []) {
      const cat = resolveExerciseById(ex.exerciseId);
      const weight = Math.max(0, ex.weightKg || 0);
      const reps = Math.max(1, ex.repsPerSet || 1);
      const existing = merged.get(ex.exerciseId);
      if (
        !existing ||
        weight > existing.weightKg ||
        (weight === existing.weightKg && reps > existing.reps)
      ) {
        merged.set(ex.exerciseId, {
          exerciseId: ex.exerciseId,
          name: ex.name || cat?.name || ex.exerciseId,
          weightKg: weight,
          reps,
          dateStr: w.dateStr || getTodayDateStr(),
          isHold: Boolean(ex.isHold || ex.movementType === 'hold' || cat?.isHoldExercise),
        });
      }
    }
  }

  return Array.from(merged.values()).sort((a, b) => (b.dateStr > a.dateStr ? 1 : -1));
}

export interface DailyChallengeInfo {
  title: string;
  subtitle: string;
  progress: number;
  target: number;
  completed: boolean;
  unit: string;
}

export function computeDailyChallenge(
  workouts: WorkoutLog[] = [],
  nutritionLogs: Array<{ dateStr: string; waterMl?: number }> = [],
  waterTargetMl = 2000
): DailyChallengeInfo {
  const todayStr = getTodayDateStr();
  const safeWorkouts = Array.isArray(workouts) ? workouts : [];
  const todayWorkouts = safeWorkouts.filter((w) => w.dateStr === todayStr);
  const todaySets = todayWorkouts.reduce((sum, w) => sum + (w.totalSets || 0), 0);
  const todayWater = (Array.isArray(nutritionLogs) ? nutritionLogs : [])
    .filter((n) => n.dateStr === todayStr)
    .reduce((sum, n) => sum + (n.waterMl || 0), 0);

  const dayOfYear = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000
  );

  if (dayOfYear % 3 === 0) {
    const targetSets = 9;
    return {
      title: '9 Clean Working Sets Today',
      subtitle: 'Complete 9 quality sets across any muscle focus today.',
      progress: Math.min(targetSets, todaySets),
      target: targetSets,
      completed: todaySets >= targetSets,
      unit: 'sets',
    };
  }
  if (dayOfYear % 3 === 1) {
    const targetMin = 20;
    const todayMin = todayWorkouts.reduce((sum, w) => sum + (w.durationMinutes || 0), 0);
    return {
      title: '20 Active Training Minutes',
      subtitle: 'Finish at least 20 focused training minutes today.',
      progress: Math.min(targetMin, todayMin),
      target: targetMin,
      completed: todayMin >= targetMin,
      unit: 'min',
    };
  }
  const targetWater = Math.max(1500, Math.round(waterTargetMl || 2000));
  const targetLiters = (targetWater / 1000).toFixed(1);
  return {
    title: `${targetLiters} L Daily Hydration Target`,
    subtitle: `Log ${targetWater.toLocaleString()} ml water alongside your training today.`,
    progress: Math.min(targetWater, todayWater),
    target: targetWater,
    completed: todayWater >= targetWater,
    unit: 'ml',
  };
}


