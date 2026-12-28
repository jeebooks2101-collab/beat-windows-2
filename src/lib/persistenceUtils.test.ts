import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeIncrementalLibraryDiff,
  detectImageMimeType,
  evaluateFolderAvailability,
  normalizeAppSettings,
  PERSISTED_STATE_VERSION,
  recoverPersistedState,
  stripLyricsFromPersistedState,
  validatePersistedState,
} from './persistenceUtils';
import type { PersistedState } from '../types/music';

function makeValidState(overrides?: Partial<PersistedState>): PersistedState {
  return {
    version: PERSISTED_STATE_VERSION,
    settings: {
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
      lyricsScale: 1,
      themeStyle: 'current',
    },
    playlists: [],
    favouriteIds: ['t1'],
    recentIds: ['t1'],
    musicFolderName: 'Music',
    musicFolderPath: 'D:\\Music',
    musicFolderLastScanned: 1000,
    lyricsFolderName: 'Lyrics',
    lyricsFolderPath: 'D:\\Lyrics',
    lyricsFolderLastScanned: 1000,
    lyricsFileCount: 0,
    lyricsMatchedCount: 0,
    savedLibraryIndex: [],
    customLyrics: {},
    lyricsBackups: {},
    hasRealMusicFolder: true,
    ...overrides,
  };
}

test('computeIncrementalLibraryDiff identifies added, modified, unchanged, and removed files', () => {
  const existing = [
    { id: '1', relativePath: 'Rock/SongA.mp3', fileName: 'SongA.mp3', fileSize: 1000, fileMtimeMs: 500 },
    { id: '2', relativePath: 'Rock/SongB.flac', fileName: 'SongB.flac', fileSize: 5000, fileMtimeMs: 600 },
    { id: '3', relativePath: 'Jazz/Deleted.wav', fileName: 'Deleted.wav', fileSize: 9000, fileMtimeMs: 700 },
  ];
  const current = [
    { relativePath: 'rock\\songa.mp3', fileSize: 1000, mtimeMs: 500 }, // unchanged (case/slash normalized)
    { relativePath: 'Rock/SongB.flac', fileSize: 5120, mtimeMs: 650 }, // modified
    { relativePath: 'Pop/NewSong.opus', fileSize: 2200, mtimeMs: 800 }, // added
  ];

  const diff = computeIncrementalLibraryDiff(existing, current);
  assert.deepEqual(diff.unchangedIds, ['1']);
  assert.deepEqual(diff.removedIds, ['3']);
  assert.equal(diff.modified.length, 1);
  assert.equal(diff.modified[0].relativePath, 'Rock/SongB.flac');
  assert.equal(diff.added.length, 1);
  assert.equal(diff.added[0].relativePath, 'Pop/NewSong.opus');
});

test('computeIncrementalLibraryDiff treats missing mtimeMs on legacy records as modified', () => {
  const diff = computeIncrementalLibraryDiff(
    [{ id: '1', relativePath: 'a.mp3', fileName: 'a.mp3', fileSize: 1000 }],
    [{ relativePath: 'a.mp3', fileSize: 1000, mtimeMs: 1234 }],
  );
  assert.equal(diff.unchangedIds.length, 0);
  assert.equal(diff.modified.length, 1);
});

test('evaluateFolderAvailability preserves saved data when drive is missing or unreadable', () => {
  const missing = evaluateFolderAvailability({
    hasSavedFolder: true,
    exists: false,
    readable: false,
    fileCount: 0,
  });
  assert.equal(missing.availability, 'missing');
  assert.equal(missing.keepSavedData, true);
  assert.ok(missing.warning && missing.warning.includes('kept intact'));

  const unreadable = evaluateFolderAvailability({
    hasSavedFolder: true,
    exists: true,
    readable: false,
    fileCount: 0,
    error: 'Access denied',
  });
  assert.equal(unreadable.availability, 'error');
  assert.equal(unreadable.keepSavedData, true);
  assert.equal(unreadable.warning, 'Access denied');

  const ready = evaluateFolderAvailability({
    hasSavedFolder: true,
    exists: true,
    readable: true,
    fileCount: 42,
  });
  assert.equal(ready.availability, 'ready');
  assert.equal(ready.warning, null);

  const none = evaluateFolderAvailability({
    hasSavedFolder: false,
    exists: false,
    readable: false,
    fileCount: 0,
  });
  assert.equal(none.availability, 'none');
});

test('validatePersistedState accepts valid schema and rejects malformed payloads', () => {
  assert.equal(validatePersistedState(makeValidState()), true);
  assert.equal(validatePersistedState(null), false);
  assert.equal(validatePersistedState({ version: 3 }), false);
  assert.equal(validatePersistedState({ ...makeValidState(), playlists: 'bad' }), false);
});

test('recoverPersistedState falls back to backup when primary state is corrupt', () => {
  const backup = JSON.stringify(makeValidState({ favouriteIds: ['fav-backup'] }));
  const res = recoverPersistedState('{corrupt json', backup);
  assert.equal(res.source, 'backup');
  assert.equal(res.recoveredFromCorruptPrimary, true);
  assert.deepEqual(res.state?.favouriteIds, ['fav-backup']);
  assert.ok(res.error);

  const primary = JSON.stringify(makeValidState({ favouriteIds: ['fav-primary'] }));
  const ok = recoverPersistedState(primary, backup);
  assert.equal(ok.source, 'primary');
  assert.equal(ok.recoveredFromCorruptPrimary, false);
  assert.deepEqual(ok.state?.favouriteIds, ['fav-primary']);

  const empty = recoverPersistedState(null, null);
  assert.equal(empty.source, 'none');
  assert.equal(empty.state, null);
});

test('detectImageMimeType detects data URIs and file extensions accurately', () => {
  assert.equal(detectImageMimeType('data:image/svg+xml;charset=utf-8,%3Csvg%3E'), 'image/svg+xml');
  assert.equal(detectImageMimeType('data:image/jpeg;base64,/9j/4AAQ'), 'image/jpeg');
  assert.equal(detectImageMimeType('data:image/png;base64,iVBOR'), 'image/png');
  assert.equal(detectImageMimeType('https://asset.localhost/covers/abc.webp'), 'image/webp');
  assert.equal(detectImageMimeType('C:\\covers\\album.JPG'), 'image/jpeg');
  assert.equal(detectImageMimeType(''), 'image/png');
});

test('normalizeAppSettings fills missing fields and clamps out-of-range values', () => {
  const defaults = makeValidState().settings;
  const normalized = normalizeAppSettings(
    {
      theme: 'light',
      volume: 2.5,
      lyricsScale: 0.2,
      customAccent: 'invalid-color',
      lyricsFont: 'serif',
    } as Partial<typeof defaults>,
    defaults,
  );
  assert.equal(normalized.theme, 'light');
  assert.equal(normalized.volume, 1);
  assert.equal(normalized.lyricsScale, 0.75);
  assert.equal(normalized.customAccent, defaults.customAccent);
  assert.equal(normalized.lyricsFont, 'serif');
  assert.equal(normalized.nowPlayingStyle, defaults.nowPlayingStyle);
});

test('stripLyricsFromPersistedState clears full lyrics text and ephemeral audio URLs', () => {
  const state = makeValidState({
    customLyrics: { track1: '[00:01.00] Secret lyrics' },
    lyricsBackups: { track1: [{ timestamp: 1, content: '[00:01.00] Old' }] },
    savedLibraryIndex: [
      {
        id: 't1',
        fileName: 'song.mp3',
        stem: 'song',
        title: 'Song',
        artist: 'Artist',
        album: 'Album',
        duration: 120,
        format: 'mp3',
        coverArt: '',
        accentColor: '#ef5a44',
        addedAt: 1,
        // Simulate stray ephemeral properties leaking in
        rawLrc: '[00:01.00] Should strip',
        audioUrl: 'blob:http://localhost/abc',
      } as unknown as PersistedState['savedLibraryIndex'][number],
    ],
  });
  const stripped = stripLyricsFromPersistedState(state);
  assert.deepEqual(stripped.customLyrics, {});
  assert.deepEqual(stripped.lyricsBackups, {});
  assert.equal('rawLrc' in stripped.savedLibraryIndex[0], false);
  assert.equal('audioUrl' in stripped.savedLibraryIndex[0], false);
});

