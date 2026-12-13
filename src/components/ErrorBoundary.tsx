import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message || 'Unexpected application error' };
  }

  private handleReload = async () => {
    if (typeof window !== 'undefined' && 'caches' in window) {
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
        // Ignore cache clearing errors
      }
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#0B0F17] text-[#F4F7FA] p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#151C28] border border-white/10 p-6 text-center">
            <AlertTriangle className="w-10 h-10 text-[#E11D48] mx-auto mb-3" />
            <h2 className="font-display text-2xl font-bold tracking-tight">Something went wrong</h2>
            <p className="text-sm text-[#94A3B8] mt-2 break-words">{this.state.errorMessage}</p>
            <button
              type="button"
              onClick={() => void this.handleReload()}
              className="mt-5 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E11D48] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#be123c] cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload GYMAIQ</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
