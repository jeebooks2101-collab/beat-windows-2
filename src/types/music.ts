export type AppView =
  | 'home'
  | 'songs'
  | 'albums'
  | 'artists'
  | 'recent'
  | 'favourites'
  | 'playlists'
  | 'search'
  | 'settings';

export type RepeatMode = 'off' | 'all' | 'one';

export type ThemeMode = 'dark' | 'light';

export type ThemeStyle = 'current' | 'liquid-glass';

export type NowPlayingStyle = 'classic' | 'lyrics-only' | 'wavy-card';

export type LyricsFontId = 'default' | 'helvetica' | 'grotesk' | 'rounded' | 'serif' | 'mono';

export type FolderAvailability = 'none' | 'ready' | 'missing' | 'empty' | 'error';

export interface LyricWord {
  time: number; // seconds
  text: string;
  endTime: number; // seconds
}

export interface LyricLine {
  time: number; // seconds
  text: string;
  words?: LyricWord[];
}

export interface ParsedLyrics {
  lines: LyricLine[];
  metadata: {
    title?: string;
    artist?: string;
    album?: string;
    offsetMs: number;
  };
  hasWordTimestamps: boolean;
  warnings: LyricValidationWarning[];
}

export interface LyricValidationWarning {
  lineNumber: number;
  raw: string;
  message: string;
}

export interface Track {
  id: string;
  fileName: string; // e.g., "01 - Neon Horizon.mp3"
  stem: string; // e.g., "01 - Neon Horizon"
  relativePath?: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // seconds
  format: string; // mp3, flac, m4a, wav, ogg, opus
  fileSize?: number; // bytes, used for duplicate detection ("keep largest") & incremental scan
  fileMtimeMs?: number; // last modified timestamp for incremental background rescans
  coverArt: string; // data URI, asset URL, or 256px cached thumbnail URI
  /** Real absolute path on disk (Tauri 2 desktop mode) */
  absolutePath?: string;
  /** True when opened directly from Explorer outside the saved music folder (Bug 4) */
  isExternal?: boolean;
  /** Optional 256px disk-cached thumbnail path/URL for lists & grids (Tauri 2) */
  thumbArtPath?: string;
  /** Optional ~1024px disk-cached cover path/URL loaded on demand for Now Playing (Tauri 2) */
  fullArtPath?: string;
  accentColor: string; // hex derived from album art or curated palette
  year?: number;
  genre?: string;
  /** Object URL or Tauri asset URL for local files */
  audioUrl?: string;
  /** Key used to match lyrics file */
  lrcFileName?: string;
  /** Raw LRC text loaded from lyrics folder or manual override */
  rawLrc?: string;
  /** Indicates whether the track needs its local folder/file reattached */
  needsReattach?: boolean;
  /** Added timestamp */
  addedAt: number;
}

export interface AlbumSummary {
  id: string;
  title: string;
  artist: string;
  coverArt: string;
  accentColor: string;
  year?: number;
  tracks: Track[];
  totalDuration: number;
}

export interface ArtistSummary {
  id: string;
  name: string;
  coverArt: string;
  accentColor: string;
  tracks: Track[];
  albums: AlbumSummary[];
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface FolderStatus {
  name: string | null;
  path?: string | null;
  lastScannedAt: number | null;
  count: number;
  matchedCount?: number;
  isScanning: boolean;
  scanProgress: string | null;
  error: string | null;
  isEmpty: boolean;
  availability?: FolderAvailability;
}

export interface AppSettings {
  theme: ThemeMode;
  nowPlayingStyle: NowPlayingStyle;
  accentMode: 'custom' | 'album';
  customAccent: string;
  volume: number; // 0..1
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  lastTrackId: string | null;
  rightLyricsOpen: boolean;
  dismissedSetupBanner: boolean;
  lyricsFont: LyricsFontId;
  lyricsScale: number; // 0.75..1.6 (Small=0.85, Medium=1, Large=1.2, Extra Large=1.4)
  themeStyle: ThemeStyle;
}

export interface PersistedState {
  version: number;
  settings: AppSettings;
  playlists: Playlist[];
  favouriteIds: string[];
  recentIds: string[];
  musicFolderName: string | null;
  musicFolderPath?: string | null;
  musicFolderLastScanned: number | null;
  lyricsFolderName: string | null;
  lyricsFolderPath?: string | null;
  lyricsFolderLastScanned: number | null;
  lyricsFileCount: number;
  lyricsMatchedCount: number;
  /** Indexed library metadata (excluding large binary blobs and full lyrics text) */
  savedLibraryIndex: Array<Omit<Track, 'audioUrl' | 'rawLrc'>>;
  /** User-selected winning trackId when 2+ songs share the same trimmed base name (Bug 3) */
  lyricsConflictSelections?: Record<string, string>;
  /** Browser-preview-only overrides (omitted from Tauri state.json where .lrc files are main copy) */
  customLyrics: Record<string, string>;
  lyricsBackups: Record<string, Array<{ timestamp: number; content: string }>>;
  hasRealMusicFolder: boolean;
}
