import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useGym } from '../context/GymContext';
import { EXERCISES, MUSCLE_METADATA } from '../data/exercises';
import { MuscleRegion } from '../types/gym';
import { EquipmentScanResponse, scanEquipmentPhoto } from '../services/aiClient';
import { ExercisePanelCard } from './ExercisePanelCard';
import { trackGymEvent } from '../utils/analytics';
import {
  ELEVEN_MUSCLE_REGIONS,
  matchesEquipmentRequirements,
  matchesMuscleRegion,
} from '../utils/fitnessMath';
import {
  AlertTriangle,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Video,
  X,
} from 'lucide-react';

const QUICK_EQUIPMENT = [
  'Dumbbells',
  'Barbell',
  'Bench',
  'Cable machine',
  'Lat pulldown machine',
  'Leg press',
  'Pull-up bar',
  'Kettlebells',
  'Resistance bands',
  'Smith machine',
  'Hand gripper',
  'Bodyweight',
];

async function compressImageToJpegBase64(fileOrBlob: Blob): Promise<{ base64: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1024;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not initialize image processor.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > 2_800_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.62);
        }
        if (dataUrl.length > 3_200_000) {
          const scale = 720 / Math.max(width, height);
          const smallCanvas = document.createElement('canvas');
          smallCanvas.width = Math.max(1, Math.round(width * scale));
          smallCanvas.height = Math.max(1, Math.round(height * scale));
          const smallCtx = smallCanvas.getContext('2d');
          if (smallCtx) {
            smallCtx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
            dataUrl = smallCanvas.toDataURL('image/jpeg', 0.65);
          }
        }
        resolve({ base64: dataUrl, previewUrl: dataUrl });
      };
      img.onerror = () =>
        reject(new Error('Could not read that image format. Please use a JPEG, PNG, or WebP photo.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read selected image.'));
    reader.readAsDataURL(fileOrBlob);
  });
}

export const EquipmentScannerPanel: React.FC = () => {
  const {
    scannedEquipment,
    setScannedEquipment,
    setDetectedGearLabels,
    startQuickWorkout,
    registerBackDismissHandler,
    showToast,
  } = useGym();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const manualGearSectionRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [focusMuscle, setFocusMuscle] = useState<MuscleRegion | 'All'>('All');
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<EquipmentScanResponse | null>(null);
  const [selectedScanCategories, setSelectedScanCategories] = useState<string[]>([]);
  const [scanConfirmed, setScanConfirmed] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  const safeEquipment = useMemo(
    () => (Array.isArray(scannedEquipment) ? scannedEquipment.filter((g) => g && g !== 'All equipment') : []),
    [scannedEquipment]
  );

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    return registerBackDismissHandler('scanner-camera', () => {
      if (cameraOpen) {
        stopCamera();
        return true;
      }
      return false;
    });
  }, [cameraOpen, registerBackDismissHandler]);

  const clearScanPhoto = () => {
    setPreviewImage(null);
    setScanResult(null);
    setScanConfirmed(false);
    setScanError(null);
  };

  const openLiveCamera = async () => {
    setScanError(null);
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera is unavailable in this browser. Upload a photo or choose gear below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      const msg =
        err instanceof Error && /permission|denied|notallowed/i.test(err.message)
          ? 'Camera permission denied. Upload a photo or choose equipment manually below.'
          : 'Unable to access live camera on this device. Upload a photo or choose equipment manually below.';
      setCameraError(msg);
    }
  };

  const runScan = async (base64DataUrl: string) => {
    setScanning(true);
    setScanError(null);
    setScanConfirmed(false);
    try {
      const res = await scanEquipmentPhoto({
        imageBase64: base64DataUrl,
        mimeType: 'image/jpeg',
        targetBodyPart: focusMuscle,
      });
      setScanResult(res);
      const cats = Array.isArray(res.matchedEquipmentCategories)
        ? res.matchedEquipmentCategories.filter(Boolean)
        : [];
      setSelectedScanCategories(cats);
      trackGymEvent('Equipment Scan Completed', {
        detectedCount: cats.length,
        uncertain: Boolean(res.isUncertain),
      });
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to scan photo right now.');
    } finally {
      setScanning(false);
    }
  };

  const handleToggleScannedCategory = (cat: string) => {
    setSelectedScanCategories((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat]
    );
    setScanConfirmed(false);
  };

  const handleConfirmScannedEquipment = () => {
    if (!scanResult) return;
    const matched = selectedScanCategories.length > 0
      ? selectedScanCategories
      : Array.isArray(scanResult.matchedEquipmentCategories)
        ? scanResult.matchedEquipmentCategories.filter(Boolean)
        : [];
    const labels =
      Array.isArray(scanResult.detectedItems) && scanResult.detectedItems.length > 0
        ? scanResult.detectedItems
        : scanResult.detectedEquipmentName
          ? [scanResult.detectedEquipmentName]
          : [];

    if (matched.length > 0) {
      const merged = Array.from(new Set([...safeEquipment, ...matched]));
      setScannedEquipment(merged);
    }
    if (labels.length > 0) {
      setDetectedGearLabels(labels);
    }
    setScanConfirmed(true);
    showToast(`Added ${matched.join(', ') || scanResult.detectedEquipmentName || 'equipment'} to My Equipment.`);
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    const maxDim = 1024;
    let width = video.videoWidth;
    let height = video.videoHeight;
    if (width > maxDim || height > maxDim) {
      if (width > height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    stopCamera();
    setPreviewImage(dataUrl);
    await runScan(dataUrl);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError(null);
    setCameraError(null);
    try {
      const { base64, previewUrl } = await compressImageToJpegBase64(file);
      setPreviewImage(previewUrl);
      await runScan(base64);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Could not load selected image.');
    }
  };

  const toggleEquipment = (eq: string) => {
    const exists = safeEquipment.includes(eq);
    const next = exists ? safeEquipment.filter((item) => item !== eq) : [...safeEquipment, eq];
    setScannedEquipment(next);
  };

  // Show exercises for confirmed gear, or preview pending scan categories while waiting for confirmation
  const effectiveEquipmentFilter = useMemo(() => {
    if (scanResult && !scanResult.isUncertain && !scanConfirmed && selectedScanCategories.length > 0) {
      return selectedScanCategories;
    }
    return safeEquipment;
  }, [scanResult, scanConfirmed, selectedScanCategories, safeEquipment]);

  const isHomeOnlyGear =
    effectiveEquipmentFilter.length > 0 &&
    effectiveEquipmentFilter.every((eq) => eq === 'Bodyweight' || eq === 'No equipment');

  const matchedExercises = useMemo(() => {
    return EXERCISES.filter((ex) => {
      if (
        effectiveEquipmentFilter.length > 0 &&
        !matchesEquipmentRequirements(ex, effectiveEquipmentFilter, isHomeOnlyGear ? 'Home' : 'Gym')
      ) {
        return false;
      }
      if (focusMuscle !== 'All' && !matchesMuscleRegion(ex, focusMuscle)) return false;
      return ex.animationKey !== 'idle';
    });
  }, [effectiveEquipmentFilter, focusMuscle, isHomeOnlyGear]);

  const equipmentHeading =
    scanResult?.detectedEquipmentName ||
    scanResult?.matchedEquipmentCategories?.join(' · ') ||
    'Not clearly visible';

  const purposeText = scanResult?.purpose || scanResult?.summary || '';

  const hasConfidentSelection =
    !scanResult || !scanResult.isUncertain || selectedScanCategories.length > 0 || scanConfirmed;

  const musclesTrainedLabels = useMemo(() => {
    if (scanResult?.isUncertain && selectedScanCategories.length === 0) {
      return [];
    }
    if (Array.isArray(scanResult?.musclesTrained) && scanResult.musclesTrained.length > 0) {
      return scanResult.musclesTrained;
    }
    const set = new Set<string>();
    for (const ex of matchedExercises.slice(0, 6)) {
      const meta = MUSCLE_METADATA[ex.targetMuscle];
      set.add(meta ? meta.name.split('(')[0].trim() : ex.bodyPart);
    }
    return Array.from(set).slice(0, 5);
  }, [scanResult, selectedScanCategories.length, matchedExercises]);

  return (
    <div className="space-y-4">
      {/* Scanner Header Card */}
      <section className="rounded-3xl bg-[#0B0F17] dark:bg-[#151C28] text-[#F4F7FA] border border-white/10 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-xl">
          <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#22D3EE] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Equipment Scanner</span>
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight leading-none">
            Identify Any Gym Tool or Machine
          </h2>
          <p className="text-xs sm:text-sm text-[#94A3B8]">
            Take a quick photo or upload one to see what it is called, what it trains, toggle matched gear, and start exercises.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openLiveCamera}
            disabled={scanning}
            className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>Take Photo</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={scanning}
            className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#151C28] dark:bg-[#0B0F17] hover:bg-white/15 text-[#F4F7FA] border border-white/15 text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 text-[#22D3EE]" />
            <span>Upload Photo</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />
      </section>

      {cameraError && (
        <div className="p-4 rounded-2xl bg-[#151C28] border border-[#E11D48]/45 text-xs text-[#F4F7FA] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#E11D48] shrink-0" />
            <span>{cameraError}</span>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#E11D48] text-white font-bold cursor-pointer"
          >
            Upload Photo
          </button>
        </div>
      )}

      {cameraOpen && (
        <section className="rounded-3xl overflow-hidden bg-[#0B0F17] border border-[#22D3EE]/45 shadow-xl">
          <video ref={videoRef} playsInline muted className="w-full max-h-[380px] object-cover" />
          <div className="p-4 bg-[#151C28] flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={stopCamera}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 text-[#F4F7FA] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Close Camera</span>
            </button>
            <button
              type="button"
              onClick={handleCaptureFrame}
              className="min-h-[46px] px-5 py-2.5 rounded-2xl bg-[#E11D48] text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer"
            >
              <Video className="w-4 h-4" />
              <span>Capture &amp; Identify</span>
            </button>
          </div>
        </section>
      )}

      {(scanning || previewImage || scanError) && (
        <section className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
          {scanError && (
            <div className="p-3.5 rounded-2xl bg-[#E11D48]/10 border border-[#E11D48]/35 text-xs text-[#E11D48] font-semibold space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{scanError}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {previewImage && (
                  <button
                    type="button"
                    onClick={() => runScan(previewImage)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#E11D48] text-white text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry Scan</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => manualGearSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-black/[0.08] dark:bg-[#0B0F17] text-[#0B0F17] dark:text-[#F4F7FA] text-xs font-bold cursor-pointer"
                >
                  Choose Equipment Manually
                </button>
              </div>
            </div>
          )}

          {previewImage && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-4 relative rounded-2xl overflow-hidden bg-black/10 aspect-[4/3]">
                <img src={previewImage} alt="Scanned gym gear" className="w-full h-full object-cover" />
                {scanning && (
                  <div className="absolute inset-0 bg-[#0B0F17]/85 flex flex-col items-center justify-center text-[#F4F7FA] gap-2">
                    <Loader2 className="w-6 h-6 animate-spin text-[#22D3EE]" />
                    <span className="text-xs font-bold">Identifying equipment...</span>
                  </div>
                )}
              </div>

              <div className="md:col-span-8 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#0e7490] dark:text-[#22D3EE]">
                    {scanning ? 'Analyzing Photo' : 'Scan Result'}
                  </span>
                  {!scanning && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => runScan(previewImage)}
                        className="min-h-[40px] px-2.5 text-xs font-bold text-[#E11D48] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Rescan</span>
                      </button>
                      <button
                        type="button"
                        onClick={clearScanPhoto}
                        aria-label="Clear photo"
                        className="min-h-[40px] px-2.5 text-xs font-bold text-[#475569] dark:text-[#94A3B8] hover:text-[#E11D48] flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Clear</span>
                      </button>
                    </div>
                  )}
                </div>

                {scanResult && !scanning && (
                  <div className="space-y-3">
                    {scanResult.isUncertain && (
                      <div className="p-3 rounded-xl bg-[#FF9F43]/12 border border-[#FF9F43]/35 text-xs text-[#b45309] dark:text-[#FF9F43] font-semibold flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          {scanResult.uncertaintyReason ||
                            'Not 100% sure — confirm below or choose equipment manually below.'}
                        </span>
                      </div>
                    )}

                    {/* 1. Equipment Name & Multi-Item Selection */}
                    <div className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] space-y-2">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                        Equipment Identified
                      </div>
                      <div className="text-base font-extrabold text-[#0B0F17] dark:text-[#F4F7FA]">
                        {equipmentHeading}
                      </div>
                      {Array.isArray(scanResult.matchedEquipmentCategories) &&
                        scanResult.matchedEquipmentCategories.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            <div className="text-[10px] font-bold text-[#64748B]">
                              Tap categories to include before saving:
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {scanResult.matchedEquipmentCategories.map((cat) => {
                                const selected = selectedScanCategories.includes(cat);
                                return (
                                  <button
                                    key={cat}
                                    type="button"
                                    onClick={() => handleToggleScannedCategory(cat)}
                                    className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition-colors ${
                                      selected
                                        ? 'bg-[#C6F432] text-[#0B0F17]'
                                        : 'bg-black/5 dark:bg-white/10 text-[#475569] dark:text-[#94A3B8]'
                                    }`}
                                  >
                                    {selected && <Check className="w-3 h-3" />}
                                    <span>{cat}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                    </div>

                    {/* 2. Purpose + Muscles Trained */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] space-y-1">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                          How to Use &amp; Safety Tip
                        </div>
                        <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                          {purposeText}
                          {matchedExercises[0]?.safetyInstructions
                            ? ` Tip: ${matchedExercises[0].safetyInstructions}`
                            : ''}
                        </p>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17] space-y-1">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                          Muscles Trained
                        </div>
                        <div className="text-xs font-bold text-[#0B0F17] dark:text-[#F4F7FA] leading-relaxed">
                          {musclesTrainedLabels.length > 0
                            ? musclesTrainedLabels.join(', ')
                            : 'Select focus below to see matched exercises'}
                        </div>
                      </div>
                    </div>

                    {/* 3. Explicit Confirmation CTA (Never auto-saved or shown with empty uncertain gear) */}
                    {scanResult.isUncertain && selectedScanCategories.length === 0 && !scanConfirmed ? (
                      <div className="flex flex-wrap gap-2">
                        {previewImage && (
                          <button
                            type="button"
                            onClick={() => runScan(previewImage)}
                            className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" />
                            <span>Retry Scan</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            manualGearSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                          }
                          className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#0B0F17] dark:bg-[#F4F7FA] text-[#F4F7FA] dark:text-[#0B0F17] text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <span>Choose Gear Manually</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {!scanConfirmed ? (
                          <button
                            type="button"
                            onClick={handleConfirmScannedEquipment}
                            disabled={selectedScanCategories.length === 0}
                            className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#E11D48] hover:bg-[#be123c] disabled:opacity-45 text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            <span>Use This Equipment</span>
                          </button>
                        ) : (
                          <div className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#C6F432] text-[#0B0F17] text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2">
                            <Check className="w-4 h-4" />
                            <span>Saved in My Equipment</span>
                          </div>
                        )}

                        {hasConfidentSelection && matchedExercises.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              startQuickWorkout(
                                matchedExercises.slice(0, 4),
                                `${equipmentHeading} Session`,
                                isHomeOnlyGear ? 'Home' : 'Gym',
                                focusMuscle === 'All' ? 'Scanned Equipment' : focusMuscle
                              )
                            }
                            className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#0B0F17] dark:bg-[#F4F7FA] text-[#F4F7FA] dark:text-[#0B0F17] text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Play className="w-4 h-4 fill-current" />
                            <span>Start Workout</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Manual Gear & Muscle Selection */}
      <section
        ref={manualGearSectionRef}
        className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-xl font-bold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
              Select Equipment Manually
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              {safeEquipment.length === 0
                ? 'Showing all equipment — tap items to narrow down.'
                : `Saved gear: ${safeEquipment.join(', ')}`}
            </p>
          </div>
          {safeEquipment.length > 0 && (
            <button
              type="button"
              onClick={() => setScannedEquipment([])}
              className="min-h-[44px] px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] text-xs font-bold cursor-pointer"
            >
              Show All Equipment
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {QUICK_EQUIPMENT.map((eq) => {
            const active = safeEquipment.includes(eq);
            return (
              <button
                key={eq}
                type="button"
                onClick={() => toggleEquipment(eq)}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-1.5 text-left cursor-pointer ${
                  active
                    ? 'bg-[#E11D48] text-white'
                    : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#475569] dark:text-[#94A3B8]'
                }`}
              >
                <span className="leading-tight">{eq}</span>
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['All', ...ELEVEN_MUSCLE_REGIONS] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setFocusMuscle(m)}
              className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                focusMuscle === m
                  ? 'bg-[#E11D48] text-white'
                  : 'bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </section>

      {scanResult && Array.isArray(scanResult.extraExercises) && scanResult.extraExercises.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-display text-xl font-bold uppercase flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0e7490] dark:text-[#22D3EE]" />
            <span>Additional Moves From Photo</span>
          </h3>
          <div className="space-y-2.5 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
            {scanResult.extraExercises.map((ex, idx) => (
              <ExercisePanelCard
                key={`${ex.name}-${idx}`}
                variant="row"
                custom={{
                  name: ex.name,
                  sets: ex.sets,
                  reps: ex.reps,
                  durationSeconds: ex.durationSeconds,
                  movementType: ex.movementType,
                  isHoldExercise: ex.isHoldExercise,
                  restSeconds: ex.restSeconds,
                  equipment: ex.equipment,
                  targetMuscle: ex.targetMuscle,
                  coachingCue: ex.coachingCue,
                  commonMistake: ex.commonMistake,
                }}
              />
            ))}
          </div>
        </section>
      )}

      {/* 4. Matching Exercises With 3D Demos */}
      <div className="space-y-2.5 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
        {matchedExercises.map((ex) => (
          <ExercisePanelCard key={`eq-${ex.id}`} exercise={ex} variant="row" bodyweightOnly={isHomeOnlyGear} />
        ))}
      </div>
    </div>
  );
};
