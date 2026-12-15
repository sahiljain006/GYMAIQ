import * as THREE from 'three';
import { MuscleId } from '../../types/gym';

export interface AthleticRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  spine: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  leftHand: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightHand: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  leftFoot: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  rightFoot: THREE.Group;
  muscleMeshes: Map<MuscleId, THREE.Mesh[]>;
  allClickableMuscles: THREE.Mesh[];
  props: {
    barbell: THREE.Group;
    dumbbellL: THREE.Group;
    dumbbellR: THREE.Group;
    gobletDumbbell: THREE.Group;
    kettlebell: THREE.Group;
    bench: THREE.Group;
    pullupBar: THREE.Group;
    mat: THREE.Group;
    cableHandleL: THREE.Group;
    cableHandleR: THREE.Group;
    cableLineL: THREE.Mesh;
    cableLineR: THREE.Mesh;
    cableAnchorBar: THREE.Group;
    handGripper: THREE.Group;
    inclineBench: THREE.Group;
    legPressSled: THREE.Group;
    stepBox: THREE.Group;
    legRollerPad: THREE.Group;
    chestPressMachine: THREE.Group;
  };
  materials: {
    baseBody: THREE.MeshStandardMaterial;
    jointMetal: THREE.MeshStandardMaterial;
    muscleDefault: THREE.MeshStandardMaterial;
    primaryHighlight: THREE.MeshStandardMaterial;
    secondaryHighlight: THREE.MeshStandardMaterial;
  };
  setHighlights: (
    primary: MuscleId | null,
    secondary?: MuscleId[],
    highlightMode?: 'crimson' | 'lime'
  ) => void;
  resetPose: () => void;
  dispose: () => void;
}

function createLatheFromProfile(points: Array<[number, number]>, segments = 28): THREE.LatheGeometry {
  const vecs = points.map(([r, y]) => new THREE.Vector2(Math.max(0.002, r), y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.computeVertexNormals();
  return geo;
}

export function buildAthleticHumanRig(theme: 'dark' | 'light'): AthleticRig {
  const root = new THREE.Group();
  const muscleMeshes = new Map<MuscleId, THREE.Mesh[]>();
  const allClickableMuscles: THREE.Mesh[] = [];
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];

  const isDark = theme === 'dark';

  // Sculpted metallic titanium-graphite / pearl athletic mannequin finish
  const baseBody = new THREE.MeshPhysicalMaterial({
    color: isDark ? 0x45536b : 0xd3dce8,
    roughness: 0.34,
    metalness: 0.16,
    clearcoat: 0.32,
    clearcoatRoughness: 0.28,
  });

  const shortsMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0x0b0f17 : 0x151c28,
    roughness: 0.58,
    metalness: 0.14,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0x141b28 : 0x242f42,
    roughness: 0.72,
    metalness: 0.06,
  });

  const jointMetal = new THREE.MeshStandardMaterial({
    color: isDark ? 0x2a3548 : 0xaeb8c8,
    roughness: 0.42,
    metalness: 0.18,
  });

  const muscleDefault = new THREE.MeshPhysicalMaterial({
    color: isDark ? 0x566580 : 0x9aa8bd,
    roughness: 0.3,
    metalness: 0.14,
    clearcoat: 0.28,
    clearcoatRoughness: 0.28,
  });

  // Official Crimson (#E11D48) primary muscle activation
  const primaryHighlight = new THREE.MeshPhysicalMaterial({
    color: 0xe11d48,
    emissive: new THREE.Color(0x881337),
    emissiveIntensity: 0.92,
    roughness: 0.24,
    metalness: 0.1,
    clearcoat: 0.3,
    clearcoatRoughness: 0.26,
  });

  // Electric Lime (#C6F432) selected-muscle highlight
  const limeHighlight = new THREE.MeshPhysicalMaterial({
    color: 0xc6f432,
    emissive: new THREE.Color(0x557610),
    emissiveIntensity: 0.78,
    roughness: 0.24,
    metalness: 0.08,
    clearcoat: 0.3,
    clearcoatRoughness: 0.26,
  });

  // Amber Orange (#FF9F43) secondary synergist highlight
  const secondaryHighlight = new THREE.MeshStandardMaterial({
    color: 0xff9f43,
    emissive: new THREE.Color(0x9a4a0e),
    emissiveIntensity: 0.46,
    roughness: 0.32,
    metalness: 0.12,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.2,
    metalness: 0.92,
  });

  const weightPlateMat = new THREE.MeshStandardMaterial({
    color: 0x151c28,
    roughness: 0.46,
    metalness: 0.4,
  });

  const benchPadMat = new THREE.MeshStandardMaterial({
    color: 0x151c28,
    roughness: 0.76,
    metalness: 0.08,
  });

  materialsToDispose.push(
    baseBody,
    shortsMat,
    hairMat,
    jointMetal,
    muscleDefault,
    primaryHighlight,
    limeHighlight,
    secondaryHighlight,
    steelMat,
    weightPlateMat,
    benchPadMat
  );

  function trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    geometriesToDispose.push(g);
    return g;
  }

  function registerMuscle(id: MuscleId, mesh: THREE.Mesh) {
    mesh.userData.muscleId = id;
    mesh.layers.enable(1);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const list = muscleMeshes.get(id) || [];
    list.push(mesh);
    muscleMeshes.set(id, list);
    allClickableMuscles.push(mesh);
  }

  function createMuscleMesh(
    id: MuscleId,
    geo: THREE.BufferGeometry,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] = [1, 1, 1]
  ) {
    const mesh = new THREE.Mesh(trackGeo(geo), muscleDefault.clone());
    materialsToDispose.push(mesh.material);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    mesh.scale.set(...scale);
    registerMuscle(id, mesh);
    return mesh;
  }

  function createStructuralMesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] = [1, 1, 1]
  ) {
    const mesh = new THREE.Mesh(trackGeo(geo), mat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    mesh.scale.set(...scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  // --- PELVIS & COMPRESSION SHORTS ---
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.98, 0);
  root.add(pelvis);

  const pelvisGeo = createLatheFromProfile([
    [0.095, -0.09],
    [0.132, -0.04],
    [0.145, 0.02],
    [0.138, 0.085],
    [0.115, 0.1],
  ]);
  pelvis.add(createStructuralMesh(pelvisGeo, shortsMat, [0, 0, 0], [0, 0, 0], [1.14, 1, 0.78]));
  // Shorts waistband accent stripe
  pelvis.add(
    createStructuralMesh(
      new THREE.TorusGeometry(0.132, 0.0055, 10, 28),
      primaryHighlight,
      [0, 0.074, 0],
      [Math.PI / 2, 0, 0],
      [1.14, 0.78, 1]
    )
  );

  // Glutes (contoured athletic glute bellies)
  for (const side of [-1, 1]) {
    pelvis.add(
      createMuscleMesh(
        'glutes',
        new THREE.SphereGeometry(0.096, 18, 16),
        [side * 0.068, -0.015, -0.064],
        [0.12, side * -0.15, 0],
        [0.98, 1.16, 0.86]
      )
    );
  }

  // --- SPINE / ABDOMEN ---
  const spine = new THREE.Group();
  spine.position.set(0, 0.08, 0);
  pelvis.add(spine);

  const waistGeo = createLatheFromProfile([
    [0.122, 0.0],
    [0.12, 0.06],
    [0.128, 0.14],
    [0.142, 0.22],
    [0.148, 0.25],
  ]);
  spine.add(createStructuralMesh(waistGeo, baseBody, [0, 0, 0], [0, 0, 0], [1.1, 1, 0.76]));

  // Sculpted rounded 6-pack Rectus Abdominis (organic ovoid muscle bellies)
  for (let row = 0; row < 3; row++) {
    for (const side of [-1, 1]) {
      spine.add(
        createMuscleMesh(
          'abs',
          new THREE.SphereGeometry(0.036, 14, 12),
          [side * 0.032, 0.185 - row * 0.058, 0.095],
          [0, 0, 0],
          [0.96, 0.82, 0.56]
        )
      );
    }
  }

  // Sculpted Obliques (diagonal external oblique sweep)
  for (const side of [-1, 1]) {
    spine.add(
      createMuscleMesh(
        'obliques',
        new THREE.CapsuleGeometry(0.034, 0.14, 8, 14),
        [side * 0.114, 0.11, 0.036],
        [0.16, 0, side * -0.18],
        [1, 1, 0.75]
      )
    );
  }

  // Lower Back (Erector Spinae columns)
  for (const side of [-1, 1]) {
    spine.add(
      createMuscleMesh(
        'lower_back',
        new THREE.CapsuleGeometry(0.036, 0.15, 8, 14),
        [side * 0.044, 0.115, -0.082],
        [-0.08, 0, 0],
        [0.95, 1, 0.75]
      )
    );
  }

  // --- CHEST / RIBCAGE ---
  const chest = new THREE.Group();
  chest.position.set(0, 0.24, 0);
  spine.add(chest);

  const ribcageGeo = createLatheFromProfile([
    [0.132, 0.0],
    [0.148, 0.07],
    [0.172, 0.16],
    [0.184, 0.22],
    [0.165, 0.27],
    [0.11, 0.29],
  ]);
  chest.add(createStructuralMesh(ribcageGeo, baseBody, [0, 0, 0], [0, 0, 0], [1.18, 1, 0.78]));

  // Sculpted Pectorals (Clavicular upper, Sternal mid, Costal lower)
  for (const side of [-1, 1]) {
    chest.add(
      createMuscleMesh(
        'upper_chest',
        new THREE.SphereGeometry(0.076, 16, 14),
        [side * 0.082, 0.215, 0.09],
        [0.18, side * -0.22, side * 0.1],
        [1.15, 0.56, 0.55]
      )
    );
    chest.add(
      createMuscleMesh(
        'chest',
        new THREE.SphereGeometry(0.088, 18, 16),
        [side * 0.074, 0.155, 0.102],
        [0.05, side * -0.18, side * 0.05],
        [1.14, 0.72, 0.58]
      )
    );
    chest.add(
      createMuscleMesh(
        'lower_chest',
        new THREE.CapsuleGeometry(0.032, 0.09, 8, 14),
        [side * 0.07, 0.104, 0.1],
        [0.2, side * -0.18, Math.PI / 2 + side * 0.12],
        [0.82, 1, 0.65]
      )
    );
  }

  // Sculpted Back: V-taper Lats, Upper Back / Rhomboids, Traps
  for (const side of [-1, 1]) {
    chest.add(
      createMuscleMesh(
        'lats',
        new THREE.CapsuleGeometry(0.054, 0.18, 10, 16),
        [side * 0.132, 0.115, -0.074],
        [0.08, side * -0.16, side * 0.24],
        [1.15, 1, 0.7]
      )
    );
    chest.add(
      createMuscleMesh(
        'upper_back',
        new THREE.SphereGeometry(0.074, 16, 14),
        [side * 0.058, 0.175, -0.102],
        [0, side * 0.2, 0],
        [0.95, 1.25, 0.58]
      )
    );
    chest.add(
      createMuscleMesh(
        'traps',
        new THREE.CapsuleGeometry(0.044, 0.12, 8, 14),
        [side * 0.072, 0.27, -0.042],
        [0.12, 0, side * 0.92],
        [0.95, 1, 0.75]
      )
    );
  }

  // --- NECK & NATURAL SCULPTED HUMAN HEAD ---
  const neck = new THREE.Group();
  neck.position.set(0, 0.28, 0);
  chest.add(neck);
  neck.add(createStructuralMesh(new THREE.CylinderGeometry(0.048, 0.06, 0.09, 16), baseBody, [0, 0.045, 0]));

  const head = new THREE.Group();
  head.position.set(0, 0.095, 0);
  neck.add(head);

  // Cranium
  head.add(
    createStructuralMesh(
      new THREE.SphereGeometry(0.096, 22, 20),
      baseBody,
      [0, 0.1, 0.004],
      [0, 0, 0],
      [0.88, 1.08, 0.98]
    )
  );
  // Sculpted jaw & chin
  head.add(
    createStructuralMesh(
      new THREE.SphereGeometry(0.068, 16, 14),
      baseBody,
      [0, 0.042, 0.03],
      [0.24, 0, 0],
      [0.82, 0.95, 0.88]
    )
  );
  // Subtle nose bridge for clear front anatomical facing
  head.add(
    createStructuralMesh(
      new THREE.CapsuleGeometry(0.011, 0.026, 6, 10),
      baseBody,
      [0, 0.088, 0.096],
      [-0.22, 0, 0]
    )
  );
  // Sculpted athletic hair crown (clean, non-robotic human silhouette)
  head.add(
    createStructuralMesh(
      new THREE.SphereGeometry(0.098, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat,
      [0, 0.112, -0.006],
      [-0.18, 0, 0],
      [0.9, 1.02, 1.02]
    )
  );

  // --- ARMS BUILDER (Contoured Delts, Biceps, Triceps, Forearms & Hands) ---
  function buildArm(side: -1 | 1) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.232, 0.225, 0);
    chest.add(shoulder);

    // Anatomical shoulder joint cap blended with base tone
    shoulder.add(createStructuralMesh(new THREE.SphereGeometry(0.056, 16, 14), baseBody, [0, 0, 0]));

    // 3-Head Deltoid Sculpt
    shoulder.add(
      createMuscleMesh(
        'front_deltoids',
        new THREE.SphereGeometry(0.05, 14, 12),
        [side * 0.014, 0.005, 0.044],
        [0.2, 0, 0],
        [0.86, 1.15, 0.8]
      )
    );
    shoulder.add(
      createMuscleMesh(
        'side_deltoids',
        new THREE.SphereGeometry(0.056, 16, 14),
        [side * 0.036, 0.006, 0],
        [0, 0, side * -0.15],
        [0.92, 1.24, 0.92]
      )
    );
    shoulder.add(
      createMuscleMesh(
        'rear_deltoids',
        new THREE.SphereGeometry(0.05, 14, 12),
        [side * 0.014, 0.005, -0.044],
        [-0.2, 0, 0],
        [0.86, 1.15, 0.8]
      )
    );
    // Clavicular deltoid cap accent
    shoulder.add(
      createMuscleMesh(
        'shoulders',
        new THREE.SphereGeometry(0.046, 14, 12),
        [side * 0.016, 0.036, 0],
        [0, 0, side * -0.25],
        [1.05, 0.65, 0.95]
      )
    );

    // Tapered Upper Arm core
    const upperArmGeo = createLatheFromProfile([
      [0.036, -0.28],
      [0.042, -0.2],
      [0.046, -0.12],
      [0.044, -0.04],
      [0.038, 0.0],
    ]);
    shoulder.add(createStructuralMesh(upperArmGeo, baseBody, [0, 0, 0]));

    // Biceps peak & Horseshoe Triceps
    shoulder.add(
      createMuscleMesh(
        'biceps',
        new THREE.CapsuleGeometry(0.037, 0.135, 8, 14),
        [0, -0.14, 0.032],
        [0.05, 0, 0],
        [0.94, 1, 0.96]
      )
    );
    shoulder.add(
      createMuscleMesh(
        'triceps',
        new THREE.CapsuleGeometry(0.04, 0.145, 8, 14),
        [0, -0.135, -0.032],
        [-0.05, 0, 0],
        [0.96, 1, 0.94]
      )
    );

    // Elbow & Contoured Forearm
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);
    elbow.add(createStructuralMesh(new THREE.SphereGeometry(0.036, 14, 12), baseBody, [0, 0, 0]));

    const forearmGeo = createLatheFromProfile([
      [0.025, -0.25],
      [0.029, -0.18],
      [0.037, -0.08],
      [0.034, 0.0],
    ]);
    elbow.add(createStructuralMesh(forearmGeo, baseBody, [0, 0, 0]));
    elbow.add(
      createMuscleMesh(
        'forearms',
        new THREE.CapsuleGeometry(0.033, 0.13, 8, 14),
        [0, -0.095, 0.008],
        [0, 0, 0],
        [1.06, 1, 0.92]
      )
    );

    // Anatomical sculpted athletic palm + thumb + curled finger grip
    const hand = new THREE.Group();
    hand.position.set(0, -0.255, 0);
    elbow.add(hand);
    // Palm block
    hand.add(
      createStructuralMesh(
        new THREE.CapsuleGeometry(0.022, 0.036, 6, 12),
        baseBody,
        [0, -0.028, 0.004],
        [0.08, 0, 0],
        [0.88, 1, 1.04]
      )
    );
    // Curled fingers wrapping grip zone
    hand.add(
      createStructuralMesh(
        new THREE.CapsuleGeometry(0.017, 0.032, 6, 10),
        baseBody,
        [0, -0.052, 0.018],
        [0.68, 0, 0],
        [0.92, 1, 0.85]
      )
    );
    // Opposing thumb
    hand.add(
      createStructuralMesh(
        new THREE.CapsuleGeometry(0.01, 0.024, 6, 8),
        baseBody,
        [side * -0.024, -0.024, 0.02],
        [0.42, 0, side * 0.45]
      )
    );

    return { shoulder, elbow, hand };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- LEGS BUILDER (Shorts, Quads, Hamstrings, Calves, Athletic Sneakers) ---
  function buildLeg(side: -1 | 1) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.104, -0.04, 0);
    pelvis.add(hip);

    hip.add(createStructuralMesh(new THREE.SphereGeometry(0.072, 16, 14), shortsMat, [0, 0, 0]));
    // Athletic short leg cuff
    hip.add(
      createStructuralMesh(
        new THREE.CylinderGeometry(0.082, 0.074, 0.16, 18),
        shortsMat,
        [0, -0.09, 0],
        [0, 0, 0],
        [1.02, 1, 0.98]
      )
    );

    const thighGeo = createLatheFromProfile([
      [0.052, -0.44],
      [0.062, -0.32],
      [0.074, -0.18],
      [0.078, -0.06],
      [0.07, 0.0],
    ]);
    hip.add(createStructuralMesh(thighGeo, baseBody, [0, 0, 0]));

    // Sculpted Quads & Hamstrings
    hip.add(
      createMuscleMesh(
        'quadriceps',
        new THREE.CapsuleGeometry(0.058, 0.24, 10, 16),
        [0, -0.22, 0.036],
        [0.04, 0, 0],
        [1.06, 1, 0.92]
      )
    );
    hip.add(
      createMuscleMesh(
        'hamstrings',
        new THREE.CapsuleGeometry(0.052, 0.23, 10, 16),
        [0, -0.22, -0.036],
        [-0.04, 0, 0],
        [0.98, 1, 0.9]
      )
    );

    // Knee & Shin
    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    knee.add(createStructuralMesh(new THREE.SphereGeometry(0.048, 14, 12), baseBody, [0, 0, 0]));
    const shinGeo = createLatheFromProfile([
      [0.034, -0.43],
      [0.038, -0.32],
      [0.052, -0.16],
      [0.046, 0.0],
    ]);
    knee.add(createStructuralMesh(shinGeo, baseBody, [0, 0, 0]));

    // Diamond Calves (Gastrocnemius)
    knee.add(
      createMuscleMesh(
        'calves',
        new THREE.CapsuleGeometry(0.046, 0.17, 10, 14),
        [0, -0.155, -0.03],
        [-0.06, 0, 0],
        [0.98, 1, 0.96]
      )
    );

    // Athletic Sneaker & Grounded Sole
    const foot = new THREE.Group();
    foot.position.set(0, -0.44, 0);
    knee.add(foot);
    foot.add(
      createStructuralMesh(
        new THREE.CapsuleGeometry(0.044, 0.11, 8, 14),
        shortsMat,
        [0, -0.025, 0.042],
        [Math.PI / 2, 0, 0],
        [0.96, 1, 0.68]
      )
    );
    // Outsole accent & crimson/lime heel clip
    foot.add(
      createStructuralMesh(
        new THREE.BoxGeometry(0.088, 0.018, 0.195),
        steelMat,
        [0, -0.05, 0.044]
      )
    );
    foot.add(
      createStructuralMesh(
        new THREE.BoxGeometry(0.082, 0.022, 0.032),
        primaryHighlight,
        [0, -0.028, -0.042]
      )
    );

    return { hip, knee, foot };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // --- EQUIPMENT PROPS ---
  const barbell = new THREE.Group();
  barbell.add(createStructuralMesh(new THREE.CylinderGeometry(0.015, 0.015, 1.78, 16), steelMat, [0, 0, 0], [0, 0, Math.PI / 2]));
  for (const s of [-1, 1]) {
    barbell.add(createStructuralMesh(new THREE.CylinderGeometry(0.165, 0.165, 0.042, 26), weightPlateMat, [s * 0.72, 0, 0], [0, 0, Math.PI / 2]));
    barbell.add(createStructuralMesh(new THREE.CylinderGeometry(0.132, 0.132, 0.032, 26), primaryHighlight, [s * 0.77, 0, 0], [0, 0, Math.PI / 2]));
  }
  barbell.visible = false;
  root.add(barbell);

  function createDumbbellProp() {
    const g = new THREE.Group();
    g.add(createStructuralMesh(new THREE.CylinderGeometry(0.014, 0.014, 0.18, 10), steelMat, [0, 0, 0], [Math.PI / 2, 0, 0]));
    for (const s of [-1, 1]) {
      g.add(createStructuralMesh(new THREE.CylinderGeometry(0.056, 0.056, 0.042, 10), weightPlateMat, [0, 0, s * 0.08], [Math.PI / 2, 0, 0]));
      g.add(createStructuralMesh(new THREE.CylinderGeometry(0.036, 0.036, 0.044, 10), primaryHighlight, [0, 0, s * 0.082], [Math.PI / 2, 0, 0]));
    }
    g.visible = false;
    return g;
  }
  const dumbbellL = createDumbbellProp();
  const dumbbellR = createDumbbellProp();
  leftArm.hand.add(dumbbellL);
  rightArm.hand.add(dumbbellR);
  dumbbellL.position.set(0, -0.04, 0.005);
  dumbbellR.position.set(0, -0.04, 0.005);

  // Centered vertical goblet dumbbell held against upper chest by both hands
  const gobletDumbbell = new THREE.Group();
  gobletDumbbell.add(createStructuralMesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 12), steelMat, [0, 0, 0]));
  gobletDumbbell.add(createStructuralMesh(new THREE.CylinderGeometry(0.088, 0.088, 0.048, 14), weightPlateMat, [0, 0.095, 0]));
  gobletDumbbell.add(createStructuralMesh(new THREE.CylinderGeometry(0.062, 0.062, 0.05, 14), primaryHighlight, [0, 0.098, 0]));
  gobletDumbbell.add(createStructuralMesh(new THREE.CylinderGeometry(0.072, 0.072, 0.044, 14), weightPlateMat, [0, -0.095, 0]));
  gobletDumbbell.visible = false;
  root.add(gobletDumbbell);

  const kettlebell = new THREE.Group();
  kettlebell.add(createStructuralMesh(new THREE.SphereGeometry(0.085, 18, 16), weightPlateMat, [0, -0.08, 0]));
  kettlebell.add(createStructuralMesh(new THREE.TorusGeometry(0.058, 0.014, 8, 18, Math.PI), steelMat, [0, 0, 0]));
  kettlebell.visible = false;
  root.add(kettlebell);

  const bench = new THREE.Group();
  bench.add(createStructuralMesh(new THREE.BoxGeometry(0.32, 0.08, 1.15), benchPadMat, [0, 0.44, -0.05]));
  bench.add(createStructuralMesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), shortsMat, [0, 0.21, -0.45]));
  bench.add(createStructuralMesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), shortsMat, [0, 0.21, 0.35]));
  bench.add(createStructuralMesh(new THREE.BoxGeometry(0.45, 0.04, 0.92), shortsMat, [0, 0.02, -0.05]));
  bench.visible = false;
  root.add(bench);

  // Dedicated 40-degree incline bench for accurate incline pressing posture
  const inclineBench = new THREE.Group();
  inclineBench.add(createStructuralMesh(new THREE.BoxGeometry(0.32, 0.08, 0.44), benchPadMat, [0, 0.44, 0.16]));
  inclineBench.add(createStructuralMesh(new THREE.BoxGeometry(0.32, 0.08, 0.72), benchPadMat, [0, 0.67, -0.26], [0.58, 0, 0]));
  inclineBench.add(createStructuralMesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), shortsMat, [0, 0.21, 0.22]));
  inclineBench.add(createStructuralMesh(new THREE.BoxGeometry(0.08, 0.54, 0.08), shortsMat, [0, 0.27, -0.34]));
  inclineBench.add(createStructuralMesh(new THREE.BoxGeometry(0.46, 0.04, 0.88), shortsMat, [0, 0.02, -0.06]));
  inclineBench.visible = false;
  root.add(inclineBench);

  // Dedicated angled sled + footplate for Leg Press
  const legPressSled = new THREE.Group();
  legPressSled.add(createStructuralMesh(new THREE.BoxGeometry(0.56, 0.38, 0.07), benchPadMat, [0, 0, 0], [-0.45, 0, 0]));
  legPressSled.add(createStructuralMesh(new THREE.BoxGeometry(0.58, 0.03, 0.09), primaryHighlight, [0, 0.17, -0.08], [-0.45, 0, 0]));
  legPressSled.visible = false;
  root.add(legPressSled);

  // Elevated plyometric step box (for step-ups, deficit calf work, incline/decline pushups)
  const stepBox = new THREE.Group();
  stepBox.add(createStructuralMesh(new THREE.BoxGeometry(0.54, 0.22, 0.38), shortsMat, [0, 0.11, 0]));
  stepBox.add(createStructuralMesh(new THREE.BoxGeometry(0.56, 0.024, 0.40), primaryHighlight, [0, 0.215, 0]));
  stepBox.visible = false;
  root.add(stepBox);

  // Leg Extension / Seated Leg Curl pivoting foam ankle roller + machine seat frame
  const legRollerPad = new THREE.Group();
  legRollerPad.add(createStructuralMesh(new THREE.CylinderGeometry(0.048, 0.048, 0.46, 14), benchPadMat, [0, 0, 0], [0, 0, Math.PI / 2]));
  legRollerPad.add(createStructuralMesh(new THREE.CylinderGeometry(0.052, 0.052, 0.06, 14), primaryHighlight, [0, 0, 0], [0, 0, Math.PI / 2]));
  legRollerPad.visible = false;
  root.add(legRollerPad);

  // Chest Press Machine frame (back pad + twin pressing arm handles tracked dynamically)
  const chestPressMachine = new THREE.Group();
  chestPressMachine.add(createStructuralMesh(new THREE.BoxGeometry(0.36, 0.62, 0.08), benchPadMat, [0, 0.86, -0.22]));
  chestPressMachine.add(createStructuralMesh(new THREE.BoxGeometry(0.36, 0.08, 0.44), benchPadMat, [0, 0.46, 0.02]));
  chestPressMachine.add(createStructuralMesh(new THREE.BoxGeometry(0.10, 0.92, 0.10), shortsMat, [0, 0.48, -0.29]));
  chestPressMachine.add(createStructuralMesh(new THREE.BoxGeometry(0.52, 0.04, 0.56), shortsMat, [0, 0.02, -0.04]));
  chestPressMachine.visible = false;
  root.add(chestPressMachine);

  const pullupBar = new THREE.Group();
  pullupBar.add(createStructuralMesh(new THREE.CylinderGeometry(0.018, 0.018, 1.25, 14), steelMat, [0, 2.38, 0], [0, 0, Math.PI / 2]));
  for (const s of [-1, 1]) {
    pullupBar.add(createStructuralMesh(new THREE.CylinderGeometry(0.024, 0.024, 2.42, 12), shortsMat, [s * 0.62, 1.21, 0]));
  }
  pullupBar.visible = false;
  root.add(pullupBar);

  const mat = new THREE.Group();
  mat.add(createStructuralMesh(new THREE.BoxGeometry(0.76, 0.022, 1.72), benchPadMat, [0, 0.011, 0.05]));
  mat.add(createStructuralMesh(new THREE.BoxGeometry(0.78, 0.008, 0.04), primaryHighlight, [0, 0.018, 0.9]));
  mat.visible = false;
  root.add(mat);

  function createHandleProp() {
    const g = new THREE.Group();
    g.add(createStructuralMesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 10), primaryHighlight, [0, 0, 0], [0, 0, Math.PI / 2]));
    g.add(createStructuralMesh(new THREE.TorusGeometry(0.032, 0.006, 6, 12), steelMat, [0, 0, 0.04]));
    g.visible = false;
    return g;
  }
  const cableHandleL = createHandleProp();
  const cableHandleR = createHandleProp();
  leftArm.hand.add(cableHandleL);
  rightArm.hand.add(cableHandleR);
  cableHandleL.position.set(0, -0.04, 0.02);
  cableHandleR.position.set(0, -0.04, 0.02);

  // Dynamic taut cable lines + overhead pulley bar for cable exercises & lat pulldowns
  const cableLineL = createStructuralMesh(
    new THREE.CylinderGeometry(0.0055, 0.0055, 1, 8),
    steelMat,
    [0, 1, 0]
  );
  cableLineL.visible = false;
  root.add(cableLineL);

  const cableLineR = createStructuralMesh(
    new THREE.CylinderGeometry(0.0055, 0.0055, 1, 8),
    steelMat,
    [0, 1, 0]
  );
  cableLineR.visible = false;
  root.add(cableLineR);

  const cableAnchorBar = new THREE.Group();
  cableAnchorBar.add(createStructuralMesh(new THREE.CylinderGeometry(0.034, 0.034, 0.024, 16), primaryHighlight, [0, 0, 0], [0, 0, Math.PI / 2]));
  cableAnchorBar.add(createStructuralMesh(new THREE.BoxGeometry(0.14, 0.08, 0.14), shortsMat, [0, 0.05, 0]));
  cableAnchorBar.visible = false;
  root.add(cableAnchorBar);

  // Hand Gripper prop (two angled ergonomic handles + spring coil)
  const handGripper = new THREE.Group();
  handGripper.add(
    createStructuralMesh(new THREE.TorusGeometry(0.02, 0.0055, 8, 16), steelMat, [0, 0.036, 0.02])
  );
  handGripper.add(
    createStructuralMesh(new THREE.CylinderGeometry(0.011, 0.013, 0.082, 10), weightPlateMat, [-0.014, -0.01, 0.02], [0, 0, -0.22])
  );
  handGripper.add(
    createStructuralMesh(new THREE.CylinderGeometry(0.011, 0.013, 0.082, 10), primaryHighlight, [0.014, -0.01, 0.02], [0, 0, 0.22])
  );
  handGripper.visible = false;
  rightArm.hand.add(handGripper);
  handGripper.position.set(0, -0.032, 0.015);

  function setHighlights(
    primary: MuscleId | null,
    secondary: MuscleId[] = [],
    highlightMode: 'crimson' | 'lime' = 'crimson'
  ) {
    const activeMat = highlightMode === 'lime' ? limeHighlight : primaryHighlight;
    const secSet = new Set(secondary);
    muscleMeshes.forEach((meshes, id) => {
      const isPrimary =
        id === primary ||
        (primary === 'shoulders' && (id === 'front_deltoids' || id === 'side_deltoids' || id === 'rear_deltoids')) ||
        (primary === 'chest' && (id === 'upper_chest' || id === 'lower_chest'));

      const isSec =
        !isPrimary &&
        (secSet.has(id) ||
          (secSet.has('shoulders') && (id === 'front_deltoids' || id === 'side_deltoids' || id === 'rear_deltoids')));

      for (const mesh of meshes) {
        const matRef = mesh.material as THREE.MeshPhysicalMaterial;
        if (isPrimary) {
          matRef.color.copy(activeMat.color);
          matRef.emissive.copy(activeMat.emissive);
          matRef.emissiveIntensity = highlightMode === 'lime' ? 0.72 : 0.85;
          matRef.roughness = 0.28;
        } else if (isSec) {
          matRef.color.copy(secondaryHighlight.color);
          matRef.emissive.copy(secondaryHighlight.emissive);
          matRef.emissiveIntensity = 0.42;
          matRef.roughness = 0.36;
        } else {
          matRef.color.copy(muscleDefault.color);
          matRef.emissive.setHex(0x000000);
          matRef.emissiveIntensity = 0;
          matRef.roughness = 0.38;
        }
      }
    });
  }

  function resetPose() {
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    pelvis.position.set(0, 0.98, 0);
    pelvis.rotation.set(0, 0, 0);
    spine.rotation.set(0, 0, 0);
    chest.position.set(0, 0.24, 0);
    chest.rotation.set(0, 0, 0);
    neck.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);

    leftArm.shoulder.position.set(-0.232, 0.225, 0);
    leftArm.shoulder.rotation.set(0, 0, -0.1);
    leftArm.elbow.rotation.set(-0.08, 0, 0);
    leftArm.hand.rotation.set(0, 0, 0);

    rightArm.shoulder.position.set(0.232, 0.225, 0);
    rightArm.shoulder.rotation.set(0, 0, 0.1);
    rightArm.elbow.rotation.set(-0.08, 0, 0);
    rightArm.hand.rotation.set(0, 0, 0);

    leftLeg.hip.rotation.set(0, 0, 0);
    leftLeg.knee.rotation.set(0, 0, 0);
    leftLeg.foot.rotation.set(0, 0, 0);

    rightLeg.hip.rotation.set(0, 0, 0);
    rightLeg.knee.rotation.set(0, 0, 0);
    rightLeg.foot.rotation.set(0, 0, 0);

    barbell.visible = false;
    barbell.rotation.set(0, 0, 0);
    dumbbellL.visible = false;
    dumbbellR.visible = false;
    dumbbellL.rotation.set(0, 0, 0);
    dumbbellR.rotation.set(0, 0, 0);
    gobletDumbbell.visible = false;
    gobletDumbbell.rotation.set(0, 0, 0);
    kettlebell.visible = false;
    kettlebell.rotation.set(0, 0, 0);
    bench.visible = false;
    inclineBench.visible = false;
    legPressSled.visible = false;
    stepBox.visible = false;
    legRollerPad.visible = false;
    chestPressMachine.visible = false;
    pullupBar.visible = false;
    mat.visible = false;
    cableHandleL.visible = false;
    cableHandleR.visible = false;
    cableLineL.visible = false;
    cableLineR.visible = false;
    cableAnchorBar.visible = false;
    handGripper.visible = false;
    bench.rotation.set(0, 0, 0);
    bench.position.set(0, 0, 0);
    inclineBench.position.set(0, 0, 0);
    inclineBench.rotation.set(0, 0, 0);
    legPressSled.position.set(0, 0.9, 0.72);
    stepBox.position.set(0, 0, 0);
    stepBox.rotation.set(0, 0, 0);
    legRollerPad.position.set(0, 0.35, 0.45);
    chestPressMachine.position.set(0, 0, 0);
  }

  function dispose() {
    geometriesToDispose.forEach((g) => g.dispose());
    materialsToDispose.forEach((m) => m.dispose());
  }

  resetPose();

  return {
    root,
    pelvis,
    spine,
    chest,
    neck,
    head,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    leftHand: leftArm.hand,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    rightHand: rightArm.hand,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    leftFoot: leftLeg.foot,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    rightFoot: rightLeg.foot,
    muscleMeshes,
    allClickableMuscles,
    props: {
      barbell,
      dumbbellL,
      dumbbellR,
      gobletDumbbell,
      kettlebell,
      bench,
      pullupBar,
      mat,
      cableHandleL,
      cableHandleR,
      cableLineL,
      cableLineR,
      cableAnchorBar,
      handGripper,
      inclineBench,
      legPressSled,
      stepBox,
      legRollerPad,
      chestPressMachine,
    },
    materials: {
      baseBody,
      jointMetal,
      muscleDefault,
      primaryHighlight,
      secondaryHighlight,
    },
    setHighlights,
    resetPose,
    dispose,
  };
}
