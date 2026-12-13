import { ExerciseAnimationKey } from '../../types/gym';
import { AthleticRig } from './buildAthleticHumanRig';

export type MovementPhase =
  | 'Starting Position'
  | 'Upward / Concentric'
  | 'Peak Contraction'
  | 'Controlled Descent';

export function getPhaseFromCycle(t: number): MovementPhase {
  const norm = ((t % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (norm < Math.PI * 0.35) return 'Starting Position';
  if (norm < Math.PI * 0.95) return 'Upward / Concentric';
  if (norm < Math.PI * 1.25) return 'Peak Contraction';
  return 'Controlled Descent';
}

export function applyExercisePose(
  rig: AthleticRig,
  key: ExerciseAnimationKey,
  timeSec: number,
  showMistake = false,
  bodyweightOnly = false
): MovementPhase {
  rig.resetPose();
  const speed = 2.1;
  const phase = timeSec * speed;
  // Smooth 0..1 contraction wave
  const rep = 0.5 - 0.5 * Math.cos(phase);

  switch (key) {
    case 'bicep_curl': {
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      const swing = showMistake ? Math.sin(phase) * 0.25 : 0;
      const elbowDrift = showMistake ? rep * 0.42 : 0.04;
      rig.spine.rotation.x = swing;
      rig.leftShoulder.rotation.set(-elbowDrift, 0, -0.14);
      rig.rightShoulder.rotation.set(-elbowDrift, 0, 0.14);
      const curlAngle = -0.18 - rep * 2.08;
      rig.leftElbow.rotation.set(curlAngle, 0, 0);
      rig.rightElbow.rotation.set(curlAngle, 0, 0);
      break;
    }

    case 'hammer_curl': {
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      const swing = showMistake ? Math.sin(phase) * 0.25 : 0;
      const elbowDrift = showMistake ? rep * 0.42 : 0.04;
      rig.spine.rotation.x = swing;
      rig.leftShoulder.rotation.set(-elbowDrift, 0, -0.14);
      rig.rightShoulder.rotation.set(-elbowDrift, 0, 0.14);
      const curlAngle = -0.18 - rep * 2.02;
      rig.leftElbow.rotation.set(curlAngle, 0, 0);
      rig.rightElbow.rotation.set(curlAngle, 0, 0);
      break;
    }

    case 'hand_gripper': {
      rig.props.handGripper.visible = !bodyweightOnly;
      rig.leftShoulder.rotation.set(-0.08, 0, -0.14);
      rig.leftElbow.rotation.set(-0.35, 0, 0);
      rig.rightShoulder.rotation.set(-0.32, -0.18, 0.14);
      rig.rightElbow.rotation.set(-1.32, 0, 0);
      const squeeze = 0.08 + rep * 0.42;
      rig.rightHand.rotation.set(showMistake ? Math.sin(phase) * 0.45 : squeeze * 0.25, 0, 0);
      rig.props.handGripper.scale.set(1 - rep * 0.22, 1, 1);
      break;
    }

    case 'bench_press': {
      rig.props.bench.visible = true;
      rig.props.barbell.visible = true;
      // Supine on flat bench (pad top at y = 0.48) with feet planted flat
      rig.pelvis.position.set(0, 0.55, 0.14);
      rig.pelvis.rotation.set(-Math.PI / 2, 0, 0);
      rig.leftHip.rotation.set(1.42, 0, -0.08);
      rig.leftKnee.rotation.set(1.52, 0, 0);
      rig.leftFoot.rotation.set(0.2, 0, 0);
      rig.rightHip.rotation.set(1.42, 0, 0.08);
      rig.rightKnee.rotation.set(1.52, 0, 0);
      rig.rightFoot.rotation.set(0.2, 0, 0);

      const pressHeight = 0.72 + rep * 0.34;
      const elbowFlare = showMistake ? 1.48 : 0.78;
      rig.leftShoulder.rotation.set(-1.38 + rep * 0.08, 0, -elbowFlare * (1 - rep * 0.32));
      rig.rightShoulder.rotation.set(-1.38 + rep * 0.08, 0, elbowFlare * (1 - rep * 0.32));
      rig.leftElbow.rotation.set(-1.42 + rep * 1.24, 0, 0);
      rig.rightElbow.rotation.set(-1.42 + rep * 1.24, 0, 0);
      rig.props.barbell.position.set(0, pressHeight, -0.32);
      break;
    }

    case 'incline_db_press': {
      rig.props.inclineBench.visible = true;
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      // Seated on incline seat pad with back supported along the 40-deg backrest
      rig.pelvis.position.set(0, 0.55, 0.14);
      rig.pelvis.rotation.set(-0.98, 0, 0);
      rig.leftHip.rotation.set(0.95, 0, -0.08);
      rig.leftKnee.rotation.set(1.46, 0, 0);
      rig.leftFoot.rotation.set(0.14, 0, 0);
      rig.rightHip.rotation.set(0.95, 0, 0.08);
      rig.rightKnee.rotation.set(1.46, 0, 0);
      rig.rightFoot.rotation.set(0.14, 0, 0);

      rig.leftShoulder.rotation.set(-1.68 + rep * 0.14, 0, -0.78 * (1 - rep * 0.42));
      rig.rightShoulder.rotation.set(-1.68 + rep * 0.14, 0, 0.78 * (1 - rep * 0.42));
      rig.leftElbow.rotation.set(-1.44 + rep * 1.26, 0, 0);
      rig.rightElbow.rotation.set(-1.44 + rep * 1.26, 0, 0);
      break;
    }

    case 'floor_press': {
      rig.props.mat.visible = true;
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      const pelvisAngle = -1.55;
      const pelvisY = 0.13;
      const pelvisZ = 0.04;
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);

      const hipY = pelvisY - 0.04 * Math.cos(pelvisAngle);
      const hipZ = pelvisZ - 0.04 * Math.sin(pelvisAngle);
      const ankleY = 0.08;
      const ankleZ = 0.56;
      const dy = ankleY - hipY;
      const dz = ankleZ - hipZ;
      const dist = Math.min(0.84, Math.hypot(dy, dz));
      const dir = Math.atan2(-dz, -dy);
      const bend = Math.acos(Math.max(-1, Math.min(1, dist / 0.88)));
      const thighWorld = dir - bend;
      const shinWorld = dir + bend;
      rig.leftHip.rotation.set(thighWorld - pelvisAngle, 0, 0);
      rig.rightHip.rotation.set(thighWorld - pelvisAngle, 0, 0);
      rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.leftFoot.rotation.set(-shinWorld, 0, 0);
      rig.rightFoot.rotation.set(-shinWorld, 0, 0);

      rig.leftShoulder.rotation.set(-1.55 + rep * 0.08, 0, -0.78 * (1 - rep * 0.42));
      rig.rightShoulder.rotation.set(-1.55 + rep * 0.08, 0, 0.78 * (1 - rep * 0.42));
      rig.leftElbow.rotation.set(-1.45 + rep * 1.28, 0, 0);
      rig.rightElbow.rotation.set(-1.45 + rep * 1.28, 0, 0);
      break;
    }

    case 'pushup': {
      rig.props.mat.visible = true;
      // Anchor toes cleanly on the mat (y ~ 0.05) and keep palms planted without floor clipping
      const bodyPitch = 1.25 + rep * 0.21 + (showMistake ? 0.16 : 0);
      const pelvisY = 0.05 + 0.94 * Math.cos(bodyPitch);
      rig.pelvis.position.set(0, pelvisY, -0.06);
      rig.pelvis.rotation.set(bodyPitch, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.22 : 0;
      rig.leftFoot.rotation.set(0.32, 0, 0);
      rig.rightFoot.rotation.set(0.32, 0, 0);
      rig.leftShoulder.rotation.set(-1.26 + rep * 0.42, 0, -0.44);
      rig.rightShoulder.rotation.set(-1.26 + rep * 0.42, 0, 0.44);
      rig.leftElbow.rotation.set(-0.14 - rep * 1.38, 0, 0);
      rig.rightElbow.rotation.set(-0.14 - rep * 1.38, 0, 0);
      break;
    }

    case 'close_pushup': {
      rig.props.mat.visible = true;
      const bodyPitch = 1.25 + rep * 0.20 + (showMistake ? 0.16 : 0);
      const pelvisY = 0.05 + 0.94 * Math.cos(bodyPitch);
      rig.pelvis.position.set(0, pelvisY, -0.06);
      rig.pelvis.rotation.set(bodyPitch, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.22 : 0;
      rig.leftFoot.rotation.set(0.32, 0, 0);
      rig.rightFoot.rotation.set(0.32, 0, 0);
      const flare = showMistake ? 0.65 : 0.16;
      rig.leftShoulder.rotation.set(-1.24 + rep * 0.4, 0.36, -flare);
      rig.rightShoulder.rotation.set(-1.24 + rep * 0.4, -0.36, flare);
      rig.leftElbow.rotation.set(-0.16 - rep * 1.4, 0, 0);
      rig.rightElbow.rotation.set(-0.16 - rep * 1.4, 0, 0);
      break;
    }

    case 'pike_pushup': {
      rig.props.mat.visible = true;
      const dip = rep * 0.16;
      rig.pelvis.position.set(0, 0.84 - dip * 0.45, -0.05);
      rig.pelvis.rotation.set(2.15, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.22 : 0.06;
      rig.leftHip.rotation.set(-1.35, 0, 0);
      rig.rightHip.rotation.set(-1.35, 0, 0);
      rig.leftKnee.rotation.set(0.14, 0, 0);
      rig.rightKnee.rotation.set(0.14, 0, 0);
      rig.leftShoulder.rotation.set(-2.35 + rep * 0.28, 0, -0.35);
      rig.rightShoulder.rotation.set(-2.35 + rep * 0.28, 0, 0.35);
      rig.leftElbow.rotation.set(-0.15 - rep * 1.38, 0, 0);
      rig.rightElbow.rotation.set(-0.15 - rep * 1.38, 0, 0);
      break;
    }

    case 'cable_fly': {
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      const lean = showMistake ? 0.35 : 0.12;
      rig.spine.rotation.x = lean;
      const sweep = 1.2 - rep * 1.05;
      rig.leftShoulder.rotation.set(-1.25, -sweep, -0.25);
      rig.rightShoulder.rotation.set(-1.25, sweep, 0.25);
      rig.leftElbow.rotation.set(-0.35, 0, 0);
      rig.rightElbow.rotation.set(-0.35, 0, 0);
      break;
    }

    case 'overhead_press': {
      if (bodyweightOnly) {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
        rig.props.dumbbellL.rotation.y = Math.PI / 2;
        rig.props.dumbbellR.rotation.y = Math.PI / 2;
      } else {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
        rig.props.dumbbellL.rotation.y = Math.PI / 2;
        rig.props.dumbbellR.rotation.y = Math.PI / 2;
      }
      rig.spine.rotation.x = showMistake ? -0.28 : 0;
      rig.leftShoulder.rotation.set(-1.55 - rep * 1.35, 0, -0.45 + rep * 0.25);
      rig.rightShoulder.rotation.set(-1.55 - rep * 1.35, 0, 0.45 - rep * 0.25);
      rig.leftElbow.rotation.set(-1.55 + rep * 1.38, 0, 0);
      rig.rightElbow.rotation.set(-1.55 + rep * 1.38, 0, 0);
      break;
    }

    case 'lateral_raise': {
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.spine.rotation.x = showMistake ? Math.sin(phase) * 0.22 : 0.08;
      const height = showMistake ? 2.1 : 1.48;
      rig.leftShoulder.rotation.set(-0.1, 0, -0.12 - rep * height);
      rig.rightShoulder.rotation.set(-0.1, 0, 0.12 + rep * height);
      rig.leftElbow.rotation.set(-0.22, 0, 0);
      rig.rightElbow.rotation.set(-0.22, 0, 0);
      break;
    }

    case 'rear_delt_fly': {
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      const hinge = 0.65;
      const kneeAngle = 0.22;
      const hipOffY = -0.04 * Math.cos(hinge);
      const hipOffZ = -0.04 * Math.sin(hinge);
      const thighWorld = -0.10;
      const shinWorld = thighWorld + kneeAngle;
      rig.pelvis.rotation.x = hinge;
      rig.leftHip.rotation.x = thighWorld - hinge;
      rig.rightHip.rotation.x = thighWorld - hinge;
      rig.leftKnee.rotation.x = kneeAngle;
      rig.rightKnee.rotation.x = kneeAngle;
      rig.leftFoot.rotation.x = -shinWorld;
      rig.rightFoot.rotation.x = -shinWorld;
      const footRelY = hipOffY - 0.44 * Math.cos(thighWorld) - 0.44 * Math.cos(shinWorld);
      const footRelZ = hipOffZ - 0.44 * Math.sin(thighWorld) - 0.44 * Math.sin(shinWorld);
      rig.pelvis.position.set(0, 0.06 - footRelY, -footRelZ);
      rig.spine.rotation.x = 0.22;
      rig.leftShoulder.rotation.set(-1.1, 0, -0.2 - rep * 1.25);
      rig.rightShoulder.rotation.set(-1.1, 0, 0.2 + rep * 1.25);
      rig.leftElbow.rotation.set(-0.25, 0, 0);
      rig.rightElbow.rotation.set(-0.25, 0, 0);
      break;
    }

    case 'tricep_pushdown': {
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      rig.spine.rotation.x = showMistake ? 0.35 : 0.12;
      rig.leftShoulder.rotation.set(-0.08, 0, -0.1);
      rig.rightShoulder.rotation.set(-0.08, 0, 0.1);
      const ext = -1.65 + rep * 1.5;
      rig.leftElbow.rotation.set(ext, 0, 0);
      rig.rightElbow.rotation.set(ext, 0, 0);
      break;
    }

    case 'skull_crusher': {
      rig.props.bench.visible = true;
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.pelvis.position.set(0, 0.55, 0.15);
      rig.pelvis.rotation.set(-Math.PI / 2, 0, 0);
      rig.leftHip.rotation.set(1.38, 0, 0);
      rig.leftKnee.rotation.set(1.48, 0, 0);
      rig.rightHip.rotation.set(1.38, 0, 0);
      rig.rightKnee.rotation.set(1.48, 0, 0);

      rig.leftShoulder.rotation.set(-1.75, 0, -0.1);
      rig.rightShoulder.rotation.set(-1.75, 0, 0.1);
      rig.leftElbow.rotation.set(-1.65 + rep * 1.55, 0, 0);
      rig.rightElbow.rotation.set(-1.65 + rep * 1.55, 0, 0);
      break;
    }

    case 'lat_pulldown': {
      rig.props.barbell.visible = true;
      rig.pelvis.position.set(0, 0.56, 0);
      rig.leftHip.rotation.set(-1.45, 0, 0);
      rig.leftKnee.rotation.set(1.45, 0, 0);
      rig.rightHip.rotation.set(-1.45, 0, 0);
      rig.rightKnee.rotation.set(1.45, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.42 : -0.12;

      rig.leftShoulder.rotation.set(-2.9 + rep * 1.55, 0, -0.42 - rep * 0.24);
      rig.rightShoulder.rotation.set(-2.9 + rep * 1.55, 0, 0.42 + rep * 0.24);
      rig.leftElbow.rotation.set(-0.15 - rep * 1.45, 0, 0);
      rig.rightElbow.rotation.set(-0.15 - rep * 1.45, 0, 0);
      rig.props.barbell.position.set(0, 1.66 - rep * 0.54, 0.12);
      break;
    }

    case 'pullup': {
      rig.props.pullupBar.visible = true;
      const lift = rep * 0.44;
      rig.pelvis.position.set(0, 1.28 + lift, 0);
      rig.leftKnee.rotation.x = 0.55;
      rig.rightKnee.rotation.x = 0.55;
      rig.leftShoulder.rotation.set(-2.98 + rep * 1.48, 0, -0.32 - rep * 0.22);
      rig.rightShoulder.rotation.set(-2.98 + rep * 1.48, 0, 0.32 + rep * 0.22);
      rig.leftElbow.rotation.set(-0.08 - rep * 1.62, 0, 0);
      rig.rightElbow.rotation.set(-0.08 - rep * 1.62, 0, 0);
      break;
    }

    case 'barbell_row': {
      rig.props.barbell.visible = true;
      const hipBend = showMistake ? 0.4 : 0.82;
      const kneeAngle = 0.32;
      const hipOffY = -0.04 * Math.cos(hipBend);
      const hipOffZ = -0.04 * Math.sin(hipBend);
      const thighWorld = -0.14;
      const shinWorld = thighWorld + kneeAngle;
      rig.pelvis.rotation.x = hipBend;
      rig.spine.rotation.x = showMistake ? 0.35 : 0.08;
      rig.leftHip.rotation.x = thighWorld - hipBend;
      rig.rightHip.rotation.x = thighWorld - hipBend;
      rig.leftKnee.rotation.x = kneeAngle;
      rig.rightKnee.rotation.x = kneeAngle;
      rig.leftFoot.rotation.x = -shinWorld;
      rig.rightFoot.rotation.x = -shinWorld;
      const footRelY = hipOffY - 0.44 * Math.cos(thighWorld) - 0.44 * Math.cos(shinWorld);
      const footRelZ = hipOffZ - 0.44 * Math.sin(thighWorld) - 0.44 * Math.sin(shinWorld);
      rig.pelvis.position.set(0, 0.06 - footRelY, -footRelZ);
      rig.leftShoulder.rotation.set(-0.8 + rep * 1.05, 0, -0.15);
      rig.rightShoulder.rotation.set(-0.8 + rep * 1.05, 0, 0.15);
      rig.leftElbow.rotation.set(-0.15 - rep * 1.35, 0, 0);
      rig.rightElbow.rotation.set(-0.15 - rep * 1.35, 0, 0);
      rig.props.barbell.position.set(0, 0.62 + rep * 0.28, 0.24 - rep * 0.08);
      break;
    }

    case 'seated_cable_row':
    case 'resistance_band_row': {
      rig.props.mat.visible = true;
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      rig.pelvis.position.set(0, 0.16, 0);
      rig.leftHip.rotation.set(-1.52, 0, 0);
      rig.rightHip.rotation.set(-1.52, 0, 0);
      rig.leftKnee.rotation.set(0.14, 0, 0);
      rig.rightKnee.rotation.set(0.14, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.35 + rep * 0.45 : 0.04;
      rig.leftShoulder.rotation.set(-1.4 + rep * 1.25, 0, -0.1);
      rig.rightShoulder.rotation.set(-1.4 + rep * 1.25, 0, 0.1);
      rig.leftElbow.rotation.set(-0.1 - rep * 1.45, 0, 0);
      rig.rightElbow.rotation.set(-0.1 - rep * 1.45, 0, 0);
      break;
    }

    case 'leg_press': {
      rig.props.inclineBench.visible = true;
      rig.props.legPressSled.visible = true;
      rig.pelvis.position.set(0, 0.54, 0.1);
      rig.pelvis.rotation.set(-0.95, 0, 0);
      const press = rep * 0.88;
      rig.leftHip.rotation.set(-1.32 + press * 0.46, 0, -0.1);
      rig.rightHip.rotation.set(-1.32 + press * 0.46, 0, 0.1);
      rig.leftKnee.rotation.set(1.52 - press * 1.32, 0, 0);
      rig.rightKnee.rotation.set(1.52 - press * 1.32, 0, 0);
      rig.leftFoot.rotation.set(-0.22 + press * 0.1, 0, 0);
      rig.rightFoot.rotation.set(-0.22 + press * 0.1, 0, 0);
      rig.leftShoulder.rotation.set(0.25, 0, -0.22);
      rig.rightShoulder.rotation.set(0.25, 0, 0.22);
      rig.leftElbow.rotation.set(-0.6, 0, 0);
      rig.rightElbow.rotation.set(-0.6, 0, 0);
      rig.props.legPressSled.position.set(0, 0.86 + press * 0.22, 0.62 + press * 0.34);
      break;
    }

    case 'back_squat':
    case 'goblet_squat': {
      const squat = rep * 1.32;
      const hipFlex = squat;
      const kneeBend = squat * 1.55;
      const shinAng = kneeBend - hipFlex;
      const pelvisY = 0.10 + 0.44 * Math.cos(hipFlex) + 0.44 * Math.cos(shinAng);
      const pelvisZ = -(0.44 * Math.sin(hipFlex) - 0.44 * Math.sin(shinAng));

      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.leftHip.rotation.set(-hipFlex, 0, showMistake ? 0.22 : -0.14);
      rig.rightHip.rotation.set(-hipFlex, 0, showMistake ? -0.22 : 0.14);
      rig.leftKnee.rotation.set(kneeBend, 0, 0);
      rig.rightKnee.rotation.set(kneeBend, 0, 0);
      rig.leftFoot.rotation.set(-shinAng, 0, 0);
      rig.rightFoot.rotation.set(-shinAng, 0, 0);
      const spineTilt = 0.24 * rep + (showMistake ? 0.35 * rep : 0);
      rig.spine.rotation.x = spineTilt;

      if (key === 'back_squat') {
        rig.props.barbell.visible = true;
        rig.leftShoulder.rotation.set(-0.82, 0, -0.75);
        rig.rightShoulder.rotation.set(-0.82, 0, 0.75);
        rig.leftElbow.rotation.set(-1.58, 0, 0);
        rig.rightElbow.rotation.set(-1.58, 0, 0);
        rig.props.barbell.position.set(
          0,
          pelvisY + 0.08 + 0.50 * Math.cos(spineTilt),
          pelvisZ + 0.50 * Math.sin(spineTilt) - 0.06
        );
      } else if (bodyweightOnly) {
        rig.leftShoulder.rotation.set(-0.35 - rep * 0.9, 0, -0.1);
        rig.rightShoulder.rotation.set(-0.35 - rep * 0.9, 0, 0.1);
        rig.leftElbow.rotation.set(-0.3, 0, 0);
        rig.rightElbow.rotation.set(-0.3, 0, 0);
      } else {
        rig.props.dumbbellL.visible = true;
        rig.leftShoulder.rotation.set(-0.65, 0, -0.1);
        rig.rightShoulder.rotation.set(-0.65, 0, 0.1);
        rig.leftElbow.rotation.set(-1.7, 0, 0);
        rig.rightElbow.rotation.set(-1.7, 0, 0);
      }
      break;
    }

    case 'deadlift':
    case 'romanian_deadlift': {
      rig.props.barbell.visible = true;
      const hinge = (1 - rep) * 1.12;
      const kneeAngle = (1 - rep) * (key === 'deadlift' ? 0.62 : 0.24);
      const hipOffY = -0.04 * Math.cos(hinge);
      const hipOffZ = -0.04 * Math.sin(hinge);
      const thighWorld = -kneeAngle * 0.48;
      const shinWorld = thighWorld + kneeAngle;
      rig.pelvis.rotation.x = hinge;
      rig.spine.rotation.x = showMistake ? 0.38 * (1 - rep) : 0.04;
      rig.leftHip.rotation.x = thighWorld - hinge;
      rig.rightHip.rotation.x = thighWorld - hinge;
      rig.leftKnee.rotation.x = kneeAngle;
      rig.rightKnee.rotation.x = kneeAngle;
      rig.leftFoot.rotation.x = -shinWorld;
      rig.rightFoot.rotation.x = -shinWorld;
      const footRelY = hipOffY - 0.44 * Math.cos(thighWorld) - 0.44 * Math.cos(shinWorld);
      const footRelZ = hipOffZ - 0.44 * Math.sin(thighWorld) - 0.44 * Math.sin(shinWorld);
      rig.pelvis.position.set(0, 0.06 - footRelY, -footRelZ);
      rig.leftShoulder.rotation.set(-hinge, 0, -0.08);
      rig.rightShoulder.rotation.set(-hinge, 0, 0.08);
      rig.props.barbell.position.set(0, 0.24 + rep * 0.54, 0.20 - rep * 0.05);
      break;
    }

    case 'lunges': {
      const dip = rep * 0.92;
      rig.pelvis.position.set(0, 0.98 - rep * 0.24, 0);
      rig.leftHip.rotation.set(-0.45 - dip * 0.62, 0, 0);
      rig.leftKnee.rotation.set(0.55 + dip * 0.92, 0, 0);
      rig.rightHip.rotation.set(0.35 + dip * 0.44, 0, 0);
      rig.rightKnee.rotation.set(0.45 + dip * 1.02, 0, 0);
      if (!bodyweightOnly) {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
      }
      break;
    }

    case 'hip_thrust': {
      rig.props.bench.visible = true;
      rig.props.barbell.visible = true;
      const lift = rep * 0.30;
      const pelvisY = 0.26 + lift;
      const pelvisZ = 0.28 + rep * 0.04;
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(-1.38 + rep * 0.56, 0, 0);
      rig.leftHip.rotation.set(1.22 - rep * 0.68, 0, 0);
      rig.leftKnee.rotation.set(1.52, 0, 0);
      rig.rightHip.rotation.set(1.22 - rep * 0.68, 0, 0);
      rig.rightKnee.rotation.set(1.52, 0, 0);
      rig.props.barbell.position.set(0, pelvisY + 0.07, pelvisZ + 0.04);
      break;
    }

    case 'glute_bridge': {
      rig.props.mat.visible = true;
      // Shoulders anchored flat on mat while hips rise smoothly and feet remain planted flat
      const shoulderY = 0.14;
      const shoulderZ = -0.50;
      const pelvisAngle = -1.55 - rep * 0.42;
      const pelvisY = shoulderY - 0.545 * Math.cos(pelvisAngle);
      const pelvisZ = shoulderZ - 0.545 * Math.sin(pelvisAngle);
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.22 * rep : 0;

      const hipY = pelvisY - 0.04 * Math.cos(pelvisAngle);
      const hipZ = pelvisZ - 0.04 * Math.sin(pelvisAngle);
      const ankleY = 0.08;
      const ankleZ = 0.54;
      const dy = ankleY - hipY;
      const dz = ankleZ - hipZ;
      const dist = Math.min(0.84, Math.hypot(dy, dz));
      const dir = Math.atan2(-dz, -dy);
      const bend = Math.acos(Math.max(-1, Math.min(1, dist / 0.88)));
      const thighWorld = dir - bend;
      const shinWorld = dir + bend;

      rig.leftHip.rotation.set(thighWorld - pelvisAngle, 0, 0);
      rig.rightHip.rotation.set(thighWorld - pelvisAngle, 0, 0);
      rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.leftFoot.rotation.set(-shinWorld, 0, 0);
      rig.rightFoot.rotation.set(-shinWorld, 0, 0);

      rig.leftShoulder.rotation.set(0.16 + rep * 0.38, 0, -0.18);
      rig.rightShoulder.rotation.set(0.16 + rep * 0.38, 0, 0.18);
      rig.leftElbow.rotation.set(-0.08, 0, 0);
      rig.rightElbow.rotation.set(-0.08, 0, 0);
      break;
    }

    case 'calf_raise': {
      if (!bodyweightOnly) {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
      }
      rig.pelvis.position.set(0, 0.98 + rep * 0.09, 0);
      rig.leftFoot.rotation.set(rep * 0.55, 0, 0);
      rig.rightFoot.rotation.set(rep * 0.55, 0, 0);
      break;
    }

    case 'crunch': {
      rig.props.mat.visible = true;
      const pelvisAngle = -Math.PI / 2;
      const pelvisY = 0.13;
      const pelvisZ = -0.02;
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);

      const hipY = pelvisY - 0.04 * Math.cos(pelvisAngle);
      const hipZ = pelvisZ - 0.04 * Math.sin(pelvisAngle);
      const ankleY = 0.08;
      const ankleZ = 0.52;
      const dy = ankleY - hipY;
      const dz = ankleZ - hipZ;
      const dist = Math.min(0.84, Math.hypot(dy, dz));
      const dir = Math.atan2(-dz, -dy);
      const bend = Math.acos(Math.max(-1, Math.min(1, dist / 0.88)));
      const thighWorld = dir - bend;
      const shinWorld = dir + bend;

      rig.leftHip.rotation.set(thighWorld - pelvisAngle, 0, 0);
      rig.rightHip.rotation.set(thighWorld - pelvisAngle, 0, 0);
      rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.leftFoot.rotation.set(-shinWorld, 0, 0);
      rig.rightFoot.rotation.set(-shinWorld, 0, 0);

      rig.spine.rotation.x = rep * 0.62;
      rig.chest.rotation.x = rep * 0.42;
      rig.leftShoulder.rotation.set(-1.6, 0, -0.5);
      rig.rightShoulder.rotation.set(-1.6, 0, 0.5);
      rig.leftElbow.rotation.set(-1.9, 0, 0);
      rig.rightElbow.rotation.set(-1.9, 0, 0);
      break;
    }

    case 'plank': {
      rig.props.mat.visible = true;
      const sag = showMistake ? 0.18 : 0;
      const bodyTilt = 1.42 + sag;
      const pelvisY = 0.05 + 0.94 * Math.cos(bodyTilt);
      rig.pelvis.position.set(0, pelvisY, -0.1);
      rig.pelvis.rotation.set(bodyTilt, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.22 : 0.015 * Math.sin(phase);
      rig.leftShoulder.rotation.set(-1.42, 0, -0.06);
      rig.rightShoulder.rotation.set(-1.42, 0, 0.06);
      rig.leftElbow.rotation.set(-1.54, 0, 0);
      rig.rightElbow.rotation.set(-1.54, 0, 0);
      rig.leftFoot.rotation.set(0.28, 0, 0);
      rig.rightFoot.rotation.set(0.28, 0, 0);
      return 'Peak Contraction';
    }

    case 'hanging_leg_raise': {
      rig.props.pullupBar.visible = true;
      rig.pelvis.position.set(0, 1.28, 0);
      rig.leftShoulder.rotation.set(-3.0, 0, -0.2);
      rig.rightShoulder.rotation.set(-3.0, 0, 0.2);
      const swing = showMistake ? Math.sin(phase) * 0.25 : 0;
      rig.pelvis.rotation.x = -rep * 0.35 + swing;
      rig.leftHip.rotation.set(-rep * 1.75, 0, 0);
      rig.rightHip.rotation.set(-rep * 1.75, 0, 0);
      rig.leftKnee.rotation.set(0.35, 0, 0);
      rig.rightKnee.rotation.set(0.35, 0, 0);
      break;
    }

    case 'lying_leg_raise': {
      rig.props.mat.visible = true;
      rig.pelvis.position.set(0, 0.12, -0.06);
      rig.pelvis.rotation.set(-Math.PI / 2, 0, 0);
      rig.leftShoulder.rotation.set(0.06, 0, -0.18);
      rig.rightShoulder.rotation.set(0.06, 0, 0.18);
      rig.leftElbow.rotation.set(-0.08, 0, 0);
      rig.rightElbow.rotation.set(-0.08, 0, 0);
      const legRaiseAngle = -0.14 - rep * 1.32;
      rig.leftHip.rotation.set(legRaiseAngle, 0, 0);
      rig.rightHip.rotation.set(legRaiseAngle, 0, 0);
      rig.leftKnee.rotation.set(showMistake ? 0.55 : 0.08, 0, 0);
      rig.rightKnee.rotation.set(showMistake ? 0.55 : 0.08, 0, 0);
      break;
    }

    case 'russian_twist': {
      rig.props.mat.visible = true;
      if (!bodyweightOnly) {
        rig.props.kettlebell.visible = true;
      }
      const twist = Math.sin(phase) * 0.72;
      rig.pelvis.position.set(0, 0.16, 0);
      rig.pelvis.rotation.set(-0.55, 0, 0);
      rig.leftHip.rotation.set(-1.1, 0, 0);
      rig.leftKnee.rotation.set(1.45, 0, 0);
      rig.rightHip.rotation.set(-1.1, 0, 0);
      rig.rightKnee.rotation.set(1.45, 0, 0);
      rig.spine.rotation.y = twist;
      rig.leftShoulder.rotation.set(-0.95, 0, -0.15);
      rig.rightShoulder.rotation.set(-0.95, 0, 0.15);
      rig.leftElbow.rotation.set(-0.9, 0, 0);
      rig.rightElbow.rotation.set(-0.9, 0, 0);
      rig.props.kettlebell.position.set(Math.sin(twist) * 0.28, 0.42, 0.25);
      break;
    }

    case 'kettlebell_swing': {
      rig.props.kettlebell.visible = true;
      const hinge = (1 - rep) * 0.92;
      const kneeAngle = (1 - rep) * 0.35;
      const hipOffY = -0.04 * Math.cos(hinge);
      const hipOffZ = -0.04 * Math.sin(hinge);
      const thighWorld = -kneeAngle * 0.48;
      const shinWorld = thighWorld + kneeAngle;
      rig.pelvis.rotation.x = hinge;
      rig.leftHip.rotation.x = thighWorld - hinge;
      rig.rightHip.rotation.x = thighWorld - hinge;
      rig.leftKnee.rotation.x = kneeAngle;
      rig.rightKnee.rotation.x = kneeAngle;
      rig.leftFoot.rotation.x = -shinWorld;
      rig.rightFoot.rotation.x = -shinWorld;
      const footRelY = hipOffY - 0.44 * Math.cos(thighWorld) - 0.44 * Math.cos(shinWorld);
      const footRelZ = hipOffZ - 0.44 * Math.sin(thighWorld) - 0.44 * Math.sin(shinWorld);
      rig.pelvis.position.set(0, 0.06 - footRelY, -footRelZ);
      rig.leftShoulder.rotation.set(-0.2 - rep * 1.35, 0, -0.06);
      rig.rightShoulder.rotation.set(-0.2 - rep * 1.35, 0, 0.06);
      rig.props.kettlebell.position.set(0, 0.42 + rep * 0.72, 0.05 + rep * 0.55);
      break;
    }

    case 'wrist_curl': {
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      rig.leftShoulder.rotation.set(-0.18, 0, -0.14);
      rig.rightShoulder.rotation.set(-0.18, 0, 0.14);
      rig.leftElbow.rotation.set(-1.42, 0, 0);
      rig.rightElbow.rotation.set(-1.42, 0, 0);
      const wristAngle = 0.35 - rep * 0.85;
      rig.leftHand.rotation.set(wristAngle, 0, 0);
      rig.rightHand.rotation.set(wristAngle, 0, 0);
      break;
    }

    case 'shrug': {
      if (bodyweightOnly) {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
      } else {
        rig.props.barbell.visible = true;
        rig.props.barbell.position.set(0, 0.76 + rep * 0.06, 0.14);
      }
      const lift = rep * 0.055;
      rig.leftShoulder.position.set(-0.235, 0.22 + lift, 0);
      rig.rightShoulder.position.set(0.235, 0.22 + lift, 0);
      rig.leftShoulder.rotation.set(-0.08, 0, -0.08);
      rig.rightShoulder.rotation.set(-0.08, 0, 0.08);
      rig.leftElbow.rotation.set(-0.08, 0, 0);
      rig.rightElbow.rotation.set(-0.08, 0, 0);
      if (showMistake) {
        rig.head.rotation.x = rep * 0.28;
        rig.spine.rotation.x = Math.sin(phase) * 0.14;
      }
      break;
    }

    case 'isometric_bicep_curl': {
      // Right arm performs self-resisted curl while left hand presses gently down on right wrist
      const curlWave = 0.35 + rep * 0.85;
      rig.spine.rotation.x = showMistake ? Math.sin(phase) * 0.18 : 0.02;
      rig.rightShoulder.rotation.set(showMistake ? -0.35 * rep : -0.1, -0.08, 0.12);
      rig.rightElbow.rotation.set(-0.75 - curlWave * 1.15, 0, 0);
      rig.leftShoulder.rotation.set(-0.46 - curlWave * 0.22, -0.58, -0.12);
      rig.leftElbow.rotation.set(-1.38 - curlWave * 0.25, 0, 0);
      break;
    }

    case 'prone_y_row': {
      rig.props.mat.visible = true;
      rig.pelvis.position.set(0, 0.13, -0.05);
      rig.pelvis.rotation.set(Math.PI / 2, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.34 * rep : -0.16 * rep;
      rig.chest.rotation.x = -0.14 * rep;
      const pull = rep;
      rig.leftShoulder.rotation.set(-2.35 + pull * 0.72, 0.15, -0.55 - pull * 0.35);
      rig.rightShoulder.rotation.set(-2.35 + pull * 0.72, -0.15, 0.55 + pull * 0.35);
      rig.leftElbow.rotation.set(-0.2 - pull * 0.95, 0, 0);
      rig.rightElbow.rotation.set(-0.2 - pull * 0.95, 0, 0);
      break;
    }

    default: {
      // Subtle athletic idle breathing
      rig.chest.position.y = 0.24 + Math.sin(timeSec * 2) * 0.004;
      rig.leftShoulder.rotation.z = -0.12 - Math.sin(timeSec * 2) * 0.02;
      rig.rightShoulder.rotation.z = 0.12 + Math.sin(timeSec * 2) * 0.02;
      return 'Starting Position';
    }
  }

  return getPhaseFromCycle(phase);
}
