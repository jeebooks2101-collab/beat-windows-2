import { parseFallbackFromFileName } from './libraryUtils';

export interface ExtractedAudioTags {
  title: string;
  artist: string;
  album: string;
  year?: number;
  coverArt?: string;
  coverBytes?: Uint8Array;
  coverMime?: string;
}

function decodeSynchsafe(view: DataView, offset: number): number {
  return (
    ((view.getUint8(offset) & 0x7f) << 21) |
    ((view.getUint8(offset + 1) & 0x7f) << 14) |
    ((view.getUint8(offset + 2) & 0x7f) << 7) |
    (view.getUint8(offset + 3) & 0x7f)
  );
}

function decodeTextFrame(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  const encoding = bytes[0];
  const payload = bytes.subarray(1);
  try {
    if (encoding === 1 || encoding === 2) {
      const decoder = new TextDecoder(encoding === 2 ? 'utf-16be' : 'utf-16');
      return decoder.decode(payload).replace(/\0/g, '').trim();
    }
    if (encoding === 3) {
      return new TextDecoder('utf-8').decode(payload).replace(/\0/g, '').trim();
    }
    return new TextDecoder('iso-8859-1').decode(payload).replace(/\0/g, '').trim();
  } catch {
    return '';
  }
}

function parseId3v2(buffer: ArrayBuffer): Partial<ExtractedAudioTags> {
  const result: Partial<ExtractedAudioTags> = {};
  if (buffer.byteLength < 10) return result;
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
    return result;
  }

  const version = bytes[3]; // 3 = ID3v2.3, 4 = ID3v2.4
  if (version < 3 || version > 4) return result;

  const tagSize = decodeSynchsafe(view, 6);
  const end = Math.min(buffer.byteLength, 10 + tagSize);
  let offset = 10;

  // Skip extended header if flag is set
  const flags = bytes[5];
  if ((flags & 0x40) !== 0 && offset + 4 <= end) {
    const extSize = version === 4 ? decodeSynchsafe(view, offset) : view.getUint32(offset);
    offset += extSize;
  }

  while (offset + 10 <= end) {
    const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;

    const frameSize = version === 4 ? decodeSynchsafe(view, offset + 4) : view.getUint32(offset + 4);
    offset += 10;
    if (frameSize <= 0 || offset + frameSize > end) break;

    const frameData = bytes.subarray(offset, offset + frameSize);
    offset += frameSize;

    if (id === 'TIT2') result.title = decodeTextFrame(frameData);
    else if (id === 'TPE1') result.artist = decodeTextFrame(frameData);
    else if (id === 'TALB') result.album = decodeTextFrame(frameData);
    else if (id === 'TYER' || id === 'TDRC') {
      const y = Number.parseInt(decodeTextFrame(frameData).slice(0, 4), 10);
      if (Number.isFinite(y) && y > 1900 && y < 2100) result.year = y;
    } else if (id === 'APIC' && !result.coverBytes && frameData.length > 16 && frameData.length <= 2_500_000) {
      const encoding = frameData[0];
      let p = 1;
      const mimeEnd = frameData.indexOf(0, p);
      if (mimeEnd !== -1) {
        const mime = new TextDecoder('iso-8859-1').decode(frameData.subarray(p, mimeEnd)) || 'image/jpeg';
        p = mimeEnd + 2; // skip picture type byte
        if (encoding === 1 || encoding === 2) {
          while (p + 1 < frameData.length && !(frameData[p] === 0 && frameData[p + 1] === 0)) {
            p += 2;
          }
          p += 2;
        } else {
          const descEnd = frameData.indexOf(0, p);
          p = descEnd !== -1 ? descEnd + 1 : p;
        }
        if (p < frameData.length) {
          const imgBytes = frameData.subarray(p);
          if (imgBytes.length > 64) {
            result.coverBytes = new Uint8Array(imgBytes);
            result.coverMime = mime;
          }
        }
      }
    }
  }
  return result;
}

function parseFlacMetadata(buffer: ArrayBuffer): Partial<ExtractedAudioTags> {
  const result: Partial<ExtractedAudioTags> = {};
  if (buffer.byteLength < 8) return result;
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // "fLaC"
  if (bytes[0] !== 0x66 || bytes[1] !== 0x4c || bytes[2] !== 0x61 || bytes[3] !== 0x43) {
    return result;
  }

  let offset = 4;
  while (offset + 4 <= buffer.byteLength) {
    const header = bytes[offset];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const length = (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
    offset += 4;
    if (offset + length > buffer.byteLength) break;

    if (blockType === 4) {
      // VORBIS_COMMENT
      try {
        let p = offset;
        const vendorLen = view.getUint32(p, true);
        p += 4 + vendorLen;
        const count = view.getUint32(p, true);
        p += 4;
        const decoder = new TextDecoder('utf-8');
        for (let i = 0; i < count && p + 4 <= offset + length; i++) {
          const len = view.getUint32(p, true);
          p += 4;
          if (p + len > offset + length) break;
          const entry = decoder.decode(bytes.subarray(p, p + len));
          p += len;
          const eq = entry.indexOf('=');
          if (eq <= 0) continue;
          const key = entry.slice(0, eq).toUpperCase();
          const val = entry.slice(eq + 1).trim();
          if (key === 'TITLE') result.title = val;
          else if (key === 'ARTIST') result.artist = val;
          else if (key === 'ALBUM') result.album = val;
          else if (key === 'DATE' || key === 'YEAR') {
            const y = Number.parseInt(val.slice(0, 4), 10);
            if (Number.isFinite(y) && y > 1900 && y < 2100) result.year = y;
          }
        }
      } catch {
        // Fallback to filename
      }
    } else if (blockType === 6 && !result.coverBytes && length <= 2_500_000) {
      // PICTURE
      try {
        let p = offset + 4; // skip picture type
        const mimeLen = view.getUint32(p, false);
        p += 4;
        const mime = new TextDecoder('iso-8859-1').decode(bytes.subarray(p, p + mimeLen)) || 'image/jpeg';
        p += mimeLen;
        const descLen = view.getUint32(p, false);
        p += 4 + descLen;
        p += 16; // width, height, depth, colors
        const dataLen = view.getUint32(p, false);
        p += 4;
        if (dataLen > 64 && p + dataLen <= offset + length) {
          result.coverBytes = new Uint8Array(bytes.subarray(p, p + dataLen));
          result.coverMime = mime;
        }
      } catch {
        // Ignore broken embedded picture
      }
    }

    offset += length;
    if (isLast) break;
  }

  return result;
}

export function readAudioTagsFromBuffer(fileName: string, buffer: ArrayBuffer): ExtractedAudioTags {
  const fallback = parseFallbackFromFileName(fileName);
  let parsed: Partial<ExtractedAudioTags> = {};
  try {
    const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'flac') {
      parsed = parseFlacMetadata(buffer);
    } else {
      parsed = parseId3v2(buffer);
    }
  } catch {
    // Graceful fallback to filename
  }

  return {
    title: parsed.title || fallback.title,
    artist: parsed.artist || fallback.artist,
    album: parsed.album || 'Local Library',
    year: parsed.year,
    coverBytes: parsed.coverBytes,
    coverMime: parsed.coverMime,
  };
}

/**
 * Reads only the leading 512 KB header slice of an audio file so scanning
 * large libraries remains RAM-optimistic and responsive.
 */
export async function readAudioTags(file: File): Promise<ExtractedAudioTags> {
  try {
    const headerBlob = file.slice(0, 512 * 1024);
    const buffer = await headerBlob.arrayBuffer();
    return readAudioTagsFromBuffer(file.name, buffer);
  } catch {
    const fallback = parseFallbackFromFileName(file.name);
    return {
      title: fallback.title,
      artist: fallback.artist,
      album: 'Local Library',
    };
  }
}
