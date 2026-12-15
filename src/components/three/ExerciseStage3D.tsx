import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { useGym } from '../../context/GymContext';
import { Exercise } from '../../types/gym';
import { MUSCLE_METADATA } from '../../data/exercises';
import { AthleticRig, buildAthleticHumanRig } from './buildAthleticHumanRig';
import { applyExercisePose, MovementPhase } from './exerciseKinematics';
import { getExerciseCameraSpec } from './InlineExerciseDemo3D';
import { ExerciseFallbackSvg2D } from './AnatomyFallback2D';
import { Activity, ArrowLeft, ChevronDown, ChevronUp, Maximize2, Minimize2, Pause, Play, RotateCcw } from 'lucide-react';

type CameraPreset = 'front' | 'side' | 'back' | 'default';

interface ExerciseStage3DProps {
  exercise: Exercise;
  theme: 'dark' | 'light';
  bodyweightOnly?: boolean;
  heightClass?: string;
  active?: boolean;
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
  active = true,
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

  const [isPlaying, setIsPlaying] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? false
      : true
  );
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const [playbackSpeed, setPlaybackSpeed] = useState<0.5 | 1>(1);
  const playbackSpeedRef = useRef<0.5 | 1>(1);
  playbackSpeedRef.current = playbackSpeed;

  const [showMusclesWorked, setShowMusclesWorked] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('default');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const { registerBackDismissHandler } = useGym();

  const simTimeRef = useRef(0);
  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);

  const [phase, setPhase] = useState<MovementPhase>('Starting Position');
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    if (!isFullscreen) return;
    const unreg = registerBackDismissHandler('stage-fullscreen', () => {
      setIsFullscreen(false);
      return true;
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unreg();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, registerBackDismissHandler]);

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
    if (!active) return;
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
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: false,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        });
      } catch {
        setWebglError(true);
        return;
      }
    }
    setWebglError(false);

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
    const bgHex = theme === 'dark' ? 0x0b0f17 : 0xf4f7fa;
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

    const hemi = new THREE.HemisphereLight(0xf4f7fa, 0x151c28, 0.92);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff6ee, 1.85);
    keyLight.position.set(2.4, 4.2, 3.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe11d48, 1.15);
    rimLight.position.set(-2.5, 2.2, -2.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x22d3ee, 0.42);
    fillLight.position.set(2.4, 1.8, -2.0);
    scene.add(fillLight);

    const floorGeo = new THREE.CircleGeometry(1.75, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: theme === 'dark' ? 0x151c28 : 0xe2e8f0,
      roughness: 0.72,
      metalness: 0.14,
    });
    floorMatRef.current = floorMat;
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const ringGeo = new THREE.RingGeometry(1.69, 1.74, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe11d48,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.24,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.005;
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
    const handleContextRestored = () => {
      setWebglError(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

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
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      rig.dispose();
      rigRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      floorGeo.dispose();
      floorMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      envTexture.dispose();
      renderer.dispose();
    };
  }, [active]);

  useEffect(() => {
    const rig = rigRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const floorMat = floorMatRef.current;
    if (scene && rig) {
      const bgHex = theme === 'dark' ? 0x0b0f17 : 0xf4f7fa;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.FogExp2(bgHex, 0.042);
      if (floorMat) floorMat.color.setHex(theme === 'dark' ? 0x151c28 : 0xe2e8f0);
      rig.materials.baseBody.color.setHex(theme === 'dark' ? 0x45536b : 0xd3dce8);
      rig.materials.muscleDefault.color.setHex(theme === 'dark' ? 0x566580 : 0x9aa8bd);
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
      setCameraPreset('default');
    }
  }, [theme, exercise]);

  const replayDemo = () => {
    simTimeRef.current = 0;
    setIsPlaying(true);
  };

  const applyCameraPreset = (preset: CameraPreset) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    setCameraPreset(preset);
    const camSpec = getExerciseCameraSpec(exercise.animationKey);
    controls.target.set(0, camSpec.lookY, 0);
    const angleMap: Record<CameraPreset, number> = {
      default: camSpec.baseAngle,
      front: 0,
      side: Math.PI / 2,
      back: Math.PI,
    };
    const angle = angleMap[preset];
    targetCamPosRef.current = new THREE.Vector3(
      Math.sin(angle) * camSpec.dist,
      camSpec.camY + 0.08,
      Math.cos(angle) * camSpec.dist
    );
  };

  const resetStageCamera = () => {
    applyCameraPreset('default');
  };

  const targetMeta = MUSCLE_METADATA[exercise.targetMuscle];
  const secondaryNames = (exercise.secondaryMuscles || [])
    .map((m) => MUSCLE_METADATA[m]?.name || m.replace(/_/g, ' '))
    .filter(Boolean);

  return (
    <div
      ref={stageWrapperRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[70] bg-[#F4F7FA] dark:bg-[#0B0F17] p-3 sm:p-6 flex flex-col gap-3 overflow-y-auto'
          : 'space-y-2.5'
      }
    >
      {isFullscreen && (
        <div className="flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setIsFullscreen(false)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer text-[#0B0F17] dark:text-[#F4F7FA]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div className="min-w-0 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#E11D48]">
              {phase}
            </div>
            <div className="font-display text-xl font-bold uppercase tracking-tight line-clamp-2 text-[#0B0F17] dark:text-[#F4F7FA]">
              {exercise.name}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsFullscreen(false)}
            aria-label="Exit fullscreen 3D view"
            className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/10 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer text-[#0B0F17] dark:text-[#F4F7FA]"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Unblocked 3D Viewport */}
      <div
        className={`relative w-full ${
          isFullscreen ? 'flex-1 min-h-[340px]' : heightClass
        } rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-[#F4F7FA] dark:bg-[#0B0F17]`}
      >
        {webglError ? (
          <ExerciseFallbackSvg2D
            exerciseName={exercise.name}
            animationKey={exercise.animationKey}
            targetMuscle={exercise.targetMuscle}
            movementCue={exercise.visualCues?.[0] || exercise.correctMovement}
            theme={theme}
          />
        ) : (
          <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        )}
      </div>

      {/* Slim Playback + Camera Angle Controls Below Canvas (Never Blocking Athlete) */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer text-[#0B0F17] dark:text-[#F4F7FA]"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 text-[#E11D48]" />
            ) : (
              <Play className="w-4 h-4 text-[#E11D48]" />
            )}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={replayDemo}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer text-[#0B0F17] dark:text-[#F4F7FA]"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#475569] dark:text-[#94A3B8]" />
            <span>Replay</span>
          </button>

          <button
            type="button"
            onClick={() => setPlaybackSpeed((s) => (s === 1 ? 0.5 : 1))}
            className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-mono-tabular font-bold cursor-pointer transition-colors ${
              playbackSpeed === 0.5
                ? 'bg-[#E11D48] border-[#E11D48] text-white'
                : 'bg-[#FFFFFF] dark:bg-[#151C28] border-black/10 dark:border-white/10 text-[#0B0F17] dark:text-[#F4F7FA]'
            }`}
            aria-label="Toggle playback speed"
          >
            {playbackSpeed === 0.5 ? '0.5×' : '1×'}
          </button>
        </div>

        {/* Camera Angle Presets + Fullscreen + Muscles */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(['front', 'side', 'back', 'default'] as CameraPreset[]).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => applyCameraPreset(preset)}
              className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-[11px] font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                cameraPreset === preset
                  ? 'bg-[#C6F432] border-[#C6F432] text-[#0B0F17]'
                  : 'bg-[#FFFFFF] dark:bg-[#151C28] border-black/10 dark:border-white/10 text-[#475569] dark:text-[#94A3B8] hover:text-[#0B0F17] dark:hover:text-[#F4F7FA]'
              }`}
            >
              {preset === 'default' ? '45°' : preset === 'back' ? 'Rear' : preset === 'side' ? 'Side' : 'Front'}
            </button>
          ))}

          <button
            type="button"
            onClick={resetStageCamera}
            aria-label="Reset 3D camera"
            className="min-h-[44px] px-2.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-semibold cursor-pointer text-[#475569] dark:text-[#94A3B8] hidden sm:inline-flex items-center"
          >
            Reset
          </button>

          {!isFullscreen && (
            <button
              type="button"
              onClick={() => setIsFullscreen(true)}
              aria-label="Fullscreen 3D view"
              className="min-h-[44px] min-w-[44px] px-2.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer text-[#0B0F17] dark:text-[#F4F7FA]"
            >
              <Maximize2 className="w-3.5 h-3.5 text-[#22D3EE]" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowMusclesWorked((v) => !v)}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer text-[#0B0F17] dark:text-[#F4F7FA]"
          >
            <Activity className="w-3.5 h-3.5 text-[#E11D48]" />
            <span>Muscles</span>
            {showMusclesWorked ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Collapsible Muscles Worked Breakdown */}
      {showMusclesWorked && (
        <div className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-xs space-y-1.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#E11D48]">{phase}</span>
            <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">Drag 3D stage to rotate · Scroll to zoom</span>
          </div>
          <div className="text-[#0B0F17] dark:text-[#F4F7FA]">
            <strong className="text-[#3f6212] dark:text-[#C6F432]">Primary:</strong>{' '}
            {targetMeta?.name || exercise.targetMuscle.replace(/_/g, ' ')}
          </div>
          {secondaryNames.length > 0 && (
            <div className="text-[#475569] dark:text-[#94A3B8]">
              <strong className="text-[#FF9F43]">Secondary:</strong> {secondaryNames.join(', ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
