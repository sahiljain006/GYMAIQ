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
 * Analytic zero-GC 2-bone arm IK solver in rig.root local space (converted cleanly to world).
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

  // Perpendicular pole direction where elbow tip (-Z of upper arm) should point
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

  // Upper arm direction (shoulder -> elbow)
  _vUDir.copy(_vDir).multiplyScalar(cosAlpha).addScaledVector(_vPolePerp, sinAlpha).normalize();

  // Elbow world position and forearm direction
  _vE.copy(_vS).addScaledVector(_vUDir, L_UPPER);
  _vTmp.copy(_vS).addScaledVector(_vDir, d);
  _vFDir.subVectors(_vTmp, _vE);
  if (_vFDir.lengthSq() < 1e-7) {
    _vFDir.copy(_vUDir);
  } else {
    _vFDir.normalize();
  }

  // Basis for shoulder where local -Y = uDir and local +Z faces inner elbow crease (toward fDir)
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
      rig.props.dumbbellL.visible = !bodyweightOnly;
      rig.props.dumbbellR.visible = !bodyweightOnly;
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
      rig.props.dumbbellL.visible = !bodyweightOnly;
      rig.props.dumbbellR.visible = !bodyweightOnly;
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
      // Supine on flat bench (pad top at y = 0.48), knees bent cleanly over bench edge, feet flat on floor
      const pelvisY = 0.565;
      const pelvisZ = 0.16;
      const pelvisAngle = -Math.PI / 2;
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);
      const thighWorld = -1.42;
      const shinWorld = 0.0;
      rig.leftHip.rotation.set(thighWorld - pelvisAngle, 0, -0.08);
      rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.leftFoot.rotation.set(-shinWorld, 0, 0);
      rig.rightHip.rotation.set(thighWorld - pelvisAngle, 0, 0.08);
      rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.rightFoot.rotation.set(-shinWorld, 0, 0);

      const pressHeight = 0.68 + rep * 0.34;
      const barZ = -0.32;
      rig.props.barbell.position.set(0, pressHeight, barZ);

      const flareX = showMistake ? 1.15 : 0.58;
      solveArmIK(rig, -1, _vTmp.set(-0.35, pressHeight, barZ), _vCableA.set(-flareX, -0.78, 0.35));
      solveArmIK(rig, 1, _vTmp.set(0.35, pressHeight, barZ), _vCableA.set(flareX, -0.78, 0.35));
      break;
    }

    case 'incline_db_press': {
      rig.props.inclineBench.visible = true;
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      // Seated on incline seat pad, thighs sloping slightly down, feet flat on floor
      const pelvisY = 0.59;
      const pelvisZ = 0.16;
      const pelvisAngle = -0.98;
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);
      const thighWorld = -1.42;
      const shinWorld = 0.0;
      rig.leftHip.rotation.set(thighWorld - pelvisAngle, 0, -0.08);
      rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.leftFoot.rotation.set(-shinWorld, 0, 0);
      rig.rightHip.rotation.set(thighWorld - pelvisAngle, 0, 0.08);
      rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.rightFoot.rotation.set(-shinWorld, 0, 0);

      const handY = 1.01 + rep * 0.34;
      const handZ = -0.18 + rep * 0.05;
      const handX = 0.28 - rep * 0.11;
      solveArmIK(rig, -1, _vTmp.set(-handX, handY, handZ), _vCableA.set(-0.65, -0.75, 0.25));
      solveArmIK(rig, 1, _vTmp.set(handX, handY, handZ), _vCableA.set(0.65, -0.75, 0.25));
      break;
    }

    case 'floor_press': {
      rig.props.mat.visible = true;
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      const pelvisAngle = -1.55;
      const pelvisY = 0.175;
      const pelvisZ = 0.04;
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);

      const hipY = pelvisY - 0.04 * Math.cos(pelvisAngle);
      const hipZ = pelvisZ - 0.04 * Math.sin(pelvisAngle);
      const ankleY = 0.095;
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
      // Place ankle at 0.165 and orient foot toes straight onto the mat (y = 0.022)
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

    case 'pike_pushup': {
      rig.props.mat.visible = true;
      const dip = rep * 0.15;
      rig.pelvis.position.set(0, 0.86 - dip * 0.35, -0.18);
      rig.pelvis.rotation.set(2.12, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.22 : 0.05;
      // Legs straight back to grounded feet on mat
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

    case 'overhead_press': {
      rig.props.dumbbellL.visible = !bodyweightOnly;
      rig.props.dumbbellR.visible = !bodyweightOnly;
      rig.props.dumbbellL.rotation.y = Math.PI / 2;
      rig.props.dumbbellR.rotation.y = Math.PI / 2;
      rig.spine.rotation.x = showMistake ? -0.28 : 0;
      const pressY = 1.46 + rep * 0.48;
      const pressX = 0.28 - rep * 0.11;
      solveArmIK(rig, -1, _vTmp.set(-pressX, pressY, 0.12), _vCableA.set(-0.45, -0.75, 0.55));
      solveArmIK(rig, 1, _vTmp.set(pressX, pressY, 0.12), _vCableA.set(0.45, -0.75, 0.55));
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

    case 'skull_crusher': {
      rig.props.bench.visible = true;
      rig.props.dumbbellL.visible = true;
      rig.props.dumbbellR.visible = true;
      const pelvisY = 0.565;
      const pelvisZ = 0.16;
      const pelvisAngle = -Math.PI / 2;
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);
      const thighWorld = -1.42;
      const shinWorld = 0.0;
      rig.leftHip.rotation.set(thighWorld - pelvisAngle, 0, -0.08);
      rig.leftKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.leftFoot.rotation.set(-shinWorld, 0, 0);
      rig.rightHip.rotation.set(thighWorld - pelvisAngle, 0, 0.08);
      rig.rightKnee.rotation.set(shinWorld - thighWorld, 0, 0);
      rig.rightFoot.rotation.set(-shinWorld, 0, 0);

      rig.leftShoulder.rotation.set(-1.75, 0, -0.1);
      rig.rightShoulder.rotation.set(-1.75, 0, 0.1);
      rig.leftElbow.rotation.set(-1.65 + rep * 1.52, 0, 0);
      rig.rightElbow.rotation.set(-1.65 + rep * 1.52, 0, 0);
      break;
    }

    case 'lat_pulldown': {
      rig.props.barbell.visible = true;
      rig.props.cableAnchorBar.visible = true;
      rig.props.cableAnchorBar.position.set(0, 2.28, 0.12);

      // Seated on lat machine pad with feet flat on floor
      rig.pelvis.position.set(0, 0.60, 0);
      rig.leftHip.rotation.set(-1.42, 0, -0.08);
      rig.leftKnee.rotation.set(1.42, 0, 0);
      rig.leftFoot.rotation.set(0, 0, 0);
      rig.rightHip.rotation.set(-1.42, 0, 0.08);
      rig.rightKnee.rotation.set(1.42, 0, 0);
      rig.rightFoot.rotation.set(0, 0, 0);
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

    case 'pullup': {
      rig.props.pullupBar.visible = true;
      const lift = rep * 0.34;
      rig.pelvis.position.set(0, 1.32 + lift, -0.04 - rep * 0.05);
      rig.leftKnee.rotation.x = 0.56;
      rig.rightKnee.rotation.x = 0.56;
      rig.spine.rotation.x = -0.06 - rep * 0.06;

      // Keep both hands rock-solid on the stationary pull-up bar (y = 2.38, z = 0)
      solveArmIK(rig, -1, _vTmp.set(-0.34, 2.38, 0), _vCableA.set(-0.5, -0.6, -0.4));
      solveArmIK(rig, 1, _vTmp.set(0.34, 2.38, 0), _vCableA.set(0.5, -0.6, -0.4));
      break;
    }

    case 'barbell_row': {
      rig.props.barbell.visible = true;
      const hipBend = showMistake ? 0.42 : 0.82;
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

    case 'seated_cable_row':
    case 'resistance_band_row': {
      rig.props.mat.visible = true;
      rig.props.cableHandleL.visible = true;
      rig.props.cableHandleR.visible = true;
      rig.props.cableAnchorBar.visible = true;
      rig.props.cableAnchorBar.position.set(0, 0.28, 1.18);
      const pelvisY = 0.19;
      rig.pelvis.position.set(0, pelvisY, 0);
      const hipY = pelvisY - 0.04;
      const ankleY = 0.095;
      const ankleZ = 0.80;
      const dy = ankleY - hipY;
      const dz = ankleZ;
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
      rig.props.legPressSled.position.set(0, 0.58 + press * 0.15, 0.76 + press * 0.25);
      break;
    }

    case 'back_squat':
    case 'goblet_squat': {
      const squat = rep * 1.28;
      const hipFlex = squat;
      const kneeBend = squat * 1.54;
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
      const spineTilt = 0.24 * rep + (showMistake ? 0.32 * rep : 0);
      rig.spine.rotation.x = spineTilt;

      rig.root.updateMatrixWorld(true);

      if (key === 'back_squat') {
        rig.props.barbell.visible = true;
        // Exact upper-trap shelf behind neck in world space
        _vTmp.set(0, 0.24, -0.125);
        rig.chest.localToWorld(_vTmp);
        rig.root.worldToLocal(_vTmp);
        const barY = _vTmp.y;
        const barZ = _vTmp.z;
        rig.props.barbell.position.set(0, barY, barZ);

        solveArmIK(rig, -1, _vCableA.set(-0.36, barY, barZ), _vCableB.set(-0.45, -0.7, -0.55));
        solveArmIK(rig, 1, _vCableA.set(0.36, barY, barZ), _vCableB.set(0.45, -0.7, -0.55));
      } else if (bodyweightOnly) {
        solveArmIK(
          rig,
          -1,
          _vTmp.set(-0.08, pelvisY + 0.32, pelvisZ + 0.38),
          _vCableB.set(-0.35, -0.7, -0.45)
        );
        solveArmIK(
          rig,
          1,
          _vTmp.set(0.08, pelvisY + 0.32, pelvisZ + 0.38),
          _vCableB.set(0.35, -0.7, -0.45)
        );
      } else {
        // Centered vertical goblet dumbbell held against upper chest by both hands
        rig.props.gobletDumbbell.visible = true;
        _vTmp.set(0, 0.14, 0.235);
        rig.chest.localToWorld(_vTmp);
        rig.root.worldToLocal(_vTmp);
        rig.props.gobletDumbbell.position.copy(_vTmp);
        rig.props.gobletDumbbell.rotation.set(spineTilt * 0.6, 0, 0);

        const gobY = _vTmp.y + 0.055;
        const gobZ = _vTmp.z;
        solveArmIK(rig, -1, _vCableA.set(-0.085, gobY, gobZ), _vCableB.set(-0.38, -0.8, -0.35));
        solveArmIK(rig, 1, _vCableA.set(0.085, gobY, gobZ), _vCableB.set(0.38, -0.8, -0.35));
      }
      break;
    }

    case 'deadlift':
    case 'romanian_deadlift': {
      rig.props.barbell.visible = true;
      const isConventional = key === 'deadlift';
      const hinge = (1 - rep) * (isConventional ? 1.18 : 1.08);
      const kneeAngle = (1 - rep) * (isConventional ? 0.82 : 0.26);
      const hipOffY = -0.04 * Math.cos(hinge);
      const hipOffZ = -0.04 * Math.sin(hinge);
      const thighWorld = -kneeAngle * 0.48;
      const shinWorld = thighWorld + kneeAngle;
      rig.pelvis.rotation.x = hinge;
      rig.spine.rotation.x = showMistake ? 0.38 * (1 - rep) : 0.05;
      rig.leftHip.rotation.x = thighWorld - hinge;
      rig.rightHip.rotation.x = thighWorld - hinge;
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

      solveArmIK(rig, -1, _vTmp.set(-0.27, barY, barZ), _vCableA.set(-0.2, 0.1, -0.95));
      solveArmIK(rig, 1, _vTmp.set(0.27, barY, barZ), _vCableA.set(0.2, 0.1, -0.95));
      break;
    }

    case 'lunges': {
      // Exact grounded split squat/lunge: front foot planted flat at y = 0.06, rear knee dips cleanly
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

      if (!bodyweightOnly) {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
      }
      break;
    }

    case 'hip_thrust': {
      rig.props.bench.visible = true;
      rig.props.barbell.visible = true;
      const lift = rep * 0.28;
      const pelvisY = 0.28 + lift;
      const pelvisZ = 0.28 + rep * 0.04;
      const pelvisAngle = -1.36 + rep * 0.54;
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);

      const hipY = pelvisY - 0.04 * Math.cos(pelvisAngle);
      const hipZ = pelvisZ - 0.04 * Math.sin(pelvisAngle);
      const ankleY = 0.065;
      const ankleZ = 0.74;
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

      const barY = pelvisY + 0.08;
      const barZ = pelvisZ + 0.05;
      rig.props.barbell.position.set(0, barY, barZ);
      solveArmIK(rig, -1, _vTmp.set(-0.28, barY, barZ), _vCableA.set(-0.5, 0.2, -0.8));
      solveArmIK(rig, 1, _vTmp.set(0.28, barY, barZ), _vCableA.set(0.5, 0.2, -0.8));
      break;
    }

    case 'glute_bridge': {
      rig.props.mat.visible = true;
      const shoulderY = 0.26;
      const shoulderZ = -0.50;
      const pelvisAngle = -1.55 - rep * 0.32;
      const pelvisY = shoulderY - 0.545 * Math.cos(pelvisAngle);
      const pelvisZ = shoulderZ - 0.545 * Math.sin(pelvisAngle);
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.18 * rep : 0;
      rig.neck.rotation.x = rep * 0.45;

      const hipY = pelvisY - 0.04 * Math.cos(pelvisAngle);
      const hipZ = pelvisZ - 0.04 * Math.sin(pelvisAngle);
      const ankleY = 0.095;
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

      rig.leftShoulder.rotation.set(0.04 + rep * 0.14, 0, -0.22);
      rig.rightShoulder.rotation.set(0.04 + rep * 0.14, 0, 0.22);
      rig.leftElbow.rotation.set(-0.08, 0, 0);
      rig.rightElbow.rotation.set(-0.08, 0, 0);
      break;
    }

    case 'calf_raise': {
      if (!bodyweightOnly) {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
      }
      const alpha = rep * 0.44;
      const toeLift = -0.059 - (-0.059 * Math.cos(alpha) - 0.1415 * Math.sin(alpha));
      rig.pelvis.position.set(0, 0.98 + toeLift, 0);
      rig.leftFoot.rotation.set(alpha, 0, 0);
      rig.rightFoot.rotation.set(alpha, 0, 0);
      break;
    }

    case 'crunch': {
      rig.props.mat.visible = true;
      const pelvisAngle = -Math.PI / 2;
      const pelvisY = 0.175;
      const pelvisZ = -0.02;
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);

      const hipY = pelvisY - 0.04 * Math.cos(pelvisAngle);
      const hipZ = pelvisZ - 0.04 * Math.sin(pelvisAngle);
      const ankleY = 0.095;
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
      const sag = showMistake ? 0.10 : 0;
      const bodyTilt = 1.41 + sag;
      const ankleY = 0.225;
      const ankleZ = -0.84;
      const pelvisY = ankleY + 0.92 * Math.cos(bodyTilt);
      const pelvisZ = ankleZ + 0.92 * Math.sin(bodyTilt);
      rig.pelvis.position.set(0, pelvisY, pelvisZ);
      rig.pelvis.rotation.set(bodyTilt, 0, 0);
      rig.spine.rotation.x = showMistake ? -0.18 : 0.015 * Math.sin(phase);
      rig.leftShoulder.rotation.set(-1.38, 0, -0.06);
      rig.rightShoulder.rotation.set(-1.38, 0, 0.06);
      rig.leftElbow.rotation.set(-1.58, 0, 0);
      rig.rightElbow.rotation.set(-1.58, 0, 0);
      const footPitch = Math.PI / 2 - bodyTilt;
      rig.leftFoot.rotation.set(footPitch, 0, 0);
      rig.rightFoot.rotation.set(footPitch, 0, 0);
      return 'Peak Contraction';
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

      // Lock both hands to overhead bar even as pelvis pitches backward
      solveArmIK(rig, -1, _vTmp.set(-0.30, 2.38, 0), _vCableA.set(-0.4, -0.5, -0.4));
      solveArmIK(rig, 1, _vTmp.set(0.30, 2.38, 0), _vCableA.set(0.4, -0.5, -0.4));
      break;
    }

    case 'lying_leg_raise': {
      rig.props.mat.visible = true;
      rig.pelvis.position.set(0, 0.175, -0.06);
      rig.pelvis.rotation.set(-Math.PI / 2, 0, 0);
      rig.leftShoulder.rotation.set(0.06, 0, -0.18);
      rig.rightShoulder.rotation.set(0.06, 0, 0.18);
      rig.leftElbow.rotation.set(-0.08, 0, 0);
      rig.rightElbow.rotation.set(-0.08, 0, 0);
      const legRaiseAngle = -0.16 - rep * 1.32;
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
      const pelvisAngle = -0.52;
      rig.pelvis.position.set(0, 0.19, 0);
      rig.pelvis.rotation.set(pelvisAngle, 0, 0);
      // V-sit legs bent up with heels cleanly above mat (y > 0.08)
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

    case 'kettlebell_swing': {
      rig.props.kettlebell.visible = true;
      const hinge = (1 - rep) * 0.88;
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

      rig.root.updateMatrixWorld(true);
      rig.leftShoulder.getWorldPosition(_vS);
      rig.root.worldToLocal(_vS);
      // Swing kettlebell along true arm radius from shoulder (~0.53m)
      const swingAngle = 0.24 + rep * 1.28;
      const armReach = 0.53;
      const kbY = _vS.y - armReach * Math.cos(swingAngle);
      const kbZ = _vS.z + armReach * Math.sin(swingAngle);
      rig.props.kettlebell.position.set(0, kbY, kbZ);
      rig.props.kettlebell.rotation.x = -swingAngle;

      solveArmIK(rig, -1, _vTmp.set(-0.045, kbY, kbZ), _vCableA.set(-0.25, -0.6, -0.7));
      solveArmIK(rig, 1, _vTmp.set(0.045, kbY, kbZ), _vCableA.set(0.25, -0.6, -0.7));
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
      const lift = rep * 0.055;
      rig.leftShoulder.position.set(-0.232, 0.225 + lift, 0);
      rig.rightShoulder.position.set(0.232, 0.225 + lift, 0);
      if (bodyweightOnly) {
        rig.props.dumbbellL.visible = true;
        rig.props.dumbbellR.visible = true;
        rig.leftShoulder.rotation.set(-0.08, 0, -0.08);
        rig.rightShoulder.rotation.set(-0.08, 0, 0.08);
        rig.leftElbow.rotation.set(-0.08, 0, 0);
        rig.rightElbow.rotation.set(-0.08, 0, 0);
      } else {
        rig.props.barbell.visible = true;
        const barY = 0.96 + lift;
        const barZ = 0.12;
        rig.props.barbell.position.set(0, barY, barZ);
        solveArmIK(rig, -1, _vTmp.set(-0.26, barY, barZ), _vCableA.set(-0.3, 0, -0.9));
        solveArmIK(rig, 1, _vTmp.set(0.26, barY, barZ), _vCableA.set(0.3, 0, -0.9));
      }
      if (showMistake) {
        rig.head.rotation.x = rep * 0.28;
        rig.spine.rotation.x = Math.sin(phase) * 0.14;
      }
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

    case 'prone_y_row': {
      rig.props.mat.visible = true;
      rig.pelvis.position.set(0, 0.19, -0.10);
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

    default: {
      rig.chest.position.y = 0.24 + Math.sin(timeSec * 2) * 0.004;
      rig.leftShoulder.rotation.z = -0.12 - Math.sin(timeSec * 2) * 0.02;
      rig.rightShoulder.rotation.z = 0.12 + Math.sin(timeSec * 2) * 0.02;
      return 'Starting Position';
    }
  }

  return getPhaseFromCycle(phase);
}
