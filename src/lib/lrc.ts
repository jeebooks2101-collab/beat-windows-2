import type { LyricLine, LyricValidationWarning, LyricWord, ParsedLyrics, Track } from '../types/music';

const LINE_TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TIMESTAMP_REGEX = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;
const META_TAG_REGEX = /^\[(ti|ar|al|by|offset|length|re|ve):(.*)\]$/i;
const ANY_BRACKET_PREFIX_REGEX = /^\[([^\]]+)\]/;

export function parseTimestampToSeconds(minutesStr: string, secondsStr: string, fracStr?: string): number | null {
  const minutes = Number.parseInt(minutesStr, 10);
  const seconds = Number.parseInt(secondsStr, 10);
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds) || minutes < 0 || seconds < 0 || seconds >= 60) {
    return null;
  }
  let frac = 0;
  if (fracStr) {
    const normalized = fracStr.length === 1 ? fracStr + '00' : fracStr.length === 2 ? fracStr + '0' : fracStr.slice(0, 3);
    frac = Number.parseInt(normalized, 10) / 1000;
  }
  return minutes * 60 + seconds + frac;
}

export function formatLrcTimestamp(seconds: number): string {
  const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const centis = Math.floor((clamped - Math.floor(clamped)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

function parseWordTokens(rawText: string, lineStartTime: number): { cleanText: string; words: LyricWord[]; warnings: string[] } {
  const warnings: string[] = [];
  const matches = Array.from(rawText.matchAll(WORD_TIMESTAMP_REGEX));
  if (matches.length === 0) {
    return { cleanText: rawText.trim(), words: [], warnings };
  }

  const rawWords: Array<{ time: number; text: string }> = [];
  let lastIndex = 0;

  // Handle text appearing before the first inline word timestamp
  if (matches[0].index !== undefined && matches[0].index > 0) {
    const leading = rawText.slice(0, matches[0].index);
    if (leading.trim().length > 0) {
      rawWords.push({ time: lineStartTime, text: leading });
    }
  }

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const startIdx = (m.index ?? 0) + m[0].length;
    const endIdx = i + 1 < matches.length ? (matches[i + 1].index ?? rawText.length) : rawText.length;
    const segmentText = rawText.slice(startIdx, endIdx);
    const ts = parseTimestampToSeconds(m[1], m[2], m[3]);
    if (ts === null) {
      warnings.push(`Invalid word timestamp ${m[0]}`);
      continue;
    }
    if (segmentText.length > 0) {
      rawWords.push({ time: ts, text: segmentText });
    }
    lastIndex = endIdx;
  }

  if (lastIndex < rawText.length) {
    const tail = rawText.slice(lastIndex);
    if (tail.trim().length > 0) {
      rawWords.push({ time: rawWords[rawWords.length - 1]?.time ?? lineStartTime, text: tail });
    }
  }

  const words: LyricWord[] = rawWords.map((w, idx) => {
    const next = rawWords[idx + 1];
    const endTime = next ? Math.max(w.time + 0.08, next.time) : w.time + 0.9;
    return { time: w.time, text: w.text, endTime };
  });

  const cleanText = words.map((w) => w.text).join('').replace(/\s+/g, ' ').trim();
  return { cleanText, words, warnings };
}

export function parseLrc(rawLrc: string): ParsedLyrics {
  const lines: LyricLine[] = [];
  const warnings: LyricValidationWarning[] = [];
  const metadata: ParsedLyrics['metadata'] = { offsetMs: 0 };
  let hasWordTimestamps = false;

  const rawRows = rawLrc.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  for (let rowIdx = 0; rowIdx < rawRows.length; rowIdx++) {
    const lineNumber = rowIdx + 1;
    const raw = rawRows[rowIdx];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    // Metadata tag check
    const metaMatch = trimmed.match(META_TAG_REGEX);
    if (metaMatch) {
      const key = metaMatch[1].toLowerCase();
      const val = metaMatch[2].trim();
      if (key === 'ti') metadata.title = val;
      else if (key === 'ar') metadata.artist = val;
      else if (key === 'al') metadata.album = val;
      else if (key === 'offset') {
        const parsed = Number.parseInt(val, 10);
        if (Number.isFinite(parsed)) metadata.offsetMs = parsed;
      }
      continue;
    }

    // Collect leading timestamps (supports multi-timestamp lines like [00:12.00][01:02.00] Chorus)
    const timestamps: number[] = [];
    let cursor = 0;
    let foundInvalid = false;

    while (cursor < trimmed.length && trimmed[cursor] === '[') {
      const closeIdx = trimmed.indexOf(']', cursor);
      if (closeIdx === -1) break;
      const bracketToken = trimmed.slice(cursor, closeIdx + 1);
      const inner = bracketToken.slice(1, -1);

      const strictMatch = inner.match(/^(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?$/);
      if (strictMatch) {
        const parsed = parseTimestampToSeconds(strictMatch[1], strictMatch[2], strictMatch[3]);
        if (parsed === null) {
          warnings.push({
            lineNumber,
            raw,
            message: `Invalid timestamp ${bracketToken} (seconds must be 00–59).`,
          });
          foundInvalid = true;
        } else {
          timestamps.push(parsed);
        }
        cursor = closeIdx + 1;
      } else {
        // Looks like a malformed timestamp prefix
        if (/[\d:]/.test(inner) || ANY_BRACKET_PREFIX_REGEX.test(bracketToken)) {
          warnings.push({
            lineNumber,
            raw,
            message: `Unrecognized or invalid timestamp ${bracketToken}. Expected [mm:ss.xx].`,
          });
          foundInvalid = true;
          cursor = closeIdx + 1;
        } else {
          break;
        }
      }
    }

    const bodyText = trimmed.slice(cursor);

    if (timestamps.length === 0) {
      if (!foundInvalid) {
        warnings.push({
          lineNumber,
          raw,
          message: 'Missing timestamp prefix. Expected format: [mm:ss.xx] lyric text.',
        });
      }
      continue;
    }

    // Check if there are malformed trailing bracket tokens we skipped
    LINE_TIMESTAMP_REGEX.lastIndex = 0;

    for (const ts of timestamps) {
      const wordResult = parseWordTokens(bodyText, ts);
      for (const wMsg of wordResult.warnings) {
        warnings.push({ lineNumber, raw, message: wMsg });
      }
      if (wordResult.words.length > 0) {
        hasWordTimestamps = true;
        lines.push({
          time: ts,
          text: wordResult.cleanText || '♪',
          words: wordResult.words,
        });
      } else {
        lines.push({
          time: ts,
          text: bodyText.trim(),
        });
      }
    }
  }

  // Apply metadata offset and sort chronologically
  const offsetSec = metadata.offsetMs / 1000;
  const adjusted = lines
    .map((line) => ({
      ...line,
      time: Math.max(0, line.time + offsetSec),
      words: line.words?.map((w) => ({
        ...w,
        time: Math.max(0, w.time + offsetSec),
        endTime: Math.max(0, w.endTime + offsetSec),
      })),
    }))
    .sort((a, b) => a.time - b.time);

  // Fill last word endTime from next line start time for smooth word-by-word fill
  for (let i = 0; i < adjusted.length; i++) {
    const cur = adjusted[i];
    const next = adjusted[i + 1];
    if (cur.words && cur.words.length > 0 && next) {
      const lastWord = cur.words[cur.words.length - 1];
      if (next.time > lastWord.time) {
        lastWord.endTime = Math.min(lastWord.endTime, next.time);
      }
    }
  }

  return {
    lines: adjusted,
    metadata,
    hasWordTimestamps,
    warnings,
  };
}

export function validateLrcText(rawLrc: string): LyricValidationWarning[] {
  return parseLrc(rawLrc).warnings;
}

export function serializeLrc(lines: LyricLine[], meta?: { title?: string; artist?: string; album?: string }): string {
  const out: string[] = [];
  if (meta?.title) out.push(`[ti:${meta.title}]`);
  if (meta?.artist) out.push(`[ar:${meta.artist}]`);
  if (meta?.album) out.push(`[al:${meta.album}]`);
  if (out.length > 0) out.push('');

  for (const line of lines) {
    const ts = `[${formatLrcTimestamp(line.time)}]`;
    if (line.words && line.words.length > 0) {
      const wordStr = line.words.map((w) => `<${formatLrcTimestamp(w.time)}>${w.text}`).join('');
      out.push(`${ts} ${wordStr}`);
    } else {
      out.push(`${ts} ${line.text}`);
    }
  }
  return out.join('\n');
}

/**
 * Fast O(log n) binary search for active lyric line index at currentTime.
 * Returns -1 if currentTime is before the first timestamped line.
 */
export function findActiveLyricIndex(lines: LyricLine[], currentTime: number): number {
  if (lines.length === 0) return -1;
  if (currentTime < lines[0].time) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let answer = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].time <= currentTime) {
      answer = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return answer;
}

/**
 * Returns word fill progress (0..1) for a word-timestamped lyric line.
 */
export function getWordFillProgress(word: LyricWord, currentTime: number): number {
  if (currentTime <= word.time) return 0;
  if (currentTime >= word.endTime) return 1;
  const span = Math.max(0.05, word.endTime - word.time);
  return Math.min(1, Math.max(0, (currentTime - word.time) / span));
}

export function normalizeMatchKey(input: string): string {
  return input
    .toLowerCase()
    .replace(/\.[^/.]+$/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Match a track against available .lrc entries (keyed by filename stem).
 * Priority 1: exact normalized filename stem match.
 * Priority 2: "artist title" or "title artist" match.
 */
export function matchLyricsForTrack(
  track: Pick<Track, 'stem' | 'artist' | 'title'>,
  lrcMap: Record<string, string>,
): { key: string; content: string; matchType: 'filename' | 'tags' } | null {
  const entries = Object.entries(lrcMap);
  if (entries.length === 0) return null;

  const trackStemNorm = normalizeMatchKey(track.stem);

  // 1) Exact stem match (case-insensitive)
  const exactStem = entries.find(([key]) => key.toLowerCase() === track.stem.toLowerCase());
  if (exactStem) {
    return { key: exactStem[0], content: exactStem[1], matchType: 'filename' };
  }

  // Normalized stem match
  const normStem = entries.find(([key]) => normalizeMatchKey(key) === trackStemNorm);
  if (normStem) {
    return { key: normStem[0], content: normStem[1], matchType: 'filename' };
  }

  // 2) Artist + Title match
  const artistTitle = normalizeMatchKey(`${track.artist} ${track.title}`);
  const titleArtist = normalizeMatchKey(`${track.title} ${track.artist}`);
  const titleOnly = normalizeMatchKey(track.title);

  if (artistTitle.length > 0) {
    const tagMatch = entries.find(([key]) => {
      const k = normalizeMatchKey(key);
      return k === artistTitle || k === titleArtist;
    });
    if (tagMatch) {
      return { key: tagMatch[0], content: tagMatch[1], matchType: 'tags' };
    }
  }

  // Loose match when title is specific (>= 4 chars)
  if (titleOnly.length >= 4) {
    const looseMatch = entries.find(([key]) => normalizeMatchKey(key) === titleOnly);
    if (looseMatch) {
      return { key: looseMatch[0], content: looseMatch[1], matchType: 'tags' };
    }
  }

  return null;
}

/**
 * Validates that an imported .lrc file is non-empty readable text containing
 * at least one valid timestamp line such as [00:12.34].
 */
export function validateImportedLrc(rawText: string): {
  valid: boolean;
  error: string | null;
  lineCount: number;
} {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return {
      valid: false,
      error: 'The selected file is empty. Please choose a valid .lrc file.',
      lineCount: 0,
    };
  }
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const parsed = parseLrc(cleaned);
  if (parsed.lines.length === 0) {
    return {
      valid: false,
      error:
        'Invalid .lrc file: no timestamp lines found (expected at least one line like [00:12.34]). Nothing was changed.',
      lineCount: 0,
    };
  }
  return { valid: true, error: null, lineCount: parsed.lines.length };
}

/**
 * Computes the backup filename for an existing .lrc file without ever overwriting
 * a previous backup: "Song.lrc.bak" first, then "Song.lrc.bak.<timestampMs>".
 */
export function buildBackupFileName(
  fileStem: string,
  existingFileNames: Iterable<string>,
  timestampMs: number = Date.now(),
): string {
  const existingLower = new Set<string>();
  for (const name of existingFileNames) {
    existingLower.add(name.trim().toLowerCase());
  }
  const baseBak = `${fileStem}.lrc.bak`;
  if (!existingLower.has(baseBak.toLowerCase())) {
    return baseBak;
  }
  return `${fileStem}.lrc.bak.${timestampMs}`;
}

/**
 * Strict Bug 3 matcher: case-insensitive, ignoring leading and trailing spaces.
 * Never guesses when multiple tracks share the same normalized base name unless
 * the user explicitly picked a winning trackId via `conflictSelections`.
 */
export function matchLyricsStrictByStem(
  track: Pick<Track, 'id' | 'stem'>,
  lrcMap: Record<string, string>,
  duplicateStems?: Map<string, string[]>,
  conflictSelections?: Record<string, string>,
): { key: string; content: string; conflict: boolean } | null {
  const entries = Object.entries(lrcMap);
  if (entries.length === 0) return null;

  const normStem = track.stem.trim().toLowerCase();
  if (!normStem) return null;

  const found = entries.find(([key]) => key.trim().toLowerCase() === normStem);
  if (!found) return null;

  const dupIds = duplicateStems?.get(normStem);
  if (dupIds && dupIds.length > 1) {
    const selectedId = conflictSelections?.[normStem];
    if (selectedId === track.id) {
      return { key: found[0], content: found[1], conflict: false };
    }
    return { key: found[0], content: '', conflict: true };
  }

  return { key: found[0], content: found[1], conflict: false };
}

/**
 * Detects if multiple tracks share the same trimmed, case-insensitive filename stem
 * so Beats never silently guesses or overwrites another song's .lrc file.
 */
export function findDuplicateStems(tracks: Pick<Track, 'id' | 'stem'>[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const t of tracks) {
    const norm = t.stem.trim().toLowerCase();
    const list = map.get(norm) ?? [];
    list.push(t.id);
    map.set(norm, list);
  }
  const duplicates = new Map<string, string[]>();
  for (const [stem, ids] of map.entries()) {
    if (ids.length > 1) duplicates.set(stem, ids);
  }
  return duplicates;
}
