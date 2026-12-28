import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackupFileName,
  findActiveLyricIndex,
  findDuplicateStems,
  formatLrcTimestamp,
  getWordFillProgress,
  matchLyricsForTrack,
  matchLyricsStrictByStem,
  parseLrc,
  serializeLrc,
  validateImportedLrc,
  validateLrcText,
} from './lrc';

test('parseLrc parses standard timestamps, metadata tags, and sorts lines', () => {
  const raw = `
[ti:Amber Fields]
[ar:Maya Brooks]
[00:12.50] Second line
[00:04.20] First line
[00:20.00] Third line
`;
  const parsed = parseLrc(raw);
  assert.equal(parsed.metadata.title, 'Amber Fields');
  assert.equal(parsed.metadata.artist, 'Maya Brooks');
  assert.equal(parsed.hasWordTimestamps, false);
  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.lines.length, 3);
  assert.equal(parsed.lines[0].text, 'First line');
  assert.equal(parsed.lines[1].text, 'Second line');
  assert.equal(parsed.lines[2].text, 'Third line');
});

test('parseLrc supports word-by-word enhanced timestamps', () => {
  const raw = `[00:05.00] <00:05.00>Hello <00:05.50>offline <00:06.20>world`;
  const parsed = parseLrc(raw);
  assert.equal(parsed.hasWordTimestamps, true);
  assert.equal(parsed.lines.length, 1);
  assert.equal(parsed.lines[0].text, 'Hello offline world');
  assert.equal(parsed.lines[0].words?.length, 3);
  const word0 = parsed.lines[0].words![0];
  assert.equal(getWordFillProgress(word0, 4.9), 0);
  assert.equal(getWordFillProgress(word0, 5.25), 0.5);
  assert.equal(getWordFillProgress(word0, 6.0), 1);
});

test('validateLrcText reports invalid timestamps without crashing', () => {
  const raw = `[00:10.00] Valid line
[01:75.00] Bad seconds
No timestamp at all
[ab:cd] Malformed bracket`;
  const warnings = validateLrcText(raw);
  assert.equal(warnings.length, 3);
  assert.match(warnings[0].message, /seconds/i);
});

test('findActiveLyricIndex performs accurate lookup', () => {
  const { lines } = parseLrc(`
[00:02.00] One
[00:08.00] Two
[00:15.00] Three
`);
  assert.equal(findActiveLyricIndex(lines, 1.5), -1);
  assert.equal(findActiveLyricIndex(lines, 2.0), 0);
  assert.equal(findActiveLyricIndex(lines, 7.99), 0);
  assert.equal(findActiveLyricIndex(lines, 8.0), 1);
  assert.equal(findActiveLyricIndex(lines, 45.0), 2);
});

test('matchLyricsForTrack prioritizes filename stem over artist+title tags', () => {
  const lrcMap = {
    '01 - Track One': '[00:00.00] From filename',
    'Maya Brooks - Amber Fields': '[00:00.00] From tags',
  };
  const byFile = matchLyricsForTrack(
    { stem: '01 - Track One', artist: 'Maya Brooks', title: 'Amber Fields' },
    lrcMap,
  );
  assert.equal(byFile?.matchType, 'filename');
  assert.equal(byFile?.key, '01 - Track One');

  const byTags = matchLyricsForTrack(
    { stem: 'different_name', artist: 'Maya Brooks', title: 'Amber Fields' },
    lrcMap,
  );
  assert.equal(byTags?.matchType, 'tags');
  assert.equal(byTags?.key, 'Maya Brooks - Amber Fields');
});

test('findDuplicateStems detects colliding filenames', () => {
  const dups = findDuplicateStems([
    { id: '1', stem: 'Intro' },
    { id: '2', stem: 'intro' },
    { id: '3', stem: 'Outro' },
  ]);
  assert.equal(dups.size, 1);
  assert.deepEqual(dups.get('intro'), ['1', '2']);
});

test('serializeLrc round-trips formatted timestamps cleanly', () => {
  assert.equal(formatLrcTimestamp(83.456), '01:23.45');
  const serialized = serializeLrc([{ time: 83.45, text: 'Test line' }], { title: 'Song' });
  const reparsed = parseLrc(serialized);
  assert.equal(reparsed.metadata.title, 'Song');
  assert.equal(reparsed.lines[0].text, 'Test line');
  assert.ok(Math.abs(reparsed.lines[0].time - 83.45) < 0.02);
});

test('validateImportedLrc rejects empty or non-timestamped files and accepts valid .lrc', () => {
  assert.equal(validateImportedLrc('').valid, false);
  assert.equal(validateImportedLrc('Just plain lyrics without times').valid, false);
  const ok = validateImportedLrc('\uFEFF[00:12.34] Hello synced world');
  assert.equal(ok.valid, true);
  assert.equal(ok.lineCount, 1);
  assert.equal(ok.error, null);
});

test('buildBackupFileName never overwrites existing .bak files', () => {
  assert.equal(buildBackupFileName('Song', [], 12345), 'Song.lrc.bak');
  assert.equal(buildBackupFileName('Song', ['Song.lrc.bak'], 12345), 'Song.lrc.bak.12345');
  assert.equal(buildBackupFileName('Song', ['song.lrc.bak'], 99999), 'Song.lrc.bak.99999');
});

test('matchLyricsStrictByStem trims, ignores case, and never guesses on duplicate stems', () => {
  const lrcMap = { '  01 - Alpha Tone  ': '[00:01.00] Line one' };
  const single = matchLyricsStrictByStem({ id: 'a', stem: '01 - alpha tone' }, lrcMap);
  assert.equal(single?.conflict, false);
  assert.equal(single?.content, '[00:01.00] Line one');

  const dups = findDuplicateStems([
    { id: 'a', stem: '01 - Alpha Tone' },
    { id: 'b', stem: ' 01 - alpha tone ' },
  ]);
  const unresolvedA = matchLyricsStrictByStem({ id: 'a', stem: '01 - Alpha Tone' }, lrcMap, dups, {});
  assert.equal(unresolvedA?.conflict, true);
  assert.equal(unresolvedA?.content, '');

  const chosenA = matchLyricsStrictByStem({ id: 'a', stem: '01 - Alpha Tone' }, lrcMap, dups, {
    '01 - alpha tone': 'a',
  });
  const chosenB = matchLyricsStrictByStem({ id: 'b', stem: '01 - alpha tone' }, lrcMap, dups, {
    '01 - alpha tone': 'a',
  });
  assert.equal(chosenA?.conflict, false);
  assert.equal(chosenA?.content, '[00:01.00] Line one');
  assert.equal(chosenB?.conflict, true);
});

