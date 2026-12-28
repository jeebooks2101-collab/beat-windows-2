import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShuffleQueue,
  computeVirtualWindow,
  cycleRepeatMode,
  findDuplicateGroups,
  formatDuration,
  formatFileSize,
  groupAlbums,
  groupArtists,
  isSupportedAudioFile,
  normalizeDuplicateKey,
  parseFallbackFromFileName,
  reshuffleAvoidingFirst,
  resolveNextOnTrackEnd,
  resolveNextSkip,
  resolvePreviousAction,
} from './libraryUtils';
import type { Track } from '../types/music';

test('isSupportedAudioFile accepts all required formats', () => {
  for (const name of ['a.mp3', 'b.FLAC', 'c.m4a', 'd.wav', 'e.ogg', 'f.opus']) {
    assert.equal(isSupportedAudioFile(name), true);
  }
  assert.equal(isSupportedAudioFile('lyrics.lrc'), false);
  assert.equal(isSupportedAudioFile('cover.png'), false);
  assert.equal(isSupportedAudioFile('readme'), false);
});

test('parseFallbackFromFileName strips track numbers and splits Artist - Title', () => {
  assert.deepEqual(parseFallbackFromFileName('04 - Maya Brooks - Amber Fields.flac'), {
    artist: 'Maya Brooks',
    title: 'Amber Fields',
  });
  assert.deepEqual(parseFallbackFromFileName('Midnight_Run.mp3'), {
    artist: 'Unknown Artist',
    title: 'Midnight Run',
  });
});

test('computeVirtualWindow slices large lists safely with overscan', () => {
  const win = computeVirtualWindow({
    totalItems: 1000,
    rowHeight: 56,
    scrollTop: 560,
    viewportHeight: 336,
    overscan: 3,
  });
  assert.equal(win.totalHeight, 56000);
  assert.equal(win.startIndex, 7);
  assert.equal(win.endIndex, 19);
  assert.equal(win.offsetY, 7 * 56);
});

test('cycleRepeatMode cycles off -> all -> one -> off', () => {
  assert.equal(cycleRepeatMode('off'), 'all');
  assert.equal(cycleRepeatMode('all'), 'one');
  assert.equal(cycleRepeatMode('one'), 'off');
});

test('buildShuffleQueue keeps current track first and preserves all ids', () => {
  const tracks = ['a', 'b', 'c', 'd'].map((id) => ({ id }) as Track);
  const queue = buildShuffleQueue(tracks, 'c', () => 0.4);
  assert.equal(queue[0], 'c');
  assert.equal(queue.length, 4);
  assert.deepEqual([...queue].sort(), ['a', 'b', 'c', 'd']);
});

test('formatDuration handles normal and edge values', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(99), '1:39');
  assert.equal(formatDuration(214.9), '3:34');
  assert.equal(formatDuration(-5), '0:00');
});

test('groupAlbums and groupArtists organize tracks accurately', () => {
  const tracks: Track[] = [
    { id: '1', artist: 'A', album: 'Alb 1', duration: 100, coverArt: '', accentColor: '#000' } as Track,
    { id: '2', artist: 'A', album: 'Alb 1', duration: 120, coverArt: '', accentColor: '#000' } as Track,
    { id: '3', artist: 'B', album: 'Alb 2', duration: 80, coverArt: '', accentColor: '#000' } as Track,
  ];
  const albums = groupAlbums(tracks);
  const artists = groupArtists(tracks);
  assert.equal(albums.length, 2);
  assert.equal(albums[0].totalDuration, 220);
  assert.equal(artists.length, 2);
  assert.equal(artists[0].name, 'A');
  assert.equal(artists[0].tracks.length, 2);
});

test('normalizeDuplicateKey strips trailing (1), (2), [1], and copy suffixes', () => {
  assert.equal(normalizeDuplicateKey('Song Name.mp3'), 'song name');
  assert.equal(normalizeDuplicateKey('Song Name (1).mp3'), 'song name');
  assert.equal(normalizeDuplicateKey('Song Name (2).flac'), 'song name');
  assert.equal(normalizeDuplicateKey('Song Name - Copy.mp3'), 'song name');
  assert.equal(normalizeDuplicateKey('Song Name copy 2.wav'), 'song name');
  assert.equal(normalizeDuplicateKey('Song Name (1) (2).mp3'), 'song name');
  assert.equal(normalizeDuplicateKey('Track 2024.mp3'), 'track 2024');
});

test('findDuplicateGroups keeps the highest fileSize track as best', () => {
  const tracks: Track[] = [
    { id: 't1', fileName: 'Skyline.mp3', stem: 'Skyline', title: 'Skyline', format: 'mp3', fileSize: 4_200_000, addedAt: 1 } as Track,
    { id: 't2', fileName: 'Skyline (1).mp3', stem: 'Skyline (1)', title: 'Skyline', format: 'mp3', fileSize: 8_900_000, addedAt: 2 } as Track,
    { id: 't3', fileName: 'Skyline (2).mp3', stem: 'Skyline (2)', title: 'Skyline', format: 'mp3', fileSize: 3_100_000, addedAt: 3 } as Track,
    { id: 't4', fileName: 'Unique Track.mp3', stem: 'Unique Track', title: 'Unique Track', format: 'mp3', fileSize: 5_000_000, addedAt: 4 } as Track,
  ];
  const groups = findDuplicateGroups(tracks);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].best.id, 't2');
  assert.deepEqual(groups[0].duplicates.map((t) => t.id).sort(), ['t1', 't3']);
});

test('formatFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatFileSize(undefined), 'Size unknown');
  assert.equal(formatFileSize(0), 'Size unknown');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatFileSize(8 * 1024 * 1024), '8.0 MB');
});

test('reshuffleAvoidingFirst never repeats the finishing track back-to-back', () => {
  const ids = ['a', 'b', 'c', 'd'];
  for (let seed = 0; seed < 10; seed++) {
    const out = reshuffleAvoidingFirst(ids, 'a', () => 0.05 * seed);
    assert.notEqual(out[0], 'a');
    assert.deepEqual([...out].sort(), ids);
  }
});

test('resolveNextOnTrackEnd handles off, all, one, and shuffle+all correctly', () => {
  const queue = ['a', 'b', 'c'];
  // Loop off stops after last
  assert.equal(
    resolveNextOnTrackEnd({ queueIds: queue, currentTrackId: 'c', repeat: 'off', shuffle: false }).action,
    'stop',
  );
  // Loop one repeats current song
  assert.deepEqual(
    resolveNextOnTrackEnd({ queueIds: queue, currentTrackId: 'b', repeat: 'one', shuffle: false }),
    { action: 'repeat-one', trackId: 'b', nextQueueIds: queue },
  );
  // Loop all wraps to start
  assert.deepEqual(
    resolveNextOnTrackEnd({ queueIds: queue, currentTrackId: 'c', repeat: 'all', shuffle: false }),
    { action: 'play', trackId: 'a', nextQueueIds: queue },
  );
  // Loop all + shuffle reshuffles and avoids playing 'c' twice in a row
  const res = resolveNextOnTrackEnd({ queueIds: queue, currentTrackId: 'c', repeat: 'all', shuffle: true, rng: () => 0.9 });
  assert.equal(res.action, 'play');
  assert.notEqual(res.trackId, 'c');
  assert.equal(res.nextQueueIds.length, 3);
});

test('resolveNextSkip always skips even when repeat is one', () => {
  const queue = ['a', 'b', 'c'];
  const res = resolveNextSkip({ queueIds: queue, currentTrackId: 'b', repeat: 'one', shuffle: false });
  assert.equal(res.trackId, 'c');
});

test('resolvePreviousAction restarts after 3s and pops real play history within 3s', () => {
  const valid = new Set(['a', 'b', 'c', 'd']);
  // Over 3 seconds restarts current track first without consuming history
  const restart = resolvePreviousAction({
    currentTime: 3.5,
    currentTrackId: 'c',
    playHistory: ['a', 'b'],
    queueIds: ['a', 'b', 'c', 'd'],
    validTrackIds: valid,
  });
  assert.equal(restart.action, 'restart');
  assert.deepEqual(restart.nextHistory, ['a', 'b']);

  // At or under 3 seconds follows real play history
  const back = resolvePreviousAction({
    currentTime: 2.1,
    currentTrackId: 'c',
    playHistory: ['a', 'b'],
    queueIds: ['a', 'b', 'c', 'd'],
    validTrackIds: valid,
  });
  assert.equal(back.action, 'play');
  assert.equal(back.trackId, 'b');
  assert.deepEqual(back.nextHistory, ['a']);
});
