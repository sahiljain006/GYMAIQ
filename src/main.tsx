import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const SW_SCHEMA_VERSION_KEY = 'gymaiq_sw_schema_v2';
const CHUNK_RELOAD_GUARD_KEY = 'gymaiq_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

async function clearStaleSwCaches() {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(
          (key) =>
            key.includes('workbox') ||
            key.includes('precache') ||
            key.includes('gymaiq-pages') ||
            key.includes('html')
        )
        .map((key) => caches.delete(key).catch(() => false))
    );
  } catch {
    // Ignore cache storage errors
  }
}

async function reloadOnceForStaleAssets() {
  if (typeof window === 'undefined') return;
  try {
    const lastReloadAt = Number(window.sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
    if (Date.now() - lastReloadAt < CHUNK_RELOAD_COOLDOWN_MS) {
      return;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // Proceed cleanly if sessionStorage is unavailable
  }
  await clearStaleSwCaches();
  window.location.reload();
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    void reloadOnceForStaleAssets();
  });

  if (import.meta.env.DEV && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister().catch(() => false))))
      .catch(() => {});
    void clearStaleSwCaches();
  }

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    try {
      if (window.localStorage.getItem(SW_SCHEMA_VERSION_KEY) !== '2') {
        void clearStaleSwCaches();
        navigator.serviceWorker
          .getRegistrations()
          .then((registrations) => Promise.all(registrations.map((reg) => reg.update().catch(() => {}))))
          .catch(() => {});
        window.localStorage.setItem(SW_SCHEMA_VERSION_KEY, '2');
      }
    } catch {
      // Ignore storage access errors
    }

    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) {
        void reloadOnceForStaleAssets();
      }
    });

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        void updateSW(true);
      },
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          void registration.update().catch(() => {});
        }
      },
    });
  }
}

createRoot(document.getElementById('root')!).render(<App />);
