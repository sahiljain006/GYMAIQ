import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import { Analytics } from '@vercel/analytics/react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GymProvider, useGym } from './context/GymContext';
import { ExerciseInspectModal } from './components/ExerciseInspectModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { TodayView } from './components/views/TodayView';
import { AppSection } from './types/gym';
import {
  createPhoneRecaptcha,
  FIREBASE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  formatFirebaseAuthError,
  MISSING_FIREBASE_ENV_VARS,
  sendPhoneOtp,
} from './services/firebase';
import {
  ArrowLeft,
  BarChart3,
  Check,
  ChevronDown,
  Dumbbell,
  Flame,
  Info,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Moon,
  Phone,
  Sparkles,
  Sun,
  User,
  X,
} from 'lucide-react';

const CHUNK_RELOAD_GUARD_KEY = 'gymaiq_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('Loading chunk') ||
    msg.includes('ChunkLoadError')
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await importer();
    } catch (err) {
      if (typeof window !== 'undefined' && isChunkLoadError(err)) {
        let shouldReload = false;
        try {
          const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
          if (Date.now() - lastReload >= CHUNK_RELOAD_COOLDOWN_MS) {
            window.sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(Date.now()));
            shouldReload = true;
          }
        } catch {
          shouldReload = true;
        }
        if (shouldReload) {
          if ('caches' in window) {
            try {
              const keys = await caches.keys();
              await Promise.all(
                keys
                  .filter(
                    (k) =>
                      k.includes('workbox') ||
                      k.includes('precache') ||
                      k.includes('gymaiq-pages') ||
                      k.includes('html')
                  )
                  .map((k) => caches.delete(k).catch(() => false))
              );
            } catch {
              // Ignore cache delete errors
            }
          }
          window.location.reload();
          return new Promise<{ default: T }>(() => {});
        }
      }
      throw err;
    }
  });
}

const TrainView = lazyWithRetry(() =>
  import('./components/views/TrainView').then((m) => ({ default: m.TrainView }))
);
const AiCoachView = lazyWithRetry(() =>
  import('./components/views/AiCoachView').then((m) => ({ default: m.AiCoachView }))
);
const ProgressView = lazyWithRetry(() =>
  import('./components/views/ProgressView').then((m) => ({ default: m.ProgressView }))
);
const ProfileView = lazyWithRetry(() =>
  import('./components/views/ProfileView').then((m) => ({ default: m.ProfileView }))
);

interface NavTab {
  id: AppSection;
  label: string;
  mobileLabel: string;
  icon: React.FC<{ className?: string }>;
}

const NAV_TABS: NavTab[] = [
  { id: 'today', label: 'Arena', mobileLabel: 'Arena', icon: Flame },
  { id: 'train', label: 'Train', mobileLabel: 'Train', icon: Dumbbell },
  { id: 'coach', label: 'AI Coach', mobileLabel: 'AI Coach', icon: Sparkles },
  { id: 'progress', label: 'Progress', mobileLabel: 'Progress', icon: BarChart3 },
  { id: 'profile', label: 'Profile', mobileLabel: 'Profile', icon: User },
];

const ViewFallback: React.FC = () => (
  <div className="rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/[0.08] dark:border-white/10 p-10 flex items-center justify-center">
    <div className="flex items-center gap-3 text-xs font-extrabold uppercase tracking-wider text-[#E11D48]">
      <div className="w-4 h-4 rounded-full border-2 border-[#E11D48] border-t-transparent animate-spin" />
      <span>Loading Section...</span>
    </div>
  </div>
);

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

const AuthModal: React.FC<AuthModalProps> = ({ open, onClose }) => {
  const {
    isFirebaseConfigured,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    resetPassword,
    authError,
    setAuthError,
    showToast,
  } = useGym();

  const [mode, setMode] = useState<'email' | 'phone'>('email');
  const [emailAction, setEmailAction] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [localMsg, setLocalMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    if (!open) {
      setLocalMsg(null);
      setAuthError(null);
      setConfirmationResult(null);
      setOtpCode('');
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // Ignore
        }
        recaptchaRef.current = null;
      }
    }
  }, [open, setAuthError]);

  if (!open) return null;

  const handleGoogle = async () => {
    setBusy(true);
    setLocalMsg(null);
    try {
      const ok = await loginWithGoogle();
      if (ok) showToast('Signed in with Google.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalMsg(null);
    setAuthError(null);
    if (!email.trim()) return;
    setBusy(true);
    try {
      if (emailAction === 'reset') {
        const ok = await resetPassword(email);
        if (ok) {
          setLocalMsg('Password reset link sent to your email.');
        }
        return;
      }
      if (emailAction === 'signup') {
        const ok = await registerWithEmail(email, password, displayName);
        if (ok) showToast('Account created and signed in.');
        return;
      }
      const ok = await loginWithEmail(email, password);
      if (ok) showToast('Signed in cleanly.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendPhoneCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalMsg(null);
    setAuthError(null);
    if (!phoneNumber.trim()) return;
    setBusy(true);
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = createPhoneRecaptcha('gymaiq-phone-recaptcha');
      }
      const conf = await sendPhoneOtp(phoneNumber, recaptchaRef.current);
      setConfirmationResult(conf);
      setLocalMsg('Verification code sent via SMS.');
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // Ignore
        }
        recaptchaRef.current = null;
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmationResult || !otpCode.trim()) return;
    setBusy(true);
    setAuthError(null);
    try {
      await confirmationResult.confirm(otpCode.trim());
      onClose();
      showToast('Signed in with phone.');
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/15 p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#E11D48]">
              GYMAIQ Account
            </div>
            <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
              Sign In or Create Account
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-black/[0.05] dark:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!isFirebaseConfigured && (
          <div className="p-3.5 rounded-2xl bg-[#0B0F17] text-[#F4F7FA] border border-white/15 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 font-extrabold text-[#C6F432]">
              <Info className="w-4 h-4 shrink-0" />
              <span>Guest Mode Active</span>
            </div>
            <p className="text-[#94A3B8] leading-relaxed">
              Workouts, progress, and AI Coach are saved locally on this device in Guest Mode.
            </p>
            <details className="pt-0.5">
              <summary className="cursor-pointer font-bold text-[#94A3B8] hover:text-white select-none">
                Developer details
              </summary>
              <p className="mt-1.5 text-[#94A3B8] leading-relaxed">
                Missing config:{' '}
                <code className="text-white">
                  {MISSING_FIREBASE_ENV_VARS.length > 0
                    ? MISSING_FIREBASE_ENV_VARS.join(', ')
                    : 'VITE_FIREBASE_API_KEY'}
                </code>{' '}
                for project <code className="text-white">{FIREBASE_PROJECT_ID}</code> (DB:{' '}
                <code className="text-white">{FIREBASE_DATABASE_ID}</code>).
              </p>
            </details>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogle}
          disabled={busy}
          className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#0B0F17] dark:bg-[#F4F7FA] text-[#F4F7FA] dark:text-[#0B0F17] text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4 text-[#E11D48]" />}
          <span>Continue with Google</span>
        </button>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F4F7FA] dark:bg-[#0B0F17]">
          <button
            type="button"
            onClick={() => setMode('email')}
            className={`min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'email' ? 'bg-[#E11D48] text-white' : 'text-[#475569] dark:text-[#94A3B8]'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Email</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('phone')}
            className={`min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'phone' ? 'bg-[#E11D48] text-white' : 'text-[#475569] dark:text-[#94A3B8]'
            }`}
          >
            <Phone className="w-3.5 h-3.5" />
            <span>Phone</span>
          </button>
        </div>

        {authError && (
          <div className="p-3 rounded-xl bg-[#E11D48]/12 border border-[#E11D48]/40 text-xs font-semibold text-[#E11D48]">
            {authError}
          </div>
        )}

        {localMsg && (
          <div className="p-3 rounded-xl bg-[#C6F432]/15 border border-[#C6F432]/45 text-xs font-bold text-[#3f6212] dark:text-[#C6F432] flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{localMsg}</span>
          </div>
        )}

        {mode === 'email' ? (
          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {emailAction === 'signup' && (
              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                  Your Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Athlete name"
                  className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm"
                />
              </div>
            )}

            <div>
              <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm"
              />
            </div>

            {emailAction !== 'reset' && (
              <div>
                <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-sm font-extrabold uppercase tracking-wide cursor-pointer disabled:opacity-50"
            >
              {busy
                ? 'Please wait...'
                : emailAction === 'signup'
                  ? 'Create Account'
                  : emailAction === 'reset'
                    ? 'Send Reset Email'
                    : 'Sign In'}
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => setEmailAction(emailAction === 'signup' ? 'signin' : 'signup')}
                className="min-h-[44px] px-1 text-[#E11D48] font-bold hover:underline cursor-pointer"
              >
                {emailAction === 'signup' ? 'Already have an account? Sign In' : 'New to GYMAIQ? Create account'}
              </button>
              <button
                type="button"
                onClick={() => setEmailAction(emailAction === 'reset' ? 'signin' : 'reset')}
                className="min-h-[44px] px-1 text-[#475569] dark:text-[#94A3B8] hover:underline cursor-pointer"
              >
                {emailAction === 'reset' ? 'Back to Sign In' : 'Forgot password?'}
              </button>
            </div>
          </form>
        ) : confirmationResult ? (
          <form onSubmit={handleVerifyOtp} className="space-y-3">
            <div>
              <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                6-Digit SMS Code
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="123456"
                className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm font-mono-tabular"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-sm font-extrabold uppercase cursor-pointer"
            >
              Verify Code &amp; Sign In
            </button>
          </form>
        ) : (
          <form onSubmit={handleSendPhoneCode} className="space-y-3">
            <div>
              <label className="text-[11px] font-bold uppercase text-[#475569] dark:text-[#94A3B8]">
                Phone Number (with country code)
              </label>
              <input
                type="tel"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full min-h-[44px] mt-1 px-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0B0F17] border border-black/10 dark:border-white/10 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-2xl bg-[#E11D48] hover:bg-[#be123c] text-white text-sm font-extrabold uppercase cursor-pointer"
            >
              Send SMS Code
            </button>
            <div id="gymaiq-phone-recaptcha" />
          </form>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-xl bg-black/[0.04] dark:bg-[#0B0F17] text-xs font-bold text-[#475569] dark:text-[#94A3B8] cursor-pointer"
        >
          Continue in Guest Mode
        </button>
      </div>
    </div>
  );
};

const GymShell: React.FC = () => {
  const {
    activeSection,
    setActiveSection,
    openProfileFromCurrent,
    activeWorkout,
    theme,
    toggleTheme,
    isGuest,
    profile,
    authModalOpen,
    setAuthModalOpen,
    logout,
    canGoBack,
    goBack,
    toastMessage,
  } = useGym();

  const [visitedTabs, setVisitedTabs] = useState<Set<AppSection>>(() => new Set(['today', activeSection]));
  const scrollPositionsRef = useRef<Partial<Record<AppSection, number>>>({});
  const prevSectionRef = useRef<AppSection>(activeSection);

  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisitedTabs((prev) => {
      if (prev.has(activeSection)) return prev;
      const next = new Set(prev);
      next.add(activeSection);
      return next;
    });

    const prev = prevSectionRef.current;
    if (prev !== activeSection) {
      scrollPositionsRef.current[prev] = window.scrollY;
      prevSectionRef.current = activeSection;
      const savedY = scrollPositionsRef.current[activeSection] ?? 0;
      requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: 'auto' });
      });
    }
  }, [activeSection]);

  // Hide bottom tab bar when mobile soft keyboard is active on text inputs
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'TEXTAREA' ||
          (target.tagName === 'INPUT' &&
            !['range', 'checkbox', 'radio', 'file', 'button', 'submit'].includes(
              (target as HTMLInputElement).type
            )))
      ) {
        if (window.innerWidth < 768) {
          setKeyboardOpen(true);
        }
      }
    };
    const onFocusOut = () => {
      window.setTimeout(() => {
        const active = document.activeElement as HTMLElement | null;
        if (!active || (active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA')) {
          setKeyboardOpen(false);
        }
      }, 120);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  // Close account dropdown on outside click
  useEffect(() => {
    if (!accountMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [accountMenuOpen]);

  const handleSelectSection = (id: AppSection) => {
    if (id === activeSection) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    scrollPositionsRef.current[activeSection] = window.scrollY;
    setActiveSection(id);
  };

  return (
    <div className="min-h-screen bg-[#F4F7FA] dark:bg-[#0B0F17] text-[#0B0F17] dark:text-[#F4F7FA] flex flex-col transition-colors">
      <OfflineIndicator />

      {/* Top Navigation Bar */}
      <header className="h-12 sm:h-16 px-3 sm:px-4 lg:px-6 border-b border-black/[0.08] dark:border-white/[0.08] bg-white/95 dark:bg-[#0B0F17]/95 backdrop-blur-xl sticky top-0 z-30">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-2 md:gap-3 lg:gap-6">
          {/* Left: Back Button (when applicable) + Brand */}
          <div className="flex items-center gap-1.5 shrink-0">
            {canGoBack && (
              <button
                type="button"
                onClick={() => goBack()}
                aria-label="Go back"
                className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-black/[0.05] dark:bg-[#151C28] hover:bg-black/10 dark:hover:bg-white/15 text-[#0B0F17] dark:text-[#F4F7FA] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden lg:inline">Back</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSelectSection('today')}
              className="min-h-[44px] font-display text-2xl lg:text-[28px] font-extrabold tracking-wide uppercase whitespace-nowrap shrink-0 cursor-pointer text-[#0B0F17] dark:text-[#F4F7FA] flex items-center gap-1.5"
            >
              <span>
                GYM<span className="text-[#E11D48]">AIQ</span>
              </span>
            </button>
          </div>

          {/* Center: Clean 5-Tab Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-3.5 lg:gap-7 text-sm lg:text-base font-bold tracking-wide">
            {NAV_TABS.map((tab) => {
              const active = activeSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectSection(tab.id)}
                  className={`font-display uppercase py-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer relative flex items-center gap-1.5 ${
                    active
                      ? 'text-[#E11D48] border-b-2 border-[#E11D48]'
                      : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#E11D48]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === 'train' && activeWorkout && (
                    <span className="px-1.5 py-0.5 rounded bg-[#E11D48] text-white font-mono-tabular text-[10px] font-extrabold">
                      LIVE
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Theme Switcher + Account Control */}
          <div className="flex items-center gap-2 shrink-0" ref={menuContainerRef}>
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle theme"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-black/[0.06] dark:bg-[#151C28] hover:bg-black/10 dark:hover:bg-white/15 text-[#E11D48] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {isGuest ? (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[44px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-sm"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((o) => !o)}
                  aria-expanded={accountMenuOpen}
                  className="min-h-[44px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-black/[0.06] dark:bg-[#151C28] hover:bg-black/10 dark:hover:bg-white/15 text-xs font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {profile.photoUrl ? (
                    <img
                      src={profile.photoUrl}
                      alt={profile.displayName}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-md object-cover"
                    />
                  ) : (
                    <span className="w-6 h-6 rounded-md bg-[#E11D48] text-white font-display font-extrabold flex items-center justify-center text-xs">
                      {(profile.displayName || 'A').slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="max-w-[90px] truncate hidden sm:inline">{profile.displayName}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#475569] dark:text-[#94A3B8]" />
                </button>

                {accountMenuOpen && (
                  <div className="absolute right-0 mt-2 w-44 rounded-2xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/15 shadow-xl p-1.5 z-50 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        openProfileFromCurrent();
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl hover:bg-black/[0.05] dark:hover:bg-white/10 text-xs font-bold flex items-center gap-2 text-left cursor-pointer"
                    >
                      <User className="w-4 h-4 text-[#E11D48]" />
                      <span>View Profile</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setSignOutConfirmOpen(true);
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl hover:bg-[#E11D48]/12 text-xs font-bold flex items-center gap-2 text-left text-[#E11D48] cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-28 md:pb-10">
        <div className={activeSection === 'today' ? 'block' : 'hidden'}>
          <TodayView />
        </div>
        <Suspense fallback={<ViewFallback />}>
          {visitedTabs.has('train') && (
            <div className={activeSection === 'train' ? 'block' : 'hidden'}>
              <TrainView />
            </div>
          )}
          {visitedTabs.has('coach') && (
            <div className={activeSection === 'coach' ? 'block' : 'hidden'}>
              <AiCoachView />
            </div>
          )}
          {visitedTabs.has('progress') && (
            <div className={activeSection === 'progress' ? 'block' : 'hidden'}>
              <ProgressView />
            </div>
          )}
          {visitedTabs.has('profile') && (
            <div className={activeSection === 'profile' ? 'block' : 'hidden'}>
              <ProfileView />
            </div>
          )}
        </Suspense>
      </main>

      {/* Toast Banner */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-[#0B0F17] dark:bg-[#151C28] border border-[#C6F432]/50 text-[#F4F7FA] text-xs font-extrabold shadow-2xl flex items-center gap-2 max-w-[92vw]"
        >
          <Check className="w-4 h-4 text-[#C6F432] shrink-0" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}

      {/* Fixed 5-Tab Mobile Bottom Navigation with Elevated Center AI Coach */}
      {!keyboardOpen && (
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden fixed bottom-0 inset-x-0 bg-white/95 dark:bg-[#0B0F17]/95 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.08] z-40 pb-[env(safe-area-inset-bottom,0px)]"
        >
          <div className="h-[48px] grid grid-cols-5 items-end pb-0.5">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeSection === tab.id;
              if (tab.id === 'coach') {
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectSection(tab.id)}
                    aria-label="AI Coach"
                    aria-current={active ? 'page' : undefined}
                    className="min-h-[44px] flex flex-col items-center justify-end cursor-pointer relative group"
                  >
                    <span
                      className={`-mt-2.5 w-10 h-10 rounded-full bg-[#E11D48] hover:bg-[#be123c] active:scale-95 text-white flex items-center justify-center shadow-[0_6px_18px_rgba(225,29,72,0.42)] ring-2 ring-white dark:ring-[#0B0F17] transition-transform ${
                        active ? 'brightness-110' : ''
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px] text-white" />
                    </span>
                    <span
                      className={`font-display uppercase tracking-wide text-[10px] font-bold leading-none mt-0.5 whitespace-nowrap ${
                        active
                          ? 'text-[#E11D48]'
                          : 'text-[#475569] dark:text-[#94A3B8] group-hover:text-[#E11D48]'
                      }`}
                    >
                      {tab.mobileLabel}
                    </span>
                  </button>
                );
              }
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectSection(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors cursor-pointer relative ${
                    active
                      ? 'text-[#E11D48]'
                      : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#E11D48]'
                  }`}
                >
                  <div className="relative">
                    <Icon className="w-5 h-5" />
                    {tab.id === 'train' && activeWorkout && (
                      <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-[#E11D48]" />
                    )}
                  </div>
                  <span className="font-display uppercase tracking-wide whitespace-nowrap">
                    {tab.mobileLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Sign Out Confirmation Modal */}
      {signOutConfirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSignOutConfirmOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#FFFFFF] dark:bg-[#151C28] border border-black/10 dark:border-white/15 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-[#0B0F17] dark:text-[#F4F7FA]">
                Sign out of GYMAIQ?
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
                Your synced data stays safely stored in your cloud account. You can sign back in anytime.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSignOutConfirmOpen(false)}
                className="min-h-[44px] rounded-xl bg-black/[0.06] dark:bg-[#0B0F17] text-xs font-bold cursor-pointer"
              >
                Stay Signed In
              </button>
              <button
                type="button"
                onClick={async () => {
                  setSignOutConfirmOpen(false);
                  await logout();
                }}
                className="min-h-[44px] rounded-xl bg-[#E11D48] hover:bg-[#be123c] text-white text-xs font-extrabold cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auth Modal & 3D Exercise Full Details Modal */}
      <AuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
      <ExerciseInspectModal />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <GymProvider>
        <GymShell />
        <Analytics />
      </GymProvider>
    </ErrorBoundary>
  );
}
