import zlib from 'node:zlib';

/**
 * Minimal DDS reader for the texture previews.
 *
 * RimWorld retextures are often shipped as .dds, which Chromium cannot draw.
 * Only the top mip is decoded, and only the formats mods actually use:
 * DXT1/2/3/5 (BC1/2/3) and uncompressed RGB/RGBA. The result is re-encoded as
 * a PNG in the main process, so the renderer handles one familiar format.
 */

export interface DecodedImage {
  width: number;
  height: number;
  /** RGBA, row-major, no padding. */
  rgba: Buffer;
}

const DDS_MAGIC = 0x20534444; // "DDS "
const DDPF_FOURCC = 0x4;
const DDPF_RGB = 0x40;
const DDPF_ALPHAPIXELS = 0x1;
const HEADER_BYTES = 128;
const MAX_SIDE = 8192;

const FOURCC_DXT1 = 0x31545844; // DXT1
const FOURCC_DXT2 = 0x32545844;
const FOURCC_DXT3 = 0x33545844;
const FOURCC_DXT4 = 0x34545844;
const FOURCC_DXT5 = 0x35545844;

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}

function rgb565Color(value: number): [number, number, number] {
  const r = (value >> 11) & 0x1f;
  const g = (value >> 5) & 0x3f;
  const b = value & 0x1f;
  return [
    Math.round((r * 255) / 31),
    Math.round((g * 255) / 63),
    Math.round((b * 255) / 31),
  ];
}

function mix(
  a: readonly number[],
  b: readonly number[],
  aw: number,
  bw: number,
  div: number
): [number, number, number] {
  return [
    clampByte((a[0] * aw + b[0] * bw) / div),
    clampByte((a[1] * aw + b[1] * bw) / div),
    clampByte((a[2] * aw + b[2] * bw) / div),
  ];
}

/** BC1/BC2/BC3 colour block: 4x4 pixels with two RGB565 endpoints. */
function decodeColorBlock(
  data: Buffer,
  offset: number,
  out: Buffer,
  width: number,
  height: number,
  blockX: number,
  blockY: number,
  forceFourColors: boolean,
  /** False for BC2/BC3, whose alpha comes from their own block. */
  writeAlpha = true
): void {
  const c0 = data.readUInt16LE(offset);
  const c1 = data.readUInt16LE(offset + 2);
  const indices = data.readUInt32LE(offset + 4);
  const [r0, g0, b0] = rgb565Color(c0);
  const [r1, g1, b1] = rgb565Color(c1);
  const colors: Array<[number, number, number, number]> = [
    [r0, g0, b0, 255],
    [r1, g1, b1, 255],
  ];
  const four = forceFourColors || c0 > c1;
  if (four) {
    colors.push([...mix(colors[0], colors[1], 2, 1, 3), 255]);
    colors.push([...mix(colors[0], colors[1], 1, 2, 3), 255]);
  } else {
    colors.push([...mix(colors[0], colors[1], 1, 1, 2), 255]);
    colors.push([0, 0, 0, 0]);
  }

  for (let y = 0; y < 4; y += 1) {
    const py = blockY + y;
    if (py >= height) break;
    for (let x = 0; x < 4; x += 1) {
      const px = blockX + x;
      if (px >= width) continue;
      const index = (indices >> (2 * (y * 4 + x))) & 0x3;
      const color = colors[index];
      const target = (py * width + px) * 4;
      out[target] = color[0];
      out[target + 1] = color[1];
      out[target + 2] = color[2];
      if (writeAlpha) out[target + 3] = color[3];
    }
  }
}

/** BC2 alpha: 4 bits per pixel, always opaque-interpolated. */
function decodeExplicitAlphaBlock(
  data: Buffer,
  offset: number,
  out: Buffer,
  width: number,
  height: number,
  blockX: number,
  blockY: number
): void {
  for (let y = 0; y < 4; y += 1) {
    const py = blockY + y;
    if (py >= height) break;
    const row = data.readUInt16LE(offset + y * 2);
    for (let x = 0; x < 4; x += 1) {
      const px = blockX + x;
      if (px >= width) continue;
      const nibble = (row >> (4 * x)) & 0xf;
      out[(py * width + px) * 4 + 3] = nibble * 17;
    }
  }
}

/** BC3 alpha: two endpoints plus 3-bit indices, no alpha block in BC1. */
function decodeInterpolatedAlphaBlock(
  data: Buffer,
  offset: number,
  out: Buffer,
  width: number,
  height: number,
  blockX: number,
  blockY: number
): void {
  const a0 = data[offset];
  const a1 = data[offset + 1];
  const alphas = [a0, a1];
  if (a0 > a1) {
    for (let i = 1; i <= 6; i += 1) {
      alphas.push(clampByte(((7 - i) * a0 + i * a1) / 7));
    }
  } else {
    for (let i = 1; i <= 4; i += 1) {
      alphas.push(clampByte(((5 - i) * a0 + i * a1) / 5));
    }
    alphas.push(0, 255);
  }

  const bits = data.readUIntLE(offset + 2, 6);
  for (let y = 0; y < 4; y += 1) {
    const py = blockY + y;
    if (py >= height) break;
    for (let x = 0; x < 4; x += 1) {
      const px = blockX + x;
      if (px >= width) continue;
      const shift = 3 * (y * 4 + x);
      const index = Number((BigInt(bits) >> BigInt(shift)) & 0x7n);
      out[(py * width + px) * 4 + 3] = alphas[index] ?? 255;
    }
  }
}

function decodeUncompressed(
  data: Buffer,
  offset: number,
  width: number,
  height: number,
  bitsPerPixel: number,
  masks: { r: number; g: number; b: number; a: number },
  pitch: number
): DecodedImage | null {
  if (bitsPerPixel !== 32 && bitsPerPixel !== 24) return null;
  const bytesPerPixel = bitsPerPixel / 8;
  const rowBytes = pitch > 0 ? pitch : width * bytesPerPixel;
  const rgba = Buffer.alloc(width * height * 4);
  const shiftOf = (mask: number) => {
    if (mask === 0) return 0;
    let shift = 0;
    while (((mask >> shift) & 1) === 0 && shift < 32) shift += 1;
    return shift;
  };
  const maxOf = (mask: number) => (mask === 0 ? 0 : mask >>> shiftOf(mask));
  const shifts = {
    r: shiftOf(masks.r),
    g: shiftOf(masks.g),
    b: shiftOf(masks.b),
    a: shiftOf(masks.a),
  };
  const max = {
    r: maxOf(masks.r),
    g: maxOf(masks.g),
    b: maxOf(masks.b),
    a: maxOf(masks.a),
  };

  if (data.length < offset + rowBytes * height) return null;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const source = offset + y * rowBytes + x * bytesPerPixel;
      let value = 0;
      for (let i = 0; i < bytesPerPixel; i += 1) {
        value |= data[source + i] << (8 * i);
      }
      const target = (y * width + x) * 4;
      rgba[target] = max.r
        ? clampByte(((value & masks.r) >>> shifts.r) * (255 / max.r))
        : 0;
      rgba[target + 1] = max.g
        ? clampByte(((value & masks.g) >>> shifts.g) * (255 / max.g))
        : 0;
      rgba[target + 2] = max.b
        ? clampByte(((value & masks.b) >>> shifts.b) * (255 / max.b))
        : 0;
      rgba[target + 3] =
        masks.a && max.a
          ? clampByte(((value & masks.a) >>> shifts.a) * (255 / max.a))
          : 255;
    }
  }
  return { width, height, rgba };
}

/** Decodes a DDS file to RGBA, or returns null for a format we do not read. */
export function decodeDds(bytes: Buffer): DecodedImage | null {
  if (bytes.length < HEADER_BYTES) return null;
  if (bytes.readUInt32LE(0) !== DDS_MAGIC) return null;
  const height = bytes.readUInt32LE(12);
  const width = bytes.readUInt32LE(16);
  const pitch = bytes.readUInt32LE(20);
  if (width === 0 || height === 0 || width > MAX_SIDE || height > MAX_SIDE) {
    return null;
  }
  const pixelFlags = bytes.readUInt32LE(80);
  const fourCC = bytes.readUInt32LE(84);
  const bitsPerPixel = bytes.readUInt32LE(88);
  const masks = {
    r: bytes.readUInt32LE(92),
    g: bytes.readUInt32LE(96),
    b: bytes.readUInt32LE(100),
    a: bytes.readUInt32LE(104),
  };
  const data = bytes.subarray(HEADER_BYTES);

  if (pixelFlags & DDPF_FOURCC) {
    const isDxt1 = fourCC === FOURCC_DXT1;
    const isDxt2or3 = fourCC === FOURCC_DXT2 || fourCC === FOURCC_DXT3;
    const isDxt4or5 = fourCC === FOURCC_DXT4 || fourCC === FOURCC_DXT5;
    if (!isDxt1 && !isDxt2or3 && !isDxt4or5) return null;

    const rgba = Buffer.alloc(width * height * 4, 0);
    const blockBytes = isDxt1 ? 8 : 16;
    const blockWidth = Math.ceil(width / 4);
    const blockHeight = Math.ceil(height / 4);
    for (let by = 0; by < blockHeight; by += 1) {
      for (let bx = 0; bx < blockWidth; bx += 1) {
        const offset = (by * blockWidth + bx) * blockBytes;
        if (offset + blockBytes > data.length) break;
        const blockX = bx * 4;
        const blockY = by * 4;
        if (isDxt2or3) {
          decodeColorBlock(
            data,
            offset + 8,
            rgba,
            width,
            height,
            blockX,
            blockY,
            true,
            false
          );
          decodeExplicitAlphaBlock(data, offset, rgba, width, height, blockX, blockY);
        } else if (isDxt4or5) {
          decodeColorBlock(
            data,
            offset + 8,
            rgba,
            width,
            height,
            blockX,
            blockY,
            true,
            false
          );
          decodeInterpolatedAlphaBlock(
            data,
            offset,
            rgba,
            width,
            height,
            blockX,
            blockY
          );
        } else {
          // DXT1 is one bit of alpha at most, which RimWorld textures never use
          // for sprites, so the transparent-colour case is enough.
          decodeColorBlock(data, offset, rgba, width, height, blockX, blockY, false);
        }
      }
    }
    return { width, height, rgba };
  }

  if (!(pixelFlags & DDPF_RGB)) return null;
  void DDPF_ALPHAPIXELS;
  return decodeUncompressed(
    data,
    0,
    width,
    height,
    bitsPerPixel,
    masks,
    pitch
  );
}

// ---------------------------------------------------------------------------
// PNG encoder: zlib is already available, and the alternative is shipping an
// image library just to wrap RGBA in a container Chromium reads.
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, payload: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(payload.length, 0);
  const typeAndPayload = Buffer.concat([Buffer.from(type, 'latin1'), payload]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndPayload), 0);
  return Buffer.concat([length, typeAndPayload, crc]);
}

/** Encodes RGBA pixels as an 8-bit RGB(A) PNG buffer. */
export function encodePng(width: number, height: number, rgba: Buffer): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // colour type: RGBA
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
