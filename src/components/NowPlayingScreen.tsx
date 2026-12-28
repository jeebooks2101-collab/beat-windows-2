import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  Check,
  ChevronLeft,
  Heart,
  LayoutTemplate,
  ListMusic,
  MessageSquareQuote,
  Moon,
  Pause,
  PencilLine,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Sun,
  Waves,
  X,
} from 'lucide-react';
import type { NowPlayingStyle, RepeatMode, ThemeMode, Track } from '../types/music';
import { formatDuration } from '../lib/libraryUtils';
import { resolveCoverAssetUrl } from '../lib/fileAccess';
import { SyncedLyricsView } from './SyncedLyricsView';
import { WavySeekBar } from './WavySeekBar';
import { LiquidGlassLayer } from './LiquidGlass';

interface NowPlayingScreenProps {
  track: Track;
  queueTracks: Track[];
  currentTime: number;
  isPlaying: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  isFavourite: boolean;
  theme: ThemeMode;
  liquidGlass?: boolean;
  styleMode: NowPlayingStyle;
  onChangeStyle: (style: NowPlayingStyle) => void;
  onBack: () => void;
  onSeek: (time: number) => void;
  onTogglePlay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavourite: () => void;
  onOpenEditor: () => void;
  onImportLyrics: () => void;
  onSelectTrack: (track: Track) => void;
  onToggleTheme: () => void;
}

const STYLE_OPTIONS: Array<{
  id: NowPlayingStyle;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'classic',
    label: 'Cover + Lyrics',
    description: 'Album art left, synced lyrics right',
    icon: LayoutTemplate,
  },
  {
    id: 'lyrics-only',
    label: 'Lyrics Only',
    description: 'Large centered lyrics, no large art',
    icon: AlignCenter,
  },
  {
    id: 'wavy-card',
    label: 'Wavy Card',
    description: 'Full-bleed arch art & wavy seek bar',
    icon: Waves,
  },
];

export const NowPlayingScreen: React.FC<NowPlayingScreenProps> = ({
  track,
  queueTracks,
  currentTime,
  isPlaying,
  shuffle,
  repeat,
  isFavourite,
  theme,
  liquidGlass = false,
  styleMode,
  onChangeStyle,
  onBack,
  onSeek,
  onTogglePlay,
  onPrevious,
  onNext,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavourite,
  onOpenEditor,
  onImportLyrics,
  onSelectTrack,
  onToggleTheme,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const fullCoverArt = useMemo(
    () => resolveCoverAssetUrl(track.fullArtPath) || track.coverArt,
    [track.fullArtPath, track.coverArt],
  );

  // Cached ambient blurred album art background per song
  const ambientBgStyle = useMemo<React.CSSProperties>(
    () => ({
      backgroundImage: `url("${track.coverArt}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      transform: 'scale(1.16) translateZ(0)',
      filter: theme === 'dark' ? 'blur(46px) saturate(1.38)' : 'blur(42px) saturate(1.18)',
      contain: 'strict',
    }),
    [track.coverArt, theme],
  );

  const iconBtnClass =
    theme === 'dark'
      ? 'bg-white/10 text-white/90 hover:bg-white/18'
      : 'bg-black/8 text-[#111318] hover:bg-black/14';

  return (
    <section
      className="animate-now-playing relative flex h-full min-h-0 w-full flex-col overflow-hidden"
      aria-label="Now Playing"
      data-testid="now-playing-screen"
      data-style={styleMode}
    >
      {/* Cached ambient blurred album art background */}
      <div
        key={track.id}
        className="pointer-events-none absolute inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="h-full w-full will-change-transform"
          style={
            styleMode === 'wavy-card'
              ? {
                  ...ambientBgStyle,
                  filter:
                    theme === 'dark'
                      ? 'blur(52px) saturate(1.55) brightness(0.72)'
                      : 'blur(46px) saturate(1.25) brightness(1.06)',
                }
              : ambientBgStyle
          }
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              styleMode === 'wavy-card'
                ? theme === 'dark'
                  ? 'linear-gradient(125deg, rgba(10,10,14,0.28) 0%, rgba(10,10,14,0.46) 55%, rgba(8,8,12,0.58) 100%)'
                  : 'linear-gradient(125deg, rgba(250,250,252,0.44) 0%, rgba(244,244,248,0.62) 55%, rgba(236,238,244,0.74) 100%)'
                : 'var(--np-overlay)',
          }}
        />
      </div>

      {/* Persistent Top Bar across ALL 3 styles */}
      <header className="relative z-30 flex shrink-0 items-center justify-between px-5 pt-4 pb-2 sm:px-8">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Home"
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${iconBtnClass}`}
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Home</span>
        </button>

        {/* Compact track indicator only in Lyrics Only mode */}
        {styleMode === 'lyrics-only' && (
          <div className="hidden min-w-0 flex-1 items-center justify-center px-6 sm:flex">
            <div className="flex min-w-0 max-w-md items-center gap-2.5 text-center">
              <img
                src={track.coverArt}
                alt=""
                className="h-7 w-7 shrink-0 rounded-md object-cover shadow-sm"
              />
              <div className="min-w-0 text-left">
                <p className="truncate text-xs font-bold text-[var(--np-text)]">{track.title}</p>
                <p className="truncate text-[11px] text-[var(--np-text-muted)]">{track.artist}</p>
              </div>
            </div>
          </div>
        )}

        {/* Right controls: Style Switcher Icon (just left of Light/Dark) + Light/Dark + BEATS */}
        <div className="flex items-center gap-2">
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Switch Now Playing style"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              title="Now Playing style"
              className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${iconBtnClass} ${
                menuOpen ? 'ring-2 ring-[var(--accent)]' : ''
              }`}
            >
              <Sparkles className="h-4 w-4" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="Now Playing style options"
                className={`absolute right-0 top-11 z-40 w-72 overflow-hidden rounded-2xl border border-[var(--border-strong)] p-1.5 text-[var(--text-primary)] shadow-2xl ${
                  liquidGlass ? 'bg-[var(--bg-surface)] liquid-glass-edge' : 'bg-[var(--bg-surface)]'
                }`}
              >
                <LiquidGlassLayer active={liquidGlass} radiusClassName="rounded-2xl" intensity="panel" />
                <div className={`relative z-10 rounded-xl ${liquidGlass ? (theme === 'dark' ? 'bg-black/28' : 'bg-white/45') : ''}`}>
                <p className="px-3 py-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                  Now Playing Style
                </p>
                {STYLE_OPTIONS.map(({ id, label, description, icon: Icon }) => {
                  const selected = styleMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      onClick={() => {
                        onChangeStyle(id);
                        setMenuOpen(false);
                        setQueueOpen(false);
                      }}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                        selected
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold">{label}</p>
                        <p className="truncate text-[11px] text-[var(--text-muted)]">
                          {description}
                        </p>
                      </div>
                      {selected && <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" />}
                    </button>
                  );
                })}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${iconBtnClass}`}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <span className="ml-2 text-xs font-bold tracking-[0.2em] text-[var(--np-text-muted)] uppercase">
            Beats
          </span>
        </div>
      </header>

      {/* --------------------- STYLE 1: COVER + LYRICS (CLASSIC) --------------------- */}
      {styleMode === 'classic' && (
        <div className="now-playing-grid relative z-10 min-h-0 flex-1 px-5 pb-4 sm:px-8 lg:px-12">
          <div className="flex min-h-0 min-w-0 flex-col items-center justify-center pr-2 max-[899px]:flex-row max-[899px]:justify-start max-[899px]:gap-5 max-[899px]:py-3 max-[899px]:pr-0">
            <div
              className="now-playing-art shrink-0 overflow-hidden rounded-[20px] bg-black/20"
              style={{ boxShadow: 'var(--shadow-cover)' }}
            >
              <img
                src={fullCoverArt}
                alt={`${track.title} album art`}
                className="h-full w-full object-cover"
              />
            </div>

            <div className="mt-5 flex w-full max-w-[min(32vw,52vh)] items-start justify-between gap-3 max-[899px]:mt-0 max-[899px]:max-w-none max-[899px]:flex-1 max-[899px]:min-w-0">
              <div className="min-w-0 flex-1">
                <h1 className="line-clamp-2 break-words text-[clamp(1.2rem,1.85vw,1.7rem)] font-bold leading-snug tracking-[-0.025em] text-[var(--np-text)]">
                  {track.title}
                </h1>
                <p className="mt-1 truncate text-sm font-medium text-[var(--np-text-muted)] sm:text-[15px]">
                  {track.artist}
                  {track.album && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">—</span>
                      <span>{track.album}</span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={onToggleFavourite}
                  aria-label={isFavourite ? `Remove ${track.title} from favourites` : `Add ${track.title} to favourites`}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                    isFavourite ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : iconBtnClass
                  }`}
                >
                  <Heart className={`h-4 w-4 ${isFavourite ? 'fill-current' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={onOpenEditor}
                  title="Edit synced lyrics"
                  aria-label="Edit synced lyrics"
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${iconBtnClass}`}
                >
                  <PencilLine className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="h-full min-h-0 min-w-0">
            <SyncedLyricsView
              rawLrc={track.rawLrc}
              currentTime={currentTime}
              variant="full"
              onSeek={onSeek}
              onOpenEditor={onOpenEditor}
              onImportLyrics={onImportLyrics}
              trackTitle={track.title}
            />
          </div>
        </div>
      )}

      {/* --------------------- STYLE 2: LYRICS ONLY (CENTERED) --------------------- */}
      {styleMode === 'lyrics-only' && (
        <div className="relative z-10 min-h-0 flex-1 px-4 pb-4">
          <SyncedLyricsView
            rawLrc={track.rawLrc}
            currentTime={currentTime}
            variant="centered"
            onSeek={onSeek}
            onOpenEditor={onOpenEditor}
            onImportLyrics={onImportLyrics}
            trackTitle={track.title}
          />
        </div>
      )}

      {/* --------------------- STYLE 3: WAVY FULL-BLEED (EDGE-TO-EDGE) --------------------- */}
      {styleMode === 'wavy-card' && (
        <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center px-6 pb-8 sm:px-10 lg:px-16">
          <div className="relative grid w-full max-w-[1260px] grid-cols-[minmax(250px,42%)_minmax(0,58%)] items-center gap-8 lg:gap-14 max-[899px]:grid-cols-1 max-[899px]:max-w-[540px] max-[899px]:gap-5">
            {/* Left: Large arch-shaped album art sitting directly on the blurred background */}
            <div className="flex items-center justify-center">
              <div
                className="aspect-[1/1.02] w-full max-w-[min(37vw,450px)] overflow-hidden bg-black/20 max-[899px]:max-w-[200px]"
                style={{
                  borderRadius: '999px 999px 30px 30px',
                  boxShadow: 'var(--shadow-cover)',
                }}
              >
                <img
                  src={fullCoverArt}
                  alt={`${track.title} album art`}
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            {/* Right: Title, Artist, 3-4 Lyrics Lines, Wavy Seek Bar, Transport & Action Row */}
            <div className="flex min-h-0 min-w-0 flex-col justify-center gap-5 lg:gap-6">
              {/* Title & Artist (2-line title support) */}
              <div className="min-w-0">
                <h1 className="line-clamp-2 break-words text-[clamp(1.35rem,2.2vw,1.9rem)] font-bold leading-snug tracking-[-0.025em] text-[var(--np-text)]">
                  {track.title}
                </h1>
                <p className="mt-1 truncate text-sm font-medium text-[var(--np-text-muted)] sm:text-[15.5px]">
                  {track.artist}
                  {track.album ? ` · ${track.album}` : ''}
                </p>
              </div>

              {/* 3-4 Compact Synced Lyric Lines */}
              <div className="min-h-[120px] flex flex-col justify-center">
                <SyncedLyricsView
                  rawLrc={track.rawLrc}
                  currentTime={currentTime}
                  variant="card"
                  onSeek={onSeek}
                  onOpenEditor={onOpenEditor}
                  onImportLyrics={onImportLyrics}
                  trackTitle={track.title}
                />
              </div>

              {/* Wavy Seek Bar */}
              <div className="flex flex-col gap-1.5">
                <WavySeekBar
                  currentTime={currentTime}
                  duration={track.duration}
                  isPlaying={isPlaying}
                  onSeek={onSeek}
                  activeColor={theme === 'dark' ? '#ffffff' : 'var(--accent)'}
                />
                <div className="flex items-center justify-between text-xs font-medium tabular-nums text-[var(--np-text-muted)]">
                  <span>{formatDuration(currentTime)}</span>
                  <span>{formatDuration(track.duration)}</span>
                </div>
              </div>

              {/* Large Previous / Play / Next */}
              <div className="flex items-center justify-center gap-5 pt-1">
                <button
                  type="button"
                  onClick={onPrevious}
                  aria-label="Previous track"
                  className={`relative flex h-13 w-13 items-center justify-center overflow-hidden rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${iconBtnClass} ${
                    liquidGlass ? 'border border-[var(--border-strong)] liquid-glass-edge' : ''
                  }`}
                >
                  <LiquidGlassLayer active={liquidGlass} radiusClassName="rounded-full" intensity="button" />
                  <SkipBack className="relative z-10 h-5 w-5 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className={`relative flex h-16 w-24 items-center justify-center overflow-hidden rounded-[20px] shadow-xl transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                    liquidGlass
                      ? 'border border-[var(--border-strong)] bg-white/20 text-[var(--np-text)] liquid-glass-edge'
                      : theme === 'dark'
                        ? 'bg-white text-[#111318]'
                        : 'bg-[#111318] text-white'
                  }`}
                >
                  <LiquidGlassLayer active={liquidGlass} radiusClassName="rounded-[20px]" intensity="button" />
                  {isPlaying ? (
                    <Pause className="relative z-10 h-7 w-7 fill-current" />
                  ) : (
                    <Play className="relative z-10 ml-0.5 h-7 w-7 fill-current" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Next track"
                  className={`relative flex h-13 w-13 items-center justify-center overflow-hidden rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${iconBtnClass} ${
                    liquidGlass ? 'border border-[var(--border-strong)] liquid-glass-edge' : ''
                  }`}
                >
                  <LiquidGlassLayer active={liquidGlass} radiusClassName="rounded-full" intensity="button" />
                  <SkipForward className="relative z-10 h-5 w-5 fill-current" />
                </button>
              </div>

              {/* Secondary action row: Favourite, Lyrics, Shuffle, Repeat, Queue */}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onToggleFavourite}
                  aria-label={isFavourite ? `Remove ${track.title} from favourites` : `Add ${track.title} to favourites`}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                    isFavourite ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : iconBtnClass
                  }`}
                >
                  <Heart className={`h-4 w-4 ${isFavourite ? 'fill-current' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={onOpenEditor}
                  aria-label="Edit lyrics"
                  title="Edit lyrics"
                  className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold shadow-sm transition-transform duration-150 hover:scale-[1.03] ${
                    theme === 'dark'
                      ? 'bg-white text-[#111318]'
                      : 'bg-[#111318] text-white'
                  }`}
                >
                  <MessageSquareQuote className="h-3.5 w-3.5" />
                  <span>Lyrics</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleShuffle}
                  aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                  aria-pressed={shuffle}
                  title={shuffle ? 'Shuffle on' : 'Shuffle off'}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                    shuffle ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent)]/45' : iconBtnClass
                  }`}
                >
                  <Shuffle className="h-[17px] w-[17px]" strokeWidth={shuffle ? 2.3 : 2} />
                </button>

                <button
                  type="button"
                  onClick={onCycleRepeat}
                  aria-label={`Repeat mode: ${repeat}`}
                  title={repeat === 'off' ? 'Loop off' : repeat === 'all' ? 'Loop all' : 'Loop one'}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                    repeat !== 'off' ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent)]/45' : iconBtnClass
                  }`}
                >
                  {repeat === 'one' ? (
                    <Repeat1 className="h-[18px] w-[18px]" strokeWidth={2.35} />
                  ) : (
                    <Repeat className="h-[17px] w-[17px]" strokeWidth={repeat === 'all' ? 2.3 : 2} />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setQueueOpen((v) => !v)}
                  aria-label="Toggle playback queue"
                  aria-pressed={queueOpen}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                    queueOpen ? 'bg-[var(--accent)] text-white' : iconBtnClass
                  }`}
                >
                  <ListMusic className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Compact Queue Drawer overlay */}
            {queueOpen && (
              <div className="fixed right-6 bottom-6 z-40 flex max-h-[60vh] w-72 flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5">
                  <p className="text-xs font-bold">Up Next ({queueTracks.length})</p>
                  <button
                    type="button"
                    onClick={() => setQueueOpen(false)}
                    aria-label="Close queue"
                    className="rounded-md p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="beats-scroll flex-1 overflow-y-auto p-1.5">
                  {queueTracks.map((qt) => {
                    const active = qt.id === track.id;
                    return (
                      <button
                        key={qt.id}
                        type="button"
                        onClick={() => {
                          onSelectTrack(qt);
                          setQueueOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                          active
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        <img src={qt.coverArt} alt="" className="h-8 w-8 shrink-0 rounded-lg object-cover" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold">{qt.title}</p>
                          <p className="truncate text-[11px] text-[var(--text-muted)]">{qt.artist}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
