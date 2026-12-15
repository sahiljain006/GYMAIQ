import * as THREE from 'three';
import { ExerciseAnimationKey } from '../../types/gym';
import { AthleticRig } from './buildAthleticHumanRig';

export type MovementPhase =
  | 'Starting Position'
  | 'Upward / Concentric'
  | 'Peak Contraction'
  | 'Controlled Descent';

// Zero-GC scratch math objects reused every frame
const _vS = new THREE.Vector3();
const _vT = new THREE.Vector3();
const _vP = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vPolePerp = new THREE.Vector3();
const _vUDir = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vFDir = new THREE.Vector3();
const _vYAxis = new THREE.Vector3();
const _vZAxis = new THREE.Vector3();
const _vXAxis = new THREE.Vector3();
const _vTmp = new THREE.Vector3();
const _vCableA = new THREE.Vector3();
const _vCableB = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);

const _qChest = new THREE.Quaternion();
const _qChestInv = new THREE.Quaternion();
const _qShoulderWorld = new THREE.Quaternion();
const _qCable = new THREE.Quaternion();
const _mRot = new THREE.Matrix4();

const L_UPPER = 0.28;
const L_FORE_PALM = 0.295; // 0.255 forearm + 0.040 palm grip center

/**
 * Analytic zero-GC 2-bone arm IK solver in rig.root local space.
 * Ensures the closed palm grip center `(0, -0.04, 0)` on `hand` lands on `targetRigLocal`.
 */
function solveArmIK(
  rig: AthleticRig,
  side: -1 | 1,
  targetRigLocal: THREE.Vector3,
  poleRigLocal: THREE.Vector3
) {
  rig.root.updateMatrixWorld(true);

  const shoulder = side === -1 ? rig.leftShoulder : rig.rightShoulder;
  const elbow = side === -1 ? rig.leftElbow : rig.rightElbow;

  shoulder.getWorldPosition(_vS);
  _vT.copy(targetRigLocal);
  rig.root.localToWorld(_vT);

  _vP.copy(poleRigLocal);
  _vP.applyMatrix4(rig.root.matrixWorld).sub(_vTmp.setFromMatrixPosition(rig.root.matrixWorld));
  if (_vP.lengthSq() < 1e-6) {
    _vP.set(side * 0.4, -0.4, -0.8);
  }
  _vP.normalize();

  _vD.subVectors(_vT, _vS);
  const rawDist = _vD.length();
  if (rawDist < 1e-5) {
    _vDir.set(0, -1, 0);
  } else {
    _vDir.copy(_vD).divideScalar(rawDist);
  }

  const maxReach = L_UPPER + L_FORE_PALM - 0.004;
  const minReach = Math.abs(L_UPPER - L_FORE_PALM) + 0.04;
  const d = Math.max(minReach, Math.min(maxReach, rawDist));

  _vPolePerp.copy(_vP).addScaledVector(_vDir, -_vP.dot(_vDir));
  if (_vPolePerp.lengthSq() < 1e-6) {
    _vPolePerp.set(side * 0.5, -0.3, -0.8);
    _vPolePerp.addScaledVector(_vDir, -_vPolePerp.dot(_vDir));
  }
  _vPolePerp.normalize();

  const cosAlpha = Math.max(
    -1,
    Math.min(1, (L_UPPER * L_UPPER + d * d - L_FORE_PALM * L_FORE_PALM) / (2 * L_UPPER * d))
  );
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  _vUDir.copy(_vDir).multiplyScalar(cosAlpha).addScaledVector(_vPolePerp, sinAlpha).normalize();

  _vE.copy(_vS).addScaledVector(_vUDir, L_UPPER);
  _vTmp.copy(_vS).addScaledVector(_vDir, d);
  _vFDir.subVectors(_vTmp, _vE);
  if (_vFDir.lengthSq() < 1e-7) {
    _vFDir.copy(_vUDir);
  } else {
    _vFDir.normalize();
  }

  _vYAxis.copy(_vUDir).negate();
  _vZAxis.copy(_vFDir).addScaledVector(_vUDir, -_vFDir.dot(_vUDir));
  if (_vZAxis.lengthSq() < 1e-6) {
    _vZAxis.copy(_vPolePerp).negate();
  } else {
    _vZAxis.normalize();
  }
  _vXAxis.crossVectors(_vYAxis, _vZAxis).normalize();
  _vZAxis.crossVectors(_vXAxis, _vYAxis).normalize();

  _mRot.makeBasis(_vXAxis, _vYAxis, _vZAxis);
  _qShoulderWorld.setFromRotationMatrix(_mRot);

  rig.chest.getWorldQuaternion(_qChest);
  _qChestInv.copy(_qChest).invert();
  shoulder.quaternion.copy(_qChestInv).multiply(_qShoulderWorld);

  const bendAngle = Math.acos(Math.max(-1, Math.min(1, _vUDir.dot(_vFDir))));
  elbow.rotation.set(-bendAngle, 0, 0);
}

/**
 * Stretches and orients a unit-height cable mesh between two points in rig.root space.
 */
function updateCableSegment(
  cableMesh: THREE.Mesh,
  startX: number,
  startY: number,
  startZ: number,
  endWorld: THREE.Vector3,
  rig: AthleticRig
) {
  _vCableA.set(startX, startY, startZ);
  _vCableB.copy(endWorld);
  rig.root.worldToLocal(_vCableB);
  _vD.subVectors(_vCableB, _vCableA);
  const len = Math.max(0.02, _vD.length());
  cableMesh.position.copy(_vCableA).addScaledVector(_vD, 0.5);
  _vDir.copy(_vD).divideScalar(len);
  _qCable.setFromUnitVectors(_vUp, _vDir);
  cableMesh.quaternion.copy(_qCable);
  cableMesh.scale.set(1, len, 1);
  cableMesh.visible = true;
}

/**
 * Helper for supine floor pose with bent knees and grounded heels.
 */
function poseSupineBentLegs(rig: AthleticRig, pelvisY = 0.175, pelvisZ = 0.0, ankleZ = 0.54) {
  const pelvisAngle = -Math.PI / 2;
  rig.pelvis.position.set(0, pelvisY, pelvisZ);
  rig.pelvis.rotation.set(pelvisAngle, 0, 0);

  const hipY = pelvisY - 0.04 * Math.cos(pelvisAngle);
  const hipZ = pelvisZ - 0.04 * Math.sin(pelvisAngle);
  const ankleY = 0.095;
  const dy = ankleY - hipY;
  const dz = ankleZ - hipZ;
  const dist = Math.min(0.84, Math.hypot(dy, dz));
  const dir = Math.atan2(-dz, -dy);
  const bend = Math.acos(Math.max(-1, Math.min(1, dist / 0.88)));
  const thighWorld = dir - bend;
  const shinWorld = dir + bend;
  rig.leftHip.rotation.set(thighWorld - pelvisAngle, 0, -0.06);
  rig.rightHip.rotation.set(thighWorld - pelvisAngle, 0, 0.06);
  rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
  rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
  rig.leftFoot.rotation.set(-shinWorld, 0, 0);
  rig.rightFoot.rotation.set(-shinWorld, 0, 0);
}

/**
 * Helper for upright seated bench pose with feet planted flat on floor.
 */
function poseSeatedUpright(rig: AthleticRig, pelvisY = 0.565, pelvisZ = 0.04, spineRecline = 0) {
  rig.pelvis.position.set(0, pelvisY, pelvisZ);
  rig.pelvis.rotation.set(spineRecline, 0, 0);
  const thighWorld = -1.42;
  const shinWorld = 0.0;
  rig.leftHip.rotation.set(thighWorld - spineRecline, 0, -0.1);
  rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
  rig.leftFoot.rotation.set(-shinWorld, 0, 0);
  rig.rightHip.rotation.set(thighWorld - spineRecline, 0, 0.1);
  rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
  rig.rightFoot.rotation.set(-shinWorld, 0, 0);
}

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
  const rep = 0.5 - 0.5 * Math.cos(phase);

  switch (key) {
    // ==================== BICEPS & FOREARMS ====================
    case 'bicep_curl': {
      rig.props.dumbbellL.visible = !bodyweightOnly;
      rig.props.dumbbellR.visible = !bodyweightOnly;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      const swing = showMistake ? Math.sin(phase) * 0.25 : 0;
      const elbowDrift = showMistake ? rep * 0.42 : 0.05;
      rig.spine.rotation.x = swing;
      rig.leftShoulder.rotation.set(-elbowDrift, 0, -0.16);
      rig.rightShoulder.rotation.set(-elbowDrift, 0, 0.16);
      // Supinated (palms up)
      rig.leftHand.rotation.set(0, 0, 0);
      rig.rightHand.rotation.set(0, 0, 0);
      const curlAngle = -0.18 - rep * 2.1;
      rig.leftElbow.rotation.set(curlAngle, 0, 0);
      rig.rightElbow.rotation.set(curlAngle, 0, 0);
      break;
    }

    case 'hammer_curl': {
      rig.props.dumbbellL.visible = !bodyweightOnly;
      rig.props.dumbbellR.visible = !bodyweightOnly;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      const swing = showMistake ? Math.sin(phase) * 0.25 : 0;
      const elbowDrift = showMistake ? rep * 0.42 : 0.06;
      rig.spine.rotation.x = swing;
      // Neutral grip: thumbs up, palms facing inward toward torso
      rig.leftShoulder.rotation.set(-elbowDrift, 0.14, -0.14);
      rig.rightShoulder.rotation.set(-elbowDrift, -0.14, 0.14);
      rig.leftHand.rotation.set(0, Math.PI / 2, 0);
      rig.rightHand.rotation.set(0, -Math.PI / 2, 0);
      const curlAngle = -0.18 - rep * 2.02;
      rig.leftElbow.rotation.set(curlAngle, 0, 0);
      rig.rightElbow.rotation.set(curlAngle, 0, 0);
      break;
    }

    case 'zottman_curl': {
      rig.props.dumbbellL.visible = !bodyweightOnly;
      rig.props.dumbbellR.visible = !bodyweightOnly;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      rig.leftShoulder.rotation.set(-0.05, 0, -0.15);
      rig.rightShoulder.rotation.set(-0.05, 0, 0.15);
      const curlAngle = -0.18 - rep * 2.05;
      rig.leftElbow.rotation.set(curlAngle, 0, 0);
      rig.rightElbow.rotation.set(curlAngle, 0, 0);
      // Concentric (sin(phase) >= 0) supinated (0); eccentric pronated (PI)
      const norm = ((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const twist = norm < Math.PI ? 0 : Math.min(Math.PI, (norm - Math.PI) * 2.2);
      const wristRot = norm > Math.PI * 1.85 ? Math.PI * (1 - (norm - Math.PI * 1.85) / (Math.PI * 0.15)) : twist;
      rig.leftHand.rotation.set(0, wristRot, 0);
      rig.rightHand.rotation.set(0, -wristRot, 0);
      break;
    }

    case 'incline_db_curl': {
      rig.props.inclineBench.visible = true;
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      poseSeatedUpright(rig, 0.59, 0.16, -0.95);
      // Upper arms hang vertically behind torso line for deep long-head bicep stretch
      rig.leftShoulder.rotation.set(0.88, 0, -0.14);
      rig.rightShoulder.rotation.set(0.88, 0, 0.14);
      const curlAngle = -0.15 - rep * 2.1;
      rig.leftElbow.rotation.set(curlAngle, 0, 0);
      rig.rightElbow.rotation.set(curlAngle, 0, 0);
      break;
    }

    case 'concentration_curl': {
      rig.props.bench.visible = true;
      rig.props.bench.position.set(0, 0, -0.18);
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      // Seated upright legs spread; elbow braced against inner right thigh
      poseSeatedUpright(rig, 0.565, 0.08, 0.24);
      rig.leftHip.rotation.set(-1.66, 0.36, -0.24);
      rig.rightHip.rotation.set(-1.66, -0.36, 0.24);
      rig.leftKnee.rotation.set(1.42, 0, 0);
      rig.rightKnee.rotation.set(1.42, 0, 0);
      // Left bracing hand rests on left thigh
      rig.leftShoulder.rotation.set(-0.55, 0.2, -0.18);
      rig.leftElbow.rotation.set(-0.75, 0, 0);
      // Right curling arm angled inward with elbow anchored against inner knee
      rig.rightShoulder.rotation.set(-0.52, -0.25, -0.12);
      rig.rightElbow.rotation.set(-0.22 - rep * 2.05, 0, 0);
      break;
    }

    case 'cable_curl': {
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      rig.props.cableAnchorBar.visible = true;
      rig.props.cableAnchorBar.position.set(0, 0.18, 0.88);
      rig.spine.rotation.x = showMistake ? Math.sin(phase) * 0.18 : 0.04;
      rig.leftShoulder.rotation.set(-0.08, 0, -0.12);
      rig.rightShoulder.rotation.set(-0.08, 0, 0.12);
      const curlAngle = -0.25 - rep * 1.92;
      rig.leftElbow.rotation.set(curlAngle, 0, 0);
      rig.rightElbow.rotation.set(curlAngle, 0, 0);
      rig.root.updateMatrixWorld(true);
      rig.props.cableHandleL.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, -0.06, 0.18, 0.88, _vE, rig);
      rig.props.cableHandleR.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineR, 0.06, 0.18, 0.88, _vE, rig);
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

    case 'isometric_bicep_curl': {
      const curlWave = 0.35 + rep * 0.85;
      rig.spine.rotation.x = showMistake ? Math.sin(phase) * 0.18 : 0.02;
      rig.rightShoulder.rotation.set(showMistake ? -0.35 * rep : -0.1, -0.08, 0.12);
      rig.rightElbow.rotation.set(-0.75 - curlWave * 1.15, 0, 0);
      rig.root.updateMatrixWorld(true);
      rig.rightHand.getWorldPosition(_vE);
      rig.root.worldToLocal(_vE);
      solveArmIK(rig, -1, _vE, _vCableA.set(-0.35, -0.6, -0.5));
      break;
    }

    // ==================== CHEST & PRESSING ====================
    case 'bench_press':
    case 'flat_db_press': {
      rig.props.bench.visible = true;
      rig.props.bench.position.set(0, 0, -0.18);
      poseSupineBentLegs(rig, 0.565, 0.22, 0.52);

      const pressHeight = 0.68 + rep * 0.34;
      const barZ = -0.26;

      if (key === 'bench_press') {
        rig.props.barbell.visible = true;
        rig.props.barbell.position.set(0, pressHeight, barZ);
        const flareX = showMistake ? 1.15 : 0.58;
        solveArmIK(rig, -1, _vTmp.set(-0.35, pressHeight, barZ), _vCableA.set(-flareX, -0.78, 0.35));
        solveArmIK(rig, 1, _vTmp.set(0.35, pressHeight, barZ), _vCableA.set(flareX, -0.78, 0.35));
      } else {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
        rig.props.dumbbellL.rotation.y = Math.PI / 2;
        rig.props.dumbbellR.rotation.y = Math.PI / 2;
        // Dumbbells converge slightly toward center at lockout
        const handX = 0.30 - rep * 0.12;
        solveArmIK(rig, -1, _vTmp.set(-handX, pressHeight, barZ), _vCableA.set(-0.65, -0.75, 0.35));
        solveArmIK(rig, 1, _vTmp.set(handX, pressHeight, barZ), _vCableA.set(0.65, -0.75, 0.35));
      }
      break;
    }

    case 'incline_db_press':
    case 'incline_barbell_press': {
      rig.props.inclineBench.visible = true;
      poseSeatedUpright(rig, 0.59, 0.16, -0.98);

      const handY = 1.01 + rep * 0.34;
      const handZ = -0.18 + rep * 0.05;
      if (key === 'incline_barbell_press') {
        rig.props.barbell.visible = true;
        rig.props.barbell.position.set(0, handY, handZ);
        solveArmIK(rig, -1, _vTmp.set(-0.34, handY, handZ), _vCableA.set(-0.62, -0.75, 0.25));
        solveArmIK(rig, 1, _vTmp.set(0.34, handY, handZ), _vCableA.set(0.62, -0.75, 0.25));
      } else {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
        rig.props.dumbbellL.rotation.y = Math.PI / 2;
        rig.props.dumbbellR.rotation.y = Math.PI / 2;
        const handX = 0.28 - rep * 0.11;
        solveArmIK(rig, -1, _vTmp.set(-handX, handY, handZ), _vCableA.set(-0.65, -0.75, 0.25));
        solveArmIK(rig, 1, _vTmp.set(handX, handY, handZ), _vCableA.set(0.65, -0.75, 0.25));
      }
      break;
    }

    case 'chest_press_machine': {
      rig.props.chestPressMachine.visible = true;
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      poseSeatedUpright(rig, 0.54, 0.02, -0.05);
      // Horizontal seated pressing arms straight forward at mid-chest height
      const reachZ = 0.28 + rep * 0.34;
      const handX = 0.29 - rep * 0.08;
      solveArmIK(rig, -1, _vTmp.set(-handX, 1.02, reachZ), _vCableA.set(-0.65, -0.35, -0.6));
      solveArmIK(rig, 1, _vTmp.set(handX, 1.02, reachZ), _vCableA.set(0.65, -0.35, -0.6));
      rig.root.updateMatrixWorld(true);
      rig.props.cableHandleL.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, -0.29, 1.02, -0.22, _vE, rig);
      rig.props.cableHandleR.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineR, 0.29, 1.02, -0.22, _vE, rig);
      break;
    }

    case 'band_chest_press': {
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      rig.leftHip.rotation.set(-0.22, 0, -0.06);
      rig.leftKnee.rotation.set(0.24, 0, 0);
      rig.rightHip.rotation.set(0.22, 0, 0.06);
      rig.rightKnee.rotation.set(0.18, 0, 0);
      rig.spine.rotation.x = 0.08;
      const pressZ = 0.25 + rep * 0.34;
      const handX = 0.24 - rep * 0.1;
      solveArmIK(rig, -1, _vTmp.set(-handX, 1.32, pressZ), _vCableA.set(-0.55, -0.35, -0.6));
      solveArmIK(rig, 1, _vTmp.set(handX, 1.32, pressZ), _vCableA.set(0.55, -0.35, -0.6));
      rig.root.updateMatrixWorld(true);
      rig.props.cableHandleL.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, -0.18, 1.36, -0.25, _vE, rig);
      rig.props.cableHandleR.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineR, 0.18, 1.36, -0.25, _vE, rig);
      break;
    }

    case 'floor_press': {
      rig.props.mat.visible = true;
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      poseSupineBentLegs(rig, 0.175, 0.04, 0.56);
      const pressY = 0.34 + rep * 0.34;
      const pressX = 0.26 - rep * 0.09;
      solveArmIK(rig, -1, _vTmp.set(-pressX, pressY, -0.34), _vCableA.set(-0.65, -0.8, 0.2));
      solveArmIK(rig, 1, _vTmp.set(pressX, pressY, -0.34), _vCableA.set(0.65, -0.8, 0.2));
      break;
    }

    case 'pushup':
    case 'close_pushup': {
      rig.props.mat.visible = true;
      const bodyPitch = 1.24 + rep * 0.19 + (showMistake ? 0.14 : 0);
      const ankleY = 0.165;
      const ankleZ = -0.84;
      const pelvisY = ankleY + 0.92 * Math.cos(bodyPitch);
      const pelvisZ = ankleZ + 0.92 * Math.sin(bodyPitch);
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(bodyPitch, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.22 : 0;
      const footPitch = Math.PI / 2 - bodyPitch;
      rig.leftFoot.rotation.set(footPitch, 0, 0);
      rig.rightFoot.rotation.set(footPitch, 0, 0);

      rig.root.updateMatrixWorld(true);
      rig.leftShoulder.getWorldPosition(_vS);
      const shoulderZ = _vS.z;

      const isClose = key === 'close_pushup';
      const handX = isClose ? 0.105 : 0.295;
      const handY = 0.065;
      const handZ = shoulderZ + 0.06;
      const flare = isClose ? (showMistake ? 0.72 : 0.22) : showMistake ? 0.95 : 0.48;
      solveArmIK(rig, -1, _vTmp.set(-handX, handY, handZ), _vCableA.set(-flare, 0.35, -0.85));
      solveArmIK(rig, 1, _vTmp.set(handX, handY, handZ), _vCableA.set(flare, 0.35, -0.85));
      break;
    }

    case 'incline_pushup': {
      rig.props.bench.visible = true;
      rig.props.bench.position.set(0, 0, 0.56);
      // Feet on floor behind (-Z), hands elevated on flat bench pad (y = 0.48, z = 0.45)
      const bodyPitch = 0.92 + rep * 0.16;
      const ankleY = 0.16;
      const ankleZ = -0.82;
      const pelvisY = ankleY + 0.92 * Math.cos(bodyPitch);
      const pelvisZ = ankleZ + 0.92 * Math.sin(bodyPitch);
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(bodyPitch, 0, 0);
      rig.leftFoot.rotation.set(Math.PI / 2 - bodyPitch, 0, 0);
      rig.rightFoot.rotation.set(Math.PI / 2 - bodyPitch, 0, 0);
      solveArmIK(rig, -1, _vTmp.set(-0.24, 0.49, 0.42), _vCableA.set(-0.48, 0.3, -0.85));
      solveArmIK(rig, 1, _vTmp.set(0.24, 0.49, 0.42), _vCableA.set(0.48, 0.3, -0.85));
      break;
    }

    case 'decline_pushup': {
      rig.props.stepBox.visible = true;
      rig.props.stepBox.position.set(0, 0, -0.78);
      // Feet elevated on stepBox top (y = 0.23), hands on floor ahead (+Z)
      const bodyPitch = 1.48 + rep * 0.16;
      const ankleY = 0.36;
      const ankleZ = -0.82;
      const pelvisY = ankleY + 0.92 * Math.cos(bodyPitch);
      const pelvisZ = ankleZ + 0.92 * Math.sin(bodyPitch);
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(bodyPitch, 0, 0);
      rig.leftFoot.rotation.set(Math.PI / 2 - bodyPitch, 0, 0);
      rig.rightFoot.rotation.set(Math.PI / 2 - bodyPitch, 0, 0);
      rig.root.updateMatrixWorld(true);
      rig.leftShoulder.getWorldPosition(_vS);
      solveArmIK(rig, -1, _vTmp.set(-0.28, 0.055, _vS.z + 0.04), _vCableA.set(-0.45, 0.35, -0.85));
      solveArmIK(rig, 1, _vTmp.set(0.28, 0.055, _vS.z + 0.04), _vCableA.set(0.45, 0.35, -0.85));
      break;
    }

    case 'pike_pushup': {
      rig.props.mat.visible = true;
      const dip = rep * 0.15;
      rig.pelvis.position.set(0, 0.86 - dip * 0.35, -0.18);
      rig.pelvis.rotation.set(2.12, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.22 : 0.05;
      rig.leftHip.rotation.set(-1.32, 0, 0);
      rig.rightHip.rotation.set(-1.32, 0, 0);
      rig.leftKnee.rotation.set(0.12, 0, 0);
      rig.rightKnee.rotation.set(0.12, 0, 0);
      rig.leftFoot.rotation.set(-0.65, 0, 0);
      rig.rightFoot.rotation.set(-0.65, 0, 0);

      rig.root.updateMatrixWorld(true);
      rig.leftShoulder.getWorldPosition(_vS);
      const handZ = _vS.z + 0.16;
      solveArmIK(rig, -1, _vTmp.set(-0.27, 0.065, handZ), _vCableA.set(-0.55, 0.45, -0.75));
      solveArmIK(rig, 1, _vTmp.set(0.27, 0.065, handZ), _vCableA.set(0.55, 0.45, -0.75));
      break;
    }

    case 'hindu_pushup': {
      rig.props.mat.visible = true;
      // Continuous swoop from inverted pike to upward cobra chest lift with feet anchored cleanly
      const dive = rep;
      const bodyPitch = 1.95 - dive * 0.92;
      const thighWorld = 0.72 + dive * 0.56;
      const kneeAngle = 0.1;
      const shinWorld = thighWorld + kneeAngle;
      const pelvisY = 0.18 + 0.44 * Math.cos(thighWorld) + 0.44 * Math.cos(shinWorld);
      const pelvisZ = -0.78 + 0.44 * Math.sin(thighWorld) + 0.44 * Math.sin(shinWorld);
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(bodyPitch, 0, 0);
      rig.spine.rotation.x = -dive * 0.52;
      rig.chest.rotation.x = -dive * 0.24;
      rig.leftHip.rotation.set(thighWorld - bodyPitch, 0, -0.06);
      rig.rightHip.rotation.set(thighWorld - bodyPitch, 0, 0.06);
      rig.leftKnee.rotation.set(kneeAngle, 0, 0);
      rig.rightKnee.rotation.set(kneeAngle, 0, 0);
      rig.leftFoot.rotation.set(Math.PI / 2 - shinWorld, 0, 0);
      rig.rightFoot.rotation.set(Math.PI / 2 - shinWorld, 0, 0);
      solveArmIK(rig, -1, _vTmp.set(-0.28, 0.065, 0.4), _vCableA.set(-0.5, 0.4, -0.8));
      solveArmIK(rig, 1, _vTmp.set(0.28, 0.065, 0.4), _vCableA.set(0.5, 0.4, -0.8));
      break;
    }

    case 'cable_fly': {
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      const lean = showMistake ? 0.32 : 0.12;
      rig.spine.rotation.x = lean;
      const sweep = 1.18 - rep * 1.02;
      rig.leftShoulder.rotation.set(-1.25, -sweep, -0.25);
      rig.rightShoulder.rotation.set(-1.25, sweep, 0.25);
      rig.leftElbow.rotation.set(-0.35, 0, 0);
      rig.rightElbow.rotation.set(-0.35, 0, 0);

      rig.root.updateMatrixWorld(true);
      rig.props.cableHandleL.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, -1.15, 1.44, -0.22, _vE, rig);
      rig.props.cableHandleR.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineR, 1.15, 1.44, -0.22, _vE, rig);
      break;
    }

    case 'db_chest_fly': {
      rig.props.bench.visible = true;
      rig.props.bench.position.set(0, 0, -0.18);
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      poseSupineBentLegs(rig, 0.565, 0.22, 0.52);
      // Wide chest fly arc opening out laterally on flat bench then hugging dumbbells overhead
      const openAngle = (1 - rep) * 1.15;
      const handX = 0.12 + openAngle * 0.46;
      const handY = 0.96 - openAngle * 0.28;
      solveArmIK(rig, -1, _vTmp.set(-handX, handY, -0.26), _vCableA.set(-0.75, -0.7, 0.3));
      solveArmIK(rig, 1, _vTmp.set(handX, handY, -0.26), _vCableA.set(0.75, -0.7, 0.3));
      break;
    }

    case 'chest_squeeze': {
      // Standing isometric palm chest squeeze pulse
      rig.spine.rotation.x = 0.03;
      const pulse = 0.02 + rep * 0.02;
      solveArmIK(rig, -1, _vTmp.set(-pulse, 1.32, 0.28), _vCableA.set(-0.75, -0.25, -0.3));
      solveArmIK(rig, 1, _vTmp.set(pulse, 1.32, 0.28), _vCableA.set(0.75, -0.25, -0.3));
      return 'Peak Contraction';
    }

    case 'doorway_stretch': {
      // Staggered lunging anterior chest stretch with 90° goal-post elbows opening backward
      rig.leftHip.rotation.set(-0.28, 0, -0.06);
      rig.leftKnee.rotation.set(0.32, 0, 0);
      rig.rightHip.rotation.set(0.24, 0, 0.06);
      rig.rightKnee.rotation.set(0.16, 0, 0);
      const lean = 0.08 + rep * 0.12;
      rig.spine.rotation.x = lean;
      rig.leftShoulder.rotation.set(0.18 * rep, 0.25, -1.42);
      rig.rightShoulder.rotation.set(0.18 * rep, -0.25, 1.42);
      rig.leftElbow.rotation.set(-1.52, 0, 0);
      rig.rightElbow.rotation.set(-1.52, 0, 0);
      return 'Peak Contraction';
    }

    // ==================== SHOULDERS ====================
    case 'overhead_press':
    case 'barbell_overhead_press': {
      rig.spine.rotation.x = showMistake ? -0.28 : 0;
      const pressY = 1.46 + rep * 0.48;
      if (key === 'barbell_overhead_press') {
        rig.props.barbell.visible = true;
        rig.props.barbell.position.set(0, pressY, 0.12);
        solveArmIK(rig, -1, _vTmp.set(-0.32, pressY, 0.12), _vCableA.set(-0.45, -0.75, 0.55));
        solveArmIK(rig, 1, _vTmp.set(0.32, pressY, 0.12), _vCableA.set(0.45, -0.75, 0.55));
      } else {
        rig.props.dumbbellL.visible = !bodyweightOnly;
        rig.props.dumbbellR.visible = !bodyweightOnly;
        rig.props.dumbbellL.rotation.y = Math.PI / 2;
        rig.props.dumbbellR.rotation.y = Math.PI / 2;
        const pressX = 0.28 - rep * 0.11;
        solveArmIK(rig, -1, _vTmp.set(-pressX, pressY, 0.12), _vCableA.set(-0.45, -0.75, 0.55));
        solveArmIK(rig, 1, _vTmp.set(pressX, pressY, 0.12), _vCableA.set(0.45, -0.75, 0.55));
      }
      break;
    }

    case 'arnold_press': {
      rig.props.inclineBench.visible = true;
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      poseSeatedUpright(rig, 0.59, 0.16, -0.28);
      // Smoothly arcs dumbbells from front of chin out to wide press and overhead
      const pressY = 1.18 + rep * 0.46;
      const sweepX = 0.12 + Math.sin(rep * Math.PI) * 0.20 + rep * 0.08;
      const sweepZ = 0.22 - rep * 0.16;
      rig.leftHand.rotation.set(0, (1 - rep) * 1.4, 0);
      rig.rightHand.rotation.set(0, -(1 - rep) * 1.4, 0);
      solveArmIK(rig, -1, _vTmp.set(-sweepX, pressY, sweepZ), _vCableA.set(-0.55, -0.65, 0.55));
      solveArmIK(rig, 1, _vTmp.set(sweepX, pressY, sweepZ), _vCableA.set(0.55, -0.65, 0.55));
      break;
    }

    case 'wall_slide': {
      // Standing upright bodyweight W-to-Y scapular overhead slide
      rig.spine.rotation.x = 0.02;
      const handY = 1.42 + rep * 0.44;
      const handX = 0.28 + rep * 0.04;
      solveArmIK(rig, -1, _vTmp.set(-handX, handY, 0.08), _vCableA.set(-0.7, -0.6, 0.2));
      solveArmIK(rig, 1, _vTmp.set(handX, handY, 0.08), _vCableA.set(0.7, -0.6, 0.2));
      break;
    }

    case 'lateral_raise': {
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      rig.leftHand.rotation.set(0, Math.PI / 2, 0);
      rig.rightHand.rotation.set(0, -Math.PI / 2, 0);
      rig.spine.rotation.x = showMistake ? Math.sin(phase) * 0.22 : 0.08;
      const height = showMistake ? 2.1 : 1.48;
      rig.leftShoulder.rotation.set(-0.1, 0, -0.12 - rep * height);
      rig.rightShoulder.rotation.set(-0.1, 0, 0.12 + rep * height);
      rig.leftElbow.rotation.set(-0.22, 0, 0);
      rig.rightElbow.rotation.set(-0.22, 0, 0);
      break;
    }

    case 'front_raise': {
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      rig.leftHand.rotation.set(0, Math.PI, 0);
      rig.rightHand.rotation.set(0, Math.PI, 0);
      // Alternating forward shoulder flexion to eye level
      const raiseL = Math.max(0, Math.sin(phase));
      const raiseR = Math.max(0, -Math.sin(phase));
      rig.spine.rotation.x = showMistake ? Math.sin(phase) * 0.16 : 0.04;
      rig.leftShoulder.rotation.set(-0.1 - raiseL * 1.52, 0, -0.1);
      rig.rightShoulder.rotation.set(-0.1 - raiseR * 1.52, 0, 0.1);
      rig.leftElbow.rotation.set(-0.14, 0, 0);
      rig.rightElbow.rotation.set(-0.14, 0, 0);
      break;
    }

    case 'rear_delt_fly': {
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      const hinge = 0.65;
      const kneeAngle = 0.22;
      const hipOffY = -0.04 * Math.cos(hinge);
      const hipOffZ = -0.04 * Math.sin(hinge);
      const thighWorld = -0.1;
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

    case 'cable_face_pull': {
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      rig.props.cableAnchorBar.visible = true;
      rig.props.cableAnchorBar.position.set(0, 1.56, 1.1);
      rig.spine.rotation.x = -0.06;
      // Hands pull from forward extended eye-height back beside ears with high wide elbows
      const handZ = 0.56 - rep * 0.44;
      const handX = 0.08 + rep * 0.22;
      solveArmIK(rig, -1, _vTmp.set(-handX, 1.55, handZ), _vCableA.set(-0.75, 0.2, -0.55));
      solveArmIK(rig, 1, _vTmp.set(handX, 1.55, handZ), _vCableA.set(0.75, 0.2, -0.55));
      rig.root.updateMatrixWorld(true);
      rig.props.cableHandleL.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, -0.04, 1.56, 1.1, _vE, rig);
      rig.props.cableHandleR.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineR, 0.04, 1.56, 1.1, _vE, rig);
      break;
    }

    // ==================== TRICEPS ====================
    case 'tricep_pushdown': {
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      rig.props.cableAnchorBar.visible = true;
      rig.props.cableAnchorBar.position.set(0, 2.18, 0.34);
      rig.spine.rotation.x = showMistake ? 0.35 : 0.1;
      rig.leftShoulder.rotation.set(-0.08, 0, -0.1);
      rig.rightShoulder.rotation.set(-0.08, 0, 0.1);
      const ext = -1.65 + rep * 1.48;
      rig.leftElbow.rotation.set(ext, 0, 0);
      rig.rightElbow.rotation.set(ext, 0, 0);

      rig.root.updateMatrixWorld(true);
      rig.props.cableHandleL.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, 0, 2.18, 0.34, _vE, rig);
      rig.props.cableHandleR.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineR, 0, 2.18, 0.34, _vE, rig);
      break;
    }

    case 'tricep_kickback': {
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      const hinge = 0.72;
      const kneeAngle = 0.24;
      const thighWorld = -0.12;
      const shinWorld = thighWorld + kneeAngle;
      rig.pelvis.rotation.x = hinge;
      rig.leftHip.rotation.x = thighWorld - hinge;
      rig.rightHip.rotation.x = thighWorld - hinge;
      rig.leftKnee.rotation.x = kneeAngle;
      rig.rightKnee.rotation.x = kneeAngle;
      rig.leftFoot.rotation.x = -shinWorld;
      rig.rightFoot.rotation.x = -shinWorld;
      const footRelY = -0.04 * Math.cos(hinge) - 0.44 * Math.cos(thighWorld) - 0.44 * Math.cos(shinWorld);
      const footRelZ = -0.04 * Math.sin(hinge) - 0.44 * Math.sin(thighWorld) - 0.44 * Math.sin(shinWorld);
      rig.pelvis.position.set(0, 0.06 - footRelY, -footRelZ);
      rig.spine.rotation.x = 0.16;
      // Upper arms pinned backward parallel to torso; elbows extend from 90 deg to straight behind hips
      rig.leftShoulder.rotation.set(0.68, 0, -0.12);
      rig.rightShoulder.rotation.set(0.68, 0, 0.12);
      const kickExt = -1.6 + rep * 1.48;
      rig.leftElbow.rotation.set(kickExt, 0, 0);
      rig.rightElbow.rotation.set(kickExt, 0, 0);
      break;
    }

    case 'skull_crusher': {
      rig.props.bench.visible = true;
      rig.props.bench.position.set(0, 0, -0.18);
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      poseSupineBentLegs(rig, 0.565, 0.22, 0.52);
      rig.leftShoulder.rotation.set(-1.75, 0, -0.1);
      rig.rightShoulder.rotation.set(-1.75, 0, 0.1);
      rig.leftElbow.rotation.set(-1.65 + rep * 1.52, 0, 0);
      rig.rightElbow.rotation.set(-1.65 + rep * 1.52, 0, 0);
      break;
    }

    case 'cable_overhead_tricep': {
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      rig.props.cableAnchorBar.visible = true;
      rig.props.cableAnchorBar.position.set(0, 1.35, -0.92);
      rig.spine.rotation.x = 0.12;
      // Upper arms raised overhead (~150 deg); forearms bend behind head then press upward
      rig.leftShoulder.rotation.set(-2.58, 0, -0.14);
      rig.rightShoulder.rotation.set(-2.58, 0, 0.14);
      const ext = -1.68 + rep * 1.48;
      rig.leftElbow.rotation.set(ext, 0, 0);
      rig.rightElbow.rotation.set(ext, 0, 0);
      rig.root.updateMatrixWorld(true);
      rig.props.cableHandleL.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, -0.04, 1.35, -0.92, _vE, rig);
      rig.props.cableHandleR.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineR, 0.04, 1.35, -0.92, _vE, rig);
      break;
    }

    case 'bench_dip': {
      rig.props.bench.visible = true;
      rig.props.bench.position.set(0, 0, -0.34);
      // Feet out in front (+Z), hands resting behind on front bench pad edge (y=0.48, z=0.22), pelvis dips down/up
      const dipY = 0.44 - (1 - rep) * 0.20;
      const pelvisZ = 0.36;
      rig.pelvis.position.set(0, dipY, pelvisZ);
      rig.pelvis.rotation.set(-0.08, 0, 0);
      const hipY = dipY - 0.04;
      const ankleY = 0.09;
      const ankleZ = 0.96;
      const dy = ankleY - hipY;
      const dz = ankleZ - pelvisZ;
      const dist = Math.min(0.84, Math.hypot(dy, dz));
      const dir = Math.atan2(-dz, -dy);
      const bend = Math.acos(Math.max(-1, Math.min(1, dist / 0.88)));
      const thighWorld = dir - bend;
      const shinWorld = dir + bend;
      rig.leftHip.rotation.set(thighWorld + 0.08, 0, -0.06);
      rig.rightHip.rotation.set(thighWorld + 0.08, 0, 0.06);
      rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.leftFoot.rotation.set(-shinWorld, 0, 0);
      rig.rightFoot.rotation.set(-shinWorld, 0, 0);
      solveArmIK(rig, -1, _vTmp.set(-0.24, 0.49, 0.20), _vCableA.set(-0.35, 0.4, -0.85));
      solveArmIK(rig, 1, _vTmp.set(0.24, 0.49, 0.20), _vCableA.set(0.35, 0.4, -0.85));
      break;
    }

    // ==================== BACK & TRAPS ====================
    case 'lat_pulldown': {
      rig.props.barbell.visible = true;
      rig.props.cableAnchorBar.visible = true;
      rig.props.cableAnchorBar.position.set(0, 2.28, 0.12);
      poseSeatedUpright(rig, 0.6, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.34 : -0.11;

      const barY = 1.59 - rep * 0.34;
      const barZ = 0.10 + rep * 0.06;
      rig.props.barbell.position.set(0, barY, barZ);
      solveArmIK(rig, -1, _vTmp.set(-0.38, barY, barZ), _vCableA.set(-0.55, -0.7, -0.35));
      solveArmIK(rig, 1, _vTmp.set(0.38, barY, barZ), _vCableA.set(0.55, -0.7, -0.35));
      rig.root.updateMatrixWorld(true);
      rig.props.barbell.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, 0, 2.28, 0.12, _vE, rig);
      break;
    }

    case 'straight_arm_pulldown': {
      rig.props.barbell.visible = true;
      rig.props.cableAnchorBar.visible = true;
      rig.props.cableAnchorBar.position.set(0, 2.18, 0.62);
      rig.spine.rotation.x = 0.22;
      // Straight arms sweep from high overhead down in an arc to front of thighs
      const armPitch = -2.25 + rep * 1.95;
      rig.leftShoulder.rotation.set(armPitch, 0, -0.12);
      rig.rightShoulder.rotation.set(armPitch, 0, 0.12);
      rig.leftElbow.rotation.set(-0.14, 0, 0);
      rig.rightElbow.rotation.set(-0.14, 0, 0);
      rig.root.updateMatrixWorld(true);
      rig.leftHand.getWorldPosition(_vE);
      rig.rightHand.getWorldPosition(_vT);
      _vE.add(_vT).multiplyScalar(0.5);
      rig.root.worldToLocal(_vE);
      rig.props.barbell.position.copy(_vE);
      rig.root.updateMatrixWorld(true);
      rig.props.barbell.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, 0, 2.18, 0.62, _vE, rig);
      break;
    }

    case 'pullup': {
      rig.props.pullupBar.visible = true;
      const lift = rep * 0.34;
      rig.pelvis.position.set(0, 1.32 + lift, -0.04 - rep * 0.05);
      rig.leftKnee.rotation.x = 0.56;
      rig.rightKnee.rotation.x = 0.56;
      rig.spine.rotation.x = -0.06 - rep * 0.06;
      solveArmIK(rig, -1, _vTmp.set(-0.34, 2.38, 0), _vCableA.set(-0.5, -0.6, -0.4));
      solveArmIK(rig, 1, _vTmp.set(0.34, 2.38, 0), _vCableA.set(0.5, -0.6, -0.4));
      break;
    }

    case 'dead_hang': {
      rig.props.pullupBar.visible = true;
      const pack = Math.sin(phase) * 0.018;
      rig.pelvis.position.set(0, 1.30 + pack, 0);
      rig.leftKnee.rotation.x = 0.15;
      rig.rightKnee.rotation.x = 0.15;
      solveArmIK(rig, -1, _vTmp.set(-0.32, 2.38, 0), _vCableA.set(-0.4, -0.6, -0.4));
      solveArmIK(rig, 1, _vTmp.set(0.32, 2.38, 0), _vCableA.set(0.4, -0.6, -0.4));
      return 'Peak Contraction';
    }

    case 'barbell_row': {
      rig.props.barbell.visible = true;
      const hipBend = showMistake ? 0.42 : 0.82;
      const kneeAngle = 0.32;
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
      const footRelY = -0.04 * Math.cos(hipBend) - 0.44 * Math.cos(thighWorld) - 0.44 * Math.cos(shinWorld);
      const footRelZ = -0.04 * Math.sin(hipBend) - 0.44 * Math.sin(thighWorld) - 0.44 * Math.sin(shinWorld);
      rig.pelvis.position.set(0, 0.06 - footRelY, -footRelZ);

      rig.root.updateMatrixWorld(true);
      rig.leftShoulder.getWorldPosition(_vS);
      rig.root.worldToLocal(_vS);
      const barY = _vS.y - 0.54 + rep * 0.27;
      const barZ = _vS.z + 0.08 - rep * 0.06;
      rig.props.barbell.position.set(0, barY, barZ);

      solveArmIK(rig, -1, _vTmp.set(-0.28, barY, barZ), _vCableA.set(-0.4, 0.3, -0.9));
      solveArmIK(rig, 1, _vTmp.set(0.28, barY, barZ), _vCableA.set(0.4, 0.3, -0.9));
      break;
    }

    case 'single_arm_db_row': {
      rig.props.bench.visible = true;
      rig.props.bench.position.set(0, 0, 0.22);
      rig.props.dumbbellR.visible = true;
      const hipBend = 0.88;
      const thighWorld = -0.12;
      const shinWorld = 0.14;
      rig.pelvis.rotation.x = hipBend;
      rig.spine.rotation.x = 0.1;
      rig.leftHip.rotation.x = thighWorld - hipBend;
      rig.rightHip.rotation.x = thighWorld - hipBend;
      rig.leftKnee.rotation.x = shinWorld - thighWorld;
      rig.rightKnee.rotation.x = shinWorld - thighWorld;
      rig.leftFoot.rotation.x = -shinWorld;
      rig.rightFoot.rotation.x = -shinWorld;
      const footRelY = -0.04 * Math.cos(hipBend) - 0.44 * Math.cos(thighWorld) - 0.44 * Math.cos(shinWorld);
      const footRelZ = -0.04 * Math.sin(hipBend) - 0.44 * Math.sin(thighWorld) - 0.44 * Math.sin(shinWorld);
      rig.pelvis.position.set(0, 0.06 - footRelY, -footRelZ - 0.14);

      // Left hand braced firmly on flat bench pad (y=0.49)
      solveArmIK(rig, -1, _vTmp.set(-0.14, 0.49, 0.28), _vCableA.set(-0.2, 0.3, -0.8));
      // Right arm rows dumbbell cleanly toward hip pocket
      rig.root.updateMatrixWorld(true);
      rig.rightShoulder.getWorldPosition(_vS);
      rig.root.worldToLocal(_vS);
      const dbY = _vS.y - 0.52 + rep * 0.30;
      const dbZ = _vS.z + 0.06 - rep * 0.12;
      solveArmIK(rig, 1, _vTmp.set(0.22, dbY, dbZ), _vCableA.set(0.35, 0.35, -0.9));
      break;
    }

    case 'seated_cable_row':
    case 'resistance_band_row': {
      rig.props.mat.visible = true;
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      rig.props.cableAnchorBar.visible = true;
      rig.props.cableAnchorBar.position.set(0, 0.28, 1.18);
      poseSupineBentLegs(rig, 0.19, 0, 0.8);
      rig.pelvis.rotation.set(0, 0, 0);
      // Fix seated torso upright with extended knees forward
      const pelvisY = 0.19;
      rig.pelvis.position.set(0, pelvisY, 0);
      const hipY = pelvisY - 0.04;
      const dy = 0.095 - hipY;
      const dz = 0.8;
      const dist = Math.min(0.84, Math.hypot(dy, dz));
      const dir = Math.atan2(-dz, -dy);
      const bend = Math.acos(Math.max(-1, Math.min(1, dist / 0.88)));
      const thighWorld = dir - bend;
      const shinWorld = dir + bend;
      rig.leftHip.rotation.set(thighWorld, 0, -0.06);
      rig.rightHip.rotation.set(thighWorld, 0, 0.06);
      rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.leftFoot.rotation.set(-shinWorld, 0, 0);
      rig.rightFoot.rotation.set(-shinWorld, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.35 + rep * 0.45 : 0.04;
      rig.leftShoulder.rotation.set(-1.38 + rep * 1.22, 0, -0.1);
      rig.rightShoulder.rotation.set(-1.38 + rep * 1.22, 0, 0.1);
      rig.leftElbow.rotation.set(-0.1 - rep * 1.42, 0, 0);
      rig.rightElbow.rotation.set(-0.1 - rep * 1.42, 0, 0);

      rig.root.updateMatrixWorld(true);
      rig.props.cableHandleL.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, -0.05, 0.28, 1.18, _vE, rig);
      rig.props.cableHandleR.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineR, 0.05, 0.28, 1.18, _vE, rig);
      break;
    }

    case 'shrug': {
      const lift = rep * 0.055;
      rig.leftShoulder.position.set(-0.232, 0.225 + lift, 0);
      rig.rightShoulder.position.set(0.232, 0.225 + lift, 0);
      rig.props.dumbbellL.visible = !bodyweightOnly;
      rig.props.dumbbellR.visible = !bodyweightOnly;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      rig.leftHand.rotation.set(0, Math.PI / 2, 0);
      rig.rightHand.rotation.set(0, -Math.PI / 2, 0);
      rig.leftShoulder.rotation.set(-0.04, 0, -0.07);
      rig.rightShoulder.rotation.set(-0.04, 0, 0.07);
      rig.leftElbow.rotation.set(-0.08, 0, 0);
      rig.rightElbow.rotation.set(-0.08, 0, 0);
      if (showMistake) {
        rig.head.rotation.x = rep * 0.28;
        rig.spine.rotation.x = Math.sin(phase) * 0.14;
      }
      break;
    }

    case 'upright_row': {
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      rig.leftHand.rotation.set(0, Math.PI, 0);
      rig.rightHand.rotation.set(0, Math.PI, 0);
      // High wide elbows pulling dumbbells cleanly up close to chest/chin
      const pullY = 0.94 + rep * 0.44;
      solveArmIK(rig, -1, _vTmp.set(-0.14, pullY, 0.18), _vCableA.set(-0.92, 0.25, -0.2));
      solveArmIK(rig, 1, _vTmp.set(0.14, pullY, 0.18), _vCableA.set(0.92, 0.25, -0.2));
      break;
    }

    case 'farmers_walk': {
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      rig.leftHand.rotation.set(0, Math.PI / 2, 0);
      rig.rightHand.rotation.set(0, -Math.PI / 2, 0);
      // Brisk loaded march holding dumbbells steady at sides
      const stride = Math.sin(phase * 1.4);
      rig.pelvis.position.set(0, 0.97 + Math.abs(stride) * 0.02, 0);
      rig.leftHip.rotation.set(-stride * 0.34, 0, -0.04);
      rig.rightHip.rotation.set(stride * 0.34, 0, 0.04);
      rig.leftKnee.rotation.set(Math.max(0, stride * 0.48), 0, 0);
      rig.rightKnee.rotation.set(Math.max(0, -stride * 0.48), 0, 0);
      rig.leftShoulder.rotation.set(stride * 0.08, 0, -0.14);
      rig.rightShoulder.rotation.set(-stride * 0.08, 0, 0.14);
      break;
    }

    case 'prone_y_row': {
      rig.props.mat.visible = true;
      rig.pelvis.position.set(0, 0.19, -0.1);
      rig.pelvis.rotation.set(Math.PI / 2, 0, 0);
      rig.leftFoot.rotation.set(-Math.PI / 2 + 0.15, 0, 0);
      rig.rightFoot.rotation.set(-Math.PI / 2 + 0.15, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.32 * rep : -0.16 * rep;
      rig.chest.rotation.x = -0.14 * rep;
      rig.root.updateMatrixWorld(true);
      rig.leftShoulder.getWorldPosition(_vS);
      rig.root.worldToLocal(_vS);
      const pull = rep;
      const handX = 0.36 + pull * 0.06;
      const handY = Math.max(0.12, _vS.y - 0.04 + pull * 0.22);
      const handZ = _vS.z + 0.46 - pull * 0.26;
      solveArmIK(rig, -1, _vTmp.set(-handX, handY, handZ), _vCableA.set(-0.45, 0.55, -0.6));
      solveArmIK(rig, 1, _vTmp.set(handX, handY, handZ), _vCableA.set(0.45, 0.55, -0.6));
      break;
    }

    // ==================== LEGS & GLUTES ====================
    case 'back_squat':
    case 'front_squat':
    case 'goblet_squat':
    case 'jump_squat': {
      let squat = rep * 1.28;
      let airLift = 0;
      if (key === 'jump_squat') {
        const norm = ((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        if (norm > Math.PI * 1.25 && norm < Math.PI * 1.82) {
          const jumpT = (norm - Math.PI * 1.25) / (Math.PI * 0.57);
          airLift = Math.sin(jumpT * Math.PI) * 0.28;
          squat = 0.08;
        } else {
          squat = rep * 1.24;
        }
      }
      const hipFlex = squat;
      const kneeBend = squat * 1.54;
      const shinAng = kneeBend - hipFlex;
      const pelvisY = 0.1 + airLift + 0.44 * Math.cos(hipFlex) + 0.44 * Math.cos(shinAng);
      const pelvisZ = -(0.44 * Math.sin(hipFlex) - 0.44 * Math.sin(shinAng));

      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.leftHip.rotation.set(-hipFlex, 0, showMistake ? 0.22 : -0.14);
      rig.rightHip.rotation.set(-hipFlex, 0, showMistake ? -0.22 : 0.14);
      rig.leftKnee.rotation.set(kneeBend, 0, 0);
      rig.rightKnee.rotation.set(kneeBend, 0, 0);
      rig.leftFoot.rotation.set(-shinAng + (airLift > 0.02 ? 0.35 : 0), 0, 0);
      rig.rightFoot.rotation.set(-shinAng + (airLift > 0.02 ? 0.35 : 0), 0, 0);
      const spineTilt = (key === 'front_squat' ? 0.1 : 0.24) * (squat / 1.28) + (showMistake ? 0.32 * rep : 0);
      rig.spine.rotation.x = spineTilt;
      rig.root.updateMatrixWorld(true);

      if (key === 'back_squat') {
        rig.props.barbell.visible = true;
        _vTmp.set(0, 0.24, -0.125);
        rig.chest.localToWorld(_vTmp);
        rig.root.worldToLocal(_vTmp);
        rig.props.barbell.position.set(0, _vTmp.y, _vTmp.z);
        solveArmIK(rig, -1, _vCableA.set(-0.36, _vTmp.y, _vTmp.z), _vCableB.set(-0.45, -0.7, -0.55));
        solveArmIK(rig, 1, _vCableA.set(0.36, _vTmp.y, _vTmp.z), _vCableB.set(0.45, -0.7, -0.55));
      } else if (key === 'front_squat') {
        rig.props.barbell.visible = true;
        _vTmp.set(0, 0.24, 0.135);
        rig.chest.localToWorld(_vTmp);
        rig.root.worldToLocal(_vTmp);
        rig.props.barbell.position.set(0, _vTmp.y, _vTmp.z);
        // Clean front-rack elbows pointed forward/upward
        solveArmIK(rig, -1, _vCableA.set(-0.24, _vTmp.y, _vTmp.z), _vCableB.set(-0.25, -0.1, 0.95));
        solveArmIK(rig, 1, _vCableA.set(0.24, _vTmp.y, _vTmp.z), _vCableB.set(0.25, -0.1, 0.95));
      } else if (bodyweightOnly || key === 'jump_squat') {
        const armSwing = airLift > 0.02 ? -0.45 : 0.25;
        solveArmIK(
          rig,
          -1,
          _vTmp.set(-0.18, pelvisY + 0.34 - armSwing * 0.35, pelvisZ + 0.36),
          _vCableB.set(-0.35, -0.7, -0.45)
        );
        solveArmIK(
          rig,
          1,
          _vTmp.set(0.18, pelvisY + 0.34 - armSwing * 0.35, pelvisZ + 0.36),
          _vCableB.set(0.35, -0.7, -0.45)
        );
      } else {
        rig.props.gobletDumbbell.visible = true;
        _vTmp.set(0, 0.14, 0.235);
        rig.chest.localToWorld(_vTmp);
        rig.root.worldToLocal(_vTmp);
        rig.props.gobletDumbbell.position.copy(_vTmp);
        rig.props.gobletDumbbell.rotation.set(spineTilt * 0.6, 0, 0);
        solveArmIK(rig, -1, _vCableA.set(-0.085, _vTmp.y + 0.055, _vTmp.z), _vCableB.set(-0.38, -0.8, -0.35));
        solveArmIK(rig, 1, _vCableA.set(0.085, _vTmp.y + 0.055, _vTmp.z), _vCableB.set(0.38, -0.8, -0.35));
      }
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

      rig.root.updateMatrixWorld(true);
      _vT.set(0, -0.059, 0.115);
      rig.leftFoot.localToWorld(_vT);
      rig.root.worldToLocal(_vT);
      _vP.set(0, -0.059, 0.115);
      rig.rightFoot.localToWorld(_vP);
      rig.root.worldToLocal(_vP);
      _vT.add(_vP).multiplyScalar(0.5);
      rig.props.legPressSled.position.set(0, _vT.y + 0.044 * Math.sin(0.45), _vT.z + 0.044 * Math.cos(0.45));
      break;
    }

    case 'leg_press_calf_raise': {
      rig.props.inclineBench.visible = true;
      rig.props.legPressSled.visible = true;
      rig.pelvis.position.set(0, 0.54, 0.1);
      rig.pelvis.rotation.set(-0.95, 0, 0);
      // Knees stay near-locked; ankles press sled forward smoothly via plantarflexion
      rig.leftHip.rotation.set(-0.88, 0, -0.08);
      rig.rightHip.rotation.set(-0.88, 0, 0.08);
      rig.leftKnee.rotation.set(0.14, 0, 0);
      rig.rightKnee.rotation.set(0.14, 0, 0);
      const anklePush = -0.28 + rep * 0.52;
      rig.leftFoot.rotation.set(anklePush, 0, 0);
      rig.rightFoot.rotation.set(anklePush, 0, 0);
      rig.root.updateMatrixWorld(true);
      _vT.set(0, -0.059, 0.13);
      rig.leftFoot.localToWorld(_vT);
      rig.root.worldToLocal(_vT);
      rig.props.legPressSled.position.set(0, _vT.y + 0.044 * Math.sin(0.45), _vT.z + 0.044 * Math.cos(0.45));
      break;
    }

    case 'leg_extension': {
      rig.props.bench.visible = true;
      rig.props.bench.position.set(0, 0, -0.22);
      rig.props.legRollerPad.visible = true;
      rig.pelvis.position.set(0, 0.56, 0.08);
      rig.pelvis.rotation.set(-0.14, 0, 0);
      rig.leftHip.rotation.set(-1.38, 0, -0.08);
      rig.rightHip.rotation.set(-1.38, 0, 0.08);
      // Shins extend from 95 deg bent up to full straight knee extension
      const kneeAngle = 1.56 - rep * 1.48;
      rig.leftKnee.rotation.set(kneeAngle, 0, 0);
      rig.rightKnee.rotation.set(kneeAngle, 0, 0);
      rig.leftFoot.rotation.set(-0.22, 0, 0);
      rig.rightFoot.rotation.set(-0.22, 0, 0);
      // Hands grip seat edges firmly
      rig.leftShoulder.rotation.set(0.1, 0, -0.22);
      rig.rightShoulder.rotation.set(0.1, 0, 0.22);
      rig.leftElbow.rotation.set(-0.35, 0, 0);
      rig.rightElbow.rotation.set(-0.35, 0, 0);

      rig.root.updateMatrixWorld(true);
      _vT.set(0, -0.34, 0.055);
      rig.leftKnee.localToWorld(_vT);
      rig.root.worldToLocal(_vT);
      rig.props.legRollerPad.position.set(0, _vT.y, _vT.z);
      break;
    }

    case 'leg_curl': {
      rig.props.bench.visible = true;
      rig.props.bench.position.set(0, 0, -0.18);
      rig.props.legRollerPad.visible = true;
      // Seated hamstring curl or prone lying curl: seated high-thigh curl pulls shins from straight forward to 95 deg underneath
      rig.pelvis.position.set(0, 0.56, 0.08);
      rig.pelvis.rotation.set(-0.12, 0, 0);
      rig.leftHip.rotation.set(-1.42, 0, -0.08);
      rig.rightHip.rotation.set(-1.42, 0, 0.08);
      // Curl shins DOWNWARD/BACKWARD under seat pad (rep=0 straight, rep=1 deeply flexed)
      const kneeFlex = 0.12 + rep * 1.56;
      rig.leftKnee.rotation.set(kneeFlex, 0, 0);
      rig.rightKnee.rotation.set(kneeFlex, 0, 0);
      rig.leftFoot.rotation.set(-0.2, 0, 0);
      rig.rightFoot.rotation.set(-0.2, 0, 0);
      rig.leftShoulder.rotation.set(-0.35, 0, -0.18);
      rig.rightShoulder.rotation.set(-0.35, 0, 0.18);
      rig.leftElbow.rotation.set(-0.75, 0, 0);
      rig.rightElbow.rotation.set(-0.75, 0, 0);

      rig.root.updateMatrixWorld(true);
      _vT.set(0, -0.35, -0.055);
      rig.leftKnee.localToWorld(_vT);
      rig.root.worldToLocal(_vT);
      rig.props.legRollerPad.position.set(0, _vT.y, _vT.z);
      break;
    }

    case 'deadlift':
    case 'sumo_deadlift':
    case 'romanian_deadlift': {
      rig.props.barbell.visible = true;
      const isConventional = key === 'deadlift';
      const isSumo = key === 'sumo_deadlift';
      const hinge = (1 - rep) * (isConventional ? 1.18 : isSumo ? 0.96 : 1.08);
      const kneeAngle = (1 - rep) * (isConventional ? 0.82 : isSumo ? 0.92 : 0.24);
      const hipOffY = -0.04 * Math.cos(hinge);
      const hipOffZ = -0.04 * Math.sin(hinge);
      const thighWorld = -kneeAngle * 0.48;
      const shinWorld = thighWorld + kneeAngle;
      rig.pelvis.rotation.x = hinge;
      rig.spine.rotation.x = showMistake ? 0.38 * (1 - rep) : 0.05;
      const stanceOut = isSumo ? 0.34 : 0.04;
      rig.leftHip.rotation.set(thighWorld - hinge, isSumo ? 0.38 : 0, -stanceOut);
      rig.rightHip.rotation.set(thighWorld - hinge, isSumo ? -0.38 : 0, stanceOut);
      rig.leftKnee.rotation.x = kneeAngle;
      rig.rightKnee.rotation.x = kneeAngle;
      rig.leftFoot.rotation.x = -shinWorld;
      rig.rightFoot.rotation.x = -shinWorld;
      const footRelY = hipOffY - 0.44 * Math.cos(thighWorld) - 0.44 * Math.cos(shinWorld);
      const footRelZ = hipOffZ - 0.44 * Math.sin(thighWorld) - 0.44 * Math.sin(shinWorld);
      rig.pelvis.position.set(0, 0.06 - footRelY, -footRelZ);

      rig.root.updateMatrixWorld(true);
      rig.leftShoulder.getWorldPosition(_vS);
      rig.root.worldToLocal(_vS);
      const barY = Math.max(0.17, _vS.y - 0.56);
      const barZ = _vS.z + 0.06;
      rig.props.barbell.position.set(0, barY, barZ);

      const gripX = isSumo ? 0.16 : 0.27;
      solveArmIK(rig, -1, _vTmp.set(-gripX, barY, barZ), _vCableA.set(-0.2, 0.1, -0.95));
      solveArmIK(rig, 1, _vTmp.set(gripX, barY, barZ), _vCableA.set(0.2, 0.1, -0.95));
      break;
    }

    case 'standing_hamstring_stretch': {
      // One heel extended forward on floor, spine flat hinging over extended leg
      rig.pelvis.position.set(0, 0.94, 0);
      rig.pelvis.rotation.x = 0.22 + rep * 0.48;
      rig.leftHip.rotation.set(-0.52 - rep * 0.48, 0, -0.05);
      rig.leftKnee.rotation.set(0.06, 0, 0);
      rig.leftFoot.rotation.set(-0.35, 0, 0);
      rig.rightHip.rotation.set(0.12 - rep * 0.4, 0, 0.05);
      rig.rightKnee.rotation.set(0.25, 0, 0);
      rig.rightFoot.rotation.set(-0.18, 0, 0);
      solveArmIK(rig, -1, _vTmp.set(-0.14, 0.62 - rep * 0.18, 0.45), _vCableA.set(-0.3, 0.2, -0.8));
      solveArmIK(rig, 1, _vTmp.set(0.14, 0.62 - rep * 0.18, 0.45), _vCableA.set(0.3, 0.2, -0.8));
      return 'Peak Contraction';
    }

    case 'lunges':
    case 'goblet_lunge': {
      const frontHip = -0.35 - rep * 0.88;
      const frontKnee = 0.44 + rep * 1.18;
      const frontShin = frontHip + frontKnee;
      const frontFootRelY = -0.04 - 0.44 * Math.cos(frontHip) - 0.44 * Math.cos(frontShin);
      const pelvisY = 0.06 - frontFootRelY;

      rig.pelvis.position.set(0, pelvisY, 0);
      rig.leftHip.rotation.set(frontHip, 0, -0.05);
      rig.leftKnee.rotation.set(frontKnee, 0, 0);
      rig.leftFoot.rotation.set(-frontShin, 0, 0);

      const backHip = 0.32 + rep * 0.36;
      const backKnee = 0.46 + rep * 0.92;
      rig.rightHip.rotation.set(backHip, 0, 0.05);
      rig.rightKnee.rotation.set(backKnee, 0, 0);
      rig.rightFoot.rotation.set(-(backHip + backKnee) + 0.35, 0, 0);

      if (key === 'goblet_lunge') {
        rig.props.kettlebell.visible = true;
        rig.root.updateMatrixWorld(true);
        _vTmp.set(0, 0.14, 0.23);
        rig.chest.localToWorld(_vTmp);
        rig.root.worldToLocal(_vTmp);
        rig.props.kettlebell.position.copy(_vTmp);
        solveArmIK(rig, -1, _vCableA.set(-0.07, _vTmp.y + 0.03, _vTmp.z), _vCableB.set(-0.4, -0.7, -0.3));
        solveArmIK(rig, 1, _vCableA.set(0.07, _vTmp.y + 0.03, _vTmp.z), _vCableB.set(0.4, -0.7, -0.3));
      } else if (!bodyweightOnly) {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
        rig.props.dumbbellL.rotation.y = Math.PI / 2;
        rig.props.dumbbellR.rotation.y = Math.PI / 2;
        rig.leftHand.rotation.set(0, Math.PI / 2, 0);
        rig.rightHand.rotation.set(0, -Math.PI / 2, 0);
      }
      break;
    }

    case 'bulgarian_split_squat': {
      rig.props.bench.visible = true;
      rig.props.bench.position.set(0, 0, -0.58);
      if (!bodyweightOnly) {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
        rig.props.dumbbellL.rotation.y = Math.PI / 2;
        rig.props.dumbbellR.rotation.y = Math.PI / 2;
      }
      // Front leg grounded ahead (z=+0.18), rear foot elevated on flat bench pad behind (y=0.48, z=-0.46)
      const frontHip = -0.34 - rep * 0.92;
      const frontKnee = 0.42 + rep * 1.18;
      const frontShin = frontHip + frontKnee;
      const frontFootRelY = -0.04 - 0.44 * Math.cos(frontHip) - 0.44 * Math.cos(frontShin);
      const pelvisY = 0.06 - frontFootRelY;
      rig.pelvis.position.set(0, pelvisY, 0.14);
      rig.leftHip.rotation.set(frontHip, 0, -0.05);
      rig.leftKnee.rotation.set(frontKnee, 0, 0);
      rig.leftFoot.rotation.set(-frontShin, 0, 0);
      rig.rightHip.rotation.set(0.45 + rep * 0.25, 0, 0.05);
      rig.rightKnee.rotation.set(0.85 + rep * 0.55, 0, 0);
      rig.rightFoot.rotation.set(-0.85, 0, 0);
      break;
    }

    case 'step_up': {
      rig.props.stepBox.visible = true;
      rig.props.stepBox.position.set(0, 0, 0.24);
      // Left foot planted atop stepBox (y=0.23), driving hips up to straight stand and lowering back down
      const lift = rep * 0.22;
      rig.pelvis.position.set(0, 0.96 + lift, 0.18 * rep);
      rig.leftHip.rotation.set(-0.78 * (1 - rep), 0, -0.05);
      rig.leftKnee.rotation.set(0.92 * (1 - rep), 0, 0);
      rig.leftFoot.rotation.set(-0.14 * (1 - rep), 0, 0);
      rig.rightHip.rotation.set(0.18 * (1 - rep), 0, 0.05);
      rig.rightKnee.rotation.set(0.28 * (1 - rep), 0, 0);
      break;
    }

    case 'hip_thrust': {
      rig.props.bench.visible = true;
      rig.props.bench.position.set(0, 0, -0.44);
      rig.props.barbell.visible = true;
      const lift = rep * 0.28;
      const pelvisY = 0.28 + lift;
      const pelvisZ = 0.28 + rep * 0.04;
      const pelvisAngle = -1.36 + rep * 0.54;
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);

      const hipY = pelvisY - 0.04 * Math.cos(pelvisAngle);
      const hipZ = pelvisZ - 0.04 * Math.sin(pelvisAngle);
      const dy = 0.065 - hipY;
      const dz = 0.74 - hipZ;
      const dist = Math.min(0.84, Math.hypot(dy, dz));
      const dir = Math.atan2(-dz, -dy);
      const bend = Math.acos(Math.max(-1, Math.min(1, dist / 0.88)));
      const thighWorld = dir - bend;
      const shinWorld = dir + bend;
      rig.leftHip.rotation.set(thighWorld - pelvisAngle, 0, -0.06);
      rig.rightHip.rotation.set(thighWorld - pelvisAngle, 0, 0.06);
      rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.leftFoot.rotation.set(-shinWorld, 0, 0);
      rig.rightFoot.rotation.set(-shinWorld, 0, 0);

      const barY = pelvisY + 0.08;
      const barZ = pelvisZ + 0.05;
      rig.props.barbell.position.set(0, barY, barZ);
      solveArmIK(rig, -1, _vTmp.set(-0.28, barY, barZ), _vCableA.set(-0.5, 0.2, -0.8));
      solveArmIK(rig, 1, _vTmp.set(0.28, barY, barZ), _vCableA.set(0.5, 0.2, -0.8));
      break;
    }

    case 'glute_bridge':
    case 'single_leg_bridge': {
      rig.props.mat.visible = true;
      const shoulderY = 0.26;
      const shoulderZ = -0.5;
      const pelvisAngle = -1.55 - rep * 0.32;
      const pelvisY = shoulderY - 0.545 * Math.cos(pelvisAngle);
      const pelvisZ = shoulderZ - 0.545 * Math.sin(pelvisAngle);
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.18 * rep : 0;
      rig.neck.rotation.x = rep * 0.45;

      const hipY = pelvisY - 0.04 * Math.cos(pelvisAngle);
      const hipZ = pelvisZ - 0.04 * Math.sin(pelvisAngle);
      const dy = 0.095 - hipY;
      const dz = 0.54 - hipZ;
      const dist = Math.min(0.84, Math.hypot(dy, dz));
      const dir = Math.atan2(-dz, -dy);
      const bend = Math.acos(Math.max(-1, Math.min(1, dist / 0.88)));
      const thighWorld = dir - bend;
      const shinWorld = dir + bend;

      rig.leftHip.rotation.set(thighWorld - pelvisAngle, 0, 0);
      rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.leftFoot.rotation.set(-shinWorld, 0, 0);
      if (key === 'single_leg_bridge') {
        // Right leg extends straight out in line with torso
        rig.rightHip.rotation.set(-0.18, 0, 0.04);
        rig.rightKnee.rotation.set(0.06, 0, 0);
        rig.rightFoot.rotation.set(0, 0, 0);
      } else {
        rig.rightHip.rotation.set(thighWorld - pelvisAngle, 0, 0);
        rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
        rig.rightFoot.rotation.set(-shinWorld, 0, 0);
      }
      rig.leftShoulder.rotation.set(0.04 + rep * 0.14, 0, -0.22);
      rig.rightShoulder.rotation.set(0.04 + rep * 0.14, 0, 0.22);
      break;
    }

    case 'calf_raise': {
      if (!bodyweightOnly) {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
        rig.props.dumbbellL.rotation.y = Math.PI / 2;
        rig.props.dumbbellR.rotation.y = Math.PI / 2;
      }
      const alpha = rep * 0.44;
      const toeLift = -0.059 - (-0.059 * Math.cos(alpha) - 0.1415 * Math.sin(alpha));
      rig.pelvis.position.set(0, 0.98 + toeLift, 0);
      rig.leftFoot.rotation.set(alpha, 0, 0);
      rig.rightFoot.rotation.set(alpha, 0, 0);
      break;
    }

    // ==================== CORE & ABS ====================
    case 'crunch': {
      rig.props.mat.visible = true;
      poseSupineBentLegs(rig, 0.175, -0.02, 0.52);
      rig.spine.rotation.x = rep * 0.62;
      rig.chest.rotation.x = rep * 0.42;
      rig.leftShoulder.rotation.set(-1.6, 0, -0.5);
      rig.rightShoulder.rotation.set(-1.6, 0, 0.5);
      rig.leftElbow.rotation.set(-1.9, 0, 0);
      rig.rightElbow.rotation.set(-1.9, 0, 0);
      break;
    }

    case 'cable_crunch': {
      rig.props.mat.visible = true;
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      rig.props.cableAnchorBar.visible = true;
      rig.props.cableAnchorBar.position.set(0, 2.05, 0.32);
      // Kneeling tall crunching ribs down toward pelvis while holding handles beside temples
      rig.pelvis.position.set(0, 0.56, 0);
      rig.leftKnee.rotation.set(1.55, 0, 0);
      rig.rightKnee.rotation.set(1.55, 0, 0);
      rig.pelvis.rotation.x = 0.12 + rep * 0.48;
      rig.spine.rotation.x = rep * 0.56;
      rig.leftShoulder.rotation.set(-2.05, 0, -0.2);
      rig.rightShoulder.rotation.set(-2.05, 0, 0.2);
      rig.leftElbow.rotation.set(-1.95, 0, 0);
      rig.rightElbow.rotation.set(-1.95, 0, 0);
      rig.root.updateMatrixWorld(true);
      rig.props.cableHandleL.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, -0.05, 2.05, 0.32, _vE, rig);
      rig.props.cableHandleR.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineR, 0.05, 2.05, 0.32, _vE, rig);
      break;
    }

    case 'bicycle_crunch': {
      rig.props.mat.visible = true;
      const twist = Math.sin(phase);
      rig.pelvis.position.set(0, 0.175, -0.04);
      rig.pelvis.rotation.set(-Math.PI / 2, 0, 0);
      rig.spine.rotation.x = 0.42;
      rig.spine.rotation.y = twist * 0.45;
      rig.leftHip.rotation.set(-0.35 - Math.max(0, twist) * 1.15, 0, -0.05);
      rig.leftKnee.rotation.set(0.2 + Math.max(0, twist) * 1.35, 0, 0);
      rig.rightHip.rotation.set(-0.35 - Math.max(0, -twist) * 1.15, 0, 0.05);
      rig.rightKnee.rotation.set(0.2 + Math.max(0, -twist) * 1.35, 0, 0);
      rig.leftShoulder.rotation.set(-1.6, 0, -0.5);
      rig.rightShoulder.rotation.set(-1.6, 0, 0.5);
      rig.leftElbow.rotation.set(-1.9, 0, 0);
      rig.rightElbow.rotation.set(-1.9, 0, 0);
      break;
    }

    case 'plank': {
      rig.props.mat.visible = true;
      const sag = showMistake ? 0.1 : 0;
      const bodyTilt = 1.41 + sag;
      const ankleY = 0.225;
      const ankleZ = -0.84;
      rig.pelvis.position.set(0, ankleY + 0.92 * Math.cos(bodyTilt), ankleZ + 0.92 * Math.sin(bodyTilt));
      rig.pelvis.rotation.set(bodyTilt, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.18 : 0.015 * Math.sin(phase);
      rig.leftShoulder.rotation.set(-1.38, 0, -0.06);
      rig.rightShoulder.rotation.set(-1.38, 0, 0.06);
      rig.leftElbow.rotation.set(-1.58, 0, 0);
      rig.rightElbow.rotation.set(-1.58, 0, 0);
      rig.leftFoot.rotation.set(Math.PI / 2 - bodyTilt, 0, 0);
      rig.rightFoot.rotation.set(Math.PI / 2 - bodyTilt, 0, 0);
      return 'Peak Contraction';
    }

    case 'side_plank': {
      rig.props.mat.visible = true;
      // Lateral side plank bracing on right forearm, legs straight, top arm steady
      rig.pelvis.position.set(0, 0.39 + Math.sin(phase) * 0.012, 0);
      rig.pelvis.rotation.set(0, 0, -1.34);
      rig.spine.rotation.z = 0.04;
      rig.leftFoot.rotation.set(0, 0, 0.25);
      rig.rightFoot.rotation.set(0, 0, 0.25);
      rig.root.updateMatrixWorld(true);
      rig.rightShoulder.getWorldPosition(_vS);
      solveArmIK(rig, 1, _vTmp.set(_vS.x + 0.04, 0.075, 0.14), _vCableA.set(0.55, 0.06, -0.55));
      rig.leftShoulder.rotation.set(0, 0, -0.15);
      return 'Peak Contraction';
    }

    case 'mountain_climber': {
      rig.props.mat.visible = true;
      const bodyTilt = 1.24;
      const ankleY = 0.21;
      const ankleZ = -0.84;
      rig.pelvis.position.set(0, ankleY + 0.92 * Math.cos(bodyTilt), ankleZ + 0.92 * Math.sin(bodyTilt));
      rig.pelvis.rotation.set(bodyTilt, 0, 0);
      const drive = Math.sin(phase * 1.45);
      const driveL = Math.max(0, drive);
      const driveR = Math.max(0, -drive);
      rig.leftHip.rotation.set(-driveL * 1.26, 0, -0.05);
      rig.leftKnee.rotation.set(driveL * 1.48, 0, 0);
      rig.leftFoot.rotation.set(Math.PI / 2 - bodyTilt - driveL * 0.22, 0, 0);
      rig.rightHip.rotation.set(-driveR * 1.26, 0, 0.05);
      rig.rightKnee.rotation.set(driveR * 1.48, 0, 0);
      rig.rightFoot.rotation.set(Math.PI / 2 - bodyTilt - driveR * 0.22, 0, 0);
      rig.root.updateMatrixWorld(true);
      rig.leftShoulder.getWorldPosition(_vS);
      solveArmIK(rig, -1, _vTmp.set(-0.24, 0.065, _vS.z + 0.04), _vCableA.set(-0.35, 0.35, -0.85));
      solveArmIK(rig, 1, _vTmp.set(0.24, 0.065, _vS.z + 0.04), _vCableA.set(0.35, 0.35, -0.85));
      break;
    }

    case 'shoulder_tap': {
      rig.props.mat.visible = true;
      const bodyTilt = 1.24;
      rig.pelvis.position.set(0, 0.165 + 0.92 * Math.cos(bodyTilt), -0.84 + 0.92 * Math.sin(bodyTilt));
      rig.pelvis.rotation.set(bodyTilt, 0, 0);
      rig.leftFoot.rotation.set(Math.PI / 2 - bodyTilt, 0, 0);
      rig.rightFoot.rotation.set(Math.PI / 2 - bodyTilt, 0, 0);
      rig.root.updateMatrixWorld(true);
      rig.leftShoulder.getWorldPosition(_vS);
      rig.rightShoulder.getWorldPosition(_vT);
      const tapL = Math.max(0, Math.sin(phase));
      const tapR = Math.max(0, -Math.sin(phase));
      if (tapL > 0.25) {
        solveArmIK(rig, -1, _vTmp.set(0.18, _vT.y - 0.04, _vT.z), _vCableA.set(-0.3, 0.2, -0.8));
        solveArmIK(rig, 1, _vTmp.set(0.24, 0.065, _vT.z + 0.04), _vCableA.set(0.35, 0.35, -0.85));
      } else if (tapR > 0.25) {
        solveArmIK(rig, -1, _vTmp.set(-0.24, 0.065, _vS.z + 0.04), _vCableA.set(-0.35, 0.35, -0.85));
        solveArmIK(rig, 1, _vTmp.set(-0.18, _vS.y - 0.04, _vS.z), _vCableA.set(0.3, 0.2, -0.8));
      } else {
        solveArmIK(rig, -1, _vTmp.set(-0.24, 0.065, _vS.z + 0.04), _vCableA.set(-0.35, 0.35, -0.85));
        solveArmIK(rig, 1, _vTmp.set(0.24, 0.065, _vT.z + 0.04), _vCableA.set(0.35, 0.35, -0.85));
      }
      break;
    }

    case 'bird_dog':
    case 'cat_cow': {
      rig.props.mat.visible = true;
      // Quadruped tabletop: pelvis at y=0.52, knees under hips (y=0.06..0.52), hands under shoulders
      rig.pelvis.position.set(0, 0.51, -0.14);
      rig.pelvis.rotation.set(Math.PI / 2, 0, 0);
      if (key === 'cat_cow') {
        const wave = Math.sin(phase);
        rig.spine.rotation.x = wave * 0.36;
        rig.chest.rotation.x = wave * 0.28;
        rig.neck.rotation.x = -wave * 0.28;
        rig.leftHip.rotation.set(-0.08, 0, -0.08);
        rig.rightHip.rotation.set(-0.08, 0, 0.08);
        rig.leftKnee.rotation.set(1.52, 0, 0);
        rig.rightKnee.rotation.set(1.52, 0, 0);
        rig.root.updateMatrixWorld(true);
        rig.leftShoulder.getWorldPosition(_vS);
        solveArmIK(rig, -1, _vTmp.set(-0.21, 0.055, _vS.z), _vCableA.set(-0.3, 0.3, -0.8));
        solveArmIK(rig, 1, _vTmp.set(0.21, 0.055, _vS.z), _vCableA.set(0.3, 0.3, -0.8));
      } else {
        const reach = Math.max(0, Math.sin(phase));
        const alt = Math.max(0, -Math.sin(phase));
        rig.leftHip.rotation.set(-0.08 - alt * 1.48, 0, -0.06);
        rig.leftKnee.rotation.set(1.52 - alt * 1.44, 0, 0);
        rig.rightHip.rotation.set(-0.08 - reach * 1.48, 0, 0.06);
        rig.rightKnee.rotation.set(1.52 - reach * 1.44, 0, 0);
        rig.root.updateMatrixWorld(true);
        rig.leftShoulder.getWorldPosition(_vS);
        rig.rightShoulder.getWorldPosition(_vT);
        if (reach > 0.1) {
          solveArmIK(rig, -1, _vTmp.set(-0.18, 0.52, _vS.z + reach * 0.54), _vCableA.set(-0.2, -0.7, 0.1));
          solveArmIK(rig, 1, _vTmp.set(0.21, 0.055, _vT.z), _vCableA.set(0.3, 0.3, -0.8));
        } else {
          solveArmIK(rig, -1, _vTmp.set(-0.21, 0.055, _vS.z), _vCableA.set(-0.3, 0.3, -0.8));
          solveArmIK(rig, 1, _vTmp.set(0.18, 0.52, _vT.z + alt * 0.54), _vCableA.set(0.2, -0.7, 0.1));
        }
      }
      break;
    }

    case 'hanging_leg_raise': {
      rig.props.pullupBar.visible = true;
      rig.pelvis.position.set(0, 1.32, 0);
      const swing = showMistake ? Math.sin(phase) * 0.25 : 0;
      rig.pelvis.rotation.x = -rep * 0.32 + swing;
      rig.leftHip.rotation.set(-rep * 1.72, 0, 0);
      rig.rightHip.rotation.set(-rep * 1.72, 0, 0);
      rig.leftKnee.rotation.set(0.35, 0, 0);
      rig.rightKnee.rotation.set(0.35, 0, 0);
      solveArmIK(rig, -1, _vTmp.set(-0.3, 2.38, 0), _vCableA.set(-0.4, -0.5, -0.4));
      solveArmIK(rig, 1, _vTmp.set(0.3, 2.38, 0), _vCableA.set(0.4, -0.5, -0.4));
      break;
    }

    case 'lying_leg_raise': {
      rig.props.mat.visible = true;
      rig.pelvis.position.set(0, 0.175, -0.06);
      rig.pelvis.rotation.set(-Math.PI / 2, 0, 0);
      rig.leftShoulder.rotation.set(0.06, 0, -0.18);
      rig.rightShoulder.rotation.set(0.06, 0, 0.18);
      const legRaiseAngle = -0.16 - rep * 1.32;
      rig.leftHip.rotation.set(legRaiseAngle, 0, 0);
      rig.rightHip.rotation.set(legRaiseAngle, 0, 0);
      rig.leftKnee.rotation.set(showMistake ? 0.55 : 0.08, 0, 0);
      rig.rightKnee.rotation.set(showMistake ? 0.55 : 0.08, 0, 0);
      break;
    }

    case 'dead_bug': {
      rig.props.mat.visible = true;
      rig.pelvis.position.set(0, 0.175, -0.04);
      rig.pelvis.rotation.set(-Math.PI / 2, 0, 0);
      const reach = Math.max(0, Math.sin(phase));
      const alt = Math.max(0, -Math.sin(phase));
      // Tabletop knees held 90 deg; alternating legs extend straight low over mat while opposite arm reaches back
      rig.leftHip.rotation.set(-1.5 + alt * 1.25, 0, -0.06);
      rig.leftKnee.rotation.set(1.48 - alt * 1.38, 0, 0);
      rig.rightHip.rotation.set(-1.5 + reach * 1.25, 0, 0.06);
      rig.rightKnee.rotation.set(1.48 - reach * 1.38, 0, 0);
      rig.leftShoulder.rotation.set(-1.55 - reach * 1.38, 0, -0.1);
      rig.rightShoulder.rotation.set(-1.55 - alt * 1.38, 0, 0.1);
      break;
    }

    case 'hollow_hold': {
      rig.props.mat.visible = true;
      rig.pelvis.position.set(0, 0.17, -0.04);
      rig.pelvis.rotation.set(-Math.PI / 2, 0, 0);
      const breathe = Math.sin(phase) * 0.025;
      rig.spine.rotation.x = 0.24 + breathe;
      rig.chest.rotation.x = 0.18;
      // Straight legs and arms hovered above floor in taut banana-hollow curve
      rig.leftHip.rotation.set(-0.42 - breathe, 0, 0);
      rig.rightHip.rotation.set(-0.42 - breathe, 0, 0);
      rig.leftShoulder.rotation.set(-2.65, 0, -0.08);
      rig.rightShoulder.rotation.set(-2.65, 0, 0.08);
      return 'Peak Contraction';
    }

    case 'russian_twist': {
      rig.props.mat.visible = true;
      if (!bodyweightOnly) {
        rig.props.kettlebell.visible = true;
      }
      const twist = Math.sin(phase) * 0.72;
      const pelvisAngle = -0.52;
      rig.pelvis.position.set(0, 0.19, 0);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);
      const thighWorld = -2.25;
      const shinWorld = -0.82;
      rig.leftHip.rotation.set(thighWorld - pelvisAngle, 0, -0.08);
      rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.leftFoot.rotation.set(-shinWorld + 0.3, 0, 0);
      rig.rightHip.rotation.set(thighWorld - pelvisAngle, 0, 0.08);
      rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.rightFoot.rotation.set(-shinWorld + 0.3, 0, 0);
      rig.spine.rotation.y = twist;

      rig.root.updateMatrixWorld(true);
      rig.chest.getWorldPosition(_vS);
      rig.root.worldToLocal(_vS);
      const kbX = Math.sin(twist) * 0.22;
      const kbY = _vS.y + 0.02;
      const kbZ = _vS.z + 0.28;
      rig.props.kettlebell.position.set(kbX, kbY, kbZ);
      solveArmIK(rig, -1, _vTmp.set(kbX - 0.045, kbY, kbZ), _vCableA.set(-0.4, -0.7, -0.3));
      solveArmIK(rig, 1, _vTmp.set(kbX + 0.045, kbY, kbZ), _vCableA.set(0.4, -0.7, -0.3));
      break;
    }

    case 'cable_woodchopper': {
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      rig.props.cableAnchorBar.visible = true;
      rig.props.cableAnchorBar.position.set(-0.92, 1.85, 0.28);
      const chop = rep;
      rig.spine.rotation.y = -0.45 + chop * 1.1;
      rig.spine.rotation.x = 0.08 + chop * 0.14;
      const handX = -0.34 + chop * 0.68;
      const handY = 1.56 - chop * 0.68;
      const handZ = 0.34;
      solveArmIK(rig, -1, _vTmp.set(handX - 0.04, handY, handZ), _vCableA.set(-0.5, -0.5, -0.4));
      solveArmIK(rig, 1, _vTmp.set(handX + 0.04, handY, handZ), _vCableA.set(0.5, -0.5, -0.4));
      rig.root.updateMatrixWorld(true);
      rig.props.cableHandleL.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, -0.92, 1.85, 0.28, _vE, rig);
      break;
    }

    case 'thoracic_rotation': {
      rig.props.mat.visible = true;
      // Quadruped T-spine rotation: left hand planted on mat, chest & right arm rotate cleanly upward
      rig.pelvis.position.set(0, 0.51, -0.14);
      rig.pelvis.rotation.set(Math.PI / 2, 0, 0);
      rig.leftHip.rotation.set(-0.08, 0, -0.08);
      rig.rightHip.rotation.set(-0.08, 0, 0.08);
      rig.leftKnee.rotation.set(1.52, 0, 0);
      rig.rightKnee.rotation.set(1.52, 0, 0);
      rig.spine.rotation.y = -rep * 0.42;
      rig.chest.rotation.y = -rep * 0.48;
      rig.neck.rotation.y = -rep * 0.25;
      rig.root.updateMatrixWorld(true);
      rig.leftShoulder.getWorldPosition(_vS);
      solveArmIK(rig, -1, _vTmp.set(-0.2, 0.055, _vS.z), _vCableA.set(-0.3, 0.3, -0.8));
      rig.rightShoulder.rotation.set(0.1, 0, 0.28 + rep * 2.15);
      rig.rightElbow.rotation.set(-0.22 - (1 - rep) * 0.85, 0, 0);
      break;
    }

    case 'band_pallof_press': {
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      rig.props.cableAnchorBar.visible = true;
      rig.props.cableAnchorBar.position.set(-0.98, 1.26, 0.2);
      // Athletic quarter squat resisting lateral pull while pressing hands forward from chest
      rig.leftHip.rotation.set(-0.24, 0, -0.1);
      rig.rightHip.rotation.set(-0.24, 0, 0.1);
      rig.leftKnee.rotation.set(0.32, 0, 0);
      rig.rightKnee.rotation.set(0.32, 0, 0);
      rig.pelvis.position.set(0, 0.94, 0);
      const pressZ = 0.22 + rep * 0.36;
      solveArmIK(rig, -1, _vTmp.set(-0.04, 1.24, pressZ), _vCableA.set(-0.4, -0.5, -0.4));
      solveArmIK(rig, 1, _vTmp.set(0.04, 1.24, pressZ), _vCableA.set(0.4, -0.5, -0.4));
      rig.root.updateMatrixWorld(true);
      rig.props.cableHandleL.getWorldPosition(_vE);
      updateCableSegment(rig.props.cableLineL, -0.98, 1.26, 0.2, _vE, rig);
      break;
    }

    // ==================== KETTLEBELL, CONDITIONING & STRETCH ====================
    case 'kettlebell_swing': {
      rig.props.kettlebell.visible = true;
      const hinge = (1 - rep) * 0.88;
      const kneeAngle = (1 - rep) * 0.35;
      const thighWorld = -kneeAngle * 0.48;
      const shinWorld = thighWorld + kneeAngle;
      rig.pelvis.rotation.x = hinge;
      rig.leftHip.rotation.x = thighWorld - hinge;
      rig.rightHip.rotation.x = thighWorld - hinge;
      rig.leftKnee.rotation.x = kneeAngle;
      rig.rightKnee.rotation.x = kneeAngle;
      rig.leftFoot.rotation.x = -shinWorld;
      rig.rightFoot.rotation.x = -shinWorld;
      const footRelY = -0.04 * Math.cos(hinge) - 0.44 * Math.cos(thighWorld) - 0.44 * Math.cos(shinWorld);
      const footRelZ = -0.04 * Math.sin(hinge) - 0.44 * Math.sin(thighWorld) - 0.44 * Math.sin(shinWorld);
      rig.pelvis.position.set(0, 0.06 - footRelY, -footRelZ);

      rig.root.updateMatrixWorld(true);
      rig.leftShoulder.getWorldPosition(_vS);
      rig.root.worldToLocal(_vS);
      const swingAngle = 0.24 + rep * 1.28;
      const armReach = 0.53;
      const kbY = _vS.y - armReach * Math.cos(swingAngle);
      const kbZ = _vS.z + armReach * Math.sin(swingAngle);
      rig.props.kettlebell.position.set(0, kbY, kbZ);
      rig.props.kettlebell.rotation.x = -swingAngle;
      rig.root.updateMatrixWorld(true);

      _vTmp.set(-0.036, 0.05, 0);
      rig.props.kettlebell.localToWorld(_vTmp);
      rig.root.worldToLocal(_vTmp);
      solveArmIK(rig, -1, _vTmp, _vCableA.set(-0.25, -0.6, -0.7));

      _vTmp.set(0.036, 0.05, 0);
      rig.props.kettlebell.localToWorld(_vTmp);
      rig.root.worldToLocal(_vTmp);
      solveArmIK(rig, 1, _vTmp, _vCableA.set(0.25, -0.6, -0.7));
      break;
    }

    case 'thruster': {
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      // Cycle split: bottom squat -> upright press overhead
      const squatPhase = Math.max(0, 1 - rep * 1.8);
      const pressPhase = Math.max(0, (rep - 0.45) / 0.55);
      const hipFlex = squatPhase * 1.22;
      const kneeBend = squatPhase * 1.88;
      const shinAng = kneeBend - hipFlex;
      rig.pelvis.position.set(0, 0.1 + 0.44 * Math.cos(hipFlex) + 0.44 * Math.cos(shinAng), -(0.44 * Math.sin(hipFlex) - 0.44 * Math.sin(shinAng)));
      rig.leftHip.rotation.set(-hipFlex, 0, -0.1);
      rig.rightHip.rotation.set(-hipFlex, 0, 0.1);
      rig.leftKnee.rotation.set(kneeBend, 0, 0);
      rig.rightKnee.rotation.set(kneeBend, 0, 0);
      rig.leftFoot.rotation.set(-shinAng, 0, 0);
      rig.rightFoot.rotation.set(-shinAng, 0, 0);
      rig.spine.rotation.x = squatPhase * 0.2;
      rig.root.updateMatrixWorld(true);
      rig.leftShoulder.getWorldPosition(_vS);
      rig.root.worldToLocal(_vS);
      const pressY = _vS.y + 0.06 + pressPhase * 0.46;
      solveArmIK(rig, -1, _vTmp.set(-0.22, pressY, _vS.z + 0.08), _vCableA.set(-0.4, -0.7, 0.5));
      solveArmIK(rig, 1, _vTmp.set(0.22, pressY, _vS.z + 0.08), _vCableA.set(0.4, -0.7, 0.5));
      break;
    }

    case 'kb_clean_press': {
      rig.props.kettlebell.visible = true;
      const cleanPhase = Math.min(1, rep * 2);
      const pressPhase = Math.max(0, (rep - 0.5) * 2);
      const hinge = (1 - cleanPhase) * 0.56;
      rig.pelvis.rotation.x = hinge;
      rig.pelvis.position.set(0, 0.96 - (1 - cleanPhase) * 0.08, 0);
      const kbY = 0.72 + cleanPhase * 0.68 + pressPhase * 0.52;
      const kbZ = 0.18 - cleanPhase * 0.04;
      rig.props.kettlebell.position.set(0.18, kbY, kbZ);
      solveArmIK(rig, 1, _vTmp.set(0.18, kbY + 0.04, kbZ), _vCableA.set(0.35, -0.7, 0.4));
      break;
    }

    case 'burpee': {
      rig.props.mat.visible = true;
      const norm = ((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      if (norm < Math.PI * 0.65) {
        // Squat down & plant hands on mat
        const d = norm / (Math.PI * 0.65);
        rig.pelvis.position.set(0, 0.96 - d * 0.52, -d * 0.18);
        rig.leftHip.rotation.set(-d * 1.35, 0, -0.1);
        rig.rightHip.rotation.set(-d * 1.35, 0, 0.1);
        rig.leftKnee.rotation.set(d * 1.85, 0, 0);
        rig.rightKnee.rotation.set(d * 1.85, 0, 0);
        rig.spine.rotation.x = d * 0.65;
        solveArmIK(rig, -1, _vTmp.set(-0.24, 0.08 + (1 - d) * 0.6, 0.25), _vCableA.set(-0.4, 0.2, -0.8));
        solveArmIK(rig, 1, _vTmp.set(0.24, 0.08 + (1 - d) * 0.6, 0.25), _vCableA.set(0.4, 0.2, -0.8));
      } else if (norm < Math.PI * 1.45) {
        // Plank / pushup dip
        const dip = Math.sin(((norm - Math.PI * 0.65) / (Math.PI * 0.8)) * Math.PI);
        const bodyTilt = 1.24 + dip * 0.2;
        rig.pelvis.position.set(0, 0.165 + 0.92 * Math.cos(bodyTilt), -0.84 + 0.92 * Math.sin(bodyTilt));
        rig.pelvis.rotation.set(bodyTilt, 0, 0);
        rig.leftFoot.rotation.set(Math.PI / 2 - bodyTilt, 0, 0);
        rig.rightFoot.rotation.set(Math.PI / 2 - bodyTilt, 0, 0);
        rig.root.updateMatrixWorld(true);
        rig.leftShoulder.getWorldPosition(_vS);
        solveArmIK(rig, -1, _vTmp.set(-0.27, 0.065, _vS.z + 0.04), _vCableA.set(-0.45, 0.3, -0.85));
        solveArmIK(rig, 1, _vTmp.set(0.27, 0.065, _vS.z + 0.04), _vCableA.set(0.45, 0.3, -0.85));
      } else {
        // Jump / stand reach overhead
        const jump = Math.sin(((norm - Math.PI * 1.45) / (Math.PI * 0.55)) * Math.PI);
        rig.pelvis.position.set(0, 0.98 + jump * 0.24, 0);
        rig.leftShoulder.rotation.set(-jump * 2.85, 0, -0.14);
        rig.rightShoulder.rotation.set(-jump * 2.85, 0, 0.14);
      }
      break;
    }

    case 'high_knees': {
      const stride = Math.sin(phase * 1.8);
      const liftL = Math.max(0, stride);
      const liftR = Math.max(0, -stride);
      rig.pelvis.position.set(0, 0.97 + Math.abs(stride) * 0.035, 0);
      rig.leftHip.rotation.set(-liftL * 1.52 + liftR * 0.14, 0, -0.05);
      rig.leftKnee.rotation.set(liftL * 1.62 + 0.12, 0, 0);
      rig.rightHip.rotation.set(-liftR * 1.52 + liftL * 0.14, 0, 0.05);
      rig.rightKnee.rotation.set(liftR * 1.62 + 0.12, 0, 0);
      // Pumping athletic runner arms opposite legs
      rig.leftShoulder.rotation.set(-0.65 + stride * 0.72, 0, -0.14);
      rig.rightShoulder.rotation.set(-0.65 - stride * 0.72, 0, 0.14);
      rig.leftElbow.rotation.set(-1.45, 0, 0);
      rig.rightElbow.rotation.set(-1.45, 0, 0);
      break;
    }

    case 'jumping_jacks': {
      const open = rep;
      const hop = Math.sin(phase) > 0 ? Math.sin(phase) * 0.08 : 0;
      rig.pelvis.position.set(0, 0.98 + hop, 0);
      rig.leftHip.rotation.set(0, 0, -0.04 - open * 0.34);
      rig.rightHip.rotation.set(0, 0, 0.04 + open * 0.34);
      rig.leftKnee.rotation.set(0.08 + (1 - open) * 0.12, 0, 0);
      rig.rightKnee.rotation.set(0.08 + (1 - open) * 0.12, 0, 0);
      // Arms sweep laterally all the way overhead cleanly (no dumbbells!)
      rig.leftShoulder.rotation.set(-0.08, 0, -0.14 - open * 2.65);
      rig.rightShoulder.rotation.set(-0.08, 0, 0.14 + open * 2.65);
      rig.leftElbow.rotation.set(-0.18, 0, 0);
      rig.rightElbow.rotation.set(-0.18, 0, 0);
      break;
    }

    case 'worlds_greatest_stretch': {
      rig.props.mat.visible = true;
      // Deep runner's lunge: front left foot flat on mat, right leg extended back, right hand planted, left arm opens skyward
      const pelvisAngle = 0.68;
      const leftThighWorld = -1.24;
      const leftShinWorld = 0.05;
      const rightThighWorld = 0.86;
      const rightKneeAngle = 0.22;
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);
      rig.leftHip.rotation.set(leftThighWorld - pelvisAngle, 0, -0.14);
      rig.leftKnee.rotation.set(leftShinWorld - leftThighWorld, 0, 0);
      rig.leftFoot.rotation.set(-leftShinWorld, 0, 0);
      rig.rightHip.rotation.set(rightThighWorld - pelvisAngle, 0, 0.08);
      rig.rightKnee.rotation.set(rightKneeAngle, 0, 0);
      rig.rightFoot.rotation.set(-(rightThighWorld + rightKneeAngle) + 0.55, 0, 0);
      const footRelY =
        -0.04 * Math.cos(pelvisAngle) - 0.44 * Math.cos(leftThighWorld) - 0.44 * Math.cos(leftShinWorld);
      rig.pelvis.position.set(0, 0.065 - footRelY, -0.06);
      rig.spine.rotation.y = rep * 0.45;
      rig.chest.rotation.y = rep * 0.42;
      rig.root.updateMatrixWorld(true);
      rig.rightShoulder.getWorldPosition(_vS);
      solveArmIK(rig, 1, _vTmp.set(0.16, 0.065, Math.min(0.45, _vS.z + 0.05)), _vCableA.set(0.25, 0.3, -0.8));
      rig.leftShoulder.rotation.set(-0.35, 0, -0.35 - rep * 2.15);
      rig.leftElbow.rotation.set(-0.2 - (1 - rep) * 0.5, 0, 0);
      break;
    }

    default: {
      rig.chest.position.y = 0.24 + Math.sin(timeSec * 2) * 0.004;
      rig.leftShoulder.rotation.z = -0.12 - Math.sin(timeSec * 2) * 0.02;
      rig.rightShoulder.rotation.z = 0.12 + Math.sin(timeSec * 2) * 0.02;
      return 'Starting Position';
    }
  }

  return getPhaseFromCycle(phase);
}
