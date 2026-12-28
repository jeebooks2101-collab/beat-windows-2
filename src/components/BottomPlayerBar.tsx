import React, { useCallback, useRef, useState } from 'react';
import {
  Heart,
  Maximize2,
  MessageSquareQuote,
  Pause,
  PencilLine,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { RepeatMode, Track } from '../types/music';
import { formatDuration } from '../lib/libraryUtils';
import { LiquidGlassLayer } from './LiquidGlass';

interface StraightSeekBarProps {
  currentTime: number;
  duration: number;
  onSeek: (time: number) => void;
}

const StraightSeekBar: React.FC<StraightSeekBarProps> = ({ currentTime, duration, onSeek }) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const safeDuration = Math.max(0.01, Number.isFinite(duration) ? duration : 0.01);
  const ratio = Math.min(1, Math.max(0, (Number.isFinite(currentTime) ? currentTime : 0) / safeDuration));
  const percent = ratio * 100;

  const getRatio = useCallback((clientX: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }, []);

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label="Seek playback position"
      aria-valuemin={0}
      aria-valuemax={Math.round(safeDuration)}
      aria-valuenow={Math.round(Math.min(safeDuration, Math.max(0, currentTime)))}
      onPointerDown={(e) => {
        e.preventDefault();
        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        setDragging(true);
        onSeek(getRatio(e.clientX) * safeDuration);
      }}
      onPointerMove={(e) => {
        if (dragging) onSeek(getRatio(e.clientX) * safeDuration);
      }}
      onPointerUp={(e) => {
        if (dragging) {
          (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
          setDragging(false);
        }
      }}
      onPointerCancel={() => setDragging(false)}
      onKeyDown={(e) => {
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
      }}
      className="group relative flex h-5 w-full cursor-pointer items-center select-none rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
    >
      {/* Background straight rail */}
      <div className="h-[4px] w-full overflow-hidden rounded-full bg-[var(--border-strong)]">
        <div
          className="h-full rounded-full bg-[var(--accent)]"
          style={{ width: `${percent}%` }}
        />
      </div>

      {/* Playhead thumb */}
      <div
        className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent)] shadow-sm transition-transform duration-150 group-hover:scale-125"
        style={{ left: `${percent}%` }}
      />
    </div>
  );
};

interface BottomPlayerBarProps {
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  isFavourite: boolean;
  isNowPlayingOpen: boolean;
  isRightLyricsOpen: boolean;
  liquidGlass?: boolean;
  onTogglePlay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onToggleFavourite: () => void;
  onOpenNowPlaying: () => void;
  onToggleRightLyrics: () => void;
  onOpenLyricsEditor: () => void;
}

export const BottomPlayerBar: React.FC<BottomPlayerBarProps> = ({
  track,
  isPlaying,
  currentTime,
  duration,
  volume,
  muted,
  shuffle,
  repeat,
  isFavourite,
  isNowPlayingOpen,
  isRightLyricsOpen,
  liquidGlass = false,
  onTogglePlay,
  onPrevious,
  onNext,
  onSeek,
  onToggleShuffle,
  onCycleRepeat,
  onVolumeChange,
  onToggleMute,
  onToggleFavourite,
  onOpenNowPlaying,
  onToggleRightLyrics,
  onOpenLyricsEditor,
}) => {
  const effectiveVolume = muted ? 0 : volume;

  return (
    <footer
      className={`relative z-20 grid h-[82px] w-full shrink-0 grid-cols-[minmax(190px,28%)_minmax(0,44%)_minmax(170px,28%)] items-center gap-4 overflow-hidden border-t border-[var(--border-subtle)] px-4 max-md:h-auto max-md:grid-cols-1 max-md:gap-2 max-md:py-2.5 ${
        liquidGlass ? 'bg-transparent liquid-glass-edge' : 'bg-[var(--bg-player)] backdrop-blur-xl'
      }`}
      aria-label="Audio player controls"
    >
      <LiquidGlassLayer active={liquidGlass} radiusClassName="rounded-none" intensity="panel" />
      {/* Left: Cover + Track Info (2-line title support) + Heart */}
      <div className="relative z-10 flex min-w-0 items-center gap-3">
        {track ? (
          <>
            <button
              type="button"
              onClick={onOpenNowPlaying}
              aria-label={isNowPlayingOpen ? 'Close Now Playing' : `Open Now Playing for ${track.title}`}
              className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[var(--bg-surface-active)] shadow-sm transition-transform duration-150 hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <img
                src={track.coverArt}
                alt={track.title}
                className="h-full w-full object-cover"
              />
              <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity group-hover:opacity-100">
                <Maximize2 className="h-4 w-4 text-white" />
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenNowPlaying}
              className="min-w-0 max-w-[215px] text-left focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-md"
            >
              <p className="line-clamp-2 break-words text-[13px] font-semibold leading-tight text-[var(--text-primary)]">
                {track.title}
              </p>
              <p className="mt-0.5 truncate text-[11.5px] text-[var(--text-muted)]">
                {track.artist}
              </p>
            </button>

            <button
              type="button"
              onClick={onToggleFavourite}
              aria-label={isFavourite ? `Remove ${track.title} from favourites` : `Add ${track.title} to favourites`}
              className={`ml-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                isFavourite
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Heart className={`h-4 w-4 ${isFavourite ? 'fill-current' : ''}`} />
            </button>
          </>
        ) : (
          <p className="text-xs font-medium text-[var(--text-muted)]">No song loaded</p>
        )}
      </div>

      {/* Center: Transport + Straight-Line Seek Bar */}
      <div className="relative z-10 flex min-w-0 flex-col items-center gap-1">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
            aria-pressed={shuffle}
            title={shuffle ? 'Shuffle on' : 'Shuffle off'}
            className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              shuffle
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent)]/45'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Shuffle className="h-[17px] w-[17px]" strokeWidth={shuffle ? 2.3 : 2} />
          </button>

          <button
            type="button"
            onClick={onPrevious}
            aria-label="Previous track"
            disabled={!track}
            className={`relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-full text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              liquidGlass ? 'border border-[var(--border-strong)] liquid-glass-edge' : ''
            }`}
          >
            <LiquidGlassLayer active={liquidGlass} radiusClassName="rounded-full" intensity="button" />
            <SkipBack className="relative z-10 h-[18px] w-[18px] fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            disabled={!track}
            className={`relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full shadow-sm transition-transform duration-150 hover:scale-105 active:scale-95 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              liquidGlass
                ? 'border border-[var(--border-strong)] bg-[var(--bg-surface-hover)] text-[var(--text-primary)] liquid-glass-edge'
                : 'bg-[var(--text-primary)] text-[var(--bg-app)]'
            }`}
          >
            <LiquidGlassLayer active={liquidGlass} radiusClassName="rounded-full" intensity="button" />
            {isPlaying ? (
              <Pause className="relative z-10 h-[18px] w-[18px] fill-current" />
            ) : (
              <Play className="relative z-10 ml-0.5 h-[18px] w-[18px] fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Next track"
            disabled={!track}
            className={`relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-full text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              liquidGlass ? 'border border-[var(--border-strong)] liquid-glass-edge' : ''
            }`}
          >
            <LiquidGlassLayer active={liquidGlass} radiusClassName="rounded-full" intensity="button" />
            <SkipForward className="relative z-10 h-[18px] w-[18px] fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label={`Repeat mode: ${repeat}`}
            title={repeat === 'off' ? 'Loop off' : repeat === 'all' ? 'Loop all' : 'Loop one'}
            className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              repeat !== 'off'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent)]/45'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {repeat === 'one' ? (
              <Repeat1 className="h-[18px] w-[18px]" strokeWidth={2.35} />
            ) : (
              <Repeat className="h-[17px] w-[17px]" strokeWidth={repeat === 'all' ? 2.3 : 2} />
            )}
          </button>
        </div>

        <div className="flex w-full max-w-[540px] items-center gap-2.5">
          <span className="w-9 text-right text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
            {formatDuration(currentTime)}
          </span>
          <div className="min-w-0 flex-1">
            <StraightSeekBar currentTime={currentTime} duration={duration} onSeek={onSeek} />
          </div>
          <span className="w-9 text-left text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
            {formatDuration(duration)}
          </span>
        </div>
      </div>

      {/* Right: Lyrics panel toggle + Editor + Volume */}
      <div className="relative z-10 flex items-center justify-end gap-2 max-md:hidden">
        <button
          type="button"
          onClick={onOpenLyricsEditor}
          disabled={!track}
          title="Edit synced lyrics"
          aria-label="Edit synced lyrics"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <PencilLine className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={isNowPlayingOpen ? onOpenNowPlaying : onToggleRightLyrics}
          disabled={!track && !isNowPlayingOpen}
          title={isNowPlayingOpen ? 'Exit Now Playing' : isRightLyricsOpen ? 'Hide lyrics panel' : 'Show lyrics panel'}
          aria-label={isNowPlayingOpen ? 'Exit Now Playing' : isRightLyricsOpen ? 'Hide lyrics panel' : 'Show lyrics panel'}
          aria-pressed={isNowPlayingOpen || isRightLyricsOpen}
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
            isNowPlayingOpen || isRightLyricsOpen
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <MessageSquareQuote className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted || volume === 0 ? 'Unmute volume' : 'Mute volume'}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>

        <div className="relative flex w-24 items-center">
          <div className="pointer-events-none absolute inset-x-0 h-1 rounded-full bg-[var(--border-strong)]">
            <div
              className="h-full rounded-full bg-[var(--accent)]"
              style={{ width: `${Math.round(effectiveVolume * 100)}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={effectiveVolume}
            onChange={(e) => onVolumeChange(Number.parseFloat(e.target.value))}
            aria-label="Volume"
            className="beats-range relative z-10 w-full"
          />
        </div>
      </div>
    </footer>
  );
};
