import React, { useCallback, useEffect, useRef, useState } from 'react';

interface WavySeekBarProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  onSeek: (time: number) => void;
  /** Optional override for wave color (defaults to var(--accent)) */
  activeColor?: string;
  compact?: boolean;
  ariaLabel?: string;
}

/**
 * Animated wavy seek bar matching the M3 / NovaTune reference style.
 * Animates strictly via compositor-only `transform: translateX(...)` and
 * pauses immediately when playback pauses or the window/tab is hidden.
 */
export const WavySeekBar: React.FC<WavySeekBarProps> = ({
  currentTime,
  duration,
  isPlaying,
  onSeek,
  activeColor = 'var(--accent)',
  compact = false,
  ariaLabel = 'Seek playback position',
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [isDocHidden, setIsDocHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );

  useEffect(() => {
    const onVis = () => setIsDocHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const safeDuration = Math.max(0.01, Number.isFinite(duration) ? duration : 0.01);
  const ratio = Math.min(1, Math.max(0, (Number.isFinite(currentTime) ? currentTime : 0) / safeDuration));
  const percent = ratio * 100;

  const computeRatioFromClientX = useCallback((clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    setDragging(true);
    const nextRatio = computeRatioFromClientX(e.clientX);
    onSeek(nextRatio * safeDuration);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const nextRatio = computeRatioFromClientX(e.clientX);
    setHoverRatio(nextRatio);
    if (dragging) {
      onSeek(nextRatio * safeDuration);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
      setDragging(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onSeek(Math.min(safeDuration, currentTime + 5));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onSeek(Math.max(0, currentTime - 5));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onSeek(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      onSeek(safeDuration);
    }
  };

  const shouldAnimate = isPlaying && !isDocHidden && !dragging;
  const height = compact ? 18 : 22;
  const strokeWidth = compact ? 2.4 : 2.8;

  // Build repeating SVG sine-wave tile path (wavelength = 32px, centered vertically at y=10)
  // Using a seamless pattern inside an SVG that slides left by exactly 32px via CSS transform.
  const wavePatternId = compact ? 'beats-wave-sm' : 'beats-wave-lg';
  const amplitude = compact ? 3.2 : 3.8;
  const midY = 10;

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={Math.round(safeDuration)}
      aria-valuenow={Math.round(Math.min(safeDuration, Math.max(0, currentTime)))}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => setDragging(false)}
      onPointerLeave={() => setHoverRatio(null)}
      onKeyDown={handleKeyDown}
      className="group relative flex w-full cursor-pointer items-center select-none rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      style={{ height }}
    >
      {/* Unplayed flat track */}
      <div
        className="absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-full transition-opacity"
        style={{
          height: compact ? 2.5 : 3,
          backgroundColor: 'var(--border-strong)',
        }}
      />

      {/* Subtle hover preview marker */}
      {hoverRatio !== null && !dragging && (
        <div
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-full bg-[var(--text-primary)]/25"
          style={{
            height: compact ? 2.5 : 3,
            left: `${Math.min(percent, hoverRatio * 100)}%`,
            width: `${Math.abs(hoverRatio * 100 - percent)}%`,
          }}
        />
      )}

      {/* Active wavy portion clipped to progress width */}
      <div
        className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 overflow-hidden"
        style={{
          width: `${percent}%`,
          height: 20,
        }}
      >
        <div
          className={`h-full w-[calc(100%+64px)] ${shouldAnimate ? 'wave-track' : 'wave-track wave-paused'}`}
        >
          <svg
            width="100%"
            height="20"
            preserveAspectRatio="none"
            className="block h-full w-full"
            aria-hidden="true"
          >
            <defs>
              <pattern
                id={wavePatternId}
                x="0"
                y="0"
                width="32"
                height="20"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d={`M 0 ${midY} C 8 ${midY - amplitude * 1.45}, 8 ${midY - amplitude * 1.45}, 16 ${midY} C 24 ${midY + amplitude * 1.45}, 24 ${midY + amplitude * 1.45}, 32 ${midY}`}
                  fill="none"
                  stroke={activeColor}
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                />
              </pattern>
            </defs>
            <rect width="100%" height="20" fill={`url(#${wavePatternId})`} />
          </svg>
        </div>
      </div>

      {/* Playhead vertical capsule thumb matching reference screenshot */}
      <div
        className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-150 group-hover:scale-110"
        style={{
          left: `${percent}%`,
          width: compact ? 4 : 5,
          height: compact ? 13 : 16,
          backgroundColor: activeColor,
          boxShadow: '0 0 8px rgba(0,0,0,0.32)',
        }}
      />
    </div>
  );
};
