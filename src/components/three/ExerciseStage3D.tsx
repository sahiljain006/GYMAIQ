import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Exercise } from '../../types/gym';
import { MUSCLE_METADATA } from '../../data/exercises';
import { AthleticRig, buildAthleticHumanRig } from './buildAthleticHumanRig';
import { applyExercisePose, MovementPhase } from './exerciseKinematics';
import { getExerciseCameraSpec } from './InlineExerciseDemo3D';
import { Activity, ChevronDown, ChevronUp, Pause, Play, RotateCcw } from 'lucide-react';

interface ExerciseStage3DProps {
  exercise: Exercise;
  theme: 'dark' | 'light';
  bodyweightOnly?: boolean;
  heightClass?: string;
}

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

export const ExerciseStage3D: React.FC<ExerciseStage3DProps> = ({
  exercise,
  theme,
  bodyweightOnly = false,
  heightClass = 'h-[300px] sm:h-[360px]',
}) => {
  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<AthleticRig | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const floorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const exerciseRef = useRef(exercise);
  exerciseRef.current = exercise;
  const bodyweightRef = useRef(bodyweightOnly);
  bodyweightRef.current = bodyweightOnly;

  const [isVisible, setIsVisible] = useState(true);
  const isVisibleRef = useRef(true);
  isVisibleRef.current = isVisible;

  const [isPlaying, setIsPlaying] = useState(true);
  const isPlayingRef = useRef(true);
  isPlayingRef.current = isPlaying;

  const [playbackSpeed, setPlaybackSpeed] = useState<0.5 | 1>(1);
  const playbackSpeedRef = useRef<0.5 | 1>(1);
  playbackSpeedRef.current = playbackSpeed;

  const [showMusclesWorked, setShowMusclesWorked] = useState(false);

  const simTimeRef = useRef(0);
  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);

  const [phase, setPhase] = useState<MovementPhase>('Starting Position');
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const el = stageWrapperRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        setIsVisible(entries.some((entry) => entry.isIntersecting));
      },
      { rootMargin: '80px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const mountEl = containerRef.current;
    if (!mountEl) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const width = mountEl.clientWidth || 560;
    const height = mountEl.clientHeight || 340;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    mountEl.innerHTML = '';
    mountEl.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const bgHex = theme === 'dark' ? 0x101722 : 0xf1f4f8;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.042);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const camSpec = getExerciseCameraSpec(exerciseRef.current.animationKey);
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 50);
    camera.position.set(
      Math.sin(camSpec.baseAngle) * camSpec.dist,
      camSpec.camY + 0.08,
      Math.cos(camSpec.baseAngle) * camSpec.dist
    );
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, camSpec.lookY, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.5;
    controls.maxDistance = 4.5;
    controlsRef.current = controls;

    const hemi = new THREE.HemisphereLight(0xeef3ff, 0x1b2736, 0.88);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff6ee, 1.8);
    keyLight.position.set(2.4, 4.2, 3.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xc91f46, 1.0);
    rimLight.position.set(-2.5, 2.2, -2.5);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(3.4, 14, 0x62708a, 0x354154);
    grid.position.y = 0.003;
    scene.add(grid);

    const floorGeo = new THREE.CircleGeometry(1.75, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: theme === 'dark' ? 0x1b2736 : 0xdde5ef,
      roughness: 0.68,
      metalness: 0.14,
    });
    floorMatRef.current = floorMat;
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const ringGeo = new THREE.RingGeometry(1.02, 1.08, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xc91f46,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.006;
    scene.add(ring);

    const rig = buildAthleticHumanRig(theme);
    rigRef.current = rig;
    rig.setHighlights(exerciseRef.current.targetMuscle, exerciseRef.current.secondaryMuscles);
    scene.add(rig.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    simTimeRef.current = 0;
    let lastTs = performance.now();
    let lastPhaseLabel: MovementPhase = 'Starting Position';

    controls.addEventListener('start', () => {
      targetCamPosRef.current = null;
    });

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 85);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      const now = performance.now();
      const dt = Math.min((now - lastTs) / 1000, 0.1);
      lastTs = now;

      if (isPlayingRef.current && isVisibleRef.current) {
        simTimeRef.current += dt * playbackSpeedRef.current;
      }

      if (targetCamPosRef.current) {
        const factor = 1 - Math.exp(-8 * Math.min(dt, 0.05));
        camera.position.lerp(targetCamPosRef.current, factor);
        if (camera.position.distanceTo(targetCamPosRef.current) < 0.02) {
          camera.position.copy(targetCamPosRef.current);
          targetCamPosRef.current = null;
        }
      }

      const nextPhase = applyExercisePose(
        rig,
        exerciseRef.current.animationKey,
        simTimeRef.current,
        false,
        bodyweightRef.current
      );
      if (nextPhase !== lastPhaseLabel) {
        lastPhaseLabel = nextPhase;
        setPhase(nextPhase);
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    const resizeObserver = new ResizeObserver(() => {
      const w = mountEl.clientWidth;
      const h = mountEl.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(mountEl);

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();
      rig.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      envTexture.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const rig = rigRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const floorMat = floorMatRef.current;
    if (scene && rig) {
      const bgHex = theme === 'dark' ? 0x101722 : 0xf1f4f8;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.FogExp2(bgHex, 0.042);
      if (floorMat) floorMat.color.setHex(theme === 'dark' ? 0x1b2736 : 0xdde5ef);
      rig.materials.baseBody.color.setHex(theme === 'dark' ? 0x3b4557 : 0xcad2df);
      rig.materials.muscleDefault.color.setHex(theme === 'dark' ? 0x4c586d : 0x99a4b8);
      rig.setHighlights(exercise.targetMuscle, exercise.secondaryMuscles);
    }
    if (camera && controls) {
      const camSpec = getExerciseCameraSpec(exercise.animationKey);
      camera.position.set(
        Math.sin(camSpec.baseAngle) * camSpec.dist,
        camSpec.camY + 0.08,
        Math.cos(camSpec.baseAngle) * camSpec.dist
      );
      controls.target.set(0, camSpec.lookY, 0);
      targetCamPosRef.current = null;
      simTimeRef.current = 0;
    }
  }, [theme, exercise]);

  const replayDemo = () => {
    simTimeRef.current = 0;
    setIsPlaying(true);
  };

  const resetStageCamera = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const camSpec = getExerciseCameraSpec(exercise.animationKey);
    controls.target.set(0, camSpec.lookY, 0);
    targetCamPosRef.current = new THREE.Vector3(
      Math.sin(camSpec.baseAngle) * camSpec.dist,
      camSpec.camY + 0.1,
      Math.cos(camSpec.baseAngle) * camSpec.dist
    );
  };

  const targetMeta = MUSCLE_METADATA[exercise.targetMuscle];
  const secondaryNames = (exercise.secondaryMuscles || [])
    .map((m) => MUSCLE_METADATA[m]?.name || m.replace(/_/g, ' '))
    .filter(Boolean);

  return (
    <div ref={stageWrapperRef} className="space-y-2.5">
      {/* Unblocked 3D Viewport */}
      <div
        className={`relative w-full ${heightClass} rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-[#F1F4F8] dark:bg-[#101722]`}
      >
        {webglError ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
            <p className="font-display text-lg font-bold">{exercise.name}</p>
            <p className="text-xs text-[#4B5B70] dark:text-[#B5C1D0] mt-1">{exercise.correctMovement}</p>
          </div>
        ) : (
          <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        )}
      </div>

      {/* Slim Playback Controls Placed Below Canvas (Never Blocking Athlete or Platform) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#1B2736] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 text-[#C91F46]" />
            ) : (
              <Play className="w-4 h-4 text-[#C91F46]" />
            )}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={replayDemo}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#1B2736] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#4B5B70] dark:text-[#B5C1D0]" />
            <span>Replay</span>
          </button>

          <button
            type="button"
            onClick={() => setPlaybackSpeed((s) => (s === 1 ? 0.5 : 1))}
            className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-mono-tabular font-bold cursor-pointer transition-colors ${
              playbackSpeed === 0.5
                ? 'bg-[#C91F46] border-[#C91F46] text-white'
                : 'bg-[#FFFFFF] dark:bg-[#1B2736] border-black/10 dark:border-white/10 text-[#142131] dark:text-[#F5F7FA]'
            }`}
            aria-label="Toggle playback speed"
          >
            {playbackSpeed === 0.5 ? '0.5×' : '1×'}
          </button>

          <button
            type="button"
            onClick={resetStageCamera}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#1B2736] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-semibold cursor-pointer text-[#4B5B70] dark:text-[#B5C1D0]"
          >
            Reset View
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowMusclesWorked((v) => !v)}
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#1B2736] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Activity className="w-3.5 h-3.5 text-[#C91F46]" />
          <span>Muscles</span>
          {showMusclesWorked ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Collapsible Muscles Worked Breakdown */}
      {showMusclesWorked && (
        <div className="p-3.5 rounded-xl bg-[#F1F4F8] dark:bg-[#101722] border border-black/10 dark:border-white/10 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#C91F46]">{phase}</span>
            <span className="text-[11px] text-[#4B5B70] dark:text-[#B5C1D0]">Drag 3D stage to rotate</span>
          </div>
          <div className="text-[#142131] dark:text-[#F5F7FA]">
            <strong>Primary:</strong> {targetMeta?.name || exercise.targetMuscle.replace(/_/g, ' ')}
          </div>
          {secondaryNames.length > 0 && (
            <div className="text-[#4B5B70] dark:text-[#B5C1D0]">
              <strong>Secondary:</strong> {secondaryNames.join(', ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
