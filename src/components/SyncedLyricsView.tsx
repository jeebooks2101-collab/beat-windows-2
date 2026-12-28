import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PencilLine, RotateCcw, Upload } from 'lucide-react';
import { findActiveLyricIndex, getWordFillProgress, parseLrc } from '../lib/lrc';

interface SyncedLyricsViewProps {
  rawLrc?: string;
  currentTime: number;
  variant: 'full' | 'panel' | 'centered' | 'card';
  onSeek: (time: number) => void;
  onOpenEditor: () => void;
  onImportLyrics?: () => void;
  trackTitle: string;
}

/**
 * Synced lyrics view supporting 4 layouts:
 * - 'full': left-aligned large lyrics for Cover + Lyrics Now Playing
 * - 'centered': large centered lyrics for Lyrics Only Now Playing
 * - 'card': compact 3-4 line lyric window for Wavy Card style
 * - 'panel': collapsible sidebar lyrics drawer
 * Includes Paste Lyrics & Import Lyrics buttons when empty.
 */
export const SyncedLyricsView: React.FC<SyncedLyricsViewProps> = ({
  rawLrc,
  currentTime,
  variant,
  onSeek,
  onOpenEditor,
  onImportLyrics,
  trackTitle,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [autoScroll, setAutoScroll] = useState(true);
  const isProgrammaticScrollRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);

  const parsed = useMemo(() => (rawLrc ? parseLrc(rawLrc) : null), [rawLrc]);
  const lines = parsed?.lines ?? [];
  const activeIndex = useMemo(
    () => findActiveLyricIndex(lines, currentTime),
    [lines, currentTime],
  );

  // Reset auto-scroll when switching tracks
  useEffect(() => {
    setAutoScroll(true);
    lineRefs.current = [];
    if (containerRef.current) {
      isProgrammaticScrollRef.current = true;
      containerRef.current.scrollTop = 0;
      window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 150);
    }
  }, [trackTitle, rawLrc]);

  // Smooth auto-scroll centering the active line when autoScroll is enabled
  useEffect(() => {
    if (variant === 'card' || !autoScroll || activeIndex < 0) return;
    const container = containerRef.current;
    const activeEl = lineRefs.current[activeIndex];
    if (!container || !activeEl) return;

    const targetTop =
      activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;

    isProgrammaticScrollRef.current = true;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });

    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 450);
  }, [activeIndex, autoScroll, variant]);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    };
  }, []);

  const handleUserScrollIntent = () => {
    if (!isProgrammaticScrollRef.current && autoScroll) {
      setAutoScroll(false);
    }
  };

  const handleResync = () => {
    setAutoScroll(true);
    const container = containerRef.current;
    const idx = Math.max(0, activeIndex);
    const activeEl = lineRefs.current[idx];
    if (container && activeEl) {
      const targetTop =
        activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
      isProgrammaticScrollRef.current = true;
      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: 'smooth',
      });
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 450);
    }
  };

  const isFull = variant === 'full' || variant === 'centered';
  const isCentered = variant === 'centered';
  const isCard = variant === 'card';

  if (!rawLrc || lines.length === 0) {
    return (
      <div
        className={`flex h-full flex-col items-center justify-center px-6 text-center ${
          isCard ? 'items-start px-0 text-left' : ''
        }`}
      >
        <p
          className={`font-semibold ${
            isCard
              ? 'text-base text-[var(--np-text)]'
              : isFull
                ? 'text-2xl text-[var(--np-text)]'
                : 'text-base text-[var(--text-primary)]'
          }`}
        >
          No synced lyrics yet
        </p>
        <p
          className={`mt-2 max-w-sm text-sm leading-relaxed ${
            isCard ? 'text-xs text-[var(--np-text-muted)]' : isFull ? 'text-[var(--np-text-muted)]' : 'text-[var(--text-muted)]'
          }`}
        >
          Add an <code className="rounded bg-black/15 px-1.5 py-0.5 font-mono text-xs dark:bg-white/10">.lrc</code> file to your lyrics folder, or choose an option below.
        </p>
        <div className={`mt-4 flex flex-wrap items-center gap-2.5 ${isCard ? 'justify-start' : 'justify-center'}`}>
          <button
            type="button"
            onClick={onOpenEditor}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white transition-transform duration-150 hover:opacity-90 active:scale-[0.98]"
          >
            <PencilLine className="h-4 w-4" />
            Paste Lyrics
          </button>

          {onImportLyrics && (
            <button
              type="button"
              onClick={onImportLyrics}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
                isFull || isCard
                  ? 'border-[var(--border-strong)] bg-white/10 text-[var(--np-text)] hover:bg-white/18'
                  : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              <Upload className="h-4 w-4" />
              Import Lyrics
            </button>
          )}
        </div>
      </div>
    );
  }

  // Wavy Card compact view: cleanly displays 3-4 synced lines centered around active line
  if (isCard) {
    const centerIdx = activeIndex >= 0 ? activeIndex : 0;
    const startIdx = Math.max(0, centerIdx - 1);
    const endIdx = Math.min(lines.length, startIdx + 4);
    const slice = lines.slice(startIdx, endIdx);

    return (
      <div className="flex flex-col gap-2.5" data-testid="wavy-card-lyrics">
        {slice.map((line, relIdx) => {
          const idx = startIdx + relIdx;
          const isActive = idx === activeIndex || (activeIndex === -1 && idx === 0);
          const hasWords = parsed?.hasWordTimestamps && line.words && line.words.length > 0;
          return (
            <button
              key={`${idx}-${line.time}`}
              type="button"
              onClick={() => onSeek(line.time)}
              onDoubleClick={(e) => {
                e.preventDefault();
                onOpenEditor();
              }}
              title="Click to seek · Double-click to edit lyrics"
              className={`lyrics-font w-full cursor-pointer text-left transition-[opacity,transform] duration-200 focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-md ${
                isActive
                  ? 'lyrics-size-card-active text-[var(--np-text)] opacity-100'
                  : 'lyrics-size-card-inactive text-[var(--np-text)] opacity-42 hover:opacity-75'
              }`}
            >
              {isActive && hasWords ? (
                <span className="inline">
                  {line.words!.map((word, wIdx) => {
                    const fill = getWordFillProgress(word, currentTime);
                    return (
                      <span key={`${idx}-cw-${wIdx}`} className="relative inline">
                        <span className="text-[var(--np-lyric-inactive)]">{word.text}</span>
                        {fill > 0 && (
                          <span
                            className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre text-[var(--np-text)]"
                            style={{
                              clipPath: `inset(0 ${Math.max(0, 100 - fill * 100)}% 0 0)`,
                            }}
                            aria-hidden="true"
                          >
                            {word.text}
                          </span>
                        )}
                      </span>
                    );
                  })}
                </span>
              ) : (
                <span>{line.text || '♪'}</span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="relative h-full min-h-0 w-full">
      <div
        ref={containerRef}
        onWheel={handleUserScrollIntent}
        onTouchMove={handleUserScrollIntent}
        className={`beats-scroll lyrics-mask relative h-full overflow-y-auto overflow-x-hidden ${
          isCentered ? 'px-6 sm:px-12 lg:px-20' : 'px-4 sm:px-6 lg:px-10'
        }`}
        style={{
          paddingTop: isFull ? '34vh' : '22vh',
          paddingBottom: isFull ? '36vh' : '24vh',
        }}
        data-testid={isFull ? 'now-playing-lyrics' : 'panel-lyrics'}
      >
        <div
          className={`flex flex-col ${isFull ? 'gap-5 lg:gap-6' : 'gap-4'} ${
            isCentered ? 'mx-auto max-w-4xl items-center' : ''
          }`}
        >
          {lines.map((line, idx) => {
            const isActive = idx === activeIndex;
            const distance = activeIndex >= 0 ? Math.abs(idx - activeIndex) : Math.min(4, idx);
            const opacity = isActive
              ? 1
              : distance === 1
                ? 0.56
                : distance === 2
                  ? 0.34
                  : distance === 3
                    ? 0.21
                    : 0.14;
            const scale = isActive ? 1 : 0.96;

            const hasWords = parsed?.hasWordTimestamps && line.words && line.words.length > 0;

            return (
              <button
                key={`${idx}-${line.time}`}
                ref={(el) => {
                  lineRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => {
                  setAutoScroll(true);
                  onSeek(line.time);
                }}
                onDoubleClick={(e) => {
                  e.preventDefault();
                  onOpenEditor();
                }}
                title="Click to seek · Double-click to edit lyrics"
                style={{
                  opacity,
                  transform: `scale(${scale})`,
                  transformOrigin: isCentered ? 'center center' : 'left center',
                }}
                className={`lyrics-font w-full cursor-pointer transition-[opacity,transform] duration-300 ease-out focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] rounded-lg ${
                  isCentered ? 'text-center' : 'text-left'
                } ${
                  isCentered
                    ? 'lyrics-size-centered'
                    : isFull
                      ? 'lyrics-size-full'
                      : 'lyrics-size-panel'
                } ${
                  isActive
                    ? isFull
                      ? 'text-[var(--np-text)]'
                      : 'text-[var(--text-primary)]'
                    : isFull
                      ? 'text-[var(--np-text)] hover:opacity-80'
                      : 'text-[var(--text-primary)] hover:opacity-80'
                }`}
              >
                {isActive && hasWords ? (
                  <span className="inline">
                    {line.words!.map((word, wIdx) => {
                      const fill = getWordFillProgress(word, currentTime);
                      return (
                        <span key={`${idx}-w-${wIdx}`} className="relative inline">
                          <span
                            className={
                              isFull
                                ? 'text-[var(--np-lyric-inactive)]'
                                : 'text-[var(--text-muted)]/55'
                            }
                          >
                            {word.text}
                          </span>
                          {fill > 0 && (
                            <span
                              className={`pointer-events-none absolute inset-0 overflow-hidden whitespace-pre ${
                                isFull ? 'text-[var(--np-text)]' : 'text-[var(--accent)]'
                              }`}
                              style={{
                                clipPath: `inset(0 ${Math.max(0, 100 - fill * 100)}% 0 0)`,
                              }}
                              aria-hidden="true"
                            >
                              {word.text}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </span>
                ) : (
                  <span>{line.text || '♪'}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sync / Synced button in bottom-right of lyrics pane */}
      <div className="pointer-events-none absolute right-5 bottom-4 flex items-center gap-2">
        {!autoScroll ? (
          <button
            type="button"
            onClick={handleResync}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg transition-transform duration-150 hover:opacity-95 active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Sync
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenEditor}
            title="Edit .lrc lyrics"
            className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-opacity duration-150 hover:opacity-100 ${
              isFull
                ? 'border border-[var(--border-strong)] bg-black/25 text-[var(--np-text)]/85'
                : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 text-[var(--text-secondary)]'
            }`}
          >
            <PencilLine className="h-3.5 w-3.5" />
            {parsed?.hasWordTimestamps ? 'Word Sync' : 'Synced'}
          </button>
        )}
      </div>
    </div>
  );
};
