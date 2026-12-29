/**
 * Pure pixel-buffer background removal utilities (edge flood-fill + anti-aliased feathering + trim).
 * Safe to unit test in Node without DOM/Canvas APIs.
 */

export interface RgbaPixel {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function colorDistance(a: RgbaPixel, b: RgbaPixel): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Picks the dominant opaque border/corner color to treat as the logo background.
 */
export function detectCornerBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): RgbaPixel | null {
  if (width <= 0 || height <= 0) return null;
  const coords: Array<[number, number]> = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  const samples: RgbaPixel[] = [];
  for (const [x, y] of coords) {
    const idx = (y * width + x) * 4;
    if (data[idx + 3] > 20) {
      samples.push({ r: data[idx], g: data[idx + 1], b: data[idx + 2], a: data[idx + 3] });
    }
  }
  if (samples.length === 0) return null;

  // Pick the sample closest to the largest cluster of corner colors
  let best = samples[0];
  let bestScore = -1;
  for (const candidate of samples) {
    let score = 0;
    for (const other of samples) {
      if (colorDistance(candidate, other) <= 32) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

/**
 * Removes background pixels connected to the image edges via BFS flood-fill,
 * applying smooth alpha feathering on near-matching anti-aliased fringe pixels.
 * Returns a new Uint8ClampedArray plus the tight bounding box of remaining content.
 */
export function removeEdgeBackground(
  sourceData: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance = 46,
): {
  data: Uint8ClampedArray;
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
  removedCount: number;
} {
  const data = new Uint8ClampedArray(sourceData);
  const bg = detectCornerBackground(data, width, height);
  if (!bg) {
    return { data, bounds: null, removedCount: 0 };
  }

  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const hardCut = tolerance * 0.72;
  const softCut = tolerance * 1.35;

  const tryEnqueue = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const p = y * width + x;
    if (visited[p]) return;
    const idx = p * 4;
    if (data[idx + 3] <= 12) {
      visited[p] = 1;
      queue[tail++] = p;
      return;
    }
    const dist = colorDistance(
      { r: data[idx], g: data[idx + 1], b: data[idx + 2], a: data[idx + 3] },
      bg,
    );
    if (dist <= softCut) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    tryEnqueue(x, 0);
    tryEnqueue(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    tryEnqueue(0, y);
    tryEnqueue(width - 1, y);
  }

  let removedCount = 0;
  while (head < tail) {
    const p = queue[head++];
    const idx = p * 4;
    const origAlpha = data[idx + 3];
    if (origAlpha > 0) {
      const dist = colorDistance(
        { r: data[idx], g: data[idx + 1], b: data[idx + 2], a: origAlpha },
        bg,
      );
      if (dist <= hardCut) {
        data[idx + 3] = 0;
        removedCount += 1;
      } else if (dist <= softCut) {
        const factor = (dist - hardCut) / (softCut - hardCut);
        data[idx + 3] = Math.round(origAlpha * Math.max(0, Math.min(1, factor)));
        if (data[idx + 3] === 0) removedCount += 1;
      }
    }

    const x = p % width;
    const y = (p - x) / width;
    tryEnqueue(x - 1, y);
    tryEnqueue(x + 1, y);
    tryEnqueue(x, y - 1);
    tryEnqueue(x, y + 1);
  }

  // Compute tight bounding box of visible foreground pixels
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const bounds = maxX >= minX && maxY >= minY ? { minX, minY, maxX, maxY } : null;
  return { data, bounds, removedCount };
}

/**
 * Browser helper: loads an image URL or File/Blob, strips its solid edge background,
 * trims empty transparent padding, and returns a transparent PNG Blob.
 */
export async function stripLogoBackgroundToPngBlob(
  source: string | File | Blob,
  tolerance = 46,
): Promise<Blob> {
  const isUrl = typeof source === 'string';
  const objectUrl = isUrl ? source : URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      if (isUrl && /^https?:\/\//i.test(source)) {
        el.crossOrigin = 'anonymous';
      }
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read logo image for background removal.'));
      el.src = objectUrl;
    });

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) {
      throw new Error('Logo image has invalid dimensions.');
    }

    const maxDim = 640;
    const scale = Math.max(w, h) > maxDim ? maxDim / Math.max(w, h) : 1;
    const rw = Math.max(1, Math.round(w * scale));
    const rh = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = rw;
    canvas.height = rh;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas is not supported in this browser.');
    }
    ctx.clearRect(0, 0, rw, rh);
    ctx.drawImage(img, 0, 0, rw, rh);

    const imgData = ctx.getImageData(0, 0, rw, rh);
    const { data, bounds } = removeEdgeBackground(imgData.data, rw, rh, tolerance);
    const outImageData = new ImageData(new Uint8ClampedArray(data), rw, rh);
    ctx.putImageData(outImageData, 0, 0);

    let exportCanvas = canvas;
    if (bounds) {
      const bw = bounds.maxX - bounds.minX + 1;
      const bh = bounds.maxY - bounds.minY + 1;
      const pad = Math.round(Math.max(bw, bh) * 0.04);
      const cropped = document.createElement('canvas');
      cropped.width = bw + pad * 2;
      cropped.height = bh + pad * 2;
      const cctx = cropped.getContext('2d');
      if (cctx) {
        cctx.clearRect(0, 0, cropped.width, cropped.height);
        cctx.drawImage(canvas, bounds.minX, bounds.minY, bw, bh, pad, pad, bw, bh);
        exportCanvas = cropped;
      }
    }

    return await new Promise<Blob>((resolve, reject) => {
      exportCanvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to export transparent PNG.'));
        },
        'image/png',
      );
    });
  } finally {
    if (!isUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
