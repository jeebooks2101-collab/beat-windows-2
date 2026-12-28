import type { AppSettings, FolderAvailability, PersistedState, Track } from '../types/music';

export const PERSISTED_STATE_VERSION = 3;

export interface FileEntrySignature {
  relativePath: string;
  fileSize: number;
  mtimeMs: number;
}

export interface IncrementalLibraryDiff<T extends FileEntrySignature> {
  added: T[];
  modified: T[];
  unchangedIds: string[];
  removedIds: string[];
}

export interface StateRecoveryResult {
  state: PersistedState | null;
  source: 'primary' | 'backup' | 'none';
  recoveredFromCorruptPrimary: boolean;
  error: string | null;
}

function normalizeRelPath(path: string): string {
  return path.replace(/\\/g, '/').toLowerCase();
}

/**
 * Compares previously indexed tracks against current folder file signatures
 * so background rescans only re-read tags/durations for added or changed files.
 */
export function computeIncrementalLibraryDiff<T extends FileEntrySignature>(
  existingTracks: Array<Pick<Track, 'id' | 'relativePath' | 'fileName' | 'fileSize' | 'fileMtimeMs'>>,
  currentFiles: T[],
): IncrementalLibraryDiff<T> {
  const existingByKey = new Map<string, Pick<Track, 'id' | 'relativePath' | 'fileName' | 'fileSize' | 'fileMtimeMs'>>();
  for (const track of existingTracks) {
    const key = normalizeRelPath(track.relativePath || track.fileName);
    existingByKey.set(key, track);
  }

  const seenExistingIds = new Set<string>();
  const added: T[] = [];
  const modified: T[] = [];
  const unchangedIds: string[] = [];

  for (const file of currentFiles) {
    const key = normalizeRelPath(file.relativePath);
    const existing = existingByKey.get(key);
    if (!existing) {
      added.push(file);
      continue;
    }

    seenExistingIds.add(existing.id);
    const sameSize = (existing.fileSize ?? -1) === file.fileSize;
    const sameMtime =
      typeof existing.fileMtimeMs === 'number' &&
      existing.fileMtimeMs === file.mtimeMs;

    if (sameSize && sameMtime) {
      unchangedIds.push(existing.id);
    } else {
      modified.push(file);
    }
  }

  const removedIds: string[] = [];
  for (const track of existingTracks) {
    if (!seenExistingIds.has(track.id)) {
      removedIds.push(track.id);
    }
  }

  return { added, modified, unchangedIds, removedIds };
}

/**
 * Derives a clear availability status for a saved folder path/drive.
 * Ensures missing drives never wipe the saved library index.
 */
export function evaluateFolderAvailability(params: {
  hasSavedFolder: boolean;
  exists: boolean;
  readable: boolean;
  fileCount: number;
  error?: string | null;
}): {
  availability: FolderAvailability;
  keepSavedData: boolean;
  warning: string | null;
} {
  if (!params.hasSavedFolder) {
    return { availability: 'none', keepSavedData: false, warning: null };
  }
  if (!params.exists) {
    return {
      availability: 'missing',
      keepSavedData: true,
      warning: 'Folder or drive could not be found. Your saved library is kept intact—reconnect the drive and retry, or choose a folder again.',
    };
  }
  if (!params.readable || params.error) {
    return {
      availability: 'error',
      keepSavedData: true,
      warning: params.error || 'Could not read the saved folder. Check permissions and retry.',
    };
  }
  if (params.fileCount === 0) {
    return {
      availability: 'empty',
      keepSavedData: true,
      warning: 'The selected folder is currently empty.',
    };
  }
  return { availability: 'ready', keepSavedData: false, warning: null };
}

/**
 * Strict lightweight validation for persisted app state loaded from disk or localStorage.
 */
export function validatePersistedState(raw: unknown): raw is PersistedState {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<PersistedState>;
  if (typeof candidate.version !== 'number' || !Number.isFinite(candidate.version)) return false;
  if (!candidate.settings || typeof candidate.settings !== 'object') return false;
  if (!Array.isArray(candidate.playlists)) return false;
  if (!Array.isArray(candidate.favouriteIds)) return false;
  if (!Array.isArray(candidate.recentIds)) return false;
  if (!Array.isArray(candidate.savedLibraryIndex)) return false;
  if (!candidate.customLyrics || typeof candidate.customLyrics !== 'object') return false;
  if (!candidate.lyricsBackups || typeof candidate.lyricsBackups !== 'object') return false;
  return true;
}

/**
 * Parses primary JSON state and transparently falls back to backup JSON if the primary
 * file is missing, truncated, or corrupted (e.g., power loss during PC shutdown).
 */
export function recoverPersistedState(
  primaryRaw: string | null | undefined,
  backupRaw: string | null | undefined,
): StateRecoveryResult {
  let primaryParseError: string | null = null;

  if (typeof primaryRaw === 'string' && primaryRaw.trim().length > 0) {
    try {
      const parsed: unknown = JSON.parse(primaryRaw);
      if (validatePersistedState(parsed)) {
        return {
          state: parsed,
          source: 'primary',
          recoveredFromCorruptPrimary: false,
          error: null,
        };
      }
      primaryParseError = 'Primary saved state failed validation.';
    } catch {
      primaryParseError = 'Primary saved state JSON could not be parsed.';
    }
  }

  if (typeof backupRaw === 'string' && backupRaw.trim().length > 0) {
    try {
      const parsedBackup: unknown = JSON.parse(backupRaw);
      if (validatePersistedState(parsedBackup)) {
        return {
          state: parsedBackup,
          source: 'backup',
          recoveredFromCorruptPrimary: primaryParseError !== null,
          error: primaryParseError,
        };
      }
    } catch {
      // Fall through to none
    }
  }

  return {
    state: null,
    source: 'none',
    recoveredFromCorruptPrimary: false,
    error: primaryParseError,
  };
}

/**
 * Detects the accurate MIME type for MediaSession artwork URLs (data URIs or file paths).
 */
export function detectImageMimeType(src: string | null | undefined): string {
  if (!src) return 'image/png';
  const trimmed = src.trim();
  if (trimmed.startsWith('data:')) {
    const match = /^data:([^;,]+)/i.exec(trimmed);
    if (match?.[1]) return match[1].toLowerCase();
  }
  const clean = trimmed.split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  return 'image/jpeg';
}

/**
 * Merges loaded settings with safe defaults for every field so an older
 * state.json (or missing field) never flashes invalid values or crashes.
 */
export function normalizeAppSettings(
  raw: Partial<AppSettings> | null | undefined,
  defaults: AppSettings,
): AppSettings {
  if (!raw || typeof raw !== 'object') return { ...defaults };
  const validFonts = new Set(['default', 'helvetica', 'grotesk', 'rounded', 'serif', 'mono']);
  const vol =
    typeof raw.volume === 'number' && Number.isFinite(raw.volume)
      ? Math.min(1, Math.max(0, raw.volume))
      : defaults.volume;
  const scale =
    typeof raw.lyricsScale === 'number' && Number.isFinite(raw.lyricsScale)
      ? Math.min(1.6, Math.max(0.75, raw.lyricsScale))
      : defaults.lyricsScale;

  return {
    theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : defaults.theme,
    nowPlayingStyle:
      raw.nowPlayingStyle === 'classic' ||
      raw.nowPlayingStyle === 'lyrics-only' ||
      raw.nowPlayingStyle === 'wavy-card'
        ? raw.nowPlayingStyle
        : defaults.nowPlayingStyle,
    accentMode:
      raw.accentMode === 'custom' || raw.accentMode === 'album'
        ? raw.accentMode
        : defaults.accentMode,
    customAccent:
      typeof raw.customAccent === 'string' && /^#[0-9a-f]{3,6}$/i.test(raw.customAccent)
        ? raw.customAccent
        : defaults.customAccent,
    volume: vol,
    muted: typeof raw.muted === 'boolean' ? raw.muted : defaults.muted,
    shuffle: typeof raw.shuffle === 'boolean' ? raw.shuffle : defaults.shuffle,
    repeat:
      raw.repeat === 'off' || raw.repeat === 'all' || raw.repeat === 'one'
        ? raw.repeat
        : defaults.repeat,
    lastTrackId: typeof raw.lastTrackId === 'string' ? raw.lastTrackId : defaults.lastTrackId,
    rightLyricsOpen:
      typeof raw.rightLyricsOpen === 'boolean' ? raw.rightLyricsOpen : defaults.rightLyricsOpen,
    dismissedSetupBanner:
      typeof raw.dismissedSetupBanner === 'boolean'
        ? raw.dismissedSetupBanner
        : defaults.dismissedSetupBanner,
    lyricsFont:
      typeof raw.lyricsFont === 'string' && validFonts.has(raw.lyricsFont)
        ? (raw.lyricsFont as AppSettings['lyricsFont'])
        : defaults.lyricsFont,
    lyricsScale: scale,
    themeStyle:
      raw.themeStyle === 'current' || raw.themeStyle === 'liquid-glass'
        ? raw.themeStyle
        : defaults.themeStyle,
  };
}

/**
 * Strips full lyrics text and ephemeral object URLs before saving state.json
 * so .lrc files on disk stay the single source of truth.
 */
export function stripLyricsFromPersistedState(state: PersistedState): PersistedState {
  return {
    ...state,
    customLyrics: {},
    lyricsBackups: {},
    savedLibraryIndex: state.savedLibraryIndex.map((entry) => {
      const clean = { ...entry } as Record<string, unknown>;
      delete clean.rawLrc;
      delete clean.audioUrl;
      return clean as PersistedState['savedLibraryIndex'][number];
    }),
  };
}
