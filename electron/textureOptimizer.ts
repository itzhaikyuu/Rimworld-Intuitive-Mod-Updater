import fsp from 'node:fs/promises';
import path from 'node:path';
import { getActiveGameDataDir } from './linuxRuntime';
import { decodeDds } from './dds';
import { encodeDds, downscale, type RgbaImage } from './dxt';

/**
 * Batch texture optimization for whole mod sets.
 *
 * Each PNG is compressed to DDS (DXT1, or DXT5 when it has transparency). The
 * source PNG is kept next to the DDS unless "move originals to backup" is on,
 * and every file written is recorded so Rollback can undo the whole run.
 *
 * Small textures are left alone: below 64 px the memory saving is noise and
 * the DXT artifacts are most visible.
 */

export type OptimizeScope = 'all' | 'active';
export type MaxSize = 0 | 512 | 1024 | 2048;

export interface OptimizerManifest {
  /** Absolute paths of DDS files this tool wrote. */
  createdDds: string[];
  /** PNG files moved aside, with where they went. */
  backups: Array<{ original: string; backup: string }>;
  updatedAt: string;
}

export interface OptimizerScan {
  files: number;
  /** Bytes of the PNG files that would be converted. */
  pngBytes: number;
  /** DDS files already on disk, whether or not force-re-encode touches them. */
  existingDds: number;
  /** Textures skipped for being tiny or not a multiple of 4. */
  tooSmall: number;
  convertible: number;
}

export const OPTIMIZER_MANIFEST = 'texture-optimizer.json';
/** The last scan, so opening the tab does not start with nothing measured. */
export const OPTIMIZER_SCAN = 'texture-optimizer-scan.json';

export interface StoredOptimizerScan {
  /** The Mods folder the numbers were read from. */
  modsFolderPath: string;
  scope: 'all' | 'active';
  maxSize: MaxSize;
  forceReencode: boolean;
  scannedAt: string;
  scan: OptimizerScan;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** The saved scan, or null when there is none or it cannot be trusted. */
export async function readLastScan(dir: string): Promise<StoredOptimizerScan | null> {
  try {
    const raw = await fsp.readFile(path.join(dir, OPTIMIZER_SCAN), 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoredOptimizerScan>;
    const scan = parsed.scan as Partial<OptimizerScan> | undefined;
    if (!scan) return null;
    if (
      !isCount(scan.files) ||
      !isCount(scan.pngBytes) ||
      !isCount(scan.existingDds) ||
      !isCount(scan.tooSmall) ||
      !isCount(scan.convertible)
    ) {
      return null;
    }
    if (parsed.scope !== 'all' && parsed.scope !== 'active') return null;
    if (
      parsed.maxSize !== 0 &&
      parsed.maxSize !== 512 &&
      parsed.maxSize !== 1024 &&
      parsed.maxSize !== 2048
    ) {
      return null;
    }
    if (typeof parsed.forceReencode !== 'boolean') return null;
    return {
      modsFolderPath:
        typeof parsed.modsFolderPath === 'string' ? parsed.modsFolderPath : '',
      scope: parsed.scope,
      maxSize: parsed.maxSize,
      forceReencode: parsed.forceReencode,
      scannedAt: typeof parsed.scannedAt === 'string' ? parsed.scannedAt : '',
      scan: {
        files: scan.files,
        pngBytes: scan.pngBytes,
        existingDds: scan.existingDds,
        tooSmall: scan.tooSmall,
        convertible: scan.convertible,
      },
    };
  } catch {
    return null;
  }
}

export async function writeLastScan(
  dir: string,
  record: StoredOptimizerScan
): Promise<void> {
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(
    path.join(dir, OPTIMIZER_SCAN),
    JSON.stringify(record, null, 2),
    'utf-8'
  );
}

/** Drops the saved scan once the files it measured have changed. */
export async function clearLastScan(dir: string): Promise<void> {
  try {
    await fsp.unlink(path.join(dir, OPTIMIZER_SCAN));
  } catch {
    // Nothing saved is the same result as clearing it.
  }
}

export async function readManifest(dir: string): Promise<OptimizerManifest> {
  try {
    const raw = await fsp.readFile(path.join(dir, OPTIMIZER_MANIFEST), 'utf-8');
    const parsed = JSON.parse(raw) as Partial<OptimizerManifest>;
    return {
      createdDds: Array.isArray(parsed.createdDds)
        ? parsed.createdDds.filter((item): item is string => typeof item === 'string')
        : [],
      backups: Array.isArray(parsed.backups)
        ? parsed.backups.filter(
            (item): item is { original: string; backup: string } =>
              Boolean(item) &&
              typeof (item as { original?: unknown }).original === 'string' &&
              typeof (item as { backup?: unknown }).backup === 'string'
          )
        : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return { createdDds: [], backups: [], updatedAt: '' };
  }
}

export async function writeManifest(
  dir: string,
  manifest: OptimizerManifest
): Promise<void> {
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(
    path.join(dir, OPTIMIZER_MANIFEST),
    JSON.stringify({ ...manifest, updatedAt: new Date().toISOString() }, null, 2),
    'utf-8'
  );
}

/** Every texture file under the mods, keyed by whether it is a source or DDS. */
async function collectTextures(
  modsFolderPath: string,
  folders: string[]
): Promise<{ png: string[]; dds: string[] }> {
  const png: string[] = [];
  const dds: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        if (/\.png$/i.test(entry.name)) png.push(full);
        else if (/\.dds$/i.test(entry.name)) dds.push(full);
      }
    }
  };
  for (const folder of folders) {
    if (!folder || /[\\/]/.test(folder) || folder === '..') continue;
    await walk(path.join(modsFolderPath, folder, 'Textures'));
  }
  return { png, dds };
}

function isConvertible(width: number, height: number): boolean {
  return width >= 64 && height >= 64 && width % 4 === 0 && height % 4 === 0;
}

async function decodeWithElectron(file: string): Promise<RgbaImage | null> {
  const { nativeImage } = await import('electron');
  const image = nativeImage.createFromPath(file);
  if (image.isEmpty()) return null;
  const { width, height } = image.getSize();
  if (!width || !height) return null;
  const bgra = image.toBitmap();
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const source = i * 4;
    rgba[source] = bgra[source + 2];
    rgba[source + 1] = bgra[source + 1];
    rgba[source + 2] = bgra[source];
    rgba[source + 3] = bgra[source + 3];
  }
  return { width, height, rgba };
}

/** Halves the image until both sides fit the limit. */
export function limitSize(image: RgbaImage, maxSize: MaxSize): RgbaImage {
  if (maxSize === 0) return image;
  let current = image;
  while (current.width > maxSize && current.height > maxSize) {
    current = downscale(current);
  }
  return current;
}

function hasTransparency(image: RgbaImage): boolean {
  for (let i = 3; i < image.rgba.length; i += 4) {
    if (image.rgba[i] < 255) return true;
  }
  return false;
}

/**
 * Width and height straight out of the PNG header. A scan only needs the size,
 * and reading 24 bytes per file is thousands of times cheaper than decoding
 * every image through nativeImage.
 */
export async function readPngSize(
  file: string
): Promise<{ width: number; height: number } | null> {
  let handle;
  try {
    handle = await fsp.open(file, 'r');
    const header = Buffer.alloc(24);
    const { bytesRead } = await handle.read(header, 0, 24, 0);
    if (bytesRead < 24) return null;
    if (header.readUInt32BE(0) !== 0x89504e47) return null;
    if (header.readUInt32BE(4) !== 0x0d0a1a0a) return null;
    if (header.toString('ascii', 12, 16) !== 'IHDR') return null;
    return {
      width: header.readUInt32BE(16),
      height: header.readUInt32BE(20),
    };
  } catch {
    return null;
  } finally {
    await handle?.close().catch(() => {});
  }
}

export async function scanTextures(params: {
  modsFolderPath: string;
  folders: string[];
  forceReencode?: boolean;
}): Promise<OptimizerScan> {
  const { png, dds } = await collectTextures(params.modsFolderPath, params.folders);
  const scan: OptimizerScan = {
    files: png.length,
    pngBytes: 0,
    existingDds: dds.length,
    tooSmall: 0,
    convertible: 0,
  };
  for (const file of png) {
    const size = await readPngSize(file);
    if (!size || !isConvertible(size.width, size.height)) {
      scan.tooSmall += 1;
      continue;
    }
    scan.convertible += 1;
    const stat = await fsp.stat(file).catch(() => null);
    if (stat) scan.pngBytes += stat.size;
  }
  return scan;
}

export interface OptimizeResult {
  converted: number;
  skipped: number;
  bytesBefore: number;
  bytesAfter: number;
  errors: string[];
}

export async function optimizeTextures(params: {
  modsFolderPath: string;
  folders: string[];
  maxSize?: MaxSize;
  forceReencode?: boolean;
  backupOriginals?: boolean;
  backupRoot: string;
  manifestDir: string;
  decode?: (file: string) => Promise<RgbaImage | null>;
  onProgress?: (done: number, total: number) => void;
}): Promise<OptimizeResult> {
  const result: OptimizeResult = {
    converted: 0,
    skipped: 0,
    bytesBefore: 0,
    bytesAfter: 0,
    errors: [],
  };
  const existing = await readManifest(params.manifestDir);
  const manifest: OptimizerManifest = {
    createdDds: [...existing.createdDds],
    backups: [...existing.backups],
    updatedAt: '',
  };
  const decode = params.decode ?? decodeWithElectron;
  const { png, dds } = await collectTextures(params.modsFolderPath, params.folders);
  const sources = params.forceReencode ? [...png, ...dds] : png;
  const total = sources.length;
  // A PNG and its DDS share one target. Convert each target once, so the
  // force-re-encode pass cannot overwrite what the PNG pass just produced.
  const written = new Set<string>();

  for (let index = 0; index < total; index += 1) {
    const file = sources[index];
    params.onProgress?.(index, total);
    const target = file.replace(/\.(png|dds)$/i, '.dds');
    if (written.has(target)) {
      result.skipped += 1;
      continue;
    }
    let image: RgbaImage | null = null;
    try {
      if (/\.dds$/i.test(file)) {
        image = decodeDds(await fsp.readFile(file));
      } else {
        image = await decode(file);
      }
    } catch {
      image = null;
    }
    if (!image || !isConvertible(image.width, image.height)) {
      result.skipped += 1;
      continue;
    }

    const sized = limitSize(image, params.maxSize ?? 0);
    const format = hasTransparency(sized) ? 'dxt5' : 'dxt1';
    let ddsBytes: Buffer;
    try {
      ddsBytes = encodeDds(sized, format, true);
    } catch (err) {
      result.skipped += 1;
      result.errors.push(`${path.basename(file)}: ${(err as Error).message}`);
      continue;
    }

    try {
      const before = await fsp.stat(file).catch(() => null);
      // Re-encoding a DDS that was already there, or writing over one that a
      // PNG conversion produced earlier, would otherwise lose the old file
      // with no way back. Keep a copy for Rollback.
      const overwriting = await fsp.stat(target).catch(() => null);
      const relative = path.relative(params.modsFolderPath, target);
      const preserved = path.join(params.backupRoot, `${relative}.orig`);
      if (
        overwriting &&
        !manifest.backups.some((entry) => entry.backup === preserved)
      ) {
        await fsp.mkdir(path.dirname(preserved), { recursive: true });
        await fsp.copyFile(target, preserved);
        manifest.backups.push({ original: target, backup: preserved });
      }
      await fsp.writeFile(target, ddsBytes);
      written.add(target);
      if (!manifest.createdDds.includes(target)) manifest.createdDds.push(target);
      result.converted += 1;
      result.bytesBefore += before?.size ?? 0;
      result.bytesAfter += ddsBytes.length;

      if (params.backupOriginals && /\.png$/i.test(file)) {
        const relative = path.relative(params.modsFolderPath, file);
        const backup = path.join(params.backupRoot, relative);
        await fsp.mkdir(path.dirname(backup), { recursive: true });
        await fsp.rename(file, backup);
        manifest.backups.push({ original: file, backup });
      }
    } catch (err) {
      result.skipped += 1;
      result.errors.push(`${path.basename(file)}: ${(err as Error).message}`);
    }
  }

  params.onProgress?.(total, total);
  await writeManifest(params.manifestDir, manifest);
  return result;
}

/** Removes every DDS this tool wrote and puts backed-up PNGs back. */
export async function rollbackTextures(params: {
  manifestDir: string;
}): Promise<{ removed: number; restored: number; errors: string[] }> {
  const manifest = await readManifest(params.manifestDir);
  const errors: string[] = [];
  let removed = 0;
  let restored = 0;
  for (const file of manifest.createdDds) {
    try {
      await fsp.unlink(file);
      removed += 1;
    } catch {
      // Already gone is a success for rollback purposes.
    }
  }
  for (const entry of manifest.backups) {
    try {
      await fsp.mkdir(path.dirname(entry.original), { recursive: true });
      await fsp.rename(entry.backup, entry.original);
      restored += 1;
    } catch (err) {
      errors.push(`${path.basename(entry.original)}: ${(err as Error).message}`);
    }
  }
  await writeManifest(params.manifestDir, {
    createdDds: [],
    backups: [],
    updatedAt: '',
  });
  return { removed, restored, errors };
}

/** RimWorld's own caches, which sit next to the game's save data. */
export function gameCachePaths(
  homeDir: string,
  platform: NodeJS.Platform = process.platform
): { texture: string; shader: string } {
  // Same folder per platform as RimWorld itself uses for Config and Saves.
  const api = platform === 'win32' ? path.win32 : path.posix;
  let rimworld: string;
  if (platform === 'win32') {
    rimworld = api.join(
      homeDir,
      'AppData',
      'LocalLow',
      'Ludeon Studios',
      'RimWorld by Ludeon Studios'
    );
  } else if (platform === 'darwin') {
    rimworld = api.join(homeDir, 'Library', 'Application Support', 'RimWorld');
  } else {
    // Follows Proton/Wine: the Windows game keeps its caches in the prefix.
    rimworld = getActiveGameDataDir('linux', homeDir);
  }
  return {
    texture: api.join(rimworld, 'TextureCache'),
    shader: api.join(rimworld, 'ShaderCache'),
  };
}
