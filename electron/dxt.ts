/**
 * DDS writer for the built-in texture compression.
 *
 * Each 4x4 block gets two 16-bit endpoints and 2-bit (colour) or 3-bit (alpha)
 * indices, the same shape TODDS-style tools write. Blocks are fit with a range
 * fit: it is not the highest quality encoder, but it is fast, dependency-free
 * and fine for RimWorld sprites at 512-1024 px.
 *
 * No Electron imports here, so the encoder is unit tested with plain Node.
 */

export type DdsFormat = 'dxt1' | 'dxt5';

export interface RgbaImage {
  width: number;
  height: number;
  rgba: Buffer;
}

interface Block {
  /** 16 RGB triples, row-major inside the block. */
  colors: Array<[number, number, number]>;
  /** 16 alpha values, same order. */
  alphas: number[];
}

export function readBlock(image: RgbaImage, x0: number, y0: number): Block {
  const colors: Array<[number, number, number]> = [];
  const alphas: number[] = [];
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      // Blocks at the edge repeat the last row/column.
      const px = Math.min(image.width - 1, x0 + x);
      const py = Math.min(image.height - 1, y0 + y);
      const offset = (py * image.width + px) * 4;
      colors.push([
        image.rgba[offset],
        image.rgba[offset + 1],
        image.rgba[offset + 2],
      ]);
      alphas.push(image.rgba[offset + 3]);
    }
  }
  return { colors, alphas };
}

function to565(r: number, g: number, b: number): number {
  return ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
}

function from565(value: number): [number, number, number] {
  const r = (value >> 11) & 0x1f;
  const g = (value >> 5) & 0x3f;
  const b = value & 0x1f;
  return [(r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2)];
}

function distance(
  a: readonly [number, number, number],
  b: readonly [number, number, number]
): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

function mix(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  weightA: number,
  weightB: number,
  div: number
): [number, number, number] {
  return [
    Math.round((a[0] * weightA + b[0] * weightB) / div),
    Math.round((a[1] * weightA + b[1] * weightB) / div),
    Math.round((a[2] * weightA + b[2] * weightB) / div),
  ];
}

/** Colour half of a DXT block: 8 bytes of two RGB565 endpoints plus indices. */
function encodeColorBlock(block: Block, allowTransparency: boolean): Buffer {
  const out = Buffer.alloc(8);
  const min: [number, number, number] = [255, 255, 255];
  const max: [number, number, number] = [0, 0, 0];
  for (const color of block.colors) {
    for (let i = 0; i < 3; i += 1) {
      if (color[i] < min[i]) min[i] = color[i];
      if (color[i] > max[i]) max[i] = color[i];
    }
  }

  // Pull the endpoints slightly inwards so the interpolated colours sit closer
  // to the block's real colours instead of straddling them.
  const low: [number, number, number] = [0, 0, 0];
  const high: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i += 1) {
    const span = max[i] - min[i];
    const inset = span > 8 ? Math.floor(span / 16) : 0;
    low[i] = Math.min(255, min[i] + inset);
    high[i] = Math.max(0, max[i] - inset);
  }

  const transparent = allowTransparency && block.alphas.some((a) => a < 128);
  let c0 = to565(high[0], high[1], high[2]);
  let c1 = to565(low[0], low[1], low[2]);
  if (transparent) {
    // DXT1 signals 1-bit alpha by ordering c0 <= c1.
    if (c0 > c1) [c0, c1] = [c1, c0];
  } else if (c0 < c1) {
    [c0, c1] = [c1, c0];
  }

  const p0 = from565(c0);
  const p1 = from565(c1);
  const palette: Array<[number, number, number]> = [p0, p1];
  if (transparent) {
    palette.push(mix(p0, p1, 1, 1, 2));
  } else {
    palette.push(mix(p0, p1, 2, 1, 3));
    palette.push(mix(p0, p1, 1, 2, 3));
  }

  let indices = 0;
  for (let i = 0; i < 16; i += 1) {
    let best = 0;
    if (transparent && block.alphas[i] < 128) {
      best = 3;
    } else {
      let bestDistance = Number.POSITIVE_INFINITY;
      for (let p = 0; p < palette.length; p += 1) {
        const d = distance(block.colors[i], palette[p]);
        if (d < bestDistance) {
          bestDistance = d;
          best = p;
        }
      }
    }
    indices += best * 2 ** (2 * i);
  }

  out.writeUInt16LE(c0, 0);
  out.writeUInt16LE(c1, 2);
  out.writeUInt32LE(indices >>> 0, 4);
  return out;
}

/** Alpha half of a DXT5 block: two 8-bit endpoints plus 3-bit indices. */
function encodeAlphaBlock(alphas: number[]): Buffer {
  const out = Buffer.alloc(8);
  let a0 = Math.max(...alphas);
  let a1 = Math.min(...alphas);
  if (a0 === a1) {
    // Equal endpoints would pick the 6-value mode; keep it simple and valid.
    a1 = a0 > 0 ? a0 - 1 : 0;
    if (a0 < a1) [a0, a1] = [a1, a0];
  }
  if (a0 < a1) [a0, a1] = [a1, a0];

  const palette = [a0, a1];
  if (a0 > a1) {
    for (let i = 1; i <= 6; i += 1) {
      palette.push(Math.round(((7 - i) * a0 + i * a1) / 7));
    }
  } else {
    for (let i = 1; i <= 4; i += 1) {
      palette.push(Math.round(((5 - i) * a0 + i * a1) / 5));
    }
    palette.push(0, 255);
  }

  let indices = 0;
  for (let i = 0; i < 16; i += 1) {
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let p = 0; p < 8; p += 1) {
      const d = Math.abs(alphas[i] - palette[p]);
      if (d < bestDistance) {
        bestDistance = d;
        best = p;
      }
    }
    indices += best * 2 ** (3 * i);
  }

  out[0] = a0;
  out[1] = a1;
  out.writeUIntLE(indices, 2, 6);
  return out;
}

function blocksAcross(size: number): number {
  return Math.max(1, Math.ceil(size / 4));
}

/** Encodes the whole image as BC1 (DXT1) blocks. */
export function encodeBc1(image: RgbaImage): Buffer {
  const bx = blocksAcross(image.width);
  const by = blocksAcross(image.height);
  const out = Buffer.alloc(bx * by * 8);
  for (let y = 0; y < by; y += 1) {
    for (let x = 0; x < bx; x += 1) {
      const block = readBlock(image, x * 4, y * 4);
      encodeColorBlock(block, true).copy(out, (y * bx + x) * 8);
    }
  }
  return out;
}

/** Encodes the whole image as BC3 (DXT5) blocks: alpha block + colour block. */
export function encodeBc3(image: RgbaImage): Buffer {
  const bx = blocksAcross(image.width);
  const by = blocksAcross(image.height);
  const out = Buffer.alloc(bx * by * 16);
  for (let y = 0; y < by; y += 1) {
    for (let x = 0; x < bx; x += 1) {
      const block = readBlock(image, x * 4, y * 4);
      const offset = (y * bx + x) * 16;
      encodeAlphaBlock(block.alphas).copy(out, offset);
      encodeColorBlock(block, false).copy(out, offset + 8);
    }
  }
  return out;
}

/** Box-filtered half-size copy, used to build the mip chain. */
export function downscale(image: RgbaImage): RgbaImage {
  const width = Math.max(1, image.width >> 1);
  const height = Math.max(1, image.height >> 1);
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sx = x * 2;
      const sy = y * 2;
      const samples: number[][] = [];
      for (let dy = 0; dy < 2; dy += 1) {
        for (let dx = 0; dx < 2; dx += 1) {
          const px = Math.min(image.width - 1, sx + dx);
          const py = Math.min(image.height - 1, sy + dy);
          const offset = (py * image.width + px) * 4;
          samples.push([
            image.rgba[offset],
            image.rgba[offset + 1],
            image.rgba[offset + 2],
            image.rgba[offset + 3],
          ]);
        }
      }
      const target = (y * width + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) {
        let sum = 0;
        for (const sample of samples) sum += sample[channel];
        rgba[target + channel] = Math.round(sum / samples.length);
      }
    }
  }
  return { width, height, rgba };
}

function pixelFormatFourCc(format: DdsFormat): number {
  // "DXT1" / "DXT5" as little-endian uint32.
  return format === 'dxt1' ? 0x31545844 : 0x35545844;
}

/** Writes a complete DDS file for the image, mips optional. */
export function encodeDds(
  image: RgbaImage,
  format: DdsFormat,
  mipmaps: boolean
): Buffer {
  const levels: RgbaImage[] = [image];
  if (mipmaps) {
    let current = image;
    while (current.width > 1 || current.height > 1) {
      current = downscale(current);
      levels.push(current);
    }
  }

  const encode = format === 'dxt1' ? encodeBc1 : encodeBc3;
  const chunks = levels.map((level) => encode(level));

  const header = Buffer.alloc(128);
  header.writeUInt32LE(0x20534444, 0); // "DDS "
  header.writeUInt32LE(124, 4); // dwSize
  const flags =
    0x1 | // caps
    0x2 | // height
    0x4 | // width
    0x1000 | // pixel format
    0x80000 | // linear size
    (levels.length > 1 ? 0x20000 : 0); // mip count
  header.writeUInt32LE(flags, 8);
  header.writeUInt32LE(image.height, 12);
  header.writeUInt32LE(image.width, 16);
  header.writeUInt32LE(chunks[0].length, 20); // top-level size
  header.writeUInt32LE(levels.length, 28);
  header.writeUInt32LE(32, 76); // pixel format size
  header.writeUInt32LE(0x4, 80); // DDPF_FOURCC
  header.writeUInt32LE(pixelFormatFourCc(format), 84);
  header.writeUInt32LE(
    0x1000 | (levels.length > 1 ? 0x8 | 0x400000 : 0), // texture (+ mipmap|complex)
    108
  );

  return Buffer.concat([header, ...chunks]);
}
