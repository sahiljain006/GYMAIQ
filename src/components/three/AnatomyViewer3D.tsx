import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MuscleId } from '../../types/gym';
import { AthleticRig, buildAthleticHumanRig } from './buildAthleticHumanRig';
import { InteractiveAnatomySvg2D } from './AnatomyFallback2D';
import { RotateCcw } from 'lucide-react';

interface AnatomyViewer3DProps {
  theme: 'dark' | 'light';
  selectedMuscle: MuscleId | null;
  secondaryMuscles?: MuscleId[];
  onSelectMuscle?: (muscleId: MuscleId) => void;
  heightClass?: string;
  compact?: boolean;
  heroMode?: boolean;
  initialView?: 'front' | 'back';
  autoRotatePlatform?: boolean;
  highlightLime?: boolean;
  active?: boolean;
  onFirstDrag?: () => void;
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

function createContactShadowTexture(isDark: boolean): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.48);
    if (isDark) {
      grad.addColorStop(0, 'rgba(3, 6, 12, 0.72)');
      grad.addColorStop(0.55, 'rgba(3, 6, 12, 0.28)');
      grad.addColorStop(1, 'rgba(3, 6, 12, 0)');
    } else {
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.28)');
      grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.1)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export const AnatomyViewer3D: React.FC<AnatomyViewer3DProps> = ({
  theme,
  selectedMuscle,
  secondaryMuscles = [],
  onSelectMuscle,
  heightClass = 'h-[360px] sm:h-[420px]',
  compact = false,
  heroMode = false,
  initialView = 'front',
  autoRotatePlatform = false,
  highlightLime = false,
  active = true,
  onFirstDrag,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<AthleticRig | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const floorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const shadowMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const shadowTexRef = useRef<THREE.CanvasTexture | null>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);
  const autoRotateRef = useRef(autoRotatePlatform);
  autoRotateRef.current = autoRotatePlatform;
  const heroModeRef = useRef(heroMode);
  heroModeRef.current = heroMode;
  const isVisibleRef = useRef(true);
  const userInteractingRef = useRef(false);
  const autoRotatePausedUntilRef = useRef<number>(0);
  const autoRotateResumeTimerRef = useRef<number | null>(null);
  const onSelectRef = useRef(onSelectMuscle);
  onSelectRef.current = onSelectMuscle;
  const onFirstDragRef = useRef(onFirstDrag);
  onFirstDragRef.current = onFirstDrag;
  const hasDraggedRef = useRef(false);

  const [viewSide, setViewSide] = useState<'front' | 'back'>(initialView);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        isVisibleRef.current = visible;
        if (visible && (autoRotateRef.current || heroModeRef.current)) {
          requestRenderRef.current?.();
        }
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
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: heroMode,
      });
    } catch {
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: false,
          powerPreference: 'default',
          alpha: heroMode,
          failIfMajorPerformanceCaveat: false,
        });
      } catch {
        setWebglError(true);
        return;
      }
    }
    setWebglError(false);

    const width = mountEl.clientWidth || 640;
    const height = mountEl.clientHeight || 420;

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = heroMode ? 1.18 : 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    mountEl.innerHTML = '';
    mountEl.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const bgHex = theme === 'dark' ? 0x0b0f17 : 0xf4f7fa;
    if (!heroMode) {
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.FogExp2(bgHex, 0.042);
    } else {
      scene.background = null;
      scene.fog = null;
    }

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(heroMode ? 38 : 40, width / height, 0.1, 50);
    camera.position.set(0, heroMode ? 1.06 : 1.08, initialView === 'back' ? -2.92 : heroMode ? 2.94 : 2.88);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.94, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.8;
    controls.maxDistance = 4.5;
    controls.minPolarAngle = heroMode ? 1.08 : 0.35;
    controls.maxPolarAngle = heroMode ? 1.72 : Math.PI / 1.88;
    if (heroMode) {
      controls.enableZoom = false;
      controls.enablePan = false;
      // Preserve smooth vertical page scroll on phones while letting horizontal drag spin 360°
      renderer.domElement.style.touchAction = 'pan-y';
    }
    controls.autoRotate = Boolean(autoRotatePlatform && !isSoftwareGl && !prefersReducedMotion);
    controls.autoRotateSpeed = heroMode ? 0.65 : 1.15;
    controlsRef.current = controls;

    const hemi = new THREE.HemisphereLight(0xf4f7fa, 0x151c28, heroMode ? 1.02 : 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7f0, heroMode ? 2.25 : 1.82);
    keyLight.position.set(2.4, 4.4, 3.3);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 12;
    const d = 1.6;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe11d48, heroMode ? 1.25 : 1.08);
    rimLight.position.set(-2.3, 2.4, -2.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x22d3ee, heroMode ? 0.58 : 0.38);
    fillLight.position.set(2.6, 1.8, -2.0);
    scene.add(fillLight);

    let floorGeo: THREE.BufferGeometry | null = null;
    let floorMat: THREE.MeshStandardMaterial | null = null;
    let shadowGeo: THREE.BufferGeometry | null = null;
    let shadowMat: THREE.MeshBasicMaterial | null = null;
    let shadowTex: THREE.CanvasTexture | null = null;

    if (heroMode) {
      // Soft transparent radial contact shadow — zero solid grey disc cluttering the hero
      shadowTex = createContactShadowTexture(theme === 'dark');
      shadowTexRef.current = shadowTex;
      shadowGeo = new THREE.PlaneGeometry(1.5, 1.5);
      shadowMat = new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.95,
      });
      shadowMatRef.current = shadowMat;
      const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
      contactShadow.rotation.x = -Math.PI / 2;
      contactShadow.position.y = 0.002;
      scene.add(contactShadow);
    } else {
      floorGeo = new THREE.CircleGeometry(1.5, 48);
      floorMat = new THREE.MeshStandardMaterial({
        color: theme === 'dark' ? 0x151c28 : 0xe2e8f0,
        roughness: 0.68,
        metalness: 0.14,
      });
      floorMatRef.current = floorMat;
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      scene.add(floor);
    }

    let ringGeo: THREE.BufferGeometry | null = null;
    let ringMat: THREE.MeshBasicMaterial | null = null;
    if (!heroMode) {
      ringGeo = new THREE.RingGeometry(1.44, 1.48, 64);
      ringMat = new THREE.MeshBasicMaterial({
        color: highlightLime && selectedMuscle ? 0xc6f432 : 0xe11d48,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.34,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      ringMatRef.current = ringMat;
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.005;
      scene.add(ring);
    } else {
      ringMatRef.current = null;
    }

    const rig = buildAthleticHumanRig(theme);
    rigRef.current = rig;
    rig.setHighlights(selectedMuscle, secondaryMuscles, highlightLime ? 'lime' : 'crimson');
    scene.add(rig.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTs = performance.now();
    let breathClock = 0;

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

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const delta = Math.min(Math.max(0.001, (now - lastTs) / 1000), 0.05);
        lastTs = now;

        if (heroModeRef.current && isVisibleRef.current && !isSoftwareGl && !prefersReducedMotion) {
          breathClock += delta;
          const breath = Math.sin(breathClock * 2.1);
          rig.chest.position.y = 0.24 + breath * 0.0045;
          rig.leftShoulder.rotation.z = -0.1 - breath * 0.014;
          rig.rightShoulder.rotation.z = 0.1 + breath * 0.014;
          renderDirty = true;
        }

        if (targetCamPosRef.current) {
          const factor = 1 - Math.exp(-8 * delta);
          camera.position.lerp(targetCamPosRef.current, factor);
          if (camera.position.distanceTo(targetCamPosRef.current) < 0.02) {
            camera.position.copy(targetCamPosRef.current);
            targetCamPosRef.current = null;
          } else {
            renderDirty = true;
          }
        }

        const autoRotateAllowed = Date.now() >= autoRotatePausedUntilRef.current;

        if (
          autoRotateRef.current &&
          autoRotateAllowed &&
          isVisibleRef.current &&
          !isSoftwareGl &&
          !prefersReducedMotion &&
          !userInteractingRef.current &&
          !targetCamPosRef.current
        ) {
          controls.autoRotate = true;
          renderDirty = true;
        } else {
          controls.autoRotate = false;
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }
    requestRenderRef.current = requestRender;

    const pauseAutoRotateBriefly = () => {
      autoRotatePausedUntilRef.current = Date.now() + 3000;
      if (autoRotateResumeTimerRef.current) {
        window.clearTimeout(autoRotateResumeTimerRef.current);
      }
      autoRotateResumeTimerRef.current = window.setTimeout(() => {
        if (autoRotateRef.current || heroModeRef.current) {
          requestRender();
        }
      }, 3050);
    };

    controls.addEventListener('start', () => {
      userInteractingRef.current = true;
      targetCamPosRef.current = null;
      if (!hasDraggedRef.current) {
        hasDraggedRef.current = true;
        onFirstDragRef.current?.();
      }
    });
    controls.addEventListener('end', () => {
      userInteractingRef.current = false;
      pauseAutoRotateBriefly();
      if (autoRotateRef.current || heroModeRef.current) requestRender();
    });
    controls.addEventListener('change', requestRender);

    const raycaster = new THREE.Raycaster();
    raycaster.layers.enableAll();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const isObjectHierarchyVisible = (obj: THREE.Object3D | null): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([rig.root], true);
      const firstVisibleHit = hits.find((h) => isObjectHierarchyVisible(h.object));
      if (firstVisibleHit) {
        const mId = firstVisibleHit.object.userData?.muscleId as MuscleId | undefined;
        if (mId && onSelectRef.current) {
          pauseAutoRotateBriefly();
          onSelectRef.current(mId);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const handleContextRestored = () => {
      setWebglError(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const resizeObserver = new ResizeObserver(() => {
      const w = mountEl.clientWidth;
      const h = mountEl.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    resizeObserver.observe(mountEl);

    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (autoRotateResumeTimerRef.current) {
        window.clearTimeout(autoRotateResumeTimerRef.current);
      }
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      rig.dispose();
      rigRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      requestRenderRef.current = null;
      floorGeo?.dispose();
      floorMat?.dispose();
      shadowGeo?.dispose();
      shadowMat?.dispose();
      shadowTex?.dispose();
      ringGeo?.dispose();
      ringMat?.dispose();
      envTexture.dispose();
      renderer.dispose();
    };
  }, [active, heroMode, initialView]);

  useEffect(() => {
    const scene = sceneRef.current;
    const rig = rigRef.current;
    const floorMat = floorMatRef.current;
    const shadowMat = shadowMatRef.current;
    if (!scene || !rig) return;
    if (!heroModeRef.current) {
      const bgHex = theme === 'dark' ? 0x0b0f17 : 0xf4f7fa;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.FogExp2(bgHex, 0.042);
    } else {
      scene.background = null;
      scene.fog = null;
      if (shadowMat) {
        const nextTex = createContactShadowTexture(theme === 'dark');
        shadowTexRef.current?.dispose();
        shadowTexRef.current = nextTex;
        shadowMat.map = nextTex;
        shadowMat.needsUpdate = true;
      }
    }
    if (floorMat) floorMat.color.setHex(theme === 'dark' ? 0x151c28 : 0xe2e8f0);
    rig.materials.baseBody.color.setHex(theme === 'dark' ? 0x45536b : 0xd3dce8);
    rig.materials.muscleDefault.color.setHex(theme === 'dark' ? 0x566580 : 0x9aa8bd);
    rig.setHighlights(selectedMuscle, secondaryMuscles, highlightLime ? 'lime' : 'crimson');
    requestRenderRef.current?.();
  }, [theme]);

  useEffect(() => {
    const rig = rigRef.current;
    const ringMat = ringMatRef.current;
    if (!rig) return;
    rig.setHighlights(selectedMuscle, secondaryMuscles, highlightLime ? 'lime' : 'crimson');
    if (ringMat) {
      ringMat.color.setHex(highlightLime && selectedMuscle ? 0xc6f432 : 0xe11d48);
    }
    requestRenderRef.current?.();
  }, [selectedMuscle, secondaryMuscles, highlightLime]);

  const switchView = (side: 'front' | 'back') => {
    setViewSide(side);
    targetCamPosRef.current = new THREE.Vector3(0, 1.08, side === 'front' ? 2.88 : -2.88);
    requestRenderRef.current?.();
  };

  const resetCamera = () => {
    controlsRef.current?.target.set(0, 0.94, 0);
    switchView('front');
  };

  if (heroMode) {
    return (
      <div ref={wrapperRef} className="w-full h-full relative">
        {webglError ? (
          <div className={`w-full ${heightClass}`}>
            <InteractiveAnatomySvg2D
              theme={theme}
              selectedMuscle={selectedMuscle}
              secondaryMuscles={secondaryMuscles}
              onSelectMuscle={onSelectMuscle}
              viewSide={viewSide}
              onSwitchView={setViewSide}
              highlightLime={highlightLime}
              compact={compact}
            />
          </div>
        ) : (
          <div ref={containerRef} className={`w-full ${heightClass} cursor-grab active:cursor-grabbing`} />
        )}
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className="space-y-2">
      {/* Unblocked 3D Anatomy Canvas */}
      <div
        className={`relative w-full ${heightClass} rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-[#F4F7FA] dark:bg-[#0B0F17]`}
      >
        {webglError ? (
          <InteractiveAnatomySvg2D
            theme={theme}
            selectedMuscle={selectedMuscle}
            secondaryMuscles={secondaryMuscles}
            onSelectMuscle={onSelectMuscle}
            viewSide={viewSide}
            onSwitchView={setViewSide}
            highlightLime={highlightLime}
            compact={compact}
          />
        ) : (
          <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        )}
      </div>

      {/* Slim Stage Controls Below Canvas (Never Blocking Feet or Platform) */}
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => switchView('front')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                viewSide === 'front'
                  ? 'bg-[#E11D48] text-white'
                  : 'bg-[#FFFFFF] dark:bg-[#151C28] text-[#0B0F17] dark:text-[#F4F7FA] border border-black/10 dark:border-white/10'
              }`}
            >
              Front
            </button>
            <button
              type="button"
              onClick={() => switchView('back')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                viewSide === 'back'
                  ? 'bg-[#E11D48] text-white'
                  : 'bg-[#FFFFFF] dark:bg-[#151C28] text-[#0B0F17] dark:text-[#F4F7FA] border border-black/10 dark:border-white/10'
              }`}
            >
              Back
            </button>
          </div>

          <button
            type="button"
            onClick={resetCamera}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#151C28] text-[#0B0F17] dark:text-[#F4F7FA] border border-black/10 dark:border-white/10 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#475569] dark:text-[#94A3B8]" />
            <span>Reset View</span>
          </button>
        </div>
      )}
    </div>
  );
};
