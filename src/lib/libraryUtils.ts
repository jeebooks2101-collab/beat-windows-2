import type { AlbumSummary, ArtistSummary, Playlist, RepeatMode, Track } from '../types/music';
import { createGeneratedCoverArt, pickPaletteForSeed } from './coverArt';

export const SUPPORTED_AUDIO_EXTENSIONS = ['mp3', 'flac', 'm4a', 'wav', 'ogg', 'opus'] as const;

export function isSupportedAudioFile(fileName: string): boolean {
  const ext = getFileExtension(fileName);
  return (SUPPORTED_AUDIO_EXTENSIONS as readonly string[]).includes(ext);
}

export function getFileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0 || dot === fileName.length - 1) return '';
  return fileName.slice(dot + 1).toLowerCase();
}

export function getFileStem(fileName: string): string {
  const base = fileName.split(/[/\\]/).pop() ?? fileName;
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

/**
 * Parses a fallback title and artist from a filename stem when tags are missing.
 * Supports patterns like "01 - Artist - Title" or "Artist - Title".
 */
export function parseFallbackFromFileName(fileName: string): { title: string; artist: string } {
  const stem = getFileStem(fileName).replace(/_/g, ' ').trim();
  const cleaned = stem.replace(/^\d{1,3}[\s._-]+/, '').trim() || stem;
  const parts = cleaned.split(/\s+-\s+/);
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Unknown Artist',
      title: parts.slice(1).join(' - ').trim() || cleaned,
    };
  }
  return {
    title: cleaned || 'Untitled Track',
    artist: 'Unknown Artist',
  };
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatRemaining(currentTime: number, duration: number): string {
  const remaining = Math.max(0, (Number.isFinite(duration) ? duration : 0) - (Number.isFinite(currentTime) ? currentTime : 0));
  return `-${formatDuration(remaining)}`;
}

export function hexToRgbString(hex: string): string {
  const cleaned = hex.replace('#', '');
  const full = cleaned.length === 3 ? cleaned.split('').map((c) => c + c).join('') : cleaned;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num) || full.length !== 6) return '239, 90, 68';
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `${r}, ${g}, ${b}`;
}

export function cycleRepeatMode(mode: RepeatMode): RepeatMode {
  if (mode === 'off') return 'all';
  if (mode === 'all') return 'one';
  return 'off';
}

/**
 * Generates a deterministic or shuffled playback queue keeping the active track first.
 */
export function buildShuffleQueue(tracks: Track[], currentTrackId: string | null, rng: () => number = Math.random): string[] {
  const ids = tracks.map((t) => t.id);
  const rest = currentTrackId ? ids.filter((id) => id !== currentTrackId) : [...ids];
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return currentTrackId && ids.includes(currentTrackId) ? [currentTrackId, ...rest] : rest;
}

/**
 * Shuffles a list of IDs while guaranteeing the first track does not equal `avoidFirstId`
 * (when there are at least 2 tracks) so Loop All + Shuffle never plays the same song twice in a row.
 */
export function reshuffleAvoidingFirst(
  ids: string[],
  avoidFirstId: string | null,
  rng: () => number = Math.random,
): string[] {
  const copy = [...ids];
  if (copy.length <= 1) return copy;
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  if (avoidFirstId && copy[0] === avoidFirstId) {
    const swapIdx = copy.findIndex((id) => id !== avoidFirstId);
    if (swapIdx > 0) {
      [copy[0], copy[swapIdx]] = [copy[swapIdx], copy[0]];
    }
  }
  return copy;
}

export interface NextQueueResolution {
  action: 'stop' | 'repeat-one' | 'play';
  trackId: string | null;
  nextQueueIds: string[];
}

/**
 * Determines what happens when the current track finishes naturally.
 * - repeat === 'one': repeats the current song.
 * - repeat === 'off': stops after the last song in the queue.
 * - repeat === 'all': wraps to the start (reshuffling without back-to-back repeat when shuffle is on).
 */
export function resolveNextOnTrackEnd(params: {
  queueIds: string[];
  currentTrackId: string | null;
  repeat: RepeatMode;
  shuffle: boolean;
  rng?: () => number;
}): NextQueueResolution {
  const { queueIds, currentTrackId, repeat, shuffle, rng = Math.random } = params;
  if (queueIds.length === 0) {
    return { action: 'stop', trackId: null, nextQueueIds: [] };
  }
  if (repeat === 'one' && currentTrackId) {
    return { action: 'repeat-one', trackId: currentTrackId, nextQueueIds: queueIds };
  }
  const idx = currentTrackId ? queueIds.indexOf(currentTrackId) : -1;
  const isLast = idx >= queueIds.length - 1;

  if (!isLast) {
    const nextId = queueIds[idx + 1];
    return { action: 'play', trackId: nextId, nextQueueIds: queueIds };
  }
  if (repeat === 'off') {
    return { action: 'stop', trackId: null, nextQueueIds: queueIds };
  }
  // repeat === 'all' at end of queue
  if (shuffle && queueIds.length > 1) {
    const reshuffled = reshuffleAvoidingFirst(queueIds, currentTrackId, rng);
    return { action: 'play', trackId: reshuffled[0], nextQueueIds: reshuffled };
  }
  return { action: 'play', trackId: queueIds[0], nextQueueIds: queueIds };
}

/**
 * Determines what happens when the user presses Next manually.
 * Always skips to the next song even when repeat === 'one'.
 */
export function resolveNextSkip(params: {
  queueIds: string[];
  currentTrackId: string | null;
  repeat: RepeatMode;
  shuffle: boolean;
  rng?: () => number;
}): { trackId: string | null; nextQueueIds: string[] } {
  const { queueIds, currentTrackId, shuffle, rng = Math.random } = params;
  if (queueIds.length === 0) {
    return { trackId: null, nextQueueIds: [] };
  }
  const idx = currentTrackId ? queueIds.indexOf(currentTrackId) : -1;
  if (idx < queueIds.length - 1) {
    return { trackId: queueIds[idx + 1], nextQueueIds: queueIds };
  }
  if (shuffle && queueIds.length > 1) {
    const reshuffled = reshuffleAvoidingFirst(queueIds, currentTrackId, rng);
    return { trackId: reshuffled[0], nextQueueIds: reshuffled };
  }
  return { trackId: queueIds[0], nextQueueIds: queueIds };
}

/**
 * Determines what happens when the user presses Previous.
 * - If more than 3 seconds have played, restarts the current song first.
 * - Otherwise pops the real play history stack (falling back to the previous queue item).
 */
export function resolvePreviousAction(params: {
  currentTime: number;
  currentTrackId: string | null;
  playHistory: string[];
  queueIds: string[];
  validTrackIds: Set<string>;
}): { action: 'restart' | 'play'; trackId: string | null; nextHistory: string[] } {
  const { currentTime, currentTrackId, playHistory, queueIds, validTrackIds } = params;
  if (currentTrackId && currentTime > 3) {
    return { action: 'restart', trackId: currentTrackId, nextHistory: playHistory };
  }
  const nextHistory = [...playHistory];
  while (nextHistory.length > 0) {
    const candidate = nextHistory.pop()!;
    if (candidate !== currentTrackId && validTrackIds.has(candidate)) {
      return { action: 'play', trackId: candidate, nextHistory };
    }
  }
  if (queueIds.length === 0) {
    return { action: 'restart', trackId: currentTrackId, nextHistory: [] };
  }
  const idx = currentTrackId ? queueIds.indexOf(currentTrackId) : 0;
  const prevIdx = (idx - 1 + queueIds.length) % queueIds.length;
  return { action: 'play', trackId: queueIds[prevIdx] ?? currentTrackId, nextHistory: [] };
}

/**
 * Pure virtual list window calculation for zero-lag, RAM-optimistic scrolling.
 */
export function computeVirtualWindow(params: {
  totalItems: number;
  rowHeight: number;
  scrollTop: number;
  viewportHeight: number;
  overscan?: number;
}): { startIndex: number; endIndex: number; offsetY: number; totalHeight: number } {
  const { totalItems, rowHeight, scrollTop, viewportHeight, overscan = 5 } = params;
  if (totalItems <= 0 || rowHeight <= 0) {
    return { startIndex: 0, endIndex: -1, offsetY: 0, totalHeight: 0 };
  }
  const totalHeight = totalItems * rowHeight;
  const safeScroll = Math.max(0, Math.min(scrollTop, Math.max(0, totalHeight - viewportHeight)));
  const rawStart = Math.floor(safeScroll / rowHeight);
  const visibleCount = Math.ceil(Math.max(viewportHeight, rowHeight) / rowHeight);
  const startIndex = Math.max(0, rawStart - overscan);
  const endIndex = Math.min(totalItems - 1, rawStart + visibleCount + overscan);
  return {
    startIndex,
    endIndex,
    offsetY: startIndex * rowHeight,
    totalHeight,
  };
}

export function groupAlbums(tracks: Track[]): AlbumSummary[] {
  const map = new Map<string, AlbumSummary>();
  for (const track of tracks) {
    const albumName = track.album || 'Single';
    const key = `${albumName.toLowerCase()}__${track.artist.toLowerCase()}`;
    const existing = map.get(key);
    if (existing) {
      existing.tracks.push(track);
      existing.totalDuration += track.duration;
    } else {
      map.set(key, {
        id: `album-${encodeURIComponent(key)}`,
        title: albumName,
        artist: track.artist || 'Unknown Artist',
        coverArt: track.coverArt,
        accentColor: track.accentColor,
        year: track.year,
        tracks: [track],
        totalDuration: track.duration,
      });
    }
  }
  return Array.from(map.values());
}

export function groupArtists(tracks: Track[]): ArtistSummary[] {
  const albums = groupAlbums(tracks);
  const map = new Map<string, ArtistSummary>();
  for (const track of tracks) {
    const name = track.artist || 'Unknown Artist';
    const key = name.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.tracks.push(track);
    } else {
      const palette = pickPaletteForSeed(`artist-${name}`);
      const portraitArt = createGeneratedCoverArt({
        seed: `artist-portrait-${name}`,
        title: name,
        subtitle: '',
        palette: { ...palette, accent: track.accentColor || palette.accent },
        variant: 'portrait',
        hideText: true,
      });
      map.set(key, {
        id: `artist-${encodeURIComponent(key)}`,
        name,
        coverArt: portraitArt,
        accentColor: track.accentColor,
        tracks: [track],
        albums: [],
      });
    }
  }
  for (const artist of map.values()) {
    artist.albums = albums.filter((a) => a.artist.toLowerCase() === artist.name.toLowerCase());
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function searchLibrary(
  query: string,
  tracks: Track[],
  albums: AlbumSummary[],
  artists: ArtistSummary[],
  playlists: Playlist[],
): {
  tracks: Track[];
  albums: AlbumSummary[];
  artists: ArtistSummary[];
  playlists: Playlist[];
} {
  const q = query.trim().toLowerCase();
  if (!q) {
    return { tracks: [], albums: [], artists: [], playlists: [] };
  }
  return {
    tracks: tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        t.fileName.toLowerCase().includes(q),
    ),
    albums: albums.filter((a) => a.title.toLowerCase().includes(q) || a.artist.toLowerCase().includes(q)),
    artists: artists.filter((a) => a.name.toLowerCase().includes(q)),
    playlists: playlists.filter((p) => p.name.toLowerCase().includes(q) || (p.description?.toLowerCase().includes(q) ?? false)),
  };
}

export const ACCENT_SWATCHES = [
  { id: 'coral', name: 'Sunset Coral', hex: '#ef5a44' },
  { id: 'indigo', name: 'Studio Indigo', hex: '#6366f1' },
  { id: 'emerald', name: 'Sage Emerald', hex: '#10b981' },
  { id: 'cyan', name: 'Glacier Cyan', hex: '#06b6d4' },
  { id: 'amber', name: 'Warm Amber', hex: '#f59e0b' },
  { id: 'rose', name: 'Velvet Rose', hex: '#f43f5e' },
] as const;

export const LYRICS_FONTS = [
  {
    id: 'default',
    name: 'Default Sans',
    description: 'Clean UI sans-serif',
    family: '"Segoe UI Variable Display", "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, Arial, sans-serif',
    tracking: '-0.02em',
    weight: 700,
  },
  {
    id: 'helvetica',
    name: 'Helvetica Bold',
    description: 'Crisp neo-grotesk style',
    family: '"Helvetica Neue", Helvetica, "Liberation Sans", "Nimbus Sans", Arial, sans-serif',
    tracking: '-0.028em',
    weight: 700,
  },
  {
    id: 'grotesk',
    name: 'Modern Grotesk',
    description: 'Tight display bold for lyrics',
    family: '"SF Pro Display", "Inter", "Helvetica Neue", "Segoe UI", system-ui, sans-serif',
    tracking: '-0.032em',
    weight: 800,
  },
  {
    id: 'rounded',
    name: 'Soft Rounded',
    description: 'Friendly rounded letterforms',
    family: '"SF Pro Rounded", "Arial Rounded MT Bold", "Segoe UI", ui-rounded, sans-serif',
    tracking: '-0.015em',
    weight: 700,
  },
  {
    id: 'serif',
    name: 'Editorial Serif',
    description: 'Classic expressive serif',
    family: 'Georgia, "Times New Roman", Cambria, serif',
    tracking: '-0.01em',
    weight: 700,
  },
  {
    id: 'mono',
    name: 'Typewriter Mono',
    description: 'Balanced fixed-width lines',
    family: '"Cascadia Mono", "SF Mono", Consolas, Menlo, ui-monospace, monospace',
    tracking: '-0.02em',
    weight: 600,
  },
] as const;

export const LYRICS_SIZE_PRESETS = [
  { id: 'small', label: 'Small', scale: 0.85 },
  { id: 'medium', label: 'Medium', scale: 1.0 },
  { id: 'large', label: 'Large', scale: 1.2 },
  { id: 'xlarge', label: 'Extra Large', scale: 1.4 },
] as const;

export function formatFileSize(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return 'Size unknown';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/**
 * Normalizes a song filename/stem for duplicate matching by stripping trailing copy suffixes
 * such as " (1)", "(2)", " - Copy", " copy 2", or " [1]".
 */
export function normalizeDuplicateKey(fileNameOrStem: string): string {
  let stem = getFileStem(fileNameOrStem).trim().toLowerCase();
  // Repeatedly strip trailing copy indicators like " (1)", "(2)", " - copy", " copy 2", " [1]"
  let prev = '';
  while (stem !== prev) {
    prev = stem;
    stem = stem
      .replace(/\s*\(\s*\d+\s*\)\s*$/i, '')
      .replace(/\s*\[\s*\d+\s*\]\s*$/i, '')
      .replace(/\s*[-_–—]\s*copy(?:\s*\d+)?\s*$/i, '')
      .replace(/\s+copy(?:\s*\(\s*\d+\s*\)|\s*\d+)?\s*$/i, '')
      .replace(/\s*[-_–—]\s*\d+\s*$/i, (match) => {
        // Only strip trailing "- 1" if it looks like a small copy index, never track years
        const num = Number.parseInt(match.replace(/\D/g, ''), 10);
        return num >= 1 && num <= 9 ? '' : match;
      })
      .trim();
  }
  return stem.replace(/\s+/g, ' ');
}

function formatQualityRank(format: string): number {
  switch (format.toLowerCase()) {
    case 'flac':
      return 5;
    case 'wav':
      return 4;
    case 'm4a':
      return 3;
    case 'opus':
    case 'ogg':
      return 2;
    default:
      return 1;
  }
}

export interface DuplicateGroup {
  key: string;
  label: string;
  best: Track;
  duplicates: Track[];
  allTracks: Track[];
}

/**
 * Finds groups of duplicate songs that share the same normalized name (ignoring trailing (1), (2), copy).
 * Picks the highest file-size track as the best copy to keep.
 */
export function findDuplicateGroups(tracks: Track[]): DuplicateGroup[] {
  const buckets = new Map<string, Track[]>();
  for (const track of tracks) {
    const key = normalizeDuplicateKey(track.stem || track.fileName);
    if (!key) continue;
    const list = buckets.get(key);
    if (list) {
      list.push(track);
    } else {
      buckets.set(key, [track]);
    }
  }

  const groups: DuplicateGroup[] = [];
  for (const [key, list] of buckets.entries()) {
    if (list.length < 2) continue;

    const sorted = [...list].sort((a, b) => {
      const sizeA = typeof a.fileSize === 'number' ? a.fileSize : 0;
      const sizeB = typeof b.fileSize === 'number' ? b.fileSize : 0;
      if (sizeB !== sizeA) return sizeB - sizeA;

      const qDiff = formatQualityRank(b.format) - formatQualityRank(a.format);
      if (qDiff !== 0) return qDiff;

      // Prefer clean filename without copy suffix (shorter stem)
      if (a.stem.length !== b.stem.length) return a.stem.length - b.stem.length;
      return a.addedAt - b.addedAt;
    });

    const cleanestTrack = [...sorted].sort((a, b) => a.stem.length - b.stem.length)[0];
    const cleanLabel = (cleanestTrack.title || cleanestTrack.stem)
      .replace(/\s*\(\s*\d+\s*\)\s*$/i, '')
      .replace(/\s*\[\s*\d+\s*\]\s*$/i, '')
      .trim();

    groups.push({
      key,
      label: cleanLabel || sorted[0].title || sorted[0].stem,
      best: sorted[0],
      duplicates: sorted.slice(1),
      allTracks: sorted,
    });
  }

  return groups.sort((a, b) => a.label.localeCompare(b.label));
}
