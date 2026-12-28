import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { MotionConfig } from 'motion/react';
import { Maximize2, Play, Trash2, X } from 'lucide-react';
import type {
  AppSettings,
  AppView,
  FolderStatus,
  PersistedState,
  Playlist,
  Track,
} from './types/music';
import { OfflineAudioEngine } from './lib/audioEngine';
import {
  allowAssetScopeNative,
  buildExternalTrack,
  checkFolderAvailabilityNative,
  clearPersistedState,
  importLyricsFileNative,
  importSingleLyricsFile,
  isTauriEnvironment,
  loadPersistedState,
  pickFolderNative,
  pickLyricsFileNative,
  readLyricsFileTextNative,
  resolveAudioAssetUrl,
  resolveCoverAssetUrl,
  revokeTrackUrls,
  saveLyricsFile,
  saveLyricsFileNative,
  savePersistedState,
  scanLyricsFileList,
  scanLyricsFolderNative,
  scanMusicFileList,
  scanMusicFolderNative,
} from './lib/fileAccess';
import {
  buildShuffleQueue,
  cycleRepeatMode,
  groupAlbums,
  groupArtists,
  hexToRgbString,
  LYRICS_FONTS,
  resolveNextOnTrackEnd,
  resolveNextSkip,
  resolvePreviousAction,
  searchLibrary,
} from './lib/libraryUtils';
import {
  findDuplicateStems,
  matchLyricsStrictByStem,
  validateImportedLrc,
} from './lib/lrc';
import {
  detectImageMimeType,
  normalizeAppSettings,
  PERSISTED_STATE_VERSION,
} from './lib/persistenceUtils';
import { Sidebar } from './components/Sidebar';
import { BottomPlayerBar } from './components/BottomPlayerBar';
import { VirtualizedSongList } from './components/VirtualizedSongList';
import {
  AlbumsView,
  ArtistsView,
  HomeView,
  PlaylistsView,
  SearchView,
} from './components/LibraryViews';
import { SettingsView } from './components/SettingsView';
import { NowPlayingScreen } from './components/NowPlayingScreen';
import { SyncedLyricsView } from './components/SyncedLyricsView';
import { LyricsEditorModal } from './components/LyricsEditorModal';
import { LyricsImportModal } from './components/LyricsImportModal';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  nowPlayingStyle: 'classic',
  accentMode: 'custom',
  customAccent: '#ef5a44',
  volume: 0.72,
  muted: false,
  shuffle: false,
  repeat: 'off',
  lastTrackId: null,
  rightLyricsOpen: false,
  dismissedSetupBanner: false,
  lyricsFont: 'default',
  lyricsScale: 1.0,
  themeStyle: 'current',
};

function mergeTrackLyrics(
  tracks: Track[],
  customLyrics: Record<string, string>,
  folderLyrics: Record<string, string>,
  conflictSelections: Record<string, string>,
): Track[] {
  const dupMap = findDuplicateStems(tracks);
  return tracks.map((track) => {
    if (customLyrics[track.id]) {
      return { ...track, rawLrc: customLyrics[track.id] };
    }
    const matched = matchLyricsStrictByStem(track, folderLyrics, dupMap, conflictSelections);
    if (matched && !matched.conflict) {
      return { ...track, rawLrc: matched.content, lrcFileName: `${matched.key}.lrc` };
    }
    if (matched && matched.conflict) {
      return { ...track, rawLrc: undefined, lrcFileName: undefined };
    }
    return track;
  });
}

interface AppProps {
  initialNativeState?: PersistedState | null;
  recoveredNotice?: string | null;
}

export default function App({ initialNativeState = null, recoveredNotice = null }: AppProps) {
  const isTauri = isTauriEnvironment();
  // Hydrate preloaded Tauri state.json (or synchronous localStorage in browser preview)
  const initialPersisted = useMemo(
    () => initialNativeState ?? loadPersistedState(),
    [initialNativeState],
  );

  const [settings, setSettings] = useState<AppSettings>(() =>
    normalizeAppSettings(initialPersisted?.settings, DEFAULT_SETTINGS),
  );

  const [customLyrics, setCustomLyrics] = useState<Record<string, string>>(
    () => (isTauri ? {} : initialPersisted?.customLyrics ?? {}),
  );
  const [lyricsBackups, setLyricsBackups] = useState<
    Record<string, Array<{ timestamp: number; content: string }>>
  >(() => (isTauri ? {} : initialPersisted?.lyricsBackups ?? {}));
  const [folderLyricsMap, setFolderLyricsMap] = useState<Record<string, string>>({});
  const [lyricsConflictSelections, setLyricsConflictSelections] = useState<Record<string, string>>(
    () => initialPersisted?.lyricsConflictSelections ?? {},
  );

  const [hasRealMusicFolder, setHasRealMusicFolder] = useState<boolean>(
    () => initialPersisted?.hasRealMusicFolder ?? false,
  );

  // Hydrate saved user library index when present; otherwise start strictly empty
  const [tracks, setTracks] = useState<Track[]>(() => {
    const saved = initialPersisted?.savedLibraryIndex;
    if (!initialPersisted?.hasRealMusicFolder || !Array.isArray(saved) || saved.length === 0) {
      return [];
    }
    const hydrated: Track[] = saved.map((entry) => {
      if (isTauri) {
        return {
          ...entry,
          audioUrl: resolveAudioAssetUrl(entry.absolutePath),
          coverArt: resolveCoverAssetUrl(entry.thumbArtPath || entry.coverArt) ?? entry.coverArt,
          needsReattach: !entry.absolutePath,
        };
      }
      return {
        ...entry,
        needsReattach: true,
      };
    });
    return mergeTrackLyrics(
      hydrated,
      isTauri ? {} : initialPersisted.customLyrics ?? {},
      {},
      initialPersisted.lyricsConflictSelections ?? {},
    );
  });

  const [playlists, setPlaylists] = useState<Playlist[]>(
    () => initialPersisted?.playlists ?? [],
  );
  const [favouriteIds, setFavouriteIds] = useState<string[]>(
    () => initialPersisted?.favouriteIds ?? [],
  );
  const [recentIds, setRecentIds] = useState<string[]>(
    () => initialPersisted?.recentIds ?? [],
  );

  // Navigation & detail state (always opens on Home)
  const [activeView, setActiveView] = useState<AppView>('home');
  const [isNowPlayingOpen, setIsNowPlayingOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [selectedArtistId, setSelectedArtistId] = useState<string | null>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [isLyricsEditorOpen, setIsLyricsEditorOpen] = useState(false);
  const [importModalState, setImportModalState] = useState<{
    isOpen: boolean;
    sourceFileName: string;
    sourcePath?: string;
    content?: string;
    validationError: string | null;
  }>({
    isOpen: false,
    sourceFileName: '',
    validationError: null,
  });

  // Folder statuses
  const [musicFolder, setMusicFolder] = useState<FolderStatus>({
    name: initialPersisted?.musicFolderName ?? null,
    path: initialPersisted?.musicFolderPath ?? null,
    lastScannedAt: initialPersisted?.musicFolderLastScanned ?? null,
    count: initialPersisted?.hasRealMusicFolder ? (initialPersisted?.savedLibraryIndex?.length ?? 0) : 0,
    isScanning: false,
    scanProgress: null,
    error: null,
    isEmpty: !(initialPersisted?.hasRealMusicFolder && (initialPersisted?.savedLibraryIndex?.length ?? 0) > 0),
    availability: initialPersisted?.hasRealMusicFolder ? 'ready' : 'none',
  });

  const [lyricsFolder, setLyricsFolder] = useState<FolderStatus>({
    name: initialPersisted?.lyricsFolderName ?? null,
    path: initialPersisted?.lyricsFolderPath ?? null,
    lastScannedAt: initialPersisted?.lyricsFolderLastScanned ?? null,
    count: initialPersisted?.lyricsFileCount ?? 0,
    matchedCount: initialPersisted?.lyricsMatchedCount ?? 0,
    isScanning: false,
    scanProgress: null,
    error: null,
    isEmpty: !(initialPersisted?.lyricsFolderPath || initialPersisted?.lyricsFolderName),
    availability:
      initialPersisted?.lyricsFolderPath || initialPersisted?.lyricsFolderName ? 'ready' : 'none',
  });

  // Hidden folder & single-lyrics input refs
  const musicInputRef = useRef<HTMLInputElement>(null);
  const lyricsInputRef = useRef<HTMLInputElement>(null);
  const singleLrcInputRef = useRef<HTMLInputElement>(null);
  const lastMusicFilesRef = useRef<File[] | null>(null);
  const lastLyricsFilesRef = useRef<File[] | null>(null);

  // Playback state
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [externalTrack, setExternalTrack] = useState<Track | null>(null);
  const [queueSourceIds, setQueueSourceIds] = useState<string[]>([]);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [playHistory, setPlayHistory] = useState<string[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2800);
  }, []);

  // Derived data
  const currentTrack = useMemo(
    () => {
      if (externalTrack && currentTrackId === externalTrack.id) return externalTrack;
      return tracks.find((t) => t.id === currentTrackId) ?? tracks[0] ?? null;
    },
    [tracks, currentTrackId, externalTrack],
  );
  const queueTracks = useMemo(
    () =>
      queueIds.length > 0
        ? queueIds
            .map((id) => tracks.find((t) => t.id === id))
            .filter((t): t is Track => Boolean(t))
        : tracks,
    [queueIds, tracks],
  );
  const albums = useMemo(() => groupAlbums(tracks), [tracks]);
  const artists = useMemo(() => groupArtists(tracks), [tracks]);
  const favouriteSet = useMemo(() => new Set(favouriteIds), [favouriteIds]);
  const favouriteTracks = useMemo(
    () => tracks.filter((t) => favouriteSet.has(t.id)),
    [tracks, favouriteSet],
  );
  const recentTracks = useMemo(
    () =>
      recentIds
        .map((id) => tracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t)),
    [recentIds, tracks],
  );
  const searchResults = useMemo(
    () => searchLibrary(searchQuery, tracks, albums, artists, playlists),
    [searchQuery, tracks, albums, artists, playlists],
  );
  const duplicateMap = useMemo(() => findDuplicateStems(tracks), [tracks]);
  const duplicateTracksForCurrent = useMemo(() => {
    if (!currentTrack) return [];
    const ids = duplicateMap.get(currentTrack.stem.trim().toLowerCase()) ?? [];
    return tracks.filter((t) => ids.includes(t.id));
  }, [currentTrack, duplicateMap, tracks]);

  // Approved UI (d): show conflict selector ONLY when 2+ tracks share trimmed base name AND a matching .lrc exists
  const lyricsConflicts = useMemo(() => {
    const lrcKeyByNorm = new Map<string, string>();
    for (const key of Object.keys(folderLyricsMap)) {
      lrcKeyByNorm.set(key.trim().toLowerCase(), key);
    }
    const list: Array<{
      stemKey: string;
      lrcFileName: string;
      tracks: Track[];
      selectedTrackId: string | null;
    }> = [];
    for (const [stemKey, ids] of duplicateMap.entries()) {
      const lrcStem = lrcKeyByNorm.get(stemKey);
      if (!lrcStem || ids.length < 2) continue;
      const conflictingTracks = tracks.filter((t) => ids.includes(t.id));
      if (conflictingTracks.length < 2) continue;
      const selected = lyricsConflictSelections[stemKey] ?? null;
      list.push({
        stemKey,
        lrcFileName: `${lrcStem}.lrc`,
        tracks: conflictingTracks,
        selectedTrackId: selected && ids.includes(selected) ? selected : null,
      });
    }
    return list;
  }, [duplicateMap, folderLyricsMap, tracks, lyricsConflictSelections]);

  // Apply theme & accent CSS variables
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dataset.themeStyle = settings.themeStyle;
    const accentHex =
      settings.accentMode === 'album' && currentTrack?.accentColor
        ? currentTrack.accentColor
        : settings.customAccent;
    root.style.setProperty('--accent', accentHex);
    root.style.setProperty('--accent-rgb', hexToRgbString(accentHex));

    const fontObj = LYRICS_FONTS.find((f) => f.id === settings.lyricsFont) ?? LYRICS_FONTS[0];
    root.style.setProperty('--lyrics-font-family', fontObj.family);
    root.style.setProperty('--lyrics-font-tracking', fontObj.tracking);
    root.style.setProperty('--lyrics-font-weight', String(fontObj.weight));
    const clampedScale = Math.min(1.6, Math.max(0.75, settings.lyricsScale || 1));
    root.style.setProperty('--lyrics-scale', String(clampedScale));
  }, [
    settings.theme,
    settings.themeStyle,
    settings.accentMode,
    settings.customAccent,
    settings.lyricsFont,
    settings.lyricsScale,
    currentTrack?.accentColor,
  ]);

  // Pause infinite CSS animations when window is minimized/hidden (not on mere blur)
  useEffect(() => {
    const syncVisibility = () => {
      document.documentElement.dataset.windowHidden = document.hidden ? 'true' : 'false';
    };
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, []);

  // Lazy-load and configure single shared offline WebGL Liquid Glass renderer
  const glassRendererRef = useRef<typeof import('./lib/liquidGlassRenderer')['liquidGlassRenderer'] | null>(null);
  useEffect(() => {
    const enabled = settings.themeStyle === 'liquid-glass';
    const payload = {
      enabled,
      isPlaying,
      isDark: settings.theme === 'dark',
      imageSrc: currentTrack?.coverArt ?? null,
    };

    if (glassRendererRef.current) {
      glassRendererRef.current.configure(payload);
      return;
    }
    if (!enabled) return;

    let cancelled = false;
    void import('./lib/liquidGlassRenderer').then(({ liquidGlassRenderer }) => {
      glassRendererRef.current = liquidGlassRenderer;
      if (!cancelled) {
        liquidGlassRenderer.configure(payload);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [settings.themeStyle, settings.theme, isPlaying, currentTrack?.coverArt]);

  // Surface backup recovery notice once on startup
  useEffect(() => {
    if (recoveredNotice) {
      showToast(recoveredNotice);
    }
  }, [recoveredNotice, showToast]);

  // Persist state on changes (including folder paths & lyrics conflict selections!)
  useEffect(() => {
    const savedIndex = tracks.map(({ audioUrl: _a, rawLrc: _r, ...rest }) => rest);
    savePersistedState({
      version: PERSISTED_STATE_VERSION,
      settings: {
        ...settings,
        lastTrackId: currentTrackId,
      },
      playlists,
      favouriteIds,
      recentIds,
      musicFolderName: musicFolder.name,
      musicFolderPath: musicFolder.path ?? null,
      musicFolderLastScanned: musicFolder.lastScannedAt,
      lyricsFolderName: lyricsFolder.name,
      lyricsFolderPath: lyricsFolder.path ?? null,
      lyricsFolderLastScanned: lyricsFolder.lastScannedAt,
      lyricsFileCount: lyricsFolder.count,
      lyricsMatchedCount: lyricsFolder.matchedCount ?? 0,
      savedLibraryIndex: savedIndex,
      lyricsConflictSelections,
      customLyrics: isTauri ? {} : customLyrics,
      lyricsBackups: isTauri ? {} : lyricsBackups,
      hasRealMusicFolder,
    });
  }, [
    isTauri,
    settings,
    currentTrackId,
    playlists,
    favouriteIds,
    recentIds,
    musicFolder.name,
    musicFolder.path,
    musicFolder.lastScannedAt,
    lyricsFolder.name,
    lyricsFolder.path,
    lyricsFolder.lastScannedAt,
    lyricsFolder.count,
    lyricsFolder.matchedCount,
    lyricsConflictSelections,
    tracks,
    customLyrics,
    lyricsBackups,
    hasRealMusicFolder,
  ]);

  // Audio Engine setup
  const engineRef = useRef<OfflineAudioEngine | null>(null);
  const handleEndedRef = useRef<() => void>(() => {});

  useEffect(() => {
    const engine = new OfflineAudioEngine({
      onTimeUpdate: (t) => setCurrentTime(t),
      onEnded: () => handleEndedRef.current(),
    });
    engineRef.current = engine;
    engine.setVolume(settings.volume, settings.muted);

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setVolume(settings.volume, settings.muted);
  }, [settings.volume, settings.muted]);

  const tracksRef = useRef<Track[]>(tracks);
  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  const folderLyricsMapRef = useRef<Record<string, string>>(folderLyricsMap);
  useEffect(() => {
    folderLyricsMapRef.current = folderLyricsMap;
  }, [folderLyricsMap]);

  const externalTrackRef = useRef<Track | null>(externalTrack);
  useEffect(() => {
    externalTrackRef.current = externalTrack;
  }, [externalTrack]);

  useEffect(() => {
    return () => {
      revokeTrackUrls(tracksRef.current);
      if (externalTrackRef.current) revokeTrackUrls([externalTrackRef.current]);
    };
  }, []);

  // Tauri startup: verify saved folders without wiping library, restore asset scope, and load flat .lrc files
  const startupCheckedRef = useRef(false);
  useEffect(() => {
    if (!isTauri || startupCheckedRef.current) return;
    startupCheckedRef.current = true;

    const savedMusicPath = initialPersisted?.musicFolderPath ?? null;
    const savedLyricsPath = initialPersisted?.lyricsFolderPath ?? null;

    void (async () => {
      if (savedMusicPath) {
        const musicCheck = await checkFolderAvailabilityNative(savedMusicPath);
        if (musicCheck.availability === 'ready') {
          await allowAssetScopeNative(savedMusicPath);
          setMusicFolder((prev) => ({ ...prev, availability: 'ready', error: null }));
        } else {
          setMusicFolder((prev) => ({
            ...prev,
            availability: musicCheck.availability,
            error: musicCheck.warning,
          }));
        }
      }

      if (savedLyricsPath) {
        const lyricsCheck = await checkFolderAvailabilityNative(savedLyricsPath);
        if (lyricsCheck.availability !== 'ready') {
          setLyricsFolder((prev) => ({
            ...prev,
            availability: lyricsCheck.availability,
            error: lyricsCheck.warning,
          }));
          return;
        }
        const scan = await scanLyricsFolderNative(savedLyricsPath, tracksRef.current);
        if (scan.error) {
          setLyricsFolder((prev) => ({
            ...prev,
            availability: 'empty',
            error: scan.error,
            count: 0,
            matchedCount: 0,
            isEmpty: true,
          }));
          return;
        }
        setFolderLyricsMap(scan.lrcFiles);
        setTracks((prev) => {
          const merged = mergeTrackLyrics(
            prev,
            {},
            scan.lrcFiles,
            initialPersisted?.lyricsConflictSelections ?? {},
          );
          const matchedCount = merged.filter((t) => Boolean(t.rawLrc)).length;
          setLyricsFolder((lp) => ({
            ...lp,
            name: scan.folderName,
            path: scan.folderPath ?? savedLyricsPath,
            count: scan.totalLyricsFiles,
            matchedCount,
            error: null,
            isEmpty: false,
            availability: 'ready',
          }));
          return merged;
        });
      }
    })();
  }, [isTauri, initialPersisted]);

  const recordRecent = useCallback((trackId: string) => {
    setRecentIds((prev) => [trackId, ...prev.filter((id) => id !== trackId)].slice(0, 40));
  }, []);

  const playTrack = useCallback(
    (track: Track, newQueue?: Track[]) => {
      if (track.id === currentTrackId && isPlaying) {
        engineRef.current?.pause();
        setIsPlaying(false);
        return;
      }

      if (currentTrackId && currentTrackId !== track.id) {
        setPlayHistory((prev) => [...prev.slice(-49), currentTrackId]);
      }

      if (!track.isExternal && externalTrackRef.current) {
        revokeTrackUrls([externalTrackRef.current]);
        setExternalTrack(null);
      }

      if (newQueue && newQueue.length > 0) {
        const sourceIds = newQueue.map((t) => t.id);
        setQueueSourceIds(sourceIds);
        setQueueIds(
          settings.shuffle
            ? buildShuffleQueue(newQueue, track.id)
            : sourceIds,
        );
      } else if (queueSourceIds.length === 0 && tracks.length > 0) {
        const sourceIds = tracks.map((t) => t.id);
        setQueueSourceIds(sourceIds);
        setQueueIds(
          settings.shuffle
            ? buildShuffleQueue(tracks, track.id)
            : sourceIds,
        );
      }

      setCurrentTrackId(track.id);
      setCurrentTime(0);
      setIsPlaying(true);
      if (!track.isExternal) {
        recordRecent(track.id);
      }
      engineRef.current?.load(track, true);
    },
    [currentTrackId, isPlaying, settings.shuffle, queueSourceIds.length, tracks, recordRecent],
  );

  // Bug 4: Handle files double-clicked in Windows Explorer (cold start & single-instance)
  const handleOpenExternalAudioFile = useCallback(
    async (filePath: string) => {
      const normalized = filePath.replace(/\\/g, '/').toLowerCase();
      const existing = tracksRef.current.find(
        (t) => t.absolutePath && t.absolutePath.replace(/\\/g, '/').toLowerCase() === normalized,
      );
      if (existing) {
        setExternalTrack(null);
        setCurrentTrackId(existing.id);
        setCurrentTime(0);
        setIsPlaying(true);
        recordRecent(existing.id);
        engineRef.current?.load(existing, true);
        return;
      }

      try {
        const extTrack = await buildExternalTrack(filePath);
        const lrcMatch = matchLyricsStrictByStem(
          extTrack,
          folderLyricsMapRef.current,
        );
        const playable: Track =
          lrcMatch && !lrcMatch.conflict
            ? { ...extTrack, rawLrc: lrcMatch.content, lrcFileName: `${lrcMatch.key}.lrc` }
            : extTrack;

        if (externalTrackRef.current) {
          revokeTrackUrls([externalTrackRef.current]);
        }
        setExternalTrack(playable);
        setCurrentTrackId(playable.id);
        setCurrentTime(0);
        setIsPlaying(true);
        engineRef.current?.load(playable, true);
        showToast('Playing file outside your library — not added');
      } catch {
        showToast('Could not open the selected audio file.');
      }
    },
    [recordRecent, showToast],
  );

  useEffect(() => {
    if (!isTauri) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    void (async () => {
      try {
        const startupFile = await invoke<string | null>('get_startup_audio_file');
        if (active && startupFile) {
          await handleOpenExternalAudioFile(startupFile);
        }
      } catch {
        // ignore if not passed
      }

      try {
        const stop = await listen<string>('open-audio-file', (event) => {
          if (typeof event.payload === 'string' && event.payload.trim().length > 0) {
            void handleOpenExternalAudioFile(event.payload);
          }
        });
        if (active) {
          unlisten = stop;
        } else {
          stop();
        }
      } catch {
        // ignore outside Tauri
      }
    })();

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, [isTauri, handleOpenExternalAudioFile]);

  const handleOpenDefaultApps = useCallback(() => {
    if (!isTauri) {
      showToast('Available in the Windows desktop app (Settings → Apps → Default apps).');
      return;
    }
    void invoke('open_default_apps_settings').catch((err) => {
      showToast(`Could not open Default Apps: ${String(err)}`);
    });
  }, [isTauri, showToast]);

  const togglePlay = useCallback(() => {
    if (!currentTrack) return;
    if (isPlaying) {
      engineRef.current?.pause();
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      recordRecent(currentTrack.id);
      engineRef.current?.play();
    }
  }, [currentTrack, isPlaying, recordRecent]);

  const seekTo = useCallback((time: number) => {
    setCurrentTime(time);
    engineRef.current?.seek(time);
  }, []);

  const handleNext = useCallback(() => {
    if (tracks.length === 0) return;
    const activeQueue = queueIds.length > 0 ? queueIds : tracks.map((t) => t.id);
    const resolution = resolveNextSkip({
      queueIds: activeQueue,
      currentTrackId,
      repeat: settings.repeat,
      shuffle: settings.shuffle,
    });
    if (resolution.nextQueueIds !== queueIds) {
      setQueueIds(resolution.nextQueueIds);
    }
    const nextTrack = tracks.find((t) => t.id === resolution.trackId) ?? tracks[0];
    if (nextTrack) {
      if (currentTrackId && currentTrackId !== nextTrack.id) {
        setPlayHistory((prev) => [...prev.slice(-49), currentTrackId]);
      }
      setCurrentTrackId(nextTrack.id);
      setCurrentTime(0);
      setIsPlaying(true);
      recordRecent(nextTrack.id);
      engineRef.current?.load(nextTrack, true);
    }
  }, [tracks, queueIds, currentTrackId, settings.repeat, settings.shuffle, recordRecent]);

  const handlePrevious = useCallback(() => {
    if (tracks.length === 0) return;
    const activeQueue = queueIds.length > 0 ? queueIds : tracks.map((t) => t.id);
    const validIds = new Set(tracks.map((t) => t.id));
    const res = resolvePreviousAction({
      currentTime,
      currentTrackId,
      playHistory,
      queueIds: activeQueue,
      validTrackIds: validIds,
    });
    if (res.action === 'restart') {
      seekTo(0);
      return;
    }
    setPlayHistory(res.nextHistory);
    const prevTrack = tracks.find((t) => t.id === res.trackId) ?? tracks[0];
    if (prevTrack) {
      setCurrentTrackId(prevTrack.id);
      setCurrentTime(0);
      setIsPlaying(true);
      recordRecent(prevTrack.id);
      engineRef.current?.load(prevTrack, true);
    }
  }, [tracks, queueIds, currentTrackId, currentTime, playHistory, seekTo, recordRecent]);

  useEffect(() => {
    handleEndedRef.current = () => {
      const activeQueue = queueIds.length > 0 ? queueIds : tracks.map((t) => t.id);
      const res = resolveNextOnTrackEnd({
        queueIds: activeQueue,
        currentTrackId,
        repeat: settings.repeat,
        shuffle: settings.shuffle,
      });
      if (res.action === 'repeat-one') {
        seekTo(0);
        engineRef.current?.play();
        return;
      }
      if (res.action === 'stop') {
        setIsPlaying(false);
        return;
      }
      if (res.nextQueueIds !== queueIds) {
        setQueueIds(res.nextQueueIds);
      }
      const nextTrack = tracks.find((t) => t.id === res.trackId);
      if (nextTrack) {
        if (currentTrackId && currentTrackId !== nextTrack.id) {
          setPlayHistory((prev) => [...prev.slice(-49), currentTrackId]);
        }
        setCurrentTrackId(nextTrack.id);
        setCurrentTime(0);
        setIsPlaying(true);
        recordRecent(nextTrack.id);
        engineRef.current?.load(nextTrack, true);
      } else {
        setIsPlaying(false);
      }
    };
  }, [settings.repeat, settings.shuffle, queueIds, tracks, currentTrackId, seekTo, recordRecent]);

  const toggleShuffle = useCallback(() => {
    setSettings((prev) => {
      const nextShuffle = !prev.shuffle;
      const sourceIds =
        queueSourceIds.length > 0
          ? queueSourceIds.filter((id) => tracks.some((t) => t.id === id))
          : tracks.map((t) => t.id);
      if (nextShuffle) {
        const sourceTracks = sourceIds
          .map((id) => tracks.find((t) => t.id === id))
          .filter((t): t is Track => Boolean(t));
        setQueueIds(buildShuffleQueue(sourceTracks, currentTrackId));
      } else {
        // Restore normal order from the current song without restarting playback
        setQueueIds(sourceIds);
      }
      return { ...prev, shuffle: nextShuffle };
    });
  }, [tracks, queueSourceIds, currentTrackId]);

  const cycleRepeat = useCallback(() => {
    setSettings((prev) => ({ ...prev, repeat: cycleRepeatMode(prev.repeat) }));
  }, []);

  const toggleFavourite = useCallback((trackId: string) => {
    setFavouriteIds((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [trackId, ...prev],
    );
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Playlist CRUD
  const createPlaylist = useCallback(
    (name: string, description?: string) => {
      const id = `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const now = Date.now();
      setPlaylists((prev) => [{ id, name, description, trackIds: [], createdAt: now, updatedAt: now }, ...prev]);
      showToast(`Created playlist "${name}"`);
    },
    [showToast],
  );

  const renamePlaylist = useCallback((id: string, name: string) => {
    setPlaylists((prev) =>
      prev.map((p) => (p.id === id ? { ...p, name, updatedAt: Date.now() } : p)),
    );
  }, []);

  const deletePlaylist = useCallback(
    (id: string) => {
      setPlaylists((prev) => prev.filter((p) => p.id !== id));
      showToast('Playlist deleted');
    },
    [showToast],
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setPlaylists((prev) =>
        prev.map((p) => {
          if (p.id !== playlistId) return p;
          if (p.trackIds.includes(trackId)) return p;
          return { ...p, trackIds: [...p.trackIds, trackId], updatedAt: Date.now() };
        }),
      );
      const pl = playlists.find((p) => p.id === playlistId);
      if (pl) showToast(`Added to "${pl.name}"`);
    },
    [playlists, showToast],
  );

  const removeTrackFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId
          ? { ...p, trackIds: p.trackIds.filter((id) => id !== trackId), updatedAt: Date.now() }
          : p,
      ),
    );
  }, []);

  // Folder scanning handlers (isolated through fileAccess module)
  const applyMusicScanSuccess = useCallback(
    (result: { folderName: string; folderPath?: string; tracks: Track[] }) => {
      revokeTrackUrls(tracks);
      const merged = mergeTrackLyrics(
        result.tracks,
        isTauri ? {} : customLyrics,
        folderLyricsMap,
        lyricsConflictSelections,
      );
      setTracks(merged);
      setHasRealMusicFolder(true);
      const mergedIds = merged.map((t) => t.id);
      setQueueSourceIds(mergedIds);
      setQueueIds(settings.shuffle && merged[0] ? buildShuffleQueue(merged, merged[0].id) : mergedIds);
      setPlayHistory([]);
      setCurrentTrackId(merged[0]?.id ?? null);
      setCurrentTime(0);
      setIsPlaying(false);
      if (merged[0]) engineRef.current?.load(merged[0], false);

      const matched = merged.filter((t) => Boolean(t.rawLrc)).length;
      setMusicFolder({
        name: result.folderName,
        path: result.folderPath ?? null,
        lastScannedAt: Date.now(),
        count: merged.length,
        isScanning: false,
        scanProgress: null,
        error: null,
        isEmpty: false,
        availability: 'ready',
      });
      setLyricsFolder((prev) => ({ ...prev, matchedCount: matched }));
      showToast(`Loaded ${merged.length} songs from "${result.folderName}"`);
    },
    [tracks, isTauri, customLyrics, folderLyricsMap, lyricsConflictSelections, settings.shuffle, showToast],
  );

  const runMusicScan = useCallback(
    async (files: FileList | File[]) => {
      setMusicFolder((prev) => ({
        ...prev,
        isScanning: true,
        scanProgress: 'Reading folder contents...',
        error: null,
      }));

      const result = await scanMusicFileList(
        files,
        { ...folderLyricsMap, ...customLyrics },
        (found, total) => {
          setMusicFolder((prev) => ({
            ...prev,
            scanProgress: `Scanning ${found} / ${total} files...`,
          }));
        },
      );

      if (result.error) {
        setMusicFolder((prev) => ({
          ...prev,
          name: result.folderName,
          isScanning: false,
          scanProgress: null,
          error: result.error,
          isEmpty: result.tracks.length === 0,
        }));
        return;
      }

      applyMusicScanSuccess(result);
    },
    [folderLyricsMap, customLyrics, applyMusicScanSuccess],
  );

  const runMusicScanNative = useCallback(
    async (folderPath: string) => {
      setMusicFolder((prev) => ({
        ...prev,
        isScanning: true,
        scanProgress: 'Reading folder contents...',
        error: null,
      }));
      await allowAssetScopeNative(folderPath);
      const result = await scanMusicFolderNative(
        folderPath,
        folderLyricsMap,
        (found, total) => {
          setMusicFolder((prev) => ({
            ...prev,
            scanProgress: `Scanning ${found} / ${total} files...`,
          }));
        },
      );

      if (result.error) {
        setMusicFolder((prev) => ({
          ...prev,
          name: result.folderName,
          path: result.folderPath ?? folderPath,
          isScanning: false,
          scanProgress: null,
          error: result.error,
          isEmpty: result.tracks.length === 0,
          availability: result.tracks.length === 0 ? 'empty' : 'error',
        }));
        return;
      }

      applyMusicScanSuccess(result);
    },
    [folderLyricsMap, applyMusicScanSuccess],
  );

  const runLyricsScan = useCallback(
    async (files: FileList | File[]) => {
      setLyricsFolder((prev) => ({
        ...prev,
        isScanning: true,
        error: null,
      }));

      const result = await scanLyricsFileList(files, tracks);
      if (result.error) {
        setLyricsFolder((prev) => ({
          ...prev,
          name: result.folderName,
          isScanning: false,
          error: result.error,
          isEmpty: true,
        }));
        return;
      }

      setFolderLyricsMap(result.lrcFiles);
      const merged = mergeTrackLyrics(tracks, customLyrics, result.lrcFiles, lyricsConflictSelections);
      setTracks(merged);
      const matchedCount = merged.filter((t) => Boolean(t.rawLrc)).length;

      setLyricsFolder({
        name: result.folderName,
        path: null,
        lastScannedAt: Date.now(),
        count: result.totalLyricsFiles,
        matchedCount,
        isScanning: false,
        scanProgress: null,
        error: null,
        isEmpty: false,
        availability: 'ready',
      });
      showToast(`${result.totalLyricsFiles} lyrics files found, ${matchedCount} songs matched`);
    },
    [tracks, customLyrics, lyricsConflictSelections, showToast],
  );

  const runLyricsScanNative = useCallback(
    async (folderPath: string) => {
      setLyricsFolder((prev) => ({
        ...prev,
        isScanning: true,
        error: null,
      }));

      const result = await scanLyricsFolderNative(folderPath, tracks);
      if (result.error) {
        setLyricsFolder((prev) => ({
          ...prev,
          name: result.folderName,
          path: result.folderPath ?? folderPath,
          isScanning: false,
          error: result.error,
          isEmpty: true,
          availability: 'empty',
        }));
        return;
      }

      setFolderLyricsMap(result.lrcFiles);
      const merged = mergeTrackLyrics(tracks, {}, result.lrcFiles, lyricsConflictSelections);
      setTracks(merged);
      const matchedCount = merged.filter((t) => Boolean(t.rawLrc)).length;

      setLyricsFolder({
        name: result.folderName,
        path: result.folderPath ?? folderPath,
        lastScannedAt: Date.now(),
        count: result.totalLyricsFiles,
        matchedCount,
        isScanning: false,
        scanProgress: null,
        error: null,
        isEmpty: false,
        availability: 'ready',
      });
      showToast(`${result.totalLyricsFiles} lyrics files found, ${matchedCount} songs matched`);
    },
    [tracks, lyricsConflictSelections, showToast],
  );

  const handlePickMusicFolder = useCallback(() => {
    if (!isTauri) {
      musicInputRef.current?.click();
      return;
    }
    void (async () => {
      const selected = await pickFolderNative('Choose Music Folder');
      if (selected) {
        await runMusicScanNative(selected);
      }
    })();
  }, [isTauri, runMusicScanNative]);

  const handleRescanMusicFolder = useCallback(() => {
    if (isTauri) {
      if (musicFolder.path) {
        void runMusicScanNative(musicFolder.path);
      } else {
        handlePickMusicFolder();
      }
      return;
    }
    if (lastMusicFilesRef.current) {
      void runMusicScan(lastMusicFilesRef.current);
    } else {
      musicInputRef.current?.click();
    }
  }, [isTauri, musicFolder.path, runMusicScanNative, handlePickMusicFolder, runMusicScan]);

  const handlePickLyricsFolder = useCallback(() => {
    if (!isTauri) {
      lyricsInputRef.current?.click();
      return;
    }
    void (async () => {
      const selected = await pickFolderNative('Choose Lyrics Folder (.lrc)');
      if (selected) {
        await runLyricsScanNative(selected);
      }
    })();
  }, [isTauri, runLyricsScanNative]);

  const handleRescanLyricsFolder = useCallback(() => {
    if (isTauri) {
      if (lyricsFolder.path) {
        void runLyricsScanNative(lyricsFolder.path);
      } else {
        handlePickLyricsFolder();
      }
      return;
    }
    if (lastLyricsFilesRef.current) {
      void runLyricsScan(lastLyricsFilesRef.current);
    } else {
      lyricsInputRef.current?.click();
    }
  }, [isTauri, lyricsFolder.path, runLyricsScanNative, handlePickLyricsFolder, runLyricsScan]);

  const handleSelectLyricsConflict = useCallback(
    (stemKey: string, trackId: string) => {
      setLyricsConflictSelections((prev) => {
        const next = { ...prev, [stemKey]: trackId };
        setTracks((curTracks) => {
          const merged = mergeTrackLyrics(
            curTracks,
            isTauri ? {} : customLyrics,
            folderLyricsMap,
            next,
          );
          const matchedCount = merged.filter((t) => Boolean(t.rawLrc)).length;
          setLyricsFolder((lp) => ({ ...lp, matchedCount }));
          return merged;
        });
        return next;
      });
      showToast('Updated lyrics assignment');
    },
    [isTauri, customLyrics, folderLyricsMap, showToast],
  );

  const handleSaveLyrics = useCallback(
    (params: {
      track: Track;
      content: string;
      targetKey: string;
      fileStem: string;
      triggerDownload: boolean;
    }) => {
      const { track, content, targetKey, fileStem, triggerDownload } = params;

      if (isTauri) {
        if (!lyricsFolder.path) {
          showToast('Choose a Lyrics folder in Settings first to save .lrc files to disk.');
          return;
        }
        void (async () => {
          try {
            const result = await saveLyricsFileNative({
              lyricsFolderPath: lyricsFolder.path!,
              fileStem,
              content,
            });
            setFolderLyricsMap((prev) => ({ ...prev, [fileStem]: content }));
            setTracks((prev) =>
              prev.map((t) => {
                if (targetKey === track.id) {
                  return t.id === track.id ? { ...t, rawLrc: content, lrcFileName: result.fileName } : t;
                }
                if (t.stem.trim().toLowerCase() === track.stem.trim().toLowerCase()) {
                  return { ...t, rawLrc: content, lrcFileName: result.fileName };
                }
                return t;
              }),
            );
            showToast(
              result.backupCreated
                ? `Saved ${result.fileName} (.bak backup created)`
                : `Saved ${result.fileName}`,
            );
          } catch (err) {
            showToast(`Could not save lyrics: ${String(err)}`);
          }
        })();
        return;
      }

      const { result, nextBackups } = saveLyricsFile({
        key: targetKey,
        fileStem,
        content,
        previousContent: track.rawLrc,
        existingBackups: lyricsBackups,
        triggerDownload,
      });

      setLyricsBackups(nextBackups);
      setCustomLyrics((prev) => ({ ...prev, [targetKey]: content }));

      setTracks((prev) =>
        prev.map((t) => {
          if (targetKey === track.id) {
            return t.id === track.id ? { ...t, rawLrc: content, lrcFileName: result.fileName } : t;
          }
          if (t.stem.trim().toLowerCase() === track.stem.trim().toLowerCase()) {
            return { ...t, rawLrc: content, lrcFileName: result.fileName };
          }
          return t;
        }),
      );

      showToast(
        result.backupCreated
          ? `Saved ${result.fileName} (.bak backup created)`
          : `Saved ${result.fileName}`,
      );
    },
    [isTauri, lyricsFolder.path, lyricsBackups, showToast],
  );

  const handleOpenImportLyrics = useCallback(() => {
    if (!isTauri) {
      singleLrcInputRef.current?.click();
      return;
    }
    void (async () => {
      try {
        const sourcePath = await pickLyricsFileNative();
        if (!sourcePath) return;
        const sourceFileName = sourcePath.split(/[\\/]/).pop() ?? sourcePath;
        let text = '';
        try {
          text = await readLyricsFileTextNative(sourcePath);
        } catch {
          setImportModalState({
            isOpen: true,
            sourceFileName,
            validationError: 'Could not read the selected file as UTF-8 text. Nothing was changed.',
          });
          return;
        }
        const validation = validateImportedLrc(text);
        setImportModalState({
          isOpen: true,
          sourceFileName,
          sourcePath,
          content: text,
          validationError: validation.valid ? null : validation.error,
        });
      } catch (err) {
        showToast(`Could not open lyrics picker: ${String(err)}`);
      }
    })();
  }, [isTauri, showToast]);

  const handleImportSingleLyricsFile = useCallback(async (file: File) => {
    try {
      const imported = await importSingleLyricsFile(file);
      setImportModalState({
        isOpen: true,
        sourceFileName: imported.fileName,
        content: imported.content,
        validationError: imported.error,
      });
    } catch {
      setImportModalState({
        isOpen: true,
        sourceFileName: file.name,
        validationError: 'Could not read the selected lyrics file. Nothing was changed.',
      });
    }
  }, []);

  const handleConfirmImportLyrics = useCallback(
    (targetTrack: Track) => {
      const { sourcePath, content, sourceFileName } = importModalState;
      const normStem = targetTrack.stem.trim().toLowerCase();
      const dupIds = duplicateMap.get(normStem) ?? [];

      if (isTauri && sourcePath) {
        if (!lyricsFolder.path) {
          setImportModalState((s) => ({ ...s, isOpen: false }));
          showToast('Choose a Lyrics folder in Settings first before importing .lrc files.');
          return;
        }
        void (async () => {
          try {
            const res = await importLyricsFileNative({
              sourcePath,
              lyricsFolderPath: lyricsFolder.path!,
              targetStem: targetTrack.stem,
            });
            const nextSelections =
              dupIds.length > 1
                ? { ...lyricsConflictSelections, [normStem]: targetTrack.id }
                : lyricsConflictSelections;
            if (dupIds.length > 1) {
              setLyricsConflictSelections(nextSelections);
            }
            const nextMap = { ...folderLyricsMap, [targetTrack.stem]: res.content };
            setFolderLyricsMap(nextMap);
            setTracks((prev) => {
              const merged = mergeTrackLyrics(prev, {}, nextMap, nextSelections);
              const matchedCount = merged.filter((t) => Boolean(t.rawLrc)).length;
              setLyricsFolder((lp) => ({
                ...lp,
                count: Object.keys(nextMap).length,
                matchedCount,
              }));
              return merged;
            });
            setImportModalState((s) => ({ ...s, isOpen: false }));
            setIsLyricsEditorOpen(false);
            showToast(
              res.backupCreated
                ? `Imported "${sourceFileName}" as ${res.fileName} (.bak backup created)`
                : `Imported "${sourceFileName}" as ${res.fileName}`,
            );
          } catch (err) {
            setImportModalState((s) => ({
              ...s,
              validationError: String(err),
            }));
          }
        })();
        return;
      }

      if (content) {
        const hasCollision = dupIds.length > 1;
        const targetKey = hasCollision ? targetTrack.id : targetTrack.stem;
        const fileStem = hasCollision ? `${targetTrack.stem} (${targetTrack.artist})` : targetTrack.stem;
        handleSaveLyrics({
          track: targetTrack,
          content,
          targetKey,
          fileStem,
          triggerDownload: false,
        });
        setImportModalState((s) => ({ ...s, isOpen: false }));
        setIsLyricsEditorOpen(false);
        showToast(`Imported "${sourceFileName}" for ${targetTrack.title}`);
      }
    },
    [
      importModalState,
      duplicateMap,
      isTauri,
      lyricsFolder.path,
      lyricsConflictSelections,
      folderLyricsMap,
      handleSaveLyrics,
      showToast,
    ],
  );

  const handleClearLibrary = useCallback(() => {
    revokeTrackUrls(tracks);
    clearPersistedState();
    setCustomLyrics({});
    setLyricsBackups({});
    setFolderLyricsMap({});
    setLyricsConflictSelections({});
    setHasRealMusicFolder(false);
    setTracks([]);
    setPlaylists([]);
    setFavouriteIds([]);
    setRecentIds([]);
    setSettings((prev) => ({
      ...DEFAULT_SETTINGS,
      theme: prev.theme,
      themeStyle: prev.themeStyle,
      nowPlayingStyle: prev.nowPlayingStyle,
      lyricsFont: prev.lyricsFont,
      lyricsScale: prev.lyricsScale,
    }));
    setCurrentTrackId(null);
    setQueueSourceIds([]);
    setQueueIds([]);
    setPlayHistory([]);
    setCurrentTime(0);
    setIsPlaying(false);
    setIsNowPlayingOpen(false);
    engineRef.current?.pause();
    setMusicFolder({
      name: null,
      path: null,
      lastScannedAt: null,
      count: 0,
      isScanning: false,
      scanProgress: null,
      error: null,
      isEmpty: true,
      availability: 'none',
    });
    setLyricsFolder({
      name: null,
      path: null,
      lastScannedAt: null,
      count: 0,
      matchedCount: 0,
      isScanning: false,
      scanProgress: null,
      error: null,
      isEmpty: true,
      availability: 'none',
    });
    showToast('Cleared saved library');
  }, [tracks, showToast]);

  const handleRemoveDuplicateTracks = useCallback(
    (removeIds: string[], fallbackKeepId?: string) => {
      if (removeIds.length === 0) return;
      const removeSet = new Set(removeIds);
      const removedTracks = tracks.filter((t) => removeSet.has(t.id));
      revokeTrackUrls(removedTracks);

      const remaining = tracks.filter((t) => !removeSet.has(t.id));
      setTracks(remaining);
      setPlaylists((prev) =>
        prev.map((p) => ({
          ...p,
          trackIds: p.trackIds.filter((id) => !removeSet.has(id)),
        })),
      );
      setFavouriteIds((prev) => prev.filter((id) => !removeSet.has(id)));
      setRecentIds((prev) => prev.filter((id) => !removeSet.has(id)));
      setQueueSourceIds((prev) => prev.filter((id) => !removeSet.has(id)));
      setQueueIds((prev) => prev.filter((id) => !removeSet.has(id)));
      setPlayHistory((prev) => prev.filter((id) => !removeSet.has(id)));
      setMusicFolder((prev) => ({ ...prev, count: remaining.length }));

      if (currentTrackId && removeSet.has(currentTrackId)) {
        const nextTrack =
          (fallbackKeepId && remaining.find((t) => t.id === fallbackKeepId)) ||
          remaining[0] ||
          null;
        setCurrentTrackId(nextTrack?.id ?? null);
        setCurrentTime(0);
        setIsPlaying(false);
        if (nextTrack) {
          engineRef.current?.load(nextTrack, false);
        } else {
          engineRef.current?.pause();
        }
      }

      showToast(
        `Removed ${removedTracks.length} duplicate ${removedTracks.length === 1 ? 'song' : 'songs'} and kept the largest copy`,
      );
    },
    [tracks, currentTrackId, showToast],
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seekTo(currentTime + 5);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seekTo(Math.max(0, currentTime - 5));
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        updateSettings({ volume: Math.min(1, settings.volume + 0.05), muted: false });
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        updateSettings({ volume: Math.max(0, settings.volume - 0.05) });
      } else if (e.key === 'm' || e.key === 'M') {
        updateSettings({ muted: !settings.muted });
      } else if (e.key === 'n' || e.key === 'N') {
        handleNext();
      } else if (e.key === 'p' || e.key === 'P') {
        handlePrevious();
      } else if (e.key === 's' || e.key === 'S') {
        toggleShuffle();
      } else if (e.key === 'r' || e.key === 'R') {
        cycleRepeat();
      } else if ((e.key === 'l' || e.key === 'L') && currentTrack) {
        setIsNowPlayingOpen((v) => !v);
      } else if (e.key === 'Escape' && isNowPlayingOpen && !isLyricsEditorOpen) {
        setIsNowPlayingOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    togglePlay,
    seekTo,
    currentTime,
    settings.volume,
    settings.muted,
    updateSettings,
    handleNext,
    handlePrevious,
    toggleShuffle,
    cycleRepeat,
    currentTrack,
    isNowPlayingOpen,
    isLyricsEditorOpen,
  ]);

  // OS Media Keys (`navigator.mediaSession`)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artwork: currentTrack.coverArt
          ? [{ src: currentTrack.coverArt, sizes: '512x512', type: detectImageMimeType(currentTrack.coverArt) }]
          : [],
      });
      navigator.mediaSession.setActionHandler('play', () => togglePlay());
      navigator.mediaSession.setActionHandler('pause', () => togglePlay());
      navigator.mediaSession.setActionHandler('previoustrack', () => handlePrevious());
      navigator.mediaSession.setActionHandler('nexttrack', () => handleNext());
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') seekTo(details.seekTime);
      });
    } catch {
      // ignore unsupported shapes
    }
  }, [currentTrack, togglePlay, handlePrevious, handleNext, seekTo]);

  const handleSelectView = (view: AppView) => {
    setActiveView(view);
    setIsNowPlayingOpen(false);
    if (view !== 'albums') setSelectedAlbumId(null);
    if (view !== 'artists') setSelectedArtistId(null);
    if (view !== 'playlists') setSelectedPlaylistId(null);
  };

  const hideBottomBar = isNowPlayingOpen && settings.nowPlayingStyle === 'wavy-card';
  const isLiquidGlass = settings.themeStyle === 'liquid-glass';

  return (
    <MotionConfig reducedMotion="user">
    <div
      className="grid h-screen w-screen overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]"
      style={{ gridTemplateRows: hideBottomBar ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) auto' }}
    >
      {/* Hidden webkitdirectory folder inputs + single .lrc importer */}
      <input
        ref={musicInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        aria-hidden="true"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            lastMusicFilesRef.current = Array.from(e.target.files);
            void runMusicScan(e.target.files);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={lyricsInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        aria-hidden="true"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            lastLyricsFilesRef.current = Array.from(e.target.files);
            void runLyricsScan(e.target.files);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={singleLrcInputRef}
        type="file"
        accept=".lrc,.txt"
        className="hidden"
        aria-hidden="true"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportSingleLyricsFile(f);
          e.target.value = '';
        }}
      />

      {/* Row 1: Now Playing OR Library Shell */}
      <div className="relative min-h-0 min-w-0 overflow-hidden">
        {isNowPlayingOpen && currentTrack ? (
          <NowPlayingScreen
            track={currentTrack}
            queueTracks={queueTracks}
            currentTime={currentTime}
            isPlaying={isPlaying}
            shuffle={settings.shuffle}
            repeat={settings.repeat}
            isFavourite={favouriteSet.has(currentTrack.id)}
            theme={settings.theme}
            liquidGlass={isLiquidGlass}
            styleMode={settings.nowPlayingStyle}
            onChangeStyle={(nextStyle) => updateSettings({ nowPlayingStyle: nextStyle })}
            onBack={() => setIsNowPlayingOpen(false)}
            onSeek={seekTo}
            onTogglePlay={togglePlay}
            onPrevious={handlePrevious}
            onNext={handleNext}
            onToggleShuffle={toggleShuffle}
            onCycleRepeat={cycleRepeat}
            onToggleFavourite={() => toggleFavourite(currentTrack.id)}
            onOpenEditor={() => setIsLyricsEditorOpen(true)}
            onImportLyrics={handleOpenImportLyrics}
            onSelectTrack={(t) => playTrack(t, queueTracks)}
            onToggleTheme={() =>
              updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
            }
          />
        ) : (
          <div className="flex h-full min-h-0 w-full overflow-hidden">
            <Sidebar
              activeView={activeView}
              searchQuery={searchQuery}
              theme={settings.theme}
              liquidGlass={isLiquidGlass}
              onSelectView={handleSelectView}
              onSearchChange={setSearchQuery}
              onToggleTheme={() =>
                updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
              }
              totalSongs={tracks.length}
            />

            {/* Main content area */}
            <main className="beats-scroll flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto px-6 py-6 lg:px-8">
              {activeView === 'home' && (
                <HomeView
                  theme={settings.theme}
                  recentTracks={recentTracks}
                  favouriteTracks={favouriteTracks}
                  playlists={playlists}
                  albums={albums}
                  artists={artists}
                  allTracks={tracks}
                  showSetupBanner={!hasRealMusicFolder && !settings.dismissedSetupBanner}
                  onDismissSetupBanner={() => updateSettings({ dismissedSetupBanner: true })}
                  onPickMusicFolder={handlePickMusicFolder}
                  onPickLyricsFolder={handlePickLyricsFolder}
                  onPlayTrack={playTrack}
                  onOpenAlbum={(id) => {
                    setSelectedAlbumId(id);
                    setActiveView('albums');
                  }}
                  onOpenArtist={(id) => {
                    setSelectedArtistId(id);
                    setActiveView('artists');
                  }}
                  onOpenPlaylist={(id) => {
                    setSelectedPlaylistId(id);
                    setActiveView('playlists');
                  }}
                  onNavigateView={(v) => handleSelectView(v)}
                />
              )}

              {activeView === 'songs' && (
                <div className="animate-view-enter flex h-full min-h-0 flex-col gap-5">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h1 className="text-[clamp(1.65rem,2.6vw,2.15rem)] font-bold tracking-[-0.03em]">
                        Songs
                      </h1>
                      <p className="mt-1 text-sm text-[var(--text-muted)] tabular-nums">
                        {tracks.length} offline {tracks.length === 1 ? 'track' : 'tracks'}
                      </p>
                    </div>

                    {tracks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => playTrack(tracks[0], tracks)}
                        className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        Play All
                      </button>
                    )}
                  </div>

                  <div className="min-h-0 flex-1">
                    <VirtualizedSongList
                      tracks={tracks}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      favouriteIds={favouriteSet}
                      playlists={playlists}
                      onPlayTrack={playTrack}
                      onToggleFavourite={toggleFavourite}
                      onAddToPlaylist={addTrackToPlaylist}
                      emptyTitle="No songs added yet"
                      emptySubtitle="Choose a music folder to scan mp3, flac, m4a, wav, ogg, and opus files."
                      emptyAction={
                        <button
                          type="button"
                          onClick={handlePickMusicFolder}
                          className="rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
                        >
                          Choose Music Folder
                        </button>
                      }
                    />
                  </div>
                </div>
              )}

              {activeView === 'albums' && (
                <AlbumsView
                  albums={albums}
                  selectedAlbumId={selectedAlbumId}
                  currentTrackId={currentTrackId}
                  isPlaying={isPlaying}
                  favouriteIds={favouriteSet}
                  playlists={playlists}
                  onSelectAlbum={setSelectedAlbumId}
                  onPlayTrack={playTrack}
                  onToggleFavourite={toggleFavourite}
                  onAddToPlaylist={addTrackToPlaylist}
                />
              )}

              {activeView === 'artists' && (
                <ArtistsView
                  artists={artists}
                  selectedArtistId={selectedArtistId}
                  currentTrackId={currentTrackId}
                  isPlaying={isPlaying}
                  favouriteIds={favouriteSet}
                  playlists={playlists}
                  onSelectArtist={setSelectedArtistId}
                  onPlayTrack={playTrack}
                  onToggleFavourite={toggleFavourite}
                  onAddToPlaylist={addTrackToPlaylist}
                />
              )}

              {activeView === 'recent' && (
                <div className="animate-view-enter flex h-full min-h-0 flex-col gap-5">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h1 className="text-[clamp(1.65rem,2.6vw,2.15rem)] font-bold tracking-[-0.03em]">
                        Recently Played
                      </h1>
                      <p className="mt-1 text-sm text-[var(--text-muted)] tabular-nums">
                        {recentTracks.length} {recentTracks.length === 1 ? 'track' : 'tracks'}
                      </p>
                    </div>
                    {recentTracks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setRecentIds([])}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Clear History
                      </button>
                    )}
                  </div>

                  <div className="min-h-0 flex-1">
                    <VirtualizedSongList
                      tracks={recentTracks}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      favouriteIds={favouriteSet}
                      playlists={playlists}
                      onPlayTrack={playTrack}
                      onToggleFavourite={toggleFavourite}
                      onAddToPlaylist={addTrackToPlaylist}
                      emptyTitle="No listening history yet"
                      emptySubtitle="Songs you play will appear here automatically."
                    />
                  </div>
                </div>
              )}

              {activeView === 'favourites' && (
                <div className="animate-view-enter flex h-full min-h-0 flex-col gap-5">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h1 className="text-[clamp(1.65rem,2.6vw,2.15rem)] font-bold tracking-[-0.03em]">
                        Favourites
                      </h1>
                      <p className="mt-1 text-sm text-[var(--text-muted)] tabular-nums">
                        {favouriteTracks.length} hearted {favouriteTracks.length === 1 ? 'song' : 'songs'}
                      </p>
                    </div>
                    {favouriteTracks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => playTrack(favouriteTracks[0], favouriteTracks)}
                        className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        Play Favourites
                      </button>
                    )}
                  </div>

                  <div className="min-h-0 flex-1">
                    <VirtualizedSongList
                      tracks={favouriteTracks}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      favouriteIds={favouriteSet}
                      playlists={playlists}
                      onPlayTrack={playTrack}
                      onToggleFavourite={toggleFavourite}
                      onAddToPlaylist={addTrackToPlaylist}
                      emptyTitle="No favourite songs yet"
                      emptySubtitle="Click the heart icon on any track to save it here."
                    />
                  </div>
                </div>
              )}

              {activeView === 'playlists' && (
                <PlaylistsView
                  playlists={playlists}
                  allTracks={tracks}
                  selectedPlaylistId={selectedPlaylistId}
                  currentTrackId={currentTrackId}
                  isPlaying={isPlaying}
                  favouriteIds={favouriteSet}
                  onSelectPlaylist={setSelectedPlaylistId}
                  onCreatePlaylist={createPlaylist}
                  onRenamePlaylist={renamePlaylist}
                  onDeletePlaylist={deletePlaylist}
                  onAddTrackToPlaylist={addTrackToPlaylist}
                  onRemoveTrackFromPlaylist={removeTrackFromPlaylist}
                  onPlayTrack={playTrack}
                  onToggleFavourite={toggleFavourite}
                />
              )}

              {activeView === 'search' && (
                <SearchView
                  query={searchQuery}
                  onQueryChange={setSearchQuery}
                  results={searchResults}
                  currentTrackId={currentTrackId}
                  isPlaying={isPlaying}
                  favouriteIds={favouriteSet}
                  playlists={playlists}
                  onPlayTrack={playTrack}
                  onToggleFavourite={toggleFavourite}
                  onAddToPlaylist={addTrackToPlaylist}
                  onOpenAlbum={(id) => {
                    setSelectedAlbumId(id);
                    setActiveView('albums');
                  }}
                  onOpenArtist={(id) => {
                    setSelectedArtistId(id);
                    setActiveView('artists');
                  }}
                  onOpenPlaylist={(id) => {
                    setSelectedPlaylistId(id);
                    setActiveView('playlists');
                  }}
                />
              )}

              {activeView === 'settings' && (
                <SettingsView
                  settings={settings}
                  tracks={tracks}
                  musicFolder={musicFolder}
                  lyricsFolder={lyricsFolder}
                  hasRealMusicFolder={hasRealMusicFolder}
                  onPickMusicFolder={handlePickMusicFolder}
                  onRescanMusicFolder={handleRescanMusicFolder}
                  onPickLyricsFolder={handlePickLyricsFolder}
                  onRescanLyricsFolder={handleRescanLyricsFolder}
                  onUpdateSettings={updateSettings}
                  onRemoveDuplicateTracks={handleRemoveDuplicateTracks}
                  onRestoreSampleData={handleClearLibrary}
                  lyricsConflicts={lyricsConflicts}
                  onSelectLyricsConflict={handleSelectLyricsConflict}
                  onOpenDefaultApps={handleOpenDefaultApps}
                />
              )}
            </main>

            {/* Collapsible Right Synced Lyrics Panel */}
            {settings.rightLyricsOpen && currentTrack && (
              <aside
                className="flex h-full w-[320px] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-sidebar)] max-lg:hidden"
                aria-label="Synced lyrics panel"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--text-primary)]">Lyrics</p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {currentTrack.title}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setIsNowPlayingOpen(true)}
                      aria-label="Expand to full-screen Now Playing"
                      title="Expand Now Playing"
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSettings({ rightLyricsOpen: false })}
                      aria-label="Close lyrics panel"
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="min-h-0 flex-1">
                  <SyncedLyricsView
                    rawLrc={currentTrack.rawLrc}
                    currentTime={currentTime}
                    variant="panel"
                    onSeek={seekTo}
                    onOpenEditor={() => setIsLyricsEditorOpen(true)}
                    onImportLyrics={handleOpenImportLyrics}
                    trackTitle={currentTrack.title}
                  />
                </div>
              </aside>
            )}
          </div>
        )}
      </div>

      {/* Row 2: Persistent Bottom Player Bar (hidden ONLY in Wavy Card mode to avoid duplicate controls) */}
      {!hideBottomBar && (
        <BottomPlayerBar
          track={currentTrack}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={currentTrack?.duration ?? 0}
          volume={settings.volume}
          muted={settings.muted}
          shuffle={settings.shuffle}
          repeat={settings.repeat}
          isFavourite={currentTrack ? favouriteSet.has(currentTrack.id) : false}
          isNowPlayingOpen={isNowPlayingOpen}
          isRightLyricsOpen={settings.rightLyricsOpen}
          liquidGlass={isLiquidGlass}
          onTogglePlay={togglePlay}
          onPrevious={handlePrevious}
          onNext={handleNext}
          onSeek={seekTo}
          onToggleShuffle={toggleShuffle}
          onCycleRepeat={cycleRepeat}
          onVolumeChange={(val) => updateSettings({ volume: val, muted: val === 0 })}
          onToggleMute={() => updateSettings({ muted: !settings.muted })}
          onToggleFavourite={() => currentTrack && toggleFavourite(currentTrack.id)}
          onOpenNowPlaying={() => {
            if (currentTrack) setIsNowPlayingOpen((v) => !v);
          }}
          onToggleRightLyrics={() =>
            updateSettings({ rightLyricsOpen: !settings.rightLyricsOpen })
          }
          onOpenLyricsEditor={() => setIsLyricsEditorOpen(true)}
        />
      )}

      {/* Offline Manual Lyrics Editor Modal */}
      <LyricsEditorModal
        isOpen={isLyricsEditorOpen}
        track={currentTrack}
        currentTime={currentTime}
        lyricsFolderName={lyricsFolder.name}
        duplicateTracks={duplicateTracksForCurrent}
        backups={
          currentTrack
            ? lyricsBackups[currentTrack.id] ?? lyricsBackups[currentTrack.stem] ?? []
            : []
        }
        onClose={() => setIsLyricsEditorOpen(false)}
        onImportLyrics={handleOpenImportLyrics}
        onSave={handleSaveLyrics}
      />

      {/* Approved UI (a): Song picker modal shown ONLY when importing an .lrc file */}
      <LyricsImportModal
        isOpen={importModalState.isOpen}
        sourceFileName={importModalState.sourceFileName}
        validationError={importModalState.validationError}
        tracks={tracks}
        lyricsFolderName={lyricsFolder.path ?? lyricsFolder.name}
        onCancel={() => setImportModalState((s) => ({ ...s, isOpen: false }))}
        onConfirm={handleConfirmImportLyrics}
      />

      {/* Lightweight toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
    </MotionConfig>
  );
}
