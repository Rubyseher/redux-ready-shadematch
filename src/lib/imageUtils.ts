/**
 * Downscale an image to a small JPEG data URL suitable for storing directly
 * on a Firestore document. A 240px JPEG at q0.7 lands around 10–25 KB, well
 * inside the 1 MiB per-document limit.
 *
 * Returns null if the canvas is tainted (cross-origin image) or 2D context
 * is unavailable — callers should treat the thumbnail as optional.
 */
export function createThumbnail(
  img: HTMLImageElement,
  maxSize = 240,
  quality = 0.7
): string | null {
  try {
    const longestEdge = Math.max(img.naturalWidth, img.naturalHeight);
    if (!longestEdge) return null;

    const scale = Math.min(1, maxSize / longestEdge);
    const width = Math.round(img.naturalWidth * scale);
    const height = Math.round(img.naturalHeight * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", quality);
  } catch {
    return null;
  }
}
