/**
 * Two-tier cover art resizing & caching helper.
 * - `thumb` tier: max 256px for lists, grids, and bottom player bar.
 * - `full` tier: max 1024px loaded on demand for Now Playing.
 * Avoids holding large base64 strings in memory or persisting them into state.json.
 */

export async function resizeImageBytes(
  rawBytes: Uint8Array,
  mime: string,
  maxDim: number,
): Promise<{ bytes: Uint8Array; ext: string; mime: string } | null> {
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') {
    return null;
  }
  try {
    const safeBytes = new Uint8Array(rawBytes.byteLength);
    safeBytes.set(rawBytes);
    const blob = new Blob([safeBytes], { type: mime || 'image/jpeg' });
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return null;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const outBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', maxDim <= 256 ? 0.82 : 0.88),
    );
    if (!outBlob) return null;
    const buf = new Uint8Array(await outBlob.arrayBuffer());
    return { bytes: buf, ext: 'webp', mime: 'image/webp' };
  } catch {
    return null;
  }
}

export async function bytesToBlobUrl(
  rawBytes: Uint8Array,
  mime: string,
  maxDim = 256,
): Promise<string> {
  const resized = await resizeImageBytes(rawBytes, mime, maxDim);
  const srcBytes = resized ? resized.bytes : rawBytes;
  const copy = new Uint8Array(srcBytes.byteLength);
  copy.set(srcBytes);
  const blob = new Blob([copy], { type: resized?.mime || mime || 'image/jpeg' });
  return URL.createObjectURL(blob);
}
