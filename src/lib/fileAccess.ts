/**
 * Beats Isolated File Access & Storage Module
 * -------------------------------------------
 * In Tauri 2 desktop mode, all persistent data, folder picking, recursive audio
 * scanning, flat .lrc reading/writing with non-overwriting .bak backups, validated
 * .lrc import copying, and two-tier (256px / 1024px) cover caching go through the
 * native Rust backend (`src-tauri/src/storage.rs`).
 *
 * In browser preview mode, gracefully falls back to localStorage and webkitdirectory
 * inputs with zero UI changes.
 */

import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import type { FolderAvailability, PersistedState, Track } from '../types/music';
import { readAudioTags, readAudioTagsFromBuffer } from './audioTags';
import { createGeneratedCoverArt, pickPaletteForSeed } from './coverArt';
import { bytesToBlobUrl, resizeImageBytes } from './coverCache';
import { getFileExtension, getFileStem, isSupportedAudioFile } from './libraryUtils';
import { matchLyricsForTrack, validateImportedLrc } from './lrc';
import {
  evaluateFolderAvailability,
  recoverPersistedState,
  stripLyricsFromPersistedState,
} from './persistenceUtils';

const STORAGE_KEY = 'beats_offline_state_v2';
const STORAGE_BACKUP_KEY = 'beats_offline_state_v2_bak';

export interface MusicScanResult {
  folderName: string;
  folderPath?: string;
  tracks: Track[];
  totalFilesScanned: number;
  error: string | null;
}

export interface LyricsScanResult {
  folderName: string;
  folderPath?: string;
  lrcFiles: Record<string, string>; // keyed by filename stem
  totalLyricsFiles: number;
  matchedCount: number;
  error: string | null;
}

export interface SaveLyricsResult {
  savedKey: string;
  fileName: string;
  backupCreated: boolean;
  backupPath?: string | null;
  backupCount: number;
  mode: 'tauri-fs' | 'browser-local';
  downloaded: boolean;
}

interface NativeLoadStateResponse {
  state: PersistedState | null;
  source: 'primary' | 'backup' | 'none';
  recoveredFromCorruptPrimary: boolean;
  error: string | null;
}

interface NativeFolderCheckResult {
  exists: boolean;
  readable: boolean;
  isDir: boolean;
  error: string | null;
}

interface NativeScannedAudioEntry {
  absolutePath: string;
  relativePath: string;
  fileName: string;
  stem: string;
  extension: string;
  fileSize: number;
  mtimeMs: number;
}

interface NativeLyricsScanResponse {
  entries: Array<{
    fileName: string;
    stem: string;
    absolutePath: string;
    content: string;
  }>;
  unreadableCount: number;
}

interface NativeSaveLyricsResponse {
  fileName: string;
  absolutePath: string;
  backupCreated: boolean;
  backupPath: string | null;
  content: string;
}

export function isTauriEnvironment(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Extract folder display name from either a Windows or POSIX absolute path.
 */
export function getFolderDisplayName(folderPath: string): string {
  const cleaned = folderPath.replace(/[\\/]+$/, '');
  const parts = cleaned.split(/[\\/]/);
  return parts[parts.length - 1] || folderPath;
}

/**
 * Native Tauri state hydration BEFORE the first React render (Bug 2 & Bug 5).
 */
export async function loadPersistedStateNative(): Promise<{
  state: PersistedState | null;
  recoveredFromCorruptPrimary: boolean;
  error: string | null;
}> {
  if (!isTauriEnvironment()) {
    return { state: loadPersistedState(), recoveredFromCorruptPrimary: false, error: null };
  }
  try {
    const res = await invoke<NativeLoadStateResponse>('load_state');
    return {
      state: res.state,
      recoveredFromCorruptPrimary: res.recoveredFromCorruptPrimary,
      error: res.error,
    };
  } catch (err) {
    return { state: null, recoveredFromCorruptPrimary: false, error: String(err) };
  }
}

/**
 * Load persisted state synchronously (browser preview fallback).
 */
export function loadPersistedState(): PersistedState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const backup = window.localStorage.getItem(STORAGE_BACKUP_KEY);
    const recovered = recoverPersistedState(raw, backup);
    if (recovered.state) return recovered.state;
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedState;
    if (!parsed || typeof parsed !== 'object' || !parsed.settings) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Persist state atomically.
 * - In Tauri 2: invokes Rust `save_state` which strips full lyrics text, backs up
 *   the previous `state.json` to `state.bak.json`, writes `state.json.tmp`, syncs,
 *   and atomically renames it into place.
 * - In browser preview: writes to localStorage with backup copy and strips big images.
 */
export function savePersistedState(state: PersistedState): boolean {
  if (isTauriEnvironment()) {
    const sanitized = stripLyricsFromPersistedState(state);
    void invoke('save_state', { state: sanitized }).catch(() => {
      // Errors surfaced via folder/state checks
    });
    return true;
  }

  const serialize = (payload: PersistedState) => JSON.stringify(payload);
  try {
    const previous = window.localStorage.getItem(STORAGE_KEY);
    const nextRaw = serialize(state);
    if (previous && previous !== nextRaw) {
      window.localStorage.setItem(STORAGE_BACKUP_KEY, previous);
    }
    window.localStorage.setItem(STORAGE_KEY, nextRaw);
    return true;
  } catch {
    try {
      const compactIndex = state.savedLibraryIndex.map((t) => ({
        ...t,
        coverArt:
          t.coverArt.startsWith('data:image/jpeg') ||
          t.coverArt.startsWith('data:image/png') ||
          t.coverArt.startsWith('blob:')
            ? ''
            : t.coverArt,
      }));
      window.localStorage.setItem(
        STORAGE_KEY,
        serialize({ ...state, savedLibraryIndex: compactIndex }),
      );
      return true;
    } catch {
      return false;
    }
  }
}

export function clearPersistedState(): void {
  if (isTauriEnvironment()) {
    void invoke('clear_state').catch(() => {
      // ignore
    });
    return;
  }
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(STORAGE_BACKUP_KEY);
  } catch {
    // ignore
  }
}

export async function pickFolderNative(title: string): Promise<string | null> {
  if (!isTauriEnvironment()) return null;
  const selected = await openDialog({
    directory: true,
    multiple: false,
    title,
  });
  return typeof selected === 'string' ? selected : null;
}

export async function pickLyricsFileNative(): Promise<string | null> {
  if (!isTauriEnvironment()) return null;
  const selected = await openDialog({
    directory: false,
    multiple: false,
    title: 'Import .lrc Lyrics File',
    filters: [{ name: 'Lyrics', extensions: ['lrc', 'txt'] }],
  });
  return typeof selected === 'string' ? selected : null;
}

export async function checkFolderAvailabilityNative(folderPath: string | null | undefined): Promise<{
  availability: FolderAvailability;
  keepSavedData: boolean;
  warning: string | null;
}> {
  if (!folderPath) {
    return evaluateFolderAvailability({ hasSavedFolder: false, exists: false, readable: false, fileCount: 0 });
  }
  if (!isTauriEnvironment()) {
    return { availability: 'ready', keepSavedData: false, warning: null };
  }
  try {
    const res = await invoke<NativeFolderCheckResult>('check_folder_exists', { path: folderPath });
    return evaluateFolderAvailability({
      hasSavedFolder: true,
      exists: res.exists,
      readable: res.readable && res.isDir,
      fileCount: res.exists && res.readable && res.isDir ? 1 : 0,
      error: res.error,
    });
  } catch (err) {
    return evaluateFolderAvailability({
      hasSavedFolder: true,
      exists: false,
      readable: false,
      fileCount: 0,
      error: String(err),
    });
  }
}

export async function allowAssetScopeNative(path: string): Promise<void> {
  if (!isTauriEnvironment() || !path) return;
  try {
    await invoke('allow_music_scope', { path });
  } catch {
    // ignore if path missing
  }
}

export function resolveAudioAssetUrl(absolutePath: string | undefined): string | undefined {
  if (!absolutePath) return undefined;
  if (!isTauriEnvironment()) return undefined;
  return convertFileSrc(absolutePath);
}

export function resolveCoverAssetUrl(pathOrUri: string | undefined): string | undefined {
  if (!pathOrUri) return undefined;
  if (
    pathOrUri.startsWith('data:') ||
    pathOrUri.startsWith('blob:') ||
    pathOrUri.startsWith('http://') ||
    pathOrUri.startsWith('https://') ||
    pathOrUri.startsWith('asset:')
  ) {
    return pathOrUri;
  }
  if (isTauriEnvironment()) {
    return convertFileSrc(pathOrUri);
  }
  return pathOrUri;
}

async function cacheCoverTwoTier(
  trackId: string,
  coverBytes: Uint8Array,
  coverMime: string,
): Promise<{ thumbPath?: string; fullPath?: string; thumbUrl: string } | null> {
  const thumb = await resizeImageBytes(coverBytes, coverMime, 256);
  const full = await resizeImageBytes(coverBytes, coverMime, 1024);

  if (isTauriEnvironment() && thumb) {
    try {
      const thumbRes = await invoke<{ path: string }>('cache_cover_bytes', {
        trackId,
        tier: 'thumb',
        ext: thumb.ext,
        bytes: Array.from(thumb.bytes),
      });
      let fullPath: string | undefined;
      if (full) {
        const fullRes = await invoke<{ path: string }>('cache_cover_bytes', {
          trackId,
          tier: 'full',
          ext: full.ext,
          bytes: Array.from(full.bytes),
        });
        fullPath = fullRes.path;
      }
      return {
        thumbPath: thumbRes.path,
        fullPath,
        thumbUrl: convertFileSrc(thumbRes.path),
      };
    } catch {
      return null;
    }
  }

  const blobUrl = await bytesToBlobUrl(coverBytes, coverMime, 256);
  return { thumbUrl: blobUrl };
}

/**
 * Extracts folder name from browser webkitdirectory FileList.
 */
function extractRootFolderName(files: FileList | File[]): string {
  const first = files[0] as (File & { webkitRelativePath?: string }) | undefined;
  const rel = first?.webkitRelativePath;
  if (rel && rel.includes('/')) {
    return rel.split('/')[0];
  }
  return 'Selected Folder';
}

function readAudioDuration(audioUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = (val: number) => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.src = '';
      resolve(Number.isFinite(val) && val > 0 ? val : 180);
    };
    const timer = window.setTimeout(() => done(180), 2500);
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(audio.duration);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      done(180);
    };
    audio.src = audioUrl;
  });
}

/**
 * Scans a real Windows folder recursively via Rust backend (`walkdir`).
 * Caches 256px thumbnails and 1024px Now Playing covers on disk — zero base64 blobs in RAM.
 */
export async function scanMusicFolderNative(
  folderPath: string,
  existingLrcMap: Record<string, string>,
  onProgress?: (found: number, total: number, currentName: string) => void,
): Promise<MusicScanResult> {
  const folderName = getFolderDisplayName(folderPath);
  try {
    const entries = await invoke<NativeScannedAudioEntry[]>('scan_music_folder', { path: folderPath });
    if (entries.length === 0) {
      return {
        folderName,
        folderPath,
        tracks: [],
        totalFilesScanned: 0,
        error: `No supported audio files (mp3, flac, m4a, wav, ogg, opus) found in "${folderName}".`,
      };
    }

    const tracks: Track[] = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      onProgress?.(i + 1, entries.length, entry.fileName);

      let tags = {
        title: entry.stem,
        artist: 'Unknown Artist',
        album: 'Local Library',
        year: undefined as number | undefined,
        coverBytes: undefined as Uint8Array | undefined,
        coverMime: undefined as string | undefined,
      };
      try {
        const headerBytes = await invoke<number[]>('read_audio_header_bytes', {
          path: entry.absolutePath,
          maxBytes: 512 * 1024,
        });
        const buf = new Uint8Array(headerBytes).buffer;
        const parsed = readAudioTagsFromBuffer(entry.fileName, buf);
        tags = {
          title: parsed.title,
          artist: parsed.artist,
          album: parsed.album,
          year: parsed.year,
          coverBytes: parsed.coverBytes,
          coverMime: parsed.coverMime,
        };
      } catch {
        // Fallback to filename stem
      }

      const id = `local-${encodeURIComponent(entry.relativePath)}-${entry.fileSize}`;
      const audioUrl = convertFileSrc(entry.absolutePath);
      const duration = await readAudioDuration(audioUrl);
      const palette = pickPaletteForSeed(`${tags.album}-${tags.artist}-${entry.stem}`);

      let coverArt = '';
      let thumbArtPath: string | undefined;
      let fullArtPath: string | undefined;
      if (tags.coverBytes && tags.coverMime) {
        const cached = await cacheCoverTwoTier(id, tags.coverBytes, tags.coverMime);
        if (cached) {
          coverArt = cached.thumbUrl;
          thumbArtPath = cached.thumbPath;
          fullArtPath = cached.fullPath;
        }
      }
      if (!coverArt) {
        coverArt = createGeneratedCoverArt({
          seed: `${tags.album}-${tags.artist}`,
          title: tags.album || tags.title,
          subtitle: tags.artist,
          palette,
        });
      }

      const match = matchLyricsForTrack(
        { stem: entry.stem, artist: tags.artist, title: tags.title },
        existingLrcMap,
      );

      tracks.push({
        id,
        fileName: entry.fileName,
        stem: entry.stem,
        relativePath: entry.relativePath,
        absolutePath: entry.absolutePath,
        title: tags.title,
        artist: tags.artist,
        album: tags.album,
        duration,
        format: entry.extension,
        fileSize: entry.fileSize,
        fileMtimeMs: entry.mtimeMs,
        coverArt,
        thumbArtPath,
        fullArtPath,
        accentColor: palette.accent,
        year: tags.year,
        audioUrl,
        lrcFileName: match ? `${match.key}.lrc` : undefined,
        rawLrc: match?.content,
        needsReattach: false,
        addedAt: Date.now(),
      });
    }

    return {
      folderName,
      folderPath,
      tracks,
      totalFilesScanned: entries.length,
      error: null,
    };
  } catch (err) {
    return {
      folderName,
      folderPath,
      tracks: [],
      totalFilesScanned: 0,
      error: String(err),
    };
  }
}

/**
 * Scans a flat lyrics folder via Rust backend (non-recursive).
 */
export async function scanLyricsFolderNative(
  folderPath: string,
  tracks: Track[],
): Promise<LyricsScanResult> {
  const folderName = getFolderDisplayName(folderPath);
  try {
    const res = await invoke<NativeLyricsScanResponse>('scan_lyrics_folder', { path: folderPath });
    if (res.entries.length === 0) {
      return {
        folderName,
        folderPath,
        lrcFiles: {},
        totalLyricsFiles: 0,
        matchedCount: 0,
        error: `No .lrc files were found in "${folderName}".`,
      };
    }

    const lrcFiles: Record<string, string> = {};
    for (const entry of res.entries) {
      lrcFiles[entry.stem] = entry.content;
    }

    const lowerMap = new Set(Object.keys(lrcFiles).map((k) => k.trim().toLowerCase()));
    let matchedCount = 0;
    for (const t of tracks) {
      if (lowerMap.has(t.stem.trim().toLowerCase())) {
        matchedCount += 1;
      }
    }

    return {
      folderName,
      folderPath,
      lrcFiles,
      totalLyricsFiles: Object.keys(lrcFiles).length,
      matchedCount,
      error: null,
    };
  } catch (err) {
    return {
      folderName,
      folderPath,
      lrcFiles: {},
      totalLyricsFiles: 0,
      matchedCount: 0,
      error: String(err),
    };
  }
}

/**
 * Scans a browser-selected FileList (including nested subfolders) for supported audio formats.
 */
export async function scanMusicFileList(
  fileList: FileList | File[],
  existingLrcMap: Record<string, string>,
  onProgress?: (found: number, total: number, currentName: string) => void,
): Promise<MusicScanResult> {
  const allFiles = Array.from(fileList);
  if (allFiles.length === 0) {
    return {
      folderName: 'Selected Folder',
      tracks: [],
      totalFilesScanned: 0,
      error: 'The selected music folder is empty or could not be read.',
    };
  }

  const folderName = extractRootFolderName(allFiles);
  const audioFiles = allFiles.filter((f) => isSupportedAudioFile(f.name));

  if (audioFiles.length === 0) {
    return {
      folderName,
      tracks: [],
      totalFilesScanned: allFiles.length,
      error: `No supported audio files (mp3, flac, m4a, wav, ogg, opus) found in "${folderName}".`,
    };
  }

  const tracks: Track[] = [];
  for (let i = 0; i < audioFiles.length; i++) {
    const file = audioFiles[i] as File & { webkitRelativePath?: string };
    const relPath = file.webkitRelativePath || file.name;
    const stem = getFileStem(file.name);
    const ext = getFileExtension(file.name);

    onProgress?.(i + 1, audioFiles.length, file.name);

    const tags = await readAudioTags(file);
    const objectUrl = URL.createObjectURL(file);
    const duration = await readAudioDuration(objectUrl);

    const palette = pickPaletteForSeed(`${tags.album}-${tags.artist}-${stem}`);
    let coverArt = '';
    if (tags.coverBytes && tags.coverMime) {
      coverArt = await bytesToBlobUrl(tags.coverBytes, tags.coverMime, 256);
    } else {
      coverArt = createGeneratedCoverArt({
        seed: `${tags.album}-${tags.artist}`,
        title: tags.album || tags.title,
        subtitle: tags.artist,
        palette,
      });
    }

    const match = matchLyricsForTrack(
      { stem, artist: tags.artist, title: tags.title },
      existingLrcMap,
    );

    tracks.push({
      id: `local-${encodeURIComponent(relPath)}-${file.size}`,
      fileName: file.name,
      stem,
      relativePath: relPath,
      title: tags.title,
      artist: tags.artist,
      album: tags.album,
      duration,
      format: ext,
      fileSize: file.size,
      fileMtimeMs: file.lastModified,
      coverArt,
      accentColor: palette.accent,
      year: tags.year,
      audioUrl: objectUrl,
      lrcFileName: match ? `${match.key}.lrc` : undefined,
      rawLrc: match?.content,
      needsReattach: false,
      addedAt: Date.now(),
    });
  }

  return {
    folderName,
    tracks,
    totalFilesScanned: allFiles.length,
    error: null,
  };
}

/**
 * Scans a dedicated flat lyrics folder (browser FileList) for `.lrc` files.
 */
export async function scanLyricsFileList(
  fileList: FileList | File[],
  tracks: Track[],
): Promise<LyricsScanResult> {
  const allFiles = Array.from(fileList);
  if (allFiles.length === 0) {
    return {
      folderName: 'Selected Folder',
      lrcFiles: {},
      totalLyricsFiles: 0,
      matchedCount: 0,
      error: 'The selected lyrics folder is empty or could not be read.',
    };
  }

  const folderName = extractRootFolderName(allFiles);
  const lrcFileEntries = allFiles.filter((f) => f.name.toLowerCase().endsWith('.lrc'));

  if (lrcFileEntries.length === 0) {
    return {
      folderName,
      lrcFiles: {},
      totalLyricsFiles: 0,
      matchedCount: 0,
      error: `No .lrc files were found in "${folderName}".`,
    };
  }

  const lrcFiles: Record<string, string> = {};
  for (const file of lrcFileEntries) {
    try {
      const text = (await file.text()).replace(/^\uFEFF/, '');
      const stem = getFileStem(file.name);
      lrcFiles[stem] = text;
    } catch {
      // Skip unreadable file
    }
  }

  const totalLyricsFiles = Object.keys(lrcFiles).length;
  const lowerKeys = new Set(Object.keys(lrcFiles).map((k) => k.trim().toLowerCase()));
  let matchedCount = 0;
  for (const track of tracks) {
    if (lowerKeys.has(track.stem.trim().toLowerCase())) {
      matchedCount += 1;
    }
  }

  return {
    folderName,
    lrcFiles,
    totalLyricsFiles,
    matchedCount,
    error: null,
  };
}

/**
 * Writes an edited `.lrc` file atomically to disk with non-overwriting `.bak` backup
 * when running in Tauri 2 desktop mode.
 */
export async function saveLyricsFileNative(params: {
  lyricsFolderPath: string;
  fileStem: string;
  content: string;
}): Promise<SaveLyricsResult> {
  const res = await invoke<NativeSaveLyricsResponse>('save_lyrics_atomic', {
    args: {
      lyricsFolder: params.lyricsFolderPath,
      fileStem: params.fileStem,
      content: params.content,
    },
  });
  return {
    savedKey: params.fileStem,
    fileName: res.fileName,
    backupCreated: res.backupCreated,
    backupPath: res.backupPath,
    backupCount: res.backupCreated ? 1 : 0,
    mode: 'tauri-fs',
    downloaded: false,
  };
}

/**
 * Copies and validates an imported `.lrc` file into the lyrics folder as `<targetStem>.lrc`.
 * Original file is never moved or deleted.
 */
export async function importLyricsFileNative(params: {
  sourcePath: string;
  lyricsFolderPath: string;
  targetStem: string;
}): Promise<{ content: string; fileName: string; backupCreated: boolean; backupPath: string | null }> {
  const res = await invoke<NativeSaveLyricsResponse>('import_lyrics_file', {
    args: {
      sourcePath: params.sourcePath,
      lyricsFolder: params.lyricsFolderPath,
      targetStem: params.targetStem,
    },
  });
  return {
    content: res.content,
    fileName: res.fileName,
    backupCreated: res.backupCreated,
    backupPath: res.backupPath,
  };
}

export async function readLyricsFileTextNative(path: string): Promise<string> {
  return invoke<string>('read_lyrics_file', { path });
}

/**
 * Saves an edited UTF-8 `.lrc` file in browser preview mode.
 */
export function saveLyricsFile(params: {
  key: string;
  fileStem: string;
  content: string;
  previousContent?: string;
  existingBackups: Record<string, Array<{ timestamp: number; content: string }>>;
  triggerDownload?: boolean;
}): {
  result: SaveLyricsResult;
  nextBackups: Record<string, Array<{ timestamp: number; content: string }>>;
} {
  const { key, fileStem, content, previousContent, existingBackups, triggerDownload = false } = params;
  const nextBackups = { ...existingBackups };
  let backupCreated = false;

  if (typeof previousContent === 'string' && previousContent.trim().length > 0 && previousContent !== content) {
    const history = [...(nextBackups[key] ?? [])];
    history.unshift({ timestamp: Date.now(), content: previousContent });
    nextBackups[key] = history.slice(0, 5);
    backupCreated = true;
  }

  const fileName = `${fileStem}.lrc`;
  let downloaded = false;

  if (triggerDownload && typeof document !== 'undefined') {
    try {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      downloaded = true;
    } catch {
      downloaded = false;
    }
  }

  return {
    result: {
      savedKey: key,
      fileName,
      backupCreated,
      backupCount: (nextBackups[key] ?? []).length,
      mode: isTauriEnvironment() ? 'tauri-fs' : 'browser-local',
      downloaded,
    },
    nextBackups,
  };
}

/**
 * Reads & validates a single user-imported `.lrc` or `.txt` lyrics file as UTF-8 text.
 */
export async function importSingleLyricsFile(file: File): Promise<{
  stem: string;
  fileName: string;
  content: string;
  error: string | null;
}> {
  const raw = (await file.text()).replace(/^\uFEFF/, '');
  const validation = validateImportedLrc(raw);
  return {
    stem: getFileStem(file.name),
    fileName: file.name,
    content: raw,
    error: validation.valid ? null : validation.error,
  };
}

/**
 * Build a temporary playable Track object for a file opened directly from Windows
 * Explorer outside the saved music folder (Bug 4 — never added to library).
 */
export async function buildExternalTrack(absolutePath: string): Promise<Track> {
  const fileName = absolutePath.split(/[\\/]/).pop() ?? absolutePath;
  const stem = getFileStem(fileName);
  const ext = getFileExtension(fileName);

  await allowAssetScopeNative(absolutePath);

  let tags = {
    title: stem,
    artist: 'Unknown Artist',
    album: 'Local File',
    year: undefined as number | undefined,
    coverBytes: undefined as Uint8Array | undefined,
    coverMime: undefined as string | undefined,
  };
  try {
    const headerBytes = await invoke<number[]>('read_audio_header_bytes', {
      path: absolutePath,
      maxBytes: 512 * 1024,
    });
    const buf = new Uint8Array(headerBytes).buffer;
    const parsed = readAudioTagsFromBuffer(fileName, buf);
    tags = {
      title: parsed.title,
      artist: parsed.artist,
      album: parsed.album,
      year: parsed.year,
      coverBytes: parsed.coverBytes,
      coverMime: parsed.coverMime,
    };
  } catch {
    // Fallback to filename stem
  }

  const audioUrl = resolveAudioAssetUrl(absolutePath);
  const duration = audioUrl ? await readAudioDuration(audioUrl) : 180;
  const palette = pickPaletteForSeed(`ext-${stem}-${tags.artist}`);
  const id = `external-${encodeURIComponent(absolutePath)}`;

  let coverArt = '';
  let thumbArtPath: string | undefined;
  let fullArtPath: string | undefined;
  if (tags.coverBytes && tags.coverMime) {
    const cached = await cacheCoverTwoTier(id, tags.coverBytes, tags.coverMime);
    if (cached) {
      coverArt = cached.thumbUrl;
      thumbArtPath = cached.thumbPath;
      fullArtPath = cached.fullPath;
    }
  }
  if (!coverArt) {
    coverArt = createGeneratedCoverArt({
      seed: `${tags.album}-${tags.artist}`,
      title: tags.album || tags.title,
      subtitle: tags.artist,
      palette,
    });
  }

  return {
    id,
    fileName,
    stem,
    relativePath: fileName,
    absolutePath,
    isExternal: true,
    title: tags.title,
    artist: tags.artist,
    album: tags.album,
    duration,
    format: ext,
    coverArt,
    thumbArtPath,
    fullArtPath,
    accentColor: palette.accent,
    year: tags.year,
    audioUrl,
    needsReattach: false,
    addedAt: Date.now(),
  };
}

/**
 * Releases Object URLs (audio + thumbnail blobs) when replacing or unmounting tracks.
 */
export function revokeTrackUrls(tracks: Track[]): void {
  for (const track of tracks) {
    if (track.audioUrl && track.audioUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(track.audioUrl);
      } catch {
        // ignore
      }
    }
    if (track.coverArt && track.coverArt.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(track.coverArt);
      } catch {
        // ignore
      }
    }
  }
}
