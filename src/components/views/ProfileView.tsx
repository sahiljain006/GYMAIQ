import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useGym } from '../../context/GymContext';
import { FOOD_DATABASE, FoodItem } from '../../data/indianFoods';
import {
  FIREBASE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  MISSING_FIREBASE_ENV_VARS,
} from '../../services/firebase';
import {
  CoachGender,
  CoachMealItem,
  DifficultyLevel,
  FitnessGoal,
  NutritionLog,
  TrainingLocation,
} from '../../types/gym';
import {
  calculateNutritionTargets,
  getTodayDateStr,
  hasCompleteMacroProfile,
} from '../../utils/fitnessMath';
import { requestAiMealPlan } from '../../services/aiClient';
import { PWAInstallButton } from '../PWAInstallButton';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Droplets,
  Dumbbell,
  Edit3,
  Info,
  LogIn,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  User,
  Utensils,
  Volume2,
  VolumeX,
} from 'lucide-react';

const EQUIPMENT_CHOICES = [
  'Dumbbells',
  'Barbell',
  'Bench',
  'Cable machine',
  'Smith machine',
  'Pull-up bar',
  'Resistance bands',
  'Kettlebells',
  'Leg press',
  'Lat pulldown machine',
  'Hand gripper',
  'Bodyweight',
];

const GOALS: FitnessGoal[] = [
  'Build muscle',
  'Lose body fat',
  'Build strength',
  'Improve endurance',
  'Gain healthy weight',
  'General fitness',
];

const LEVELS: DifficultyLevel[] = ['Beginner', 'Intermediate', 'Advanced'];
const LOCATIONS: TrainingLocation[] = ['Commercial gym', 'Home', 'Both'];
const MEAL_SLOTS: NutritionLog['mealType'][] = [
  'Breakfast',
  'Lunch',
  'Pre-Workout',
  'Post-Workout',
  'Evening Snack',
  'Dinner',
];

export const ProfileView: React.FC = () => {
  const {
    profile,
    isGuest,
    isFirebaseConfigured,
    setAuthModalOpen,
    cloudSyncError,
    logout,
    theme,
    toggleTheme,
    voiceCoachEnabled,
    setVoiceCoachEnabled,
    coachGender,
    setCoachGender,
    updateOnboardingProfile,
    regenerateWorkoutPlan,
    measurements,
    nutritionLogs,
    logNutritionEntry,
    editNutritionEntry,
    deleteNutritionEntry,
    openFoodLogRequested,
    setOpenFoodLogRequested,
    registerBackDismissHandler,
    showToast,
    extraPrefs,
    updateExtraPrefs,
  } = useGym();

  const safeEquipment = Array.isArray(profile?.equipment) ? profile.equipment : [];
  const safeNutritionLogs = Array.isArray(nutritionLogs) ? nutritionLogs : [];
  const safeMeasurements = Array.isArray(measurements) ? measurements : [];
  const isDefaultBodyStats =
    (profile?.age ?? 26) === 26 &&
    (profile?.heightCm ?? 175) === 175 &&
    (profile?.weightKg ?? 72) === 72 &&
    safeMeasurements.length === 0;

  // Group 1: Training edit state
  const [editingTraining, setEditingTraining] = useState(false);
  const [age, setAge] = useState(String(profile?.age || 26));
  const [heightCm, setHeightCm] = useState(String(profile?.heightCm || 175));
  const [weightKg, setWeightKg] = useState(String(profile?.weightKg || 72));
  const [gender, setGender] = useState(profile?.gender || 'Male');
  const [experienceLevel, setExperienceLevel] = useState<DifficultyLevel>(
    profile?.experienceLevel || 'Intermediate'
  );
  const [primaryGoal, setPrimaryGoal] = useState<FitnessGoal>(profile?.primaryGoal || 'Build muscle');
  const [trainingLocation, setTrainingLocation] = useState<TrainingLocation>(
    profile?.trainingLocation || 'Both'
  );
  const [daysPerWeek, setDaysPerWeek] = useState(profile?.daysPerWeek || 4);
  const [sessionDurationMin, setSessionDurationMin] = useState(profile?.sessionDurationMin || 40);
  const [limitations, setLimitations] = useState(profile?.limitations || '');
  const [equipment, setEquipment] = useState<string[]>(safeEquipment);
  const [savingTraining, setSavingTraining] = useState(false);
  const [promptUpdateWeek, setPromptUpdateWeek] = useState(false);

  // Group 2: Preferences (Food & Fuel + Theme/Audio)
  const [editingFood, setEditingFood] = useState(false);
  const [dietaryPreference, setDietaryPreference] = useState(
    profile?.dietaryPreference || 'Balanced High-Protein'
  );
  const [allergies, setAllergies] = useState(profile?.allergies || '');
  const [showFoodLogger, setShowFoodLogger] = useState(false);
  const [dietFilter, setDietFilter] = useState<'All' | 'Vegetarian' | 'Jain' | 'Eggetarian' | 'Non-Vegetarian' | 'Vegan'>('All');
  const [foodSearch, setFoodSearch] = useState('');
  const [mealSlot, setMealSlot] = useState<NutritionLog['mealType']>('Lunch');
  const [aiMealsLoading, setAiMealsLoading] = useState(false);
  const [aiMealPlan, setAiMealPlan] = useState<{ summary: string; meals: CoachMealItem[] } | null>(null);
  const [aiMealError, setAiMealError] = useState<string | null>(null);
  const [confirmDeleteEntryId, setConfirmDeleteEntryId] = useState<string | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editEntryMultiplier, setEditEntryMultiplier] = useState<number>(1);
  const [editEntryMealType, setEditEntryMealType] = useState<NutritionLog['mealType']>('Lunch');
  const foodLoggerAnchorRef = useRef<HTMLDivElement | null>(null);
  const nutritionLockRef = useRef(false);

  // Group 3: Account edit state
  const [editingAccount, setEditingAccount] = useState(false);
  const [displayName, setDisplayName] = useState(profile?.displayName || 'Athlete');
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);

  useEffect(() => {
    if (!editingTraining) {
      setAge(String(profile?.age || 26));
      setHeightCm(String(profile?.heightCm || 175));
      setWeightKg(String(profile?.weightKg || 72));
      setGender(profile?.gender || 'Male');
      setExperienceLevel(profile?.experienceLevel || 'Intermediate');
      setPrimaryGoal(profile?.primaryGoal || 'Build muscle');
      setTrainingLocation(profile?.trainingLocation || 'Both');
      setDaysPerWeek(profile?.daysPerWeek || 4);
      setSessionDurationMin(profile?.sessionDurationMin || 40);
      setLimitations(profile?.limitations || '');
      setEquipment(Array.isArray(profile?.equipment) ? profile.equipment : []);
    }
  }, [editingTraining, profile]);

  useEffect(() => {
    if (!editingFood) {
      setDietaryPreference(profile?.dietaryPreference || 'Balanced High-Protein');
      setAllergies(profile?.allergies || '');
    }
  }, [editingFood, profile]);

  useEffect(() => {
    if (!editingAccount) {
      setDisplayName(profile?.displayName || 'Athlete');
    }
  }, [editingAccount, profile?.displayName]);

  useEffect(() => {
    if (!openFoodLogRequested) return;
    setShowFoodLogger(true);
    setOpenFoodLogRequested(false);
    const id = window.setTimeout(() => {
      foodLoggerAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => window.clearTimeout(id);
  }, [openFoodLogRequested, setOpenFoodLogRequested]);

  useEffect(() => {
    return registerBackDismissHandler('profile-signout-modal', () => {
      if (signOutConfirmOpen) {
        setSignOutConfirmOpen(false);
        return true;
      }
      return false;
    });
  }, [signOutConfirmOpen, registerBackDismissHandler]);

  const todayStr = getTodayDateStr();
  const hasMacros = hasCompleteMacroProfile(profile);
  const targets = useMemo(() => (hasMacros ? calculateNutritionTargets(profile) : null), [profile, hasMacros]);
  const activeWaterTargetMl = extraPrefs.waterTargetMl || targets?.waterMl || calculateNutritionTargets(profile).waterMl;

  const todaysLogs = useMemo(
    () => safeNutritionLogs.filter((n) => n?.dateStr === todayStr),
    [safeNutritionLogs, todayStr]
  );

  const todayTotals = useMemo(
    () =>
      todaysLogs.reduce(
        (acc, n) => ({
          calories: acc.calories + (n?.calories || 0),
          proteinG: acc.proteinG + (n?.proteinG || 0),
          carbsG: acc.carbsG + (n?.carbsG || 0),
          fatsG: acc.fatsG + (n?.fatsG || 0),
          waterMl: acc.waterMl + (n?.waterMl || 0),
        }),
        { calories: 0, proteinG: 0, carbsG: 0, fatsG: 0, waterMl: 0 }
      ),
    [todaysLogs]
  );

  const filteredFoods = useMemo(() => {
    const q = foodSearch.trim().toLowerCase();
    const allergyTokens = (profile.allergies || '')
      .toLowerCase()
      .split(/[,;/]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);

    return (Array.isArray(FOOD_DATABASE) ? FOOD_DATABASE : []).filter((f) => {
      if (dietFilter === 'Vegan') {
        if (!f.vegan) return false;
      } else if (dietFilter === 'Jain') {
        if (!f.jain) return false;
      } else if (dietFilter !== 'All' && f.dietType !== dietFilter) {
        return false;
      }
      if (allergyTokens.length > 0) {
        const itemAllergens = (f.allergens || []).map((a) => a.toLowerCase());
        const hitAllergen = allergyTokens.some(
          (tok) => itemAllergens.some((a) => a.includes(tok) || tok.includes(a)) || f.name.toLowerCase().includes(tok)
        );
        if (hitAllergen) return false;
      }
      if (q && !f.name.toLowerCase().includes(q) && !f.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [dietFilter, foodSearch, profile.allergies]);

  const handleToggleEquipment = (eq: string) => {
    setEquipment((prev) => {
      const current = Array.isArray(prev) ? prev : [];
      return current.includes(eq) ? current.filter((item) => item !== eq) : [...current, eq];
    });
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateOnboardingProfile({
      displayName: displayName.trim() || 'Athlete',
    });
    setEditingAccount(false);
    showToast('Name saved.');
  };

  const handleSaveTraining = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTraining(true);
    try {
      const cleanEq = Array.isArray(equipment) ? equipment : [];
      const prevEqSorted = [...safeEquipment].sort().join('|');
      const nextEqSorted = [...cleanEq].sort().join('|');
      const scheduleImpacted =
        primaryGoal !== profile.primaryGoal ||
        trainingLocation !== profile.trainingLocation ||
        daysPerWeek !== profile.daysPerWeek ||
        sessionDurationMin !== profile.sessionDurationMin ||
        experienceLevel !== profile.experienceLevel ||
        nextEqSorted !== prevEqSorted;

      await updateOnboardingProfile({
        age: Math.max(13, Math.min(95, Number(age) || 26)),
        heightCm: Math.max(110, Math.min(240, Number(heightCm) || 175)),
        weightKg: Math.max(30, Math.min(250, Number(weightKg) || 72)),
        gender,
        experienceLevel,
        primaryGoal,
        trainingLocation,
        daysPerWeek,
        weeklyTarget: daysPerWeek,
        sessionDurationMin,
        limitations: limitations.trim(),
        equipment: cleanEq,
      });
      setEditingTraining(false);
      setPromptUpdateWeek(scheduleImpacted);
      showToast('Training preferences saved.');
    } finally {
      setSavingTraining(false);
    }
  };

  const handleSaveFoodPrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateOnboardingProfile({
      dietaryPreference,
      allergies: allergies.trim(),
    });
    setEditingFood(false);
    showToast('Food preferences saved.');
  };

  const handleUpdateWeekSchedule = async () => {
    await regenerateWorkoutPlan(profile);
    setPromptUpdateWeek(false);
    showToast('Weekly schedule updated.');
  };

  const handleLogFood = async (food: FoodItem) => {
    if (nutritionLockRef.current) return;
    nutritionLockRef.current = true;
    try {
      await logNutritionEntry({
        dateStr: todayStr,
        mealType: mealSlot,
        foodName: food.name,
        servingLabel: food.servingSize,
        calories: food.calories,
        proteinG: food.proteinG,
        carbsG: food.carbsG,
        fatsG: food.fatsG,
        waterMl: 0,
      });
      showToast(`Logged ${food.name}`);
    } finally {
      nutritionLockRef.current = false;
    }
  };

  const handleLogWater = async (ml: number) => {
    if (nutritionLockRef.current) return;
    nutritionLockRef.current = true;
    try {
      await logNutritionEntry({
        dateStr: todayStr,
        mealType: 'Hydration',
        foodName: `Water (${ml}ml)`,
        calories: 0,
        proteinG: 0,
        carbsG: 0,
        fatsG: 0,
        waterMl: ml,
      });
      showToast(`Added ${ml}ml water`);
    } finally {
      nutritionLockRef.current = false;
    }
  };

  const handleApplyEntryEdit = async (entry: NutritionLog) => {
    if (!entry.id || nutritionLockRef.current) return;
    nutritionLockRef.current = true;
    try {
      const mult = Math.max(0.5, Math.min(3, editEntryMultiplier));
      const isHydration = (entry.waterMl || 0) > 0 && (entry.calories || 0) === 0;
      const newWater = isHydration ? Math.round((entry.waterMl || 250) * mult) : entry.waterMl || 0;
      await editNutritionEntry(entry.id, {
        mealType: isHydration ? 'Hydration' : editEntryMealType,
        foodName: isHydration ? `Water (${newWater}ml)` : entry.foodName,
        calories: Math.round((entry.calories || 0) * mult),
        proteinG: Math.round((entry.proteinG || 0) * mult * 10) / 10,
        carbsG: Math.round((entry.carbsG || 0) * mult * 10) / 10,
        fatsG: Math.round((entry.fatsG || 0) * mult * 10) / 10,
        waterMl: newWater,
      });
      setEditingEntryId(null);
      showToast('Fuel entry updated.');
    } finally {
      nutritionLockRef.current = false;
    }
  };

  const handleGenerateAiMealPlan = async () => {
    setAiMealsLoading(true);
    setAiMealError(null);
    try {
      const prefLower = (profile.dietaryPreference || '').toLowerCase();
      const mappedDietType = prefLower.includes('vegan')
        ? 'Vegan'
        : prefLower.includes('jain')
          ? 'Jain'
          : prefLower.includes('non')
            ? 'Non-Vegetarian'
            : prefLower.includes('egg')
              ? 'Eggetarian'
              : prefLower.includes('veg')
                ? 'Vegetarian'
                : 'Balanced';
      const jainNote = prefLower.includes('jain') ? ' (Strict Jain: no onion, garlic, or root vegetables)' : '';
      const veganNote = prefLower.includes('vegan') ? ' (Strict Vegan: 100% plant-based, zero dairy/curd/paneer/ghee/milk/eggs/honey/meat)' : '';
      const res = await requestAiMealPlan({
        dietType: mappedDietType,
        budgetMode: true,
        calorieTarget: targets?.calories ?? 2200,
        proteinTargetG: targets?.proteinG ?? 120,
        allergies: profile.allergies,
        query: `Daily meal plan for ${profile.primaryGoal}${jainNote}${veganNote}`,
      });
      setAiMealPlan({
        summary: res.summary || 'Custom daily nutrition targets',
        meals: Array.isArray(res.meals) ? res.meals : [],
      });
    } catch (err) {
      setAiMealError(err instanceof Error ? err.message : 'Could not load AI meal plan.');
    } finally {
      setAiMealsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-[#0B0F17] dark:bg-[#151C28] border border-white/10 text-[#F4F7FA] p-5 sm:p-6 shadow-xl">
        <div className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#22D3EE]">
          {isGuest ? 'Guest Mode · Local Storage' : 'Cloud Synced Athlete'}
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase leading-none mt-1">
          Profile
        </h1>
        <p className="text-xs text-[#94A3B8] mt-1">
          Manage Training, Preferences, and Account settings.
        </p>
      </div>

      {/* GROUP 1: TRAINING */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D48] flex items-center gap-1.5">
              <Dumbbell className="w-3.5 h-3.5" />
              <span>Training</span>
            </div>
            <h2 className="font-display text-2xl font-bold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
              Goal, Stats &amp; Gear
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setEditingTraining((v) => !v)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5 text-[#E11D48]" />
            <span>{editingTraining ? 'Done' : 'Edit'}</span>
          </button>
        </div>

        {promptUpdateWeek && (
          <div className="p-3.5 rounded-2xl bg-[#C6F432]/15 border border-[#C6F432]/50 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-bold text-[#0B0F17] dark:text-[#F4F7FA]">
              Training settings changed. Update your weekly plan?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleUpdateWeekSchedule}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#E11D48] text-white font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Update Plan</span>
              </button>
              <button
                type="button"
                onClick={() => setPromptUpdateWeek(false)}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] font-bold cursor-pointer"
              >
                Keep Current
              </button>
            </div>
          </div>
        )}

        {!editingTraining ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => setEditingTraining(true)}
              className="min-h-[48px] p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between gap-3 text-left cursor-pointer hover:border-[#E11D48]/40 border border-transparent"
            >
              <span className="font-bold text-[#475569] dark:text-[#94A3B8] uppercase">Goal</span>
              <span className="font-extrabold text-[#0B0F17] dark:text-[#F4F7FA]">{profile.primaryGoal}</span>
            </button>

            <button
              type="button"
              onClick={() => setEditingTraining(true)}
              className="min-h-[48px] p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between gap-3 text-left cursor-pointer hover:border-[#E11D48]/40 border border-transparent"
            >
              <span className="font-bold text-[#475569] dark:text-[#94A3B8] uppercase">Schedule</span>
              <span className="font-extrabold text-[#0B0F17] dark:text-[#F4F7FA] font-mono-tabular">
                {profile.trainingLocation} · {profile.daysPerWeek}d/wk · {profile.sessionDurationMin}m
              </span>
            </button>

            <button
              type="button"
              onClick={() => setEditingTraining(true)}
              className="min-h-[48px] p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between gap-3 text-left cursor-pointer hover:border-[#E11D48]/40 border border-transparent"
            >
              <span className="font-bold text-[#475569] dark:text-[#94A3B8] uppercase flex items-center gap-1.5">
                <span>Body Stats</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-extrabold ${
                    isDefaultBodyStats
                      ? 'bg-[#FF9F43]/15 text-[#b45309] dark:text-[#FF9F43]'
                      : 'bg-[#10D98A]/15 text-[#047857] dark:text-[#10D98A]'
                  }`}
                >
                  {isDefaultBodyStats ? 'Default' : 'Saved'}
                </span>
              </span>
              <span className="font-extrabold text-[#0B0F17] dark:text-[#F4F7FA] font-mono-tabular">
                {profile.weightKg || '—'} kg · {profile.heightCm || '—'} cm · {profile.age || '—'}y
              </span>
            </button>

            <button
              type="button"
              onClick={() => setEditingTraining(true)}
              className="min-h-[48px] p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between gap-3 text-left cursor-pointer hover:border-[#E11D48]/40 border border-transparent"
            >
              <span className="font-bold text-[#475569] dark:text-[#94A3B8] uppercase shrink-0">Equipment</span>
              <span className="font-extrabold text-[#0B0F17] dark:text-[#F4F7FA] truncate">
                {safeEquipment.length === 0 ? 'All gym gear' : safeEquipment.join(', ')}
              </span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSaveTraining} className="space-y-4 pt-2 border-t border-black/5 dark:border-white/10">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Primary Goal</label>
                <select
                  value={primaryGoal}
                  onChange={(e) => setPrimaryGoal(e.target.value as FitnessGoal)}
                  className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-bold"
                >
                  {GOALS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Location</label>
                <select
                  value={trainingLocation}
                  onChange={(e) => setTrainingLocation(e.target.value as TrainingLocation)}
                  className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-bold"
                >
                  {LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Experience</label>
                <select
                  value={experienceLevel}
                  onChange={(e) => setExperienceLevel(e.target.value as DifficultyLevel)}
                  className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-bold"
                >
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                  Weekly Target ({daysPerWeek} days)
                </label>
                <input
                  type="range"
                  min={2}
                  max={6}
                  value={daysPerWeek}
                  onChange={(e) => setDaysPerWeek(Number(e.target.value))}
                  className="w-full mt-3 accent-[#E11D48]"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Session (min)</label>
                <input
                  type="number"
                  min={15}
                  max={120}
                  value={sessionDurationMin}
                  onChange={(e) => setSessionDurationMin(Number(e.target.value) || 40)}
                  className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Weight (kg)</label>
                <input
                  type="number"
                  step="0.5"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Height (cm)</label>
                <input
                  type="number"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Age &amp; Gender</label>
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  <input
                    type="number"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-mono-tabular font-bold"
                  />
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full min-h-[44px] px-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-xs font-bold"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                Injury / Safety Notes
              </label>
              <input
                type="text"
                placeholder="e.g. Protect lower back"
                value={limitations}
                onChange={(e) => setLimitations(e.target.value)}
                className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                  Available Equipment (leave empty for all)
                </label>
                {equipment.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setEquipment([])}
                    className="text-xs font-bold text-[#E11D48] cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {EQUIPMENT_CHOICES.map((eq) => {
                  const selected = equipment.includes(eq);
                  return (
                    <button
                      key={eq}
                      type="button"
                      onClick={() => handleToggleEquipment(eq)}
                      className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold text-left flex items-center justify-between gap-1 cursor-pointer ${
                        selected
                          ? 'bg-[#E11D48] text-white'
                          : 'bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10'
                      }`}
                    >
                      <span>{eq}</span>
                      {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingTraining}
              className="min-h-[46px] px-5 py-2.5 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold uppercase tracking-wide flex items-center gap-2 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{savingTraining ? 'Saving...' : 'Save Training Settings'}</span>
            </button>
          </form>
        )}
      </section>

      {/* GROUP 2: PREFERENCES (Appearance, Voice Coach, Diet & Daily Fuel) */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D48] flex items-center gap-1.5">
              <Settings className="w-3.5 h-3.5" />
              <span>Preferences</span>
            </div>
            <h2 className="font-display text-2xl font-bold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
              Theme, Audio &amp; Nutrition
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setEditingFood((v) => !v)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Utensils className="w-3.5 h-3.5 text-[#E11D48]" />
            <span>{editingFood ? 'Done' : 'Edit Diet'}</span>
          </button>
        </div>

        {/* Tappable Rows Showing Current Saved Values */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between text-xs font-extrabold cursor-pointer"
          >
            <span className="flex items-center gap-2 text-[#475569] dark:text-[#94A3B8]">
              {theme === 'dark' ? (
                <Moon className="w-4 h-4 text-[#E11D48]" />
              ) : (
                <Sun className="w-4 h-4 text-[#E11D48]" />
              )}
              <span>Appearance</span>
            </span>
            <span className="uppercase text-[#E11D48]">{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
          </button>

          <button
            type="button"
            onClick={() => setVoiceCoachEnabled(!voiceCoachEnabled)}
            className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between text-xs font-extrabold cursor-pointer"
          >
            <span className="flex items-center gap-2 text-[#475569] dark:text-[#94A3B8]">
              {voiceCoachEnabled ? (
                <Volume2 className="w-4 h-4 text-[#E11D48]" />
              ) : (
                <VolumeX className="w-4 h-4 text-[#475569]" />
              )}
              <span>Voice Coach Audio</span>
            </span>
            <span className="uppercase text-[#E11D48]">{voiceCoachEnabled ? 'On' : 'Off'}</span>
          </button>

          <div className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#475569] dark:text-[#94A3B8]">Coach Voice</span>
            <div className="flex items-center gap-1.5">
              {(['male', 'female'] as CoachGender[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setCoachGender(g)}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-extrabold capitalize cursor-pointer ${
                    coachGender === g
                      ? 'bg-[#E11D48] text-white'
                      : 'bg-[#FFFFFF] dark:bg-[#151C28] text-[#475569] dark:text-[#94A3B8]'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditingFood((v) => !v)}
            className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between gap-2 text-xs font-extrabold cursor-pointer sm:col-span-2"
          >
            <span className="text-[#475569] dark:text-[#94A3B8]">Diet &amp; Allergies</span>
            <span className="text-[#0B0F17] dark:text-[#F4F7FA] truncate">
              {profile.dietaryPreference || 'Balanced'}
              {profile.allergies?.trim() ? ` · No ${profile.allergies.trim()}` : ''}
            </span>
          </button>
        </div>

        {editingFood && (
          <form onSubmit={handleSaveFoodPrefs} className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-black/5 dark:border-white/10">
            <div>
              <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">Diet Style</label>
              <select
                value={dietaryPreference}
                onChange={(e) => setDietaryPreference(e.target.value)}
                className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-bold"
              >
                <option value="Balanced High-Protein">Balanced High-Protein</option>
                <option value="Vegetarian">Vegetarian</option>
                <option value="Jain">Jain (No Onion / Garlic / Root Veg)</option>
                <option value="Eggetarian">Eggetarian</option>
                <option value="Non-Vegetarian">Non-Vegetarian</option>
                <option value="Vegan">Vegan</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                Allergies or Foods to Avoid
              </label>
              <input
                type="text"
                placeholder="e.g. peanuts, dairy, shellfish"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm"
              />
            </div>

            <button
              type="submit"
              className="sm:col-span-2 min-h-[44px] px-5 rounded-xl bg-[#E11D48] text-white text-xs font-extrabold uppercase cursor-pointer"
            >
              Save Food Preferences
            </button>
          </form>
        )}

        {/* Expandable Daily Food & Water Log */}
        <div ref={foodLoggerAnchorRef} className="scroll-mt-20">
          <button
            type="button"
            onClick={() => setShowFoodLogger((v) => !v)}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-extrabold flex items-center justify-between cursor-pointer"
          >
            <span className="truncate">
              Today&apos;s Fuel Log ({Math.round(todayTotals.calories)} kcal · {Math.round(todayTotals.proteinG)}g P · {(todayTotals.waterMl / 1000).toFixed(1)}L water)
            </span>
            {showFoodLogger ? <ChevronUp className="w-4 h-4 text-[#E11D48] shrink-0" /> : <ChevronDown className="w-4 h-4 text-[#E11D48] shrink-0" />}
          </button>
        </div>

        {showFoodLogger && (
          <div className="space-y-4 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Droplets className="w-4 h-4 text-[#E11D48]" />
                <span>
                  Water: {(todayTotals.waterMl / 1000).toFixed(2)} / {(activeWaterTargetMl / 1000).toFixed(1)} L
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleLogWater(250)}
                  className="min-h-[44px] px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold cursor-pointer"
                >
                  +250 ml
                </button>
                <button
                  type="button"
                  onClick={() => handleLogWater(500)}
                  className="min-h-[44px] px-3 rounded-xl bg-[#E11D48] text-white text-xs font-bold cursor-pointer"
                >
                  +500 ml
                </button>
                <button
                  type="button"
                  disabled={aiMealsLoading}
                  onClick={handleGenerateAiMealPlan}
                  className="min-h-[44px] px-3 rounded-xl bg-[#0B0F17] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#E11D48]" />
                  <span>{aiMealsLoading ? 'Loading...' : 'AI Meals'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-bold text-[#475569] dark:text-[#94A3B8] mr-1">Daily Water Target:</span>
              {[
                { label: 'Auto', val: undefined },
                { label: '2.0L', val: 2000 },
                { label: '2.5L', val: 2500 },
                { label: '3.0L', val: 3000 },
                { label: '3.5L', val: 3500 },
              ].map((opt) => {
                const active = opt.val === extraPrefs.waterTargetMl;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => updateExtraPrefs({ waterTargetMl: opt.val })}
                    className={`min-h-[34px] px-2.5 rounded-lg font-bold cursor-pointer ${
                      active
                        ? 'bg-[#22D3EE] text-[#0B0F17]'
                        : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#475569] dark:text-[#94A3B8]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {aiMealError && <div className="text-xs text-[#E11D48] font-semibold">{aiMealError}</div>}
            {aiMealPlan && (
              <div className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] space-y-2 text-xs">
                <p className="font-semibold">{aiMealPlan.summary}</p>
                {aiMealPlan.meals.map((m, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <span>
                      <strong>{m.mealType}:</strong> {m.dishName}
                    </span>
                    <span className="font-mono-tabular text-[#E11D48] font-bold">{m.estimatedProteinG}g P</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 items-center">
              <select
                value={mealSlot}
                onChange={(e) => setMealSlot(e.target.value as NutritionLog['mealType'])}
                className="min-h-[44px] px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold"
              >
                {MEAL_SLOTS.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
              {(['All', 'Vegetarian', 'Jain', 'Eggetarian', 'Non-Vegetarian', 'Vegan'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setDietFilter(f)}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
                    dietFilter === f
                      ? 'bg-[#E11D48] text-white'
                      : 'bg-[#F4F7FA] dark:bg-[#0B0F17]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search meals (rajma rice, paneer, chicken, eggs...)"
                value={foodSearch}
                onChange={(e) => setFoodSearch(e.target.value)}
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs"
              />
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {filteredFoods.length === 0 ? (
                <div className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs text-[#475569] dark:text-[#94A3B8]">
                  No meals match your current diet, allergy, and search filters.
                </div>
              ) : (
                filteredFoods.map((food) => (
                  <div
                    key={food.id}
                    className="p-3 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold truncate">{food.name}</div>
                      <div className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                        {food.servingSize} · <strong className="text-[#E11D48]">{food.proteinG}g P</strong> · {food.calories} kcal
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleLogFood(food)}
                      className="min-h-[44px] px-3.5 py-1.5 rounded-xl bg-[#E11D48] text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Log</span>
                    </button>
                  </div>
                ))
              )}
            </div>

            {todaysLogs.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-black/5 dark:border-white/10">
                {todaysLogs.map((entry, idx) => {
                  const isEditing = Boolean(entry.id && editingEntryId === entry.id);
                  const isConfirmDelete = Boolean(entry.id && confirmDeleteEntryId === entry.id);
                  const isHydration = (entry.waterMl || 0) > 0 && (entry.calories || 0) === 0;
                  return (
                    <div
                      key={entry.id || idx}
                      className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold truncate">
                            {entry.foodName}{' '}
                            <span className="font-medium text-[#475569] dark:text-[#94A3B8]">({entry.mealType})</span>
                          </div>
                          {!isHydration && (
                            <div className="text-[11px] font-mono-tabular text-[#475569] dark:text-[#94A3B8]">
                              {Math.round(entry.calories || 0)} kcal · {Math.round(entry.proteinG || 0)}g P
                            </div>
                          )}
                        </div>
                        {entry.id && (
                          <div className="flex items-center gap-1 shrink-0">
                            {isConfirmDelete ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void deleteNutritionEntry(entry.id!);
                                    setConfirmDeleteEntryId(null);
                                  }}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-[#E11D48] text-white text-[11px] font-extrabold cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteEntryId(null)}
                                  className="min-h-[34px] px-2 rounded-lg bg-[#FFFFFF] dark:bg-[#151C28] text-[11px] font-bold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingEntryId(null);
                                    } else {
                                      setConfirmDeleteEntryId(null);
                                      setEditingEntryId(entry.id!);
                                      setEditEntryMultiplier(1);
                                      setEditEntryMealType(entry.mealType || 'Lunch');
                                    }
                                  }}
                                  aria-label="Edit entry portion"
                                  className="p-2 text-[#475569] hover:text-[#0B0F17] dark:hover:text-[#F4F7FA] cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingEntryId(null);
                                    setConfirmDeleteEntryId(entry.id!);
                                  }}
                                  aria-label="Remove entry"
                                  className="p-2 text-[#475569] hover:text-[#E11D48] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      {isEditing && (
                        <div className="pt-2 border-t border-black/5 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {([0.5, 1, 1.5, 2] as const).map((mult) => (
                              <button
                                key={mult}
                                type="button"
                                onClick={() => setEditEntryMultiplier(mult)}
                                className={`min-h-[32px] px-2.5 rounded-lg font-mono-tabular text-[11px] font-extrabold cursor-pointer ${
                                  editEntryMultiplier === mult
                                    ? 'bg-[#C6F432] text-[#0B0F17]'
                                    : 'bg-[#FFFFFF] dark:bg-[#151C28] text-[#475569] dark:text-[#94A3B8]'
                                }`}
                              >
                                {mult}×
                              </button>
                            ))}
                            {!isHydration && (
                              <select
                                value={editEntryMealType}
                                onChange={(e) => setEditEntryMealType(e.target.value as NutritionLog['mealType'])}
                                className="min-h-[32px] px-2 rounded-lg bg-[#FFFFFF] dark:bg-[#151C28] text-[11px] font-bold"
                              >
                                {MEAL_SLOTS.map((slot) => (
                                  <option key={slot} value={slot}>
                                    {slot}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleApplyEntryEdit(entry)}
                            className="min-h-[32px] px-3 rounded-lg bg-[#E11D48] text-white text-[11px] font-extrabold cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="pt-1">
          <PWAInstallButton />
        </div>
      </section>

      {/* GROUP 3: ACCOUNT */}
      <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {profile?.photoUrl ? (
              <img
                src={profile.photoUrl}
                alt={profile.displayName || 'Athlete'}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-2xl object-cover border border-black/10 dark:border-white/15"
              />
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-[#E11D48] flex items-center justify-center font-display text-xl font-extrabold uppercase text-white">
                {(profile?.displayName || 'A').slice(0, 1)}
              </div>
            )}
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D48] flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" />
                <span>Account</span>
              </div>
              <div className="font-display text-2xl font-bold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                {profile?.displayName || 'Athlete'}
              </div>
              <div className="text-xs text-[#475569] dark:text-[#94A3B8]">
                {isGuest ? 'Guest Mode · Local Storage' : 'Cloud Sync Active'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingAccount((v) => !v)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 text-[#E11D48]" />
              <span>{editingAccount ? 'Cancel' : 'Edit Name'}</span>
            </button>

            {isGuest ? (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSignOutConfirmOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold text-[#E11D48] flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>

        {!isFirebaseConfigured && (
          <div className="p-3.5 rounded-2xl bg-[#0B0F17] text-[#F4F7FA] border border-white/10 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 font-extrabold text-[#C6F432]">
              <Info className="w-4 h-4 shrink-0" />
              <span>Local Guest Mode</span>
            </div>
            <p className="text-[#94A3B8] leading-relaxed">
              Your workouts, nutrition logs, and preferences are saved locally on this device.
            </p>
            <details className="pt-0.5">
              <summary className="cursor-pointer font-bold text-[#94A3B8] hover:text-white select-none">
                Developer details
              </summary>
              <p className="mt-1.5 text-[#94A3B8] leading-relaxed">
                Set{' '}
                <code className="text-white">
                  {MISSING_FIREBASE_ENV_VARS.length > 0
                    ? MISSING_FIREBASE_ENV_VARS.join(', ')
                    : 'VITE_FIREBASE_API_KEY'}
                </code>{' '}
                to sync with <code className="text-white">{FIREBASE_PROJECT_ID}</code> (DB:{' '}
                <code className="text-white">{FIREBASE_DATABASE_ID}</code>).
              </p>
            </details>
          </div>
        )}

        {cloudSyncError && !isGuest && (
          <div className="p-3.5 rounded-2xl bg-[#E11D48]/15 border border-[#E11D48]/40 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-extrabold text-[#E11D48]">
              <Info className="w-4 h-4 shrink-0" />
              <span>Cloud Sync Setup Needed</span>
            </div>
            <p className="text-[#0B0F17] dark:text-[#F4F7FA] leading-relaxed">
              {cloudSyncError}
            </p>
            <details className="pt-0.5">
              <summary className="cursor-pointer font-bold text-[#475569] dark:text-[#94A3B8] select-none">
                Developer details
              </summary>
              <p className="mt-1 text-[#475569] dark:text-[#94A3B8]">
                Project: <code>{FIREBASE_PROJECT_ID}</code> · DB: <code>{FIREBASE_DATABASE_ID}</code>
              </p>
            </details>
          </div>
        )}

        {editingAccount && (
          <form onSubmit={handleSaveAccount} className="pt-3 border-t border-black/5 dark:border-white/10 flex flex-wrap gap-2">
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Display name"
              className="flex-1 min-w-[200px] min-h-[44px] px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-bold"
            />
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[#E11D48] text-white text-xs font-extrabold cursor-pointer"
            >
              Save Name
            </button>
          </form>
        )}
      </section>

      {/* Sign Out Confirmation Modal */}
      {signOutConfirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSignOutConfirmOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/15 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h2 className="font-display text-2xl font-extrabold uppercase">Sign out of GYMAIQ?</h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
                Your synced data stays safely stored in your cloud account.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSignOutConfirmOpen(false)}
                className="min-h-[44px] rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold cursor-pointer"
              >
                Stay Signed In
              </button>
              <button
                type="button"
                onClick={async () => {
                  setSignOutConfirmOpen(false);
                  await logout();
                }}
                className="min-h-[44px] rounded-xl bg-[#E11D48] text-white text-xs font-extrabold cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
