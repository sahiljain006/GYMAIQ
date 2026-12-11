import { CoachGender } from '../types/gym';

let audioCtx: AudioContext | null = null;

export const COACH_GREETINGS = [
  'Grip tight. Lift like dynamite!',
  'Pick your lift. Feel the power shift!',
  'Hear that clink? You’re stronger than you think!',
  'Set the pace. Own this place!',
  'Steel and sweat. Best set yet!',
  'You bring the grit. I’ll build the split!',
];

export const COMPLETION_GREETING = 'Rack it. Track it. Come back and crack it.';

const SESSION_GREETING_KEY = 'gymaiq_greeting_played_session';
const GREETING_INDEX_KEY = 'gymaiq_greeting_index';

export function playTimerBeep(frequency = 760, durationMs = 160) {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    if (!audioCtx) audioCtx = new AudioCtor();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + durationMs / 1000);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

export function triggerHaptic(pattern: number | number[] = 50) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore
    }
  }
}

function pickVoiceByGender(gender: CoachGender): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!Array.isArray(voices) || voices.length === 0) return null;

  const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = enVoices.length > 0 ? enVoices : voices;

  const femalePattern = /female|samantha|victoria|karen|zira|aria|jenny|susan|moira|tessa|fiona/i;
  const malePattern = /male|daniel|alex|david|mark|guy|george|oliver|fred|aaron|rishi/i;

  const matched = pool.find((v) =>
    gender === 'female' ? femalePattern.test(v.name) : malePattern.test(v.name)
  );
  return matched || pool[0] || null;
}

export function speakCue(
  text: string,
  enabled = true,
  gender: CoachGender = 'male'
) {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const chosenVoice = pickVoiceByGender(gender);
    if (chosenVoice) {
      utter.voice = chosenVoice;
    }
    utter.rate = 1.03;
    utter.pitch = gender === 'female' ? 1.12 : 0.92;
    utter.volume = 0.92;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis restrictions
  }
}

export function getNextGreetingLine(): string {
  if (typeof window === 'undefined') return COACH_GREETINGS[0];
  try {
    const raw = window.localStorage.getItem(GREETING_INDEX_KEY);
    const current = raw ? parseInt(raw, 10) : 0;
    const safeIdx = Number.isFinite(current) ? current % COACH_GREETINGS.length : 0;
    const line = COACH_GREETINGS[safeIdx];
    window.localStorage.setItem(GREETING_INDEX_KEY, String((safeIdx + 1) % COACH_GREETINGS.length));
    return line;
  } catch {
    return COACH_GREETINGS[0];
  }
}

export function playSessionGreetingOnce(enabled: boolean, gender: CoachGender): string | null {
  if (!enabled || typeof window === 'undefined') return null;
  try {
    if (window.sessionStorage.getItem(SESSION_GREETING_KEY) === '1') {
      return null;
    }
    window.sessionStorage.setItem(SESSION_GREETING_KEY, '1');
  } catch {
    // Proceed even if sessionStorage is blocked
  }
  const line = getNextGreetingLine();
  speakCue(line, true, gender);
  return line;
}

export function speakNextGreeting(gender: CoachGender): string {
  const line = getNextGreetingLine();
  speakCue(line, true, gender);
  return line;
}

export function stopSpeaking() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }
}
