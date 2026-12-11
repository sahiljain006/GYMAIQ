import React, { useEffect, useRef, useState } from 'react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { useGym } from '../context/GymContext';
import { playTimerBeep, speakCue, triggerHaptic } from '../utils/voiceFeedback';
import { Camera, Loader2, RefreshCw, ShieldCheck, Video, VideoOff, Volume2, VolumeX } from 'lucide-react';

type SpotterExercise = 'bicep_curl' | 'squat' | 'pushup' | 'overhead_press';

const SPOTTER_CONFIG: Record<
  SpotterExercise,
  { label: string; downThreshold: number; upThreshold: number; tip: string }
> = {
  bicep_curl: {
    label: 'Bicep Curls',
    downThreshold: 145,
    upThreshold: 55,
    tip: 'Keep elbows pinned near ribs; flex cleanly without torso swing.',
  },
  squat: {
    label: 'Squats',
    downThreshold: 100,
    upThreshold: 162,
    tip: 'Stand 3/4 sideways; descend until thighs reach near parallel, chest proud.',
  },
  pushup: {
    label: 'Push-Ups',
    downThreshold: 95,
    upThreshold: 160,
    tip: 'Frame torso sideways; keep hips aligned and lower chest near the floor.',
  },
  overhead_press: {
    label: 'Shoulder Press',
    downThreshold: 95,
    upThreshold: 160,
    tip: 'Face camera cleanly; press weights straight overhead until elbows near lockout.',
  },
};

function computeAngleDeg(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number }
): number {
  const abX = a.x - b.x;
  const abY = a.y - b.y;
  const cbX = c.x - b.x;
  const cbY = c.y - b.y;
  const dot = abX * cbX + abY * cbY;
  const mag1 = Math.hypot(abX, abY);
  const mag2 = Math.hypot(cbX, cbY);
  if (mag1 === 0 || mag2 === 0) return 180;
  const cos = Math.max(-1, Math.min(1, dot / (mag1 * mag2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

export const AiSpotterPanel: React.FC = () => {
  const { voiceCoachEnabled, setVoiceCoachEnabled } = useGym();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const stageRef = useRef<'up' | 'down'>('up');
  const lastVideoTimeRef = useRef<number>(-1);

  const [selectedEx, setSelectedEx] = useState<SpotterExercise>('bicep_curl');
  const selectedExRef = useRef<SpotterExercise>(selectedEx);
  selectedExRef.current = selectedEx;

  const [cameraActive, setCameraActive] = useState(false);
  const [loadingModel, setLoadingModel] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reps, setReps] = useState(0);
  const [currentAngle, setCurrentAngle] = useState<number | null>(null);
  const [formCue, setFormCue] = useState<string>('Position yourself inside the camera frame to start.');

  const stopSpotter = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopSpotter();
      landmarkerRef.current?.close();
    };
  }, []);

  const initPoseDetector = async (): Promise<PoseLandmarker> => {
    if (landmarkerRef.current) return landmarkerRef.current;
    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
    );
    const detector = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
    landmarkerRef.current = detector;
    return detector;
  };

  const startSpotter = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Camera access is not available on this device or browser context.');
      return;
    }
    setLoadingModel(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 540 } },
        audio: false,
      });
      streamRef.current = stream;

      const detector = await initPoseDetector();

      setCameraActive(true);
      stageRef.current = selectedExRef.current === 'bicep_curl' ? 'down' : 'up';
      setFormCue(SPOTTER_CONFIG[selectedExRef.current].tip);

      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.play().catch(() => {});

        const loop = () => {
          const vid = videoRef.current;
          const canvas = canvasRef.current;
          if (!vid || !streamRef.current) return;

          if (vid.readyState >= 2 && vid.currentTime !== lastVideoTimeRef.current) {
            lastVideoTimeRef.current = vid.currentTime;
            const res = detector.detectForVideo(vid, performance.now());
            const ctx = canvas?.getContext('2d');
            if (canvas && ctx) {
              if (canvas.width !== vid.videoWidth || canvas.height !== vid.videoHeight) {
                canvas.width = vid.videoWidth || 640;
                canvas.height = vid.videoHeight || 480;
              }
              ctx.clearRect(0, 0, canvas.width, canvas.height);

              const landmarks = res.landmarks?.[0];
              if (landmarks && landmarks.length >= 29) {
                const mode = selectedExRef.current;
                let aIdx = 11;
                let bIdx = 13;
                let cIdx = 15;
                if (mode === 'squat') {
                  aIdx = 24;
                  bIdx = 26;
                  cIdx = 28;
                } else {
                  aIdx = 12;
                  bIdx = 14;
                  cIdx = 16;
                }

                const pA = landmarks[aIdx];
                const pB = landmarks[bIdx];
                const pC = landmarks[cIdx];

                if (pA && pB && pC) {
                  const angle = Math.round(computeAngleDeg(pA, pB, pC));
                  setCurrentAngle(angle);

                  // Draw clean kinematic lines on canvas
                  ctx.strokeStyle = '#CE123B';
                  ctx.lineWidth = 4;
                  ctx.beginPath();
                  ctx.moveTo(pA.x * canvas.width, pA.y * canvas.height);
                  ctx.lineTo(pB.x * canvas.width, pB.y * canvas.height);
                  ctx.lineTo(pC.x * canvas.width, pC.y * canvas.height);
                  ctx.stroke();

                  for (const pt of [pA, pB, pC]) {
                    ctx.fillStyle = '#F5F5F2';
                    ctx.beginPath();
                    ctx.arc(pt.x * canvas.width, pt.y * canvas.height, 6, 0, Math.PI * 2);
                    ctx.fill();
                  }

                  const cfg = SPOTTER_CONFIG[mode];
                  if (mode === 'bicep_curl') {
                    // Extension -> Curl peak counts 1 rep
                    if (angle > cfg.downThreshold) {
                      stageRef.current = 'down';
                      setFormCue('Extend fully, now curl up.');
                    } else if (angle < cfg.upThreshold && stageRef.current === 'down') {
                      stageRef.current = 'up';
                      setReps((r) => {
                        const next = r + 1;
                        playTimerBeep(880, 120);
                        triggerHaptic(35);
                        if (voiceCoachEnabled) speakCue(`${next}`, true);
                        return next;
                      });
                      setFormCue('Peak squeeze! Lower smoothly.');
                    }
                  } else {
                    // Up -> Deep flexion -> Lockout counts 1 rep
                    if (angle < cfg.downThreshold) {
                      stageRef.current = 'down';
                      setFormCue(mode === 'squat' ? 'Good depth — drive up!' : 'Good control — press up!');
                    } else if (angle > cfg.upThreshold && stageRef.current === 'down') {
                      stageRef.current = 'up';
                      setReps((r) => {
                        const next = r + 1;
                        playTimerBeep(880, 120);
                        triggerHaptic(35);
                        if (voiceCoachEnabled) speakCue(`${next}`, true);
                        return next;
                      });
                      setFormCue('Clean rep locked!');
                    }
                  }
                }
              } else {
                setFormCue('Step back slightly so your full working limb is clearly visible.');
              }
            }
          }
          rafRef.current = requestAnimationFrame(loop);
        };
        rafRef.current = requestAnimationFrame(loop);
      });
    } catch (err) {
      stopSpotter();
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to start AI Spotter camera or load pose model offline.'
      );
    } finally {
      setLoadingModel(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-white dark:bg-[#202126] border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#CE123B] flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5" />
              <span>AI Camera Spotter · Real-Time Pose Tracking</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase mt-0.5">
              Live Rep Counter &amp; Form Feedback
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVoiceCoachEnabled(!voiceCoachEnabled)}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border ${
                voiceCoachEnabled
                  ? 'bg-[#CE123B] border-[#CE123B] text-white'
                  : 'border-black/10 dark:border-white/10 text-neutral-500'
              }`}
            >
              {voiceCoachEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>Voice {voiceCoachEnabled ? 'On' : 'Off'}</span>
            </button>
          </div>
        </div>

        {/* Exercise Selector */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(Object.keys(SPOTTER_CONFIG) as SpotterExercise[]).map((key) => {
            const active = selectedEx === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSelectedEx(key);
                  setReps(0);
                  stageRef.current = key === 'bicep_curl' ? 'down' : 'up';
                  setFormCue(SPOTTER_CONFIG[key].tip);
                }}
                className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#CE123B] text-white'
                    : 'bg-[#F5F5F2] dark:bg-[#101114] text-neutral-700 dark:text-neutral-300 hover:border-[#CE123B]/40'
                }`}
              >
                {SPOTTER_CONFIG[key].label}
              </button>
            );
          })}
        </div>

        {/* Camera Stage + Rep Overlay */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-8 relative aspect-video rounded-2xl overflow-hidden bg-[#101114] border border-white/10 flex items-center justify-center">
            {cameraActive ? (
              <>
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
                <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none scale-x-[-1]" />
                <div className="absolute top-3 left-3 px-3 py-1.5 rounded-lg bg-[#101114]/90 border border-white/15 text-xs font-bold text-white">
                  {formCue}
                </div>
              </>
            ) : (
              <div className="p-6 text-center space-y-3 text-white max-w-sm">
                <Video className="w-10 h-10 text-[#CE123B] mx-auto" />
                <div className="font-display text-xl font-bold uppercase">
                  Ready for {SPOTTER_CONFIG[selectedEx].label}
                </div>
                <p className="text-xs text-neutral-300 leading-relaxed">
                  {SPOTTER_CONFIG[selectedEx].tip}
                </p>
                <div className="text-[11px] text-neutral-400 flex items-center justify-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#CE123B]" />
                  <span>Processed locally in your browser — video never leaves your device.</span>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 space-y-3">
            <div className="p-4 rounded-2xl bg-[#F5F5F2] dark:bg-[#101114] border border-black/5 dark:border-white/10 text-center">
              <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                Reps Counted
              </div>
              <div className="font-mono-tabular text-6xl font-extrabold text-[#CE123B] leading-none mt-1">
                {reps}
              </div>
              {currentAngle !== null && (
                <div className="text-xs font-mono-tabular text-neutral-500 mt-2">
                  Joint Angle: {currentAngle}°
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              {cameraActive ? (
                <button
                  type="button"
                  onClick={stopSpotter}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#202126] text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <VideoOff className="w-4 h-4 text-[#CE123B]" />
                  <span>Stop Camera</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startSpotter}
                  disabled={loadingModel}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#CE123B] hover:bg-[#e11435] disabled:opacity-60 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loadingModel ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                  <span>{loadingModel ? 'Loading Pose Engine...' : 'Start Camera Spotter'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setReps(0)}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#CE123B]" />
                <span>Reset Rep Counter</span>
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-[#CE123B]/10 border border-[#CE123B]/30 text-xs text-[#CE123B] font-semibold">
                {errorMsg}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
