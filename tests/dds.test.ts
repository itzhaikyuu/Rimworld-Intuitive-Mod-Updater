import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeDds, encodePng } from '../electron/dds';

/** Builds a 4x4 DXT1 file whose single block is one solid colour. */
function makeDxt1(color: number): Buffer {
  const header = Buffer.alloc(128);
  header.writeUInt32LE(0x20534444, 0); // "DDS "
  header.writeUInt32LE(124, 4); // dwSize
  header.writeUInt32LE(0x1007, 8); // caps | height | width | pixelformat
  header.writeUInt32LE(4, 12); // height
  header.writeUInt32LE(4, 16); // width
  header.writeUInt32LE(8, 20); // pitch / linear size
  header.writeUInt32LE(1, 28); // mip maps
  header.writeUInt32LE(32, 76); // pixel format size
  header.writeUInt32LE(0x4, 80); // DDPF_FOURCC
  header.writeUInt32LE(0x31545844, 84); // "DXT1"
  header.writeUInt32LE(0x1000, 108); // DDSCAPS_TEXTURE

  const block = Buffer.alloc(8);
  block.writeUInt16LE(color, 0);
  block.writeUInt16LE(0, 2);
  block.writeUInt32LE(0, 4); // every pixel uses colour 0
  return Buffer.concat([header, block]);
}

test('a DXT1 block decodes to its colour', () => {
  const image = decodeDds(makeDxt1(0xffff)); // white
  assert.ok(image);
  assert.equal(image.width, 4);
  assert.equal(image.height, 4);
  assert.deepEqual([...image.rgba.subarray(0, 4)], [255, 255, 255, 255]);
  const green = decodeDds(makeDxt1(0x07e0)); // pure green
  assert.ok(green);
  assert.deepEqual([...green.rgba.subarray(0, 4)], [0, 255, 0, 255]);
});

test('a non-DDS buffer is refused instead of decoded as garbage', () => {
  assert.equal(decodeDds(Buffer.from('not a dds file at all')), null);
  const headerOnly = Buffer.alloc(128);
  headerOnly.writeUInt32LE(0x20534444, 0);
  assert.equal(decodeDds(headerOnly), null);
});

test('the PNG encoder writes a readable RGBA image', () => {
  const rgba = Buffer.alloc(4 * 4 * 4, 255);
  const png = encodePng(4, 4, rgba);
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  // IHDR starts after the signature, the length field and the "IHDR" tag.
  assert.equal(png.readUInt32BE(16), 4);
  assert.equal(png.readUInt32BE(20), 4);
  assert.equal(png[24], 8); // bit depth
  assert.equal(png[25], 6); // colour type RGBA
});
