import React, { useEffect, useRef, useState } from 'react';
import { Heart, Pause, Play, Plus } from 'lucide-react';
import type { Playlist, Track } from '../types/music';
import { computeVirtualWindow, formatDuration } from '../lib/libraryUtils';

interface VirtualizedSongListProps {
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  favouriteIds: Set<string>;
  playlists: Playlist[];
  onPlayTrack: (track: Track, queue?: Track[]) => void;
  onToggleFavourite: (trackId: string) => void;
  onAddToPlaylist: (playlistId: string, trackId: string) => void;
  onRemoveFromView?: (trackId: string) => void;
  removeLabel?: string;
  emptyTitle?: string;
  emptySubtitle?: string;
  emptyAction?: React.ReactNode;
}

const ROW_HEIGHT = 60;

export const VirtualizedSongList: React.FC<VirtualizedSongListProps> = ({
  tracks,
  currentTrackId,
  isPlaying,
  favouriteIds,
  playlists,
  onPlayTrack,
  onToggleFavourite,
  onAddToPlaylist,
  onRemoveFromView,
  removeLabel = 'Remove',
  emptyTitle = 'No songs found',
  emptySubtitle = 'Choose a music folder in Settings or adjust your search query.',
  emptyAction,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(520);
  const [menuTrackId, setMenuTrackId] = useState<string | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const updateSize = () => setViewportHeight(el.clientHeight || 520);
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!menuTrackId) return;
    const close = () => setMenuTrackId(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [menuTrackId]);

  const win = computeVirtualWindow({
    totalItems: tracks.length,
    rowHeight: ROW_HEIGHT,
    scrollTop,
    viewportHeight,
    overscan: 6,
  });

  if (tracks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-16 text-center">
        <p className="text-base font-semibold text-[var(--text-primary)]">{emptyTitle}</p>
        <p className="mt-1.5 max-w-md text-sm text-[var(--text-muted)]">{emptySubtitle}</p>
        {emptyAction && <div className="mt-5">{emptyAction}</div>}
      </div>
    );
  }

  const visibleTracks = tracks.slice(win.startIndex, win.endIndex + 1);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Column header row */}
      <div className="grid grid-cols-[40px_minmax(0,2fr)_minmax(0,1.2fr)_72px_88px] items-center gap-3 border-b border-[var(--border-subtle)] px-3 pb-2.5 text-xs font-medium text-[var(--text-muted)] max-md:grid-cols-[36px_minmax(0,1fr)_64px_72px]">
        <span className="text-center">#</span>
        <span>Title</span>
        <span className="max-md:hidden">Album</span>
        <span className="text-right">Duration</span>
        <span className="text-right sr-only">Actions</span>
      </div>

      {/* Virtualized scrolling viewport */}
      <div
        ref={scrollRef}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="beats-scroll relative min-h-0 flex-1 overflow-y-auto"
        data-testid="virtualized-song-list"
      >
        <div style={{ height: win.totalHeight, position: 'relative' }}>
          <div
            style={{
              transform: `translateY(${win.offsetY}px)`,
              position: 'absolute',
              insetInline: 0,
              top: 0,
            }}
          >
            {visibleTracks.map((track, localIdx) => {
              const absoluteIdx = win.startIndex + localIdx;
              const isCurrent = track.id === currentTrackId;
              const isFav = favouriteIds.has(track.id);
              const menuOpen = menuTrackId === track.id;

              return (
                <div
                  key={track.id}
                  style={{ height: ROW_HEIGHT }}
                  onDoubleClick={() => onPlayTrack(track, tracks)}
                  className={`group relative grid grid-cols-[40px_minmax(0,2fr)_minmax(0,1.2fr)_72px_88px] items-center gap-3 rounded-xl px-3 transition-colors duration-150 max-md:grid-cols-[36px_minmax(0,1fr)_64px_72px] ${
                    isCurrent
                      ? 'bg-[var(--accent-soft)]'
                      : 'hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  {/* Track index or play button */}
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track, tracks)}
                    aria-label={isCurrent && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                    className="flex h-8 w-8 items-center justify-center justify-self-center rounded-lg text-xs font-medium tabular-nums text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                  >
                    {isCurrent && isPlaying ? (
                      <Pause className="h-4 w-4 fill-[var(--accent)] text-[var(--accent)]" />
                    ) : isCurrent ? (
                      <Play className="h-4 w-4 fill-[var(--accent)] text-[var(--accent)]" />
                    ) : (
                      <>
                        <span className="group-hover:hidden">{absoluteIdx + 1}</span>
                        <Play className="hidden h-3.5 w-3.5 fill-current group-hover:block" />
                      </>
                    )}
                  </button>

                  {/* Cover art + Title + Artist */}
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track, tracks)}
                    className="flex min-w-0 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-lg"
                  >
                    <img
                      src={track.coverArt}
                      alt=""
                      loading="lazy"
                      className="h-10 w-10 shrink-0 rounded-lg object-cover bg-[var(--bg-surface-active)]"
                    />
                    <div className="min-w-0">
                      <p
                        className={`truncate text-sm font-semibold ${
                          isCurrent ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {track.artist}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="uppercase">{track.format}</span>
                      </p>
                    </div>
                  </button>

                  {/* Album column */}
                  <span className="truncate text-sm text-[var(--text-secondary)] max-md:hidden">
                    {track.album}
                  </span>

                  {/* Duration column */}
                  <span className="text-right text-xs font-medium tabular-nums text-[var(--text-muted)]">
                    {formatDuration(track.duration)}
                  </span>

                  {/* Actions: Favourite + Add to playlist / Remove */}
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleFavourite(track.id)}
                      aria-label={isFav ? `Remove ${track.title} from favourites` : `Add ${track.title} to favourites`}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                        isFav
                          ? 'text-[var(--accent)]'
                          : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-active)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Heart className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onRemoveFromView) {
                            onRemoveFromView(track.id);
                          } else {
                            setMenuTrackId(menuOpen ? null : track.id);
                          }
                        }}
                        aria-label={onRemoveFromView ? `${removeLabel} ${track.title}` : `Add ${track.title} to playlist`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-active)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                      >
                        {onRemoveFromView ? (
                          <span className="text-xs font-semibold">×</span>
                        ) : (
                          <Plus className="h-4 w-4" />
                        )}
                      </button>

                      {menuOpen && !onRemoveFromView && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 top-9 z-30 w-48 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-xl"
                        >
                          <p className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                            Add to playlist
                          </p>
                          {playlists.length === 0 ? (
                            <p className="px-2.5 py-1.5 text-xs text-[var(--text-muted)]">
                              No playlists yet
                            </p>
                          ) : (
                            playlists.map((pl) => (
                              <button
                                key={pl.id}
                                type="button"
                                onClick={() => {
                                  onAddToPlaylist(pl.id, track.id);
                                  setMenuTrackId(null);
                                }}
                                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)]"
                              >
                                <span className="truncate">{pl.name}</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
