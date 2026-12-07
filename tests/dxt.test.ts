import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeDds, downscale, type RgbaImage } from '../electron/dxt';
import { decodeDds } from '../electron/dds';

function solidImage(width: number, height: number, rgba: number[]): RgbaImage {
  const buffer = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    buffer[i * 4] = rgba[0];
    buffer[i * 4 + 1] = rgba[1];
    buffer[i * 4 + 2] = rgba[2];
    buffer[i * 4 + 3] = rgba[3];
  }
  return { width, height, rgba: buffer };
}

function expectNear(actual: number, expected: number, tolerance = 8) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected} ± ${tolerance}, got ${actual}`
  );
}

test('a solid image survives a DXT1 round trip', () => {
  const image = solidImage(16, 16, [200, 40, 40, 255]);
  const dds = encodeDds(image, 'dxt1', false);
  const decoded = decodeDds(dds);
  assert.ok(decoded);
  assert.equal(decoded.width, 16);
  assert.equal(decoded.height, 16);
  expectNear(decoded.rgba[0], 200);
  expectNear(decoded.rgba[1], 40);
  expectNear(decoded.rgba[2], 40);
  assert.equal(decoded.rgba[3], 255);
});

test('DXT5 keeps the alpha channel', () => {
  const image = solidImage(8, 8, [30, 120, 240, 60]);
  const dds = encodeDds(image, 'dxt5', false);
  const decoded = decodeDds(dds);
  assert.ok(decoded);
  expectNear(decoded.rgba[3], 60, 6);
  expectNear(decoded.rgba[0], 30);
  expectNear(decoded.rgba[2], 240);
});

test('mipmaps halve the size until one pixel and are all written', () => {
  const image = solidImage(8, 4, [10, 20, 30, 255]);
  const withoutMips = encodeDds(image, 'dxt1', false);
  const withMips = encodeDds(image, 'dxt1', true);
  assert.equal(withoutMips.readUInt32LE(28), 1);
  // 8x4 → 4x2 → 2x1 → 1x1 is four levels.
  assert.equal(withMips.readUInt32LE(28), 4);
  assert.ok(withMips.length > withoutMips.length);
  const decoded = decodeDds(withMips);
  assert.ok(decoded);
  assert.equal(decoded.width, 8);
  assert.equal(decoded.height, 4);
});

test('downscale averages the four source pixels', () => {
  const image = solidImage(2, 2, [100, 100, 100, 255]);
  image.rgba[0] = 0; // darken just one pixel of the first block
  const half = downscale(image);
  assert.equal(half.width, 1);
  assert.equal(half.height, 1);
  assert.equal(half.rgba[0], 75);
});

test('the header names the format and size', () => {
  const image = solidImage(4, 4, [1, 2, 3, 255]);
  const dxt1 = encodeDds(image, 'dxt1', false);
  const dxt5 = encodeDds(image, 'dxt5', false);
  assert.equal(dxt1.readUInt32LE(0), 0x20534444);
  assert.equal(dxt1.readUInt32LE(84), 0x31545844);
  assert.equal(dxt5.readUInt32LE(84), 0x35545844);
  assert.equal(dxt1.readUInt32LE(16), 4);
  assert.equal(dxt1.length, 128 + 8);
  assert.equal(dxt5.length, 128 + 16);
});
