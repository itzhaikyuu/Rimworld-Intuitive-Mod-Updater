import fsp from 'node:fs/promises';
import path from 'node:path';
import { decodeDds, encodePng } from './dds';

/**
 * Finds textures provided by more than one installed mod.
 *
 * RimWorld loads the last mod's copy, so two mods shipping the same texture is
 * the classic "my retexture does nothing" / "wrong icon" cause. This only
 * reports: nothing is moved or deleted.
 *
 * No Electron imports, so the matching rules are unit tested with plain Node.
 */

const TEXTURE_EXTENSIONS = new Set(['.png', '.dds', '.psd', '.tga']);
const MAX_DEPTH = 8;

/** Only formats Chromium can draw get a data URL; dds, tga and psd cannot. */
const PREVIEW_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
};

/** A full-size retexture can be tens of megabytes; a preview does not need it. */
const MAX_PREVIEW_BYTES = 6 * 1024 * 1024;
/** DDS is decoded to a PNG, so the source can be a little larger than a PNG. */
const MAX_DDS_BYTES = 32 * 1024 * 1024;

export interface TextureConflict {
  /** Path relative to a mod's Textures folder, lowercased, forward slashes. */
  path: string;
  /** Mod folders that provide this texture, in scan order. */
  mods: string[];
}

export interface TextureConflictReport {
  conflicts: TextureConflict[];
  modsScanned: number;
  texturesScanned: number;
  /** True when a cap stopped the scan, so the list may be incomplete. */
  truncated: boolean;
}

async function collectTextures(
  dir: string,
  relative: string,
  depth: number,
  out: string[],
  budget: { left: number }
): Promise<void> {
  if (depth > MAX_DEPTH || budget.left <= 0) return;
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (budget.left <= 0) return;
    if (entry.name.startsWith('.')) continue;
    const next = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      await collectTextures(
        path.join(dir, entry.name),
        next,
        depth + 1,
        out,
        budget
      );
      continue;
    }
    if (!entry.isFile()) continue;
    if (!TEXTURE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    out.push(next.toLowerCase());
    budget.left -= 1;
  }
}

/** Every texture path under `<mod>/Textures`, keyed the way the game sees it. */
export async function listModTextures(
  modDir: string,
  budget: { left: number } = { left: 4000 }
): Promise<string[]> {
  const texturesDir = path.join(modDir, 'Textures');
  const found: string[] = [];
  await collectTextures(texturesDir, '', 0, found, budget);
  return found;
}

export interface TexturePreview {
  /** A data URL when the file exists and the app can draw it, otherwise null. */
  dataUrl: string | null;
  /** Lowercase extension without the dot, e.g. "dds". */
  ext: string;
  /** The file exists but is over the preview size cap. */
  tooLarge: boolean;
  /** No file matched the path, e.g. the mod was removed since the scan. */
  missing: boolean;
}

/**
 * Turns the report's relative path (lowercased) back into a real file on disk.
 *
 * The scan groups textures case-insensitively, so the stored path is lowercase
 * and does not match the file on a case-sensitive filesystem. Each folder level
 * is matched without case here instead of trusting the stored spelling.
 */
export async function findTextureFile(
  modsFolderPath: string,
  folder: string,
  relativePath: string
): Promise<string | null> {
  if (!folder || /[\\/]/.test(folder) || folder === '.' || folder === '..') {
    return null;
  }
  const root = path.resolve(modsFolderPath, folder, 'Textures');
  const segments = relativePath.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  let current = root;
  for (const segment of segments) {
    if (segment === '.' || segment === '..') return null;
    let entries: string[];
    try {
      entries = await fsp.readdir(current);
    } catch {
      return null;
    }
    const match = entries.find(
      (name) => name.toLowerCase() === segment.toLowerCase()
    );
    if (!match) return null;
    current = path.join(current, match);
  }
  // Symlinks and odd names must not let a path escape the mod's Textures folder.
  const resolved = path.resolve(current);
  if (!resolved.startsWith(root + path.sep)) return null;
  try {
    const stat = await fsp.stat(resolved);
    if (!stat.isFile()) return null;
  } catch {
    return null;
  }
  return resolved;
}

/** One texture read for the conflict preview, as a data URL Chromium can draw. */
export async function readTexturePreview(params: {
  modsFolderPath: string;
  folder: string;
  relativePath: string;
}): Promise<TexturePreview> {
  const ext = path.extname(params.relativePath).replace('.', '').toLowerCase();
  const file = await findTextureFile(
    params.modsFolderPath,
    params.folder,
    params.relativePath
  );
  if (!file) return { dataUrl: null, ext, tooLarge: false, missing: true };

  // .dds is not something Chromium draws, so it is decoded and re-encoded as a
  // PNG here. Anything else the decoder cannot read stays imageless.
  if (ext === 'dds') {
    try {
      const stat = await fsp.stat(file);
      if (stat.size > MAX_DDS_BYTES) {
        return { dataUrl: null, ext, tooLarge: true, missing: false };
      }
      const image = decodeDds(await fsp.readFile(file));
      if (!image) return { dataUrl: null, ext, tooLarge: false, missing: false };
      const png = encodePng(image.width, image.height, image.rgba);
      return {
        dataUrl: `data:image/png;base64,${png.toString('base64')}`,
        ext,
        tooLarge: false,
        missing: false,
      };
    } catch {
      return { dataUrl: null, ext, tooLarge: false, missing: true };
    }
  }

  const mime = PREVIEW_MIME[`.${ext}`];
  if (!mime) return { dataUrl: null, ext, tooLarge: false, missing: false };
  try {
    const stat = await fsp.stat(file);
    if (stat.size > MAX_PREVIEW_BYTES) {
      return { dataUrl: null, ext, tooLarge: true, missing: false };
    }
    const bytes = await fsp.readFile(file);
    return {
      dataUrl: `data:${mime};base64,${bytes.toString('base64')}`,
      ext,
      tooLarge: false,
      missing: false,
    };
  } catch {
    return { dataUrl: null, ext, tooLarge: false, missing: true };
  }
}

export async function scanTextureConflicts(params: {
  modsFolderPath: string;
  maxTextures?: number;
}): Promise<TextureConflictReport> {
  const budget = { left: params.maxTextures ?? 80000 };
  let entries;
  try {
    entries = await fsp.readdir(params.modsFolderPath, { withFileTypes: true });
  } catch {
    return { conflicts: [], modsScanned: 0, texturesScanned: 0, truncated: false };
  }

  const owners = new Map<string, string[]>();
  let modsScanned = 0;
  let texturesScanned = 0;
  let truncated = false;

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    if (budget.left <= 0) {
      truncated = true;
      break;
    }
    const textures = await listModTextures(
      path.join(params.modsFolderPath, entry.name),
      budget
    );
    if (textures.length === 0) continue;
    modsScanned += 1;
    texturesScanned += textures.length;
    for (const texture of textures) {
      const list = owners.get(texture);
      if (list) {
        if (!list.includes(entry.name)) list.push(entry.name);
      } else {
        owners.set(texture, [entry.name]);
      }
    }
  }

  const conflicts: TextureConflict[] = [];
  for (const [texture, mods] of owners) {
    if (mods.length > 1) conflicts.push({ path: texture, mods });
  }
  conflicts.sort((a, b) => a.path.localeCompare(b.path));

  return { conflicts, modsScanned, texturesScanned, truncated };
}
