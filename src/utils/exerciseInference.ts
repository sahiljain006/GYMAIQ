import { ExerciseAnimationKey, MuscleId } from '../types/gym';

export function inferExerciseVisuals(
  name: string,
  targetMuscle?: string
): { animationKey: ExerciseAnimationKey; muscleId: MuscleId } {
  const n = name.toLowerCase();
  const m = (targetMuscle || '').toLowerCase();

  let muscleId: MuscleId = 'chest';
  if (m.includes('abs') || m.includes('core') || n.includes('crunch') || n.includes('plank') || n.includes('sit-up')) {
    muscleId = 'abs';
  } else if (m.includes('oblique') || n.includes('twist') || n.includes('side plank')) {
    muscleId = 'obliques';
  } else if (m.includes('bicep') || n.includes('bicep') || n.includes('preacher') || n.includes('concentration')) {
    muscleId = 'biceps';
  } else if (m.includes('tricep') || n.includes('tricep') || n.includes('pushdown') || n.includes('skull') || n.includes('dip')) {
    muscleId = 'triceps';
  } else if (m.includes('forearm') || n.includes('hammer') || n.includes('wrist')) {
    muscleId = 'forearms';
  } else if (m.includes('upper chest') || n.includes('incline')) {
    muscleId = 'upper_chest';
  } else if (m.includes('chest') || m.includes('pec') || n.includes('bench') || n.includes('push-up') || n.includes('pushup') || n.includes('fly')) {
    muscleId = 'chest';
  } else if (m.includes('rear') || n.includes('face pull') || n.includes('rear delt')) {
    muscleId = 'rear_deltoids';
  } else if (m.includes('side') || m.includes('lateral') || n.includes('lateral raise')) {
    muscleId = 'side_deltoids';
  } else if (m.includes('shoulder') || m.includes('delt') || n.includes('overhead') || n.includes('shoulder press')) {
    muscleId = 'front_deltoids';
  } else if (m.includes('lat') || n.includes('pulldown') || n.includes('pull-up') || n.includes('pullup')) {
    muscleId = 'lats';
  } else if (m.includes('trap') || n.includes('shrug')) {
    muscleId = 'traps';
  } else if (m.includes('back') || n.includes('row')) {
    muscleId = 'upper_back';
  } else if (m.includes('glute') || n.includes('thrust') || n.includes('bridge') || n.includes('kickback')) {
    muscleId = 'glutes';
  } else if (m.includes('hamstring') || n.includes('rdl') || n.includes('romanian') || n.includes('leg curl')) {
    muscleId = 'hamstrings';
  } else if (m.includes('calf') || m.includes('calves')) {
    muscleId = 'calves';
  } else if (m.includes('leg') || m.includes('quad') || n.includes('squat') || n.includes('lunge')) {
    muscleId = 'quadriceps';
  }

  let animationKey: ExerciseAnimationKey = 'idle';
  if (n.includes('wrist curl')) animationKey = 'wrist_curl';
  else if (n.includes('self-resisted') || n.includes('isometric bicep')) animationKey = 'isometric_bicep_curl';
  else if (n.includes('prone y-t') || n.includes('superman') || n.includes('snow angel')) animationKey = 'prone_y_row';
  else if (n.includes('gripper') || n.includes('squeeze')) animationKey = 'hand_gripper';
  else if (n.includes('hammer')) animationKey = 'hammer_curl';
  else if (n.includes('curl') && !n.includes('leg')) animationKey = 'bicep_curl';
  else if (n.includes('pushdown') || n.includes('dip')) animationKey = 'tricep_pushdown';
  else if (n.includes('skull') || n.includes('tricep extension') || n.includes('overhead extension')) animationKey = 'skull_crusher';
  else if (n.includes('floor press')) animationKey = 'floor_press';
  else if (n.includes('incline') && !n.includes('push')) animationKey = 'incline_db_press';
  else if (n.includes('bench')) animationKey = 'bench_press';
  else if (n.includes('pike')) animationKey = 'pike_pushup';
  else if (n.includes('diamond') || n.includes('close-grip push')) animationKey = 'close_pushup';
  else if (n.includes('push-up') || n.includes('pushup')) animationKey = 'pushup';
  else if (n.includes('rear delt') || n.includes('reverse fly') || n.includes('face pull') || n.includes('band pull')) animationKey = 'rear_delt_fly';
  else if (n.includes('fly') || n.includes('crossover')) animationKey = 'cable_fly';
  else if (n.includes('lateral') || n.includes('upright')) animationKey = 'lateral_raise';
  else if (n.includes('overhead') || n.includes('shoulder press') || n.includes('arnold')) animationKey = 'overhead_press';
  else if (n.includes('pulldown')) animationKey = 'lat_pulldown';
  else if (n.includes('pull-up') || n.includes('pullup') || n.includes('chin-up')) animationKey = 'pullup';
  else if (n.includes('band') && n.includes('row')) animationKey = 'resistance_band_row';
  else if (n.includes('cable row') || n.includes('seated row')) animationKey = 'seated_cable_row';
  else if (n.includes('row')) animationKey = 'barbell_row';
  else if (n.includes('romanian') || n.includes('rdl') || n.includes('good morning')) animationKey = 'romanian_deadlift';
  else if (n.includes('shrug')) animationKey = 'shrug';
  else if (n.includes('deadlift')) animationKey = 'deadlift';
  else if (n.includes('leg press')) animationKey = 'leg_press';
  else if (n.includes('goblet') || n.includes('split squat')) animationKey = 'goblet_squat';
  else if (n.includes('squat')) animationKey = 'back_squat';
  else if (n.includes('lunge') || n.includes('step-up')) animationKey = 'lunges';
  else if (n.includes('bridge')) animationKey = 'glute_bridge';
  else if (n.includes('thrust')) animationKey = 'hip_thrust';
  else if (n.includes('calf')) animationKey = 'calf_raise';
  else if (n.includes('lying') && n.includes('leg raise')) animationKey = 'lying_leg_raise';
  else if (n.includes('hanging') || n.includes('leg raise') || n.includes('knee raise') || n.includes('reverse crunch')) animationKey = 'hanging_leg_raise';
  else if (n.includes('twist') || n.includes('woodchop')) animationKey = 'russian_twist';
  else if (n.includes('plank') || n.includes('hollow')) animationKey = 'plank';
  else if (n.includes('crunch') || n.includes('sit-up') || n.includes('bug')) animationKey = 'crunch';
  else if (n.includes('swing')) animationKey = 'kettlebell_swing';
  else {
    // Fallback by muscle
    if (muscleId === 'abs') animationKey = 'crunch';
    else if (muscleId === 'obliques') animationKey = 'russian_twist';
    else if (muscleId === 'biceps') animationKey = 'bicep_curl';
    else if (muscleId === 'triceps') animationKey = 'tricep_pushdown';
    else if (muscleId === 'chest' || muscleId === 'upper_chest') animationKey = 'pushup';
    else if (muscleId === 'lats' || muscleId === 'upper_back') animationKey = 'barbell_row';
    else if (muscleId === 'glutes') animationKey = 'hip_thrust';
    else if (muscleId === 'quadriceps') animationKey = 'goblet_squat';
    else if (muscleId === 'hamstrings') animationKey = 'romanian_deadlift';
    else if (muscleId === 'calves') animationKey = 'calf_raise';
    else animationKey = 'overhead_press';
  }

  return { animationKey, muscleId };
}
