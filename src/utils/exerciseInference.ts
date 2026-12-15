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
  else if (n.includes('chest squeeze')) animationKey = 'chest_squeeze';
  else if (n.includes('pallof')) animationKey = 'band_pallof_press';
  else if (n.includes('prone y-t') || n.includes('superman') || n.includes('snow angel') || n.includes('chest-supported')) animationKey = 'prone_y_row';
  else if (n.includes('gripper') || n.includes('squeeze')) animationKey = 'hand_gripper';
  else if (n.includes('zottman')) animationKey = 'zottman_curl';
  else if (n.includes('concentration curl') || n.includes('concentration dumbbell curl')) animationKey = 'concentration_curl';
  else if (n.includes('incline') && n.includes('curl')) animationKey = 'incline_db_curl';
  else if (n.includes('cable') && n.includes('curl') && !n.includes('leg')) animationKey = 'cable_curl';
  else if (n.includes('hammer')) animationKey = 'hammer_curl';
  else if (n.includes('leg extension')) animationKey = 'leg_extension';
  else if (n.includes('leg curl') || n.includes('hamstring curl')) animationKey = 'leg_curl';
  else if (n.includes('curl') && !n.includes('leg')) animationKey = 'bicep_curl';
  else if (n.includes('kickback')) animationKey = 'tricep_kickback';
  else if (n.includes('bench') && n.includes('dip')) animationKey = 'bench_dip';
  else if (n.includes('pushdown') || n.includes('dip')) animationKey = 'tricep_pushdown';
  else if (n.includes('cable') && n.includes('overhead') && n.includes('tricep')) animationKey = 'cable_overhead_tricep';
  else if (n.includes('skull') || n.includes('tricep extension') || n.includes('overhead extension')) animationKey = 'skull_crusher';
  else if (n.includes('floor press')) animationKey = 'floor_press';
  else if (n.includes('band') && n.includes('chest press')) animationKey = 'band_chest_press';
  else if (n.includes('machine') && n.includes('chest press')) animationKey = 'chest_press_machine';
  else if (n.includes('incline') && n.includes('barbell') && n.includes('press')) animationKey = 'incline_barbell_press';
  else if (n.includes('incline') && !n.includes('push')) animationKey = 'incline_db_press';
  else if (n.includes('dumbbell') && n.includes('bench press')) animationKey = 'flat_db_press';
  else if (n.includes('bench') || n.includes('chest press')) animationKey = 'bench_press';
  else if (n.includes('hindu')) animationKey = 'hindu_pushup';
  else if (n.includes('pike')) animationKey = 'pike_pushup';
  else if (n.includes('incline') && n.includes('push')) animationKey = 'incline_pushup';
  else if (n.includes('decline') && n.includes('push')) animationKey = 'decline_pushup';
  else if (n.includes('diamond') || n.includes('close-grip push')) animationKey = 'close_pushup';
  else if (n.includes('burpee')) animationKey = 'burpee';
  else if (n.includes('push-up') || n.includes('pushup')) animationKey = 'pushup';
  else if (n.includes('face pull')) animationKey = 'cable_face_pull';
  else if (n.includes('rear delt') || n.includes('reverse fly') || n.includes('band pull')) animationKey = 'rear_delt_fly';
  else if (n.includes('doorway') && n.includes('stretch')) animationKey = 'doorway_stretch';
  else if (n.includes('dumbbell') && n.includes('fly')) animationKey = 'db_chest_fly';
  else if (n.includes('fly') || n.includes('crossover')) animationKey = 'cable_fly';
  else if (n.includes('front raise')) animationKey = 'front_raise';
  else if (n.includes('upright row')) animationKey = 'upright_row';
  else if (n.includes('farmer')) animationKey = 'farmers_walk';
  else if (n.includes('lateral')) animationKey = 'lateral_raise';
  else if (n.includes('arnold')) animationKey = 'arnold_press';
  else if (n.includes('wall') && n.includes('slide')) animationKey = 'wall_slide';
  else if (n.includes('thruster')) animationKey = 'thruster';
  else if (n.includes('clean') && n.includes('press')) animationKey = 'kb_clean_press';
  else if (n.includes('barbell') && n.includes('overhead')) animationKey = 'barbell_overhead_press';
  else if (n.includes('overhead') || n.includes('shoulder press')) animationKey = 'overhead_press';
  else if (n.includes('straight-arm') && n.includes('pulldown')) animationKey = 'straight_arm_pulldown';
  else if (n.includes('pulldown')) animationKey = 'lat_pulldown';
  else if (n.includes('dead hang')) animationKey = 'dead_hang';
  else if (n.includes('pull-up') || n.includes('pullup') || n.includes('chin-up')) animationKey = 'pullup';
  else if (n.includes('single-arm') && n.includes('row')) animationKey = 'single_arm_db_row';
  else if (n.includes('band') && n.includes('row')) animationKey = 'resistance_band_row';
  else if (n.includes('cable row') || n.includes('seated row')) animationKey = 'seated_cable_row';
  else if (n.includes('row')) animationKey = 'barbell_row';
  else if (n.includes('hamstring stretch')) animationKey = 'standing_hamstring_stretch';
  else if (n.includes('romanian') || n.includes('rdl') || n.includes('good morning')) animationKey = 'romanian_deadlift';
  else if (n.includes('shrug')) animationKey = 'shrug';
  else if (n.includes('sumo') && n.includes('deadlift')) animationKey = 'sumo_deadlift';
  else if (n.includes('deadlift')) animationKey = 'deadlift';
  else if (n.includes('leg press') && n.includes('calf')) animationKey = 'leg_press_calf_raise';
  else if (n.includes('leg press')) animationKey = 'leg_press';
  else if (n.includes('front squat')) animationKey = 'front_squat';
  else if (n.includes('jump squat')) animationKey = 'jump_squat';
  else if (n.includes('bulgarian')) animationKey = 'bulgarian_split_squat';
  else if (n.includes('step-up')) animationKey = 'step_up';
  else if (n.includes('goblet') && n.includes('lunge')) animationKey = 'goblet_lunge';
  else if (n.includes('goblet') || n.includes('split squat')) animationKey = 'goblet_squat';
  else if (n.includes('squat')) animationKey = 'back_squat';
  else if (n.includes('high knee')) animationKey = 'high_knees';
  else if (n.includes('jumping jack')) animationKey = 'jumping_jacks';
  else if (n.includes('greatest stretch')) animationKey = 'worlds_greatest_stretch';
  else if (n.includes('lunge')) animationKey = 'lunges';
  else if (n.includes('single-leg') && n.includes('bridge')) animationKey = 'single_leg_bridge';
  else if (n.includes('bridge')) animationKey = 'glute_bridge';
  else if (n.includes('thrust')) animationKey = 'hip_thrust';
  else if (n.includes('calf')) animationKey = 'calf_raise';
  else if (n.includes('dead bug')) animationKey = 'dead_bug';
  else if (n.includes('hollow')) animationKey = 'hollow_hold';
  else if (n.includes('lying') && n.includes('leg raise')) animationKey = 'lying_leg_raise';
  else if (n.includes('hanging') || n.includes('leg raise') || n.includes('knee raise') || n.includes('reverse crunch')) animationKey = 'hanging_leg_raise';
  else if (n.includes('woodchop')) animationKey = 'cable_woodchopper';
  else if (n.includes('thoracic') || n.includes('open-book')) animationKey = 'thoracic_rotation';
  else if (n.includes('twist')) animationKey = 'russian_twist';
  else if (n.includes('side plank')) animationKey = 'side_plank';
  else if (n.includes('mountain climber')) animationKey = 'mountain_climber';
  else if (n.includes('shoulder tap')) animationKey = 'shoulder_tap';
  else if (n.includes('bird-dog') || n.includes('bird dog')) animationKey = 'bird_dog';
  else if (n.includes('cat-cow')) animationKey = 'cat_cow';
  else if (n.includes('plank')) animationKey = 'plank';
  else if (n.includes('cable crunch')) animationKey = 'cable_crunch';
  else if (n.includes('bicycle')) animationKey = 'bicycle_crunch';
  else if (n.includes('crunch') || n.includes('sit-up')) animationKey = 'crunch';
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
