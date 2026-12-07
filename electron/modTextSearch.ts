import fsp from 'node:fs/promises';
import path from 'node:path';

/**
 * Text search across the mods folder — the "which mod defines this def?" tool.
 *
 * Kept free of Electron imports so the matching rules can be tested with plain
 * Node. Only text files are read: textures and assemblies would make a scan of
 * a 300-mod library crawl, and no one searches a DDS for a def name.
 */

/** Files worth reading. Everything else in a mod folder is binary or huge. */
const TEXT_EXTENSIONS = new Set([
  '.xml',
  '.txt',
  '.json',
  '.csv',
  '.yaml',
  '.yml',
  '.md',
  '.cs',
]);

/** Folders that never hold searchable text and are always large. */
const SKIPPED_DIRS = new Set([
  'textures',
  'sounds',
  'audio',
  'assemblies',
  'shaders',
  'source',
  '.git',
  '.github',
]);

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_DEPTH = 5;

export interface ModTextMatch {
  /** Mod folder name, the key the mod list uses. */
  folder: string;
  /** Path inside the mod folder, with forward slashes. */
  file: string;
  /** 1-based line number. */
  line: number;
  /** The matching line, trimmed and clipped for display. */
  text: string;
}

export interface ModTextSearchResult {
  query: string;
  matches: ModTextMatch[];
  scannedFiles: number;
  /** True when a cap stopped the scan early, so the list is partial. */
  truncated: boolean;
}

/** One trimmed, length-capped line per hit, with its 1-based line number. */
export function findTextMatches(
  text: string,
  query: string,
  limit = 40
): { line: number; text: string }[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const found: { line: number; text: string }[] = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.toLowerCase().includes(needle)) continue;
    const trimmed = line.trim();
    found.push({
      line: index + 1,
      text: trimmed.length > 240 ? `${trimmed.slice(0, 240)}…` : trimmed,
    });
    if (found.length >= limit) break;
  }
  return found;
}

async function collectTextFiles(
  dir: string,
  depth: number,
  out: string[],
  budget: { files: number }
): Promise<void> {
  if (depth > MAX_DEPTH || budget.files <= 0) return;
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (budget.files <= 0) return;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIPPED_DIRS.has(entry.name.toLowerCase())) continue;
      await collectTextFiles(full, depth + 1, out, budget);
      continue;
    }
    if (!entry.isFile()) continue;
    if (!TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    out.push(full);
    budget.files -= 1;
  }
}

/**
 * Walks each mod folder looking for the query. Bottoms out on caps instead of
 * running forever: a broad term across a large library still returns promptly
 * and says the result is partial.
 */
export async function searchModsText(params: {
  modsFolderPath: string;
  query: string;
  maxMatches?: number;
  maxFiles?: number;
  maxMatchesPerMod?: number;
}): Promise<ModTextSearchResult> {
  const query = params.query.trim();
  const maxMatches = params.maxMatches ?? 200;
  const maxFiles = params.maxFiles ?? 6000;
  const maxMatchesPerMod = params.maxMatchesPerMod ?? 20;

  if (query.length < 2) {
    return { query, matches: [], scannedFiles: 0, truncated: false };
  }

  let entries;
  try {
    entries = await fsp.readdir(params.modsFolderPath, { withFileTypes: true });
  } catch {
    return { query, matches: [], scannedFiles: 0, truncated: false };
  }

  const budget = { files: maxFiles };
  const matches: ModTextMatch[] = [];
  let scannedFiles = 0;
  let truncated = false;

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    if (matches.length >= maxMatches) {
      truncated = true;
      break;
    }
    const modDir = path.join(params.modsFolderPath, entry.name);
    const files: string[] = [];
    await collectTextFiles(modDir, 0, files, budget);
    if (budget.files <= 0) truncated = true;

    let perMod = 0;
    for (const file of files) {
      if (perMod >= maxMatchesPerMod || matches.length >= maxMatches) {
        truncated = true;
        break;
      }
      let stat;
      try {
        stat = await fsp.stat(file);
      } catch {
        continue;
      }
      if (stat.size > MAX_FILE_BYTES) continue;
      let text;
      try {
        text = await fsp.readFile(file, 'utf-8');
      } catch {
        continue;
      }
      scannedFiles += 1;
      const hits = findTextMatches(text, query, maxMatchesPerMod - perMod);
      for (const hit of hits) {
        matches.push({
          folder: entry.name,
          file: path
            .relative(modDir, file)
            .split(path.sep)
            .join('/'),
          line: hit.line,
          text: hit.text,
        });
        perMod += 1;
      }
    }
  }

  return { query, matches, scannedFiles, truncated };
}
