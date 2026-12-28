import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, X } from 'lucide-react';
import { BeatsLogo } from './BeatsLogo';

interface AboutBeatsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Animated Welcome / About showcase reproducing the user's exact Light & Dark mode
 * Beats logo animation HTML inside Settings > About.
 */
export const AboutBeatsModal: React.FC<AboutBeatsModalProps> = ({ isOpen, onClose }) => {
  const [replayKey, setReplayKey] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setReplayKey((k) => k + 1);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="About Beats"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[#0c1115] shadow-2xl">
        {/* Top bar controls */}
        <div className="absolute right-4 top-4 z-20 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setReplayKey((k) => k + 1)}
            aria-label="Replay logo animation"
            className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-xs font-semibold text-white/90 transition-colors hover:bg-black/65"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Replay
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close About dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white/90 transition-colors hover:bg-black/65"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Dual Light & Dark Animated Welcome Showcase */}
        <div
          key={replayKey}
          className="grid min-h-[420px] grid-cols-1 sm:grid-cols-2"
        >
          {/* Light Mode panel */}
          <section
            className="relative flex min-h-[260px] flex-col items-center justify-center overflow-hidden p-10 text-[#252d35]"
            style={{
              background:
                'radial-gradient(ellipse at 48% 43%, #fff 0 28%, #f8fafb 57%, #e9eef1 100%)',
            }}
            aria-label="Light mode logo animation"
          >
            <span className="mb-5 text-xs font-medium tracking-[0.06em] uppercase opacity-75">
              Light Mode
            </span>
            <div style={{ filter: 'drop-shadow(0 20px 23px rgba(20,30,40,0.16))' }}>
              <BeatsLogo theme="light" size={210} animated showWordmark />
            </div>
            <span className="mt-5 text-xs font-medium tracking-[0.06em] uppercase opacity-75">
              Offline Music Player
            </span>
          </section>

          {/* Dark Mode panel */}
          <section
            className="relative flex min-h-[260px] flex-col items-center justify-center overflow-hidden p-10 text-[#f5f8fb]"
            style={{
              background:
                'radial-gradient(ellipse at 50% 45%, #202a32 0, #12191e 46%, #0c1115 100%)',
            }}
            aria-label="Dark mode logo animation"
          >
            <span className="mb-5 text-xs font-medium tracking-[0.06em] uppercase opacity-75">
              Dark Mode
            </span>
            <div style={{ filter: 'drop-shadow(0 20px 28px rgba(0,0,0,0.45))' }}>
              <BeatsLogo theme="dark" size={210} animated showWordmark />
            </div>
            <span className="mt-5 text-xs font-medium tracking-[0.06em] uppercase opacity-75">
              Beats · Local First
            </span>
            <span
              className="beats-sparkle pointer-events-none absolute right-8 top-20 text-white"
              aria-hidden="true"
            />
          </section>
        </div>

        {/* Footer info bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0d1216] px-6 py-3.5 text-xs text-white/70">
          <span>
            <strong className="font-semibold text-white">Beats</strong> — 100% offline desktop music player with synced lyrics &amp; zero cloud calls.
          </span>
          <span className="font-mono text-[11px] text-white/50">Tauri 2 Ready</span>
        </div>
      </div>
    </div>,
    document.body,
  );
};
