import React, { useEffect, useState } from 'react';
import { Download, CheckCircle2 } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) {
      setInstalled(true);
      return;
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstalled(true);
    }
    setDeferredPrompt(null);
  };

  if (installed) {
    return (
      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#142131] dark:text-[#F5F7FA]">
        <CheckCircle2 className="w-4 h-4 text-[#C91F46]" />
        <span>Installed on Device</span>
      </div>
    );
  }

  if (!deferredPrompt) {
    if (compact) return null;
    return (
      <div className="text-xs text-[#4B5B70] dark:text-[#B5C1D0]">
        Installable PWA ready via browser menu (&ldquo;Add to Home Screen&rdquo;).
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleInstall}
      className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#C91F46] hover:bg-[#a9193a] text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer whitespace-nowrap"
    >
      <Download className="w-4 h-4" />
      <span>Install GYMAIQ App</span>
    </button>
  );
};
