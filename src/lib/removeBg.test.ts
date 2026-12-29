import test from 'node:test';
import assert from 'node:assert/strict';
import { removeEdgeBackground } from './removeBg';

test('removes solid dark #141414 outer background while preserving green logo pixels', () => {
  const w = 10;
  const h = 10;
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const isCenter = x >= 3 && x <= 6 && y >= 3 && y <= 6;
      buf[i] = isCenter ? 43 : 20;      // R: green vs #141414
      buf[i + 1] = isCenter ? 255 : 20; // G
      buf[i + 2] = isCenter ? 0 : 20;   // B
      buf[i + 3] = 255;                 // A
    }
  }

  const { data, bounds, removedCount } = removeEdgeBackground(buf, w, h, 46);
  // Corners must now be fully transparent
  assert.equal(data[3], 0);
  assert.equal(data[(9 * w + 9) * 4 + 3], 0);
  // Center green pixel remains fully opaque
  assert.equal(data[(4 * w + 4) * 4 + 3], 255);
  assert.ok(removedCount > 0);
  assert.deepEqual(bounds, { minX: 3, minY: 3, maxX: 6, maxY: 6 });
});

test('keeps dark interior enclosed inside an opaque ring', () => {
  const w = 9;
  const h = 9;
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const onRing =
        x >= 2 && x <= 6 && y >= 2 && y <= 6 && (x === 2 || x === 6 || y === 2 || y === 6);
      buf[i] = onRing ? 255 : 18;
      buf[i + 1] = onRing ? 255 : 18;
      buf[i + 2] = onRing ? 255 : 18;
      buf[i + 3] = 255;
    }
  }

  const { data } = removeEdgeBackground(buf, w, h, 40);
  // Outer corner removed
  assert.equal(data[3], 0);
  // Ring kept
  assert.equal(data[(2 * w + 4) * 4 + 3], 255);
  // Enclosed center dark pixel kept intact
  assert.equal(data[(4 * w + 4) * 4 + 3], 255);
});
