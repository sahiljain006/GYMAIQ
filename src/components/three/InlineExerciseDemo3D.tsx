import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ExerciseAnimationKey, MuscleId } from '../../types/gym';
import { AthleticRig, buildAthleticHumanRig } from './buildAthleticHumanRig';
import { applyExercisePose, MovementPhase } from './exerciseKinematics';
import { ExerciseFallbackSvg2D } from './AnatomyFallback2D';
import { Pause, Play } from 'lucide-react';

interface SharedStageEngine {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rigDark: AthleticRig;
  rigLight: AthleticRig;
  floorMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
  isSoftwareGl: boolean;
  canvasW: number;
  canvasH: number;
}

let sharedEngine: SharedStageEngine | null = null;
let sharedEngineRetryAfter = 0;

interface CardRenderJob {
  canvas: HTMLCanvasElement;
  animationKey: ExerciseAnimationKey;
  targetMuscle: MuscleId;
  secondaryMuscles: MuscleId[];
  theme: 'dark' | 'light';
  showMistake: boolean;
  bodyweightOnly: boolean;
  isPlaying: boolean;
  phaseOffset: number;
  lastRenderedStaticKey?: string;
  onPhase?: (p: MovementPhase) => void;
}

const activeJobs = new Set<CardRenderJob>();
let rafLoopId: number | null = null;
let lastFrameMs = 0;

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function getExerciseCameraSpec(key: ExerciseAnimationKey) {
  // Close front-3/4 framing for hand gripper / forearm exercises
  if (key === 'hand_gripper' || key === 'wrist_curl' || key === 'concentration_curl') {
    return { baseAngle: 0.44, sway: 0.16, camY: 1.24, lookY: 0.96, dist: 2.05 };
  }

  // Side-3/4 view for floor, bench, machine leg curl/ext, and horizontal moves (full body visible)
  if (
    key === 'bench_press' ||
    key === 'flat_db_press' ||
    key === 'incline_db_press' ||
    key === 'incline_barbell_press' ||
    key === 'floor_press' ||
    key === 'db_chest_fly' ||
    key === 'skull_crusher' ||
    key === 'pushup' ||
    key === 'incline_pushup' ||
    key === 'decline_pushup' ||
    key === 'close_pushup' ||
    key === 'pike_pushup' ||
    key === 'hindu_pushup' ||
    key === 'bench_dip' ||
    key === 'plank' ||
    key === 'side_plank' ||
    key === 'mountain_climber' ||
    key === 'shoulder_tap' ||
    key === 'bird_dog' ||
    key === 'cat_cow' ||
    key === 'crunch' ||
    key === 'bicycle_crunch' ||
    key === 'lying_leg_raise' ||
    key === 'dead_bug' ||
    key === 'hollow_hold' ||
    key === 'thoracic_rotation' ||
    key === 'hip_thrust' ||
    key === 'glute_bridge' ||
    key === 'single_leg_bridge' ||
    key === 'leg_extension' ||
    key === 'leg_curl' ||
    key === 'prone_y_row' ||
    key === 'worlds_greatest_stretch'
  ) {
    return { baseAngle: 1.24, sway: 0.12, camY: 0.86, lookY: 0.36, dist: 2.68 };
  }

  // Tall rear-3/4 view for hanging pull-up / dead hang so bar, hands, head, and feet all fit cleanly
  if (key === 'pullup' || key === 'dead_hang') {
    return { baseAngle: 2.35, sway: 0.16, camY: 1.54, lookY: 1.24, dist: 3.45 };
  }

  // Rear-3/4 view so back / lats / rear delts / rows / kickbacks are clearly visible
  if (
    key === 'lat_pulldown' ||
    key === 'straight_arm_pulldown' ||
    key === 'rear_delt_fly' ||
    key === 'barbell_row' ||
    key === 'single_arm_db_row' ||
    key === 'seated_cable_row' ||
    key === 'resistance_band_row' ||
    key === 'tricep_kickback'
  ) {
    return { baseAngle: 2.35, sway: 0.18, camY: 1.38, lookY: 0.96, dist: 2.75 };
  }

  // Taller framing for pull-up bar leg raises & overhead cable triceps
  if (key === 'hanging_leg_raise' || key === 'cable_overhead_tricep' || key === 'cable_crunch') {
    return { baseAngle: 1.05, sway: 0.14, camY: 1.44, lookY: 1.15, dist: 3.05 };
  }

  // Side-front 3/4 view for squats, hinges, lunges, kettlebell swings, step-ups, leg press
  if (
    key === 'back_squat' ||
    key === 'front_squat' ||
    key === 'goblet_squat' ||
    key === 'jump_squat' ||
    key === 'leg_press' ||
    key === 'leg_press_calf_raise' ||
    key === 'deadlift' ||
    key === 'sumo_deadlift' ||
    key === 'romanian_deadlift' ||
    key === 'standing_hamstring_stretch' ||
    key === 'lunges' ||
    key === 'bulgarian_split_squat' ||
    key === 'step_up' ||
    key === 'goblet_lunge' ||
    key === 'kettlebell_swing' ||
    key === 'thruster' ||
    key === 'burpee' ||
    key === 'calf_raise' ||
    key === 'chest_press_machine' ||
    key === 'incline_db_curl'
  ) {
    return { baseAngle: 1.02, sway: 0.16, camY: 1.18, lookY: 0.92, dist: 2.82 };
  }

  // Crisp front-3/4 view for curls, lateral/front raises, shoulder press, cable fly, woodchopper, high knees, jumping jacks
  return { baseAngle: 0.48, sway: 0.18, camY: 1.24, lookY: 0.9, dist: 2.72 };
}

function getSharedEngine(): SharedStageEngine | null {
  if (sharedEngine) return sharedEngine;
  if (Date.now() < sharedEngineRetryAfter) return null;

  const isSoftwareGl = detectSoftwareWebGL();
  const canvasW = isSoftwareGl ? 300 : 400;
  const canvasH = isSoftwareGl ? 220 : 280;

  try {
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        powerPreference: 'default',
        preserveDrawingBuffer: true,
        failIfMajorPerformanceCaveat: false,
      });
    }
    renderer.setSize(canvasW, canvasH, false);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.enabled = false;

    const scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const hemi = new THREE.HemisphereLight(0xf4f7fa, 0x151c28, 1.0);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.85);
    keyLight.position.set(2.5, 4.4, 3.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe11d48, 1.05);
    rimLight.position.set(-2.4, 2.3, -2.4);
    scene.add(rimLight);

    const floorGeo = new THREE.CircleGeometry(1.45, 40);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x151c28,
      roughness: 0.74,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const ringGeo = new THREE.RingGeometry(1.4, 1.44, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe11d48,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.22,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.004;
    scene.add(ring);

    const rigLight = buildAthleticHumanRig('light');
    const rigDark = buildAthleticHumanRig('dark');
    scene.add(rigLight.root);
    scene.add(rigDark.root);

    const camera = new THREE.PerspectiveCamera(40, canvasW / canvasH, 0.1, 40);

    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (sharedEngine && sharedEngine.renderer === renderer) {
        sharedEngine.rigDark.dispose();
        sharedEngine.rigLight.dispose();
        sharedEngine.floorMat.dispose();
        sharedEngine.ringMat.dispose();
        sharedEngine = null;
      }
      sharedEngineRetryAfter = Date.now() + 2500;
    });

    sharedEngine = {
      renderer,
      scene,
      camera,
      rigDark,
      rigLight,
      floorMat,
      ringMat,
      isSoftwareGl,
      canvasW,
      canvasH,
    };
    return sharedEngine;
  } catch {
    sharedEngineRetryAfter = Date.now() + 4000;
    return null;
  }
}

function renderJobFrame(engine: SharedStageEngine, job: CardRenderJob, timeSec: number) {
  const isLight = job.theme === 'light';
  const bgHex = isLight ? 0xf4f7fa : 0x0b0f17;
  engine.scene.background = new THREE.Color(bgHex);
  engine.floorMat.color.setHex(isLight ? 0xe2e8f0 : 0x151c28);
  engine.ringMat.color.setHex(0xe11d48);

  engine.rigLight.root.visible = isLight;
  engine.rigDark.root.visible = !isLight;
  const rig = isLight ? engine.rigLight : engine.rigDark;

  rig.setHighlights(job.targetMuscle, job.secondaryMuscles);
  const phase = applyExercisePose(rig, job.animationKey, timeSec, job.showMistake, job.bodyweightOnly);
  if (job.onPhase) job.onPhase(phase);

  const camSpec = getExerciseCameraSpec(job.animationKey);
  const orbitAngle = camSpec.baseAngle + Math.sin(timeSec * 0.42 + job.phaseOffset) * camSpec.sway;
  engine.camera.position.set(
    Math.sin(orbitAngle) * camSpec.dist,
    camSpec.camY,
    Math.cos(orbitAngle) * camSpec.dist
  );
  engine.camera.lookAt(0, camSpec.lookY, 0);

  engine.renderer.render(engine.scene, engine.camera);

  const ctx2d = job.canvas.getContext('2d');
  if (ctx2d) {
    if (job.canvas.width !== engine.canvasW || job.canvas.height !== engine.canvasH) {
      job.canvas.width = engine.canvasW;
      job.canvas.height = engine.canvasH;
    }
    ctx2d.drawImage(engine.renderer.domElement, 0, 0, job.canvas.width, job.canvas.height);
  }
}

function tickAllJobs(now: number) {
  rafLoopId = null;
  if (activeJobs.size === 0) return;

  const engine = getSharedEngine();
  if (!engine) return;

  const minInterval = engine.isSoftwareGl ? 140 : 36;
  if (now - lastFrameMs >= minInterval) {
    lastFrameMs = now;
    const t = now / 1000;
    for (const job of activeJobs) {
      const staticKey = `${job.animationKey}-${job.targetMuscle}-${job.theme}-${job.showMistake}-${job.bodyweightOnly}`;
      if (!job.isPlaying) {
        if (job.lastRenderedStaticKey !== staticKey) {
          job.lastRenderedStaticKey = staticKey;
          renderJobFrame(engine, job, 1.15 + job.phaseOffset);
        }
      } else {
        job.lastRenderedStaticKey = staticKey;
        renderJobFrame(engine, job, t + job.phaseOffset);
      }
    }
  }

  rafLoopId = requestAnimationFrame(tickAllJobs);
}

function scheduleTick() {
  if (rafLoopId === null && activeJobs.size > 0) {
    rafLoopId = requestAnimationFrame(tickAllJobs);
  }
}

interface InlineExerciseDemo3DProps {
  animationKey: ExerciseAnimationKey;
  targetMuscle: MuscleId;
  secondaryMuscles?: MuscleId[];
  theme: 'dark' | 'light';
  visualCue?: string;
  bodyweightOnly?: boolean;
  showControlsBelow?: boolean;
  animateOnIdle?: boolean;
  heightClass?: string;
}

export const InlineExerciseDemo3D: React.FC<InlineExerciseDemo3DProps> = ({
  animationKey,
  targetMuscle,
  secondaryMuscles = [],
  theme,
  visualCue,
  bodyweightOnly = false,
  showControlsBelow = false,
  animateOnIdle = false,
  heightClass = 'h-24 w-28 sm:h-28 sm:w-32',
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const prefersReducedMotion =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [isPlaying, setIsPlaying] = useState(() => (prefersReducedMotion ? false : showControlsBelow || animateOnIdle));
  const [fallback, setFallback] = useState(false);

  const phaseOffsetRef = useRef(0.35);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const io = new IntersectionObserver(
      (entries) => {
        setIsVisible(entries.some((entry) => entry.isIntersecting));
      },
      { rootMargin: '120px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const shouldAnimate = !prefersReducedMotion && (isPlaying || isHovered);

  useEffect(() => {
    if (!isVisible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = getSharedEngine();
    if (!engine) {
      setFallback(true);
      return;
    }

    const job: CardRenderJob = {
      canvas,
      animationKey,
      targetMuscle,
      secondaryMuscles,
      theme,
      showMistake: false,
      bodyweightOnly,
      isPlaying: shouldAnimate,
      phaseOffset: phaseOffsetRef.current,
    };

    // Always render an immediate hero frame (~peak/mid contraction)
    renderJobFrame(engine, job, 1.05 + job.phaseOffset);
    if (!shouldAnimate) {
      return;
    }
    activeJobs.add(job);
    scheduleTick();

    return () => {
      activeJobs.delete(job);
    };
  }, [isVisible, animationKey, targetMuscle, secondaryMuscles, theme, bodyweightOnly, shouldAnimate]);

  return (
    <div
      ref={wrapperRef}
      className="flex flex-col gap-1.5 select-none shrink-0"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsHovered(true)}
      onBlur={() => setIsHovered(false)}
    >
      <div
        className={`relative ${heightClass} rounded-xl overflow-hidden bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/[0.06] dark:border-white/[0.08]`}
      >
        {fallback ? (
          <ExerciseFallbackSvg2D
            exerciseName={animationKey.replace(/_/g, ' ')}
            animationKey={animationKey}
            targetMuscle={targetMuscle}
            movementCue={visualCue}
            theme={theme}
            compact={true}
          />
        ) : (
          <canvas
            ref={canvasRef}
            className="w-full h-full object-cover block"
            aria-label="Live 3D exercise demonstration"
          />
        )}
      </div>

      {showControlsBelow && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-[#FFFFFF] dark:bg-[#151C28] text-[#0B0F17] dark:text-[#F4F7FA] border border-black/10 dark:border-white/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 text-[#E11D48]" /> : <Play className="w-3.5 h-3.5 text-[#E11D48]" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
