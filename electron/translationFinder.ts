import type { Dirent } from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { gameLanguageForAppLanguage } from '../src/utils/gameLanguage';

export { gameLanguageForAppLanguage };

/**
 * Translation finder.
 *
 * RimWorld mods ship their own translations in `Languages/<Language>/` folders
 * (Keyed and DefInjected XML). This module reads which language folders an
 * installed mod actually has, so the user can see which of their mods speak
 * their language and search the Workshop for the rest.
 *
 * A folder only counts when it holds at least one non-empty XML file. An empty
 * `Languages/Russian` folder left behind by a template is not a translation.
 */

export interface RimWorldLanguage {
  folder: string;
  label: string;
}

/** RimWorld's built-in language folders, with names a player recognises. */
export const RIMWORLD_LANGUAGES: RimWorldLanguage[] = [
  { folder: 'English', label: 'English' },
  { folder: 'ChineseSimplified', label: 'Chinese (Simplified)' },
  { folder: 'ChineseTraditional', label: 'Chinese (Traditional)' },
  { folder: 'Czech', label: 'Czech' },
  { folder: 'Danish', label: 'Danish' },
  { folder: 'Dutch', label: 'Dutch' },
  { folder: 'Estonian', label: 'Estonian' },
  { folder: 'Finnish', label: 'Finnish' },
  { folder: 'French', label: 'French' },
  { folder: 'German', label: 'German' },
  { folder: 'Greek', label: 'Greek' },
  { folder: 'Hungarian', label: 'Hungarian' },
  { folder: 'Italian', label: 'Italian' },
  { folder: 'Japanese', label: 'Japanese' },
  { folder: 'Korean', label: 'Korean' },
  { folder: 'Norwegian', label: 'Norwegian' },
  { folder: 'Polish', label: 'Polish' },
  { folder: 'Portuguese', label: 'Portuguese' },
  { folder: 'PortugueseBrazilian', label: 'Portuguese (Brazil)' },
  { folder: 'Romanian', label: 'Romanian' },
  { folder: 'Russian', label: 'Russian' },
  { folder: 'Slovak', label: 'Slovak' },
  { folder: 'Spanish', label: 'Spanish' },
  { folder: 'SpanishLatin', label: 'Spanish (Latin America)' },
  { folder: 'Swedish', label: 'Swedish' },
  { folder: 'Thai', label: 'Thai' },
  { folder: 'Turkish', label: 'Turkish' },
  { folder: 'Ukrainian', label: 'Ukrainian' },
  { folder: 'Vietnamese', label: 'Vietnamese' },
];

const KNOWN_FOLDERS = new Map(
  RIMWORLD_LANGUAGES.map((language) => [language.folder.toLowerCase(), language.folder])
);

/**
 * `russian` -> `Russian`. Known RimWorld folders get their exact casing; an
 * unknown custom folder is kept as written so nothing is hidden.
 */
export function normalizeLanguageFolder(name: string): string {
  const trimmed = (name ?? '').trim();
  if (!trimmed) return '';
  return KNOWN_FOLDERS.get(trimmed.toLowerCase()) ?? trimmed;
}

/** A readable name for a language folder, e.g. `ChineseSimplified` -> `Chinese (Simplified)`. */
export function languageLabel(folder: string): string {
  const normalized = normalizeLanguageFolder(folder);
  return (
    RIMWORLD_LANGUAGES.find((language) => language.folder === normalized)?.label ??
    normalized
  );
}

/** True when the folder holds at least one non-empty XML file, one level deep. */
async function folderHasXml(dir: string): Promise<boolean> {
  let entries: Dirent[];
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const entry of entries) {
    if (entry.isFile() && /\.xml$/i.test(entry.name)) {
      const stat = await fsp.stat(path.join(dir, entry.name)).catch(() => null);
      if (stat && stat.size > 0) return true;
    } else if (entry.isDirectory()) {
      const nestedDir = path.join(dir, entry.name);
      const nested: Dirent[] = await fsp
        .readdir(nestedDir, { withFileTypes: true })
        .catch(() => []);
      for (const child of nested) {
        if (!child.isFile() || !/\.xml$/i.test(child.name)) continue;
        const stat = await fsp.stat(path.join(nestedDir, child.name)).catch(() => null);
        if (stat && stat.size > 0) return true;
      }
    }
  }
  return false;
}

/** Language folders a mod actually ships, sorted by folder name. */
export async function scanModLanguageFolders(modDir: string): Promise<string[]> {
  const languagesRoot = path.join(modDir, 'Languages');
  let entries: Dirent[] = [];
  try {
    entries = await fsp.readdir(languagesRoot, { withFileTypes: true });
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const entry of entries) {
    const raw = String(entry.name);
    if (!entry.isDirectory()) continue;
    const name = normalizeLanguageFolder(raw);
    if (!name || found.includes(name)) continue;
    if (await folderHasXml(path.join(languagesRoot, raw))) found.push(name);
  }
  return found.sort((a, b) => a.localeCompare(b));
}

export interface TranslationModInput {
  folder: string;
  name: string;
  packageId: string;
  enabled: boolean;
  isDlc?: boolean;
  isCore?: boolean;
  languages: string[];
}

export interface TranslationCoverageRow {
  folder: string;
  name: string;
  packageId: string;
  enabled: boolean;
  languages: string[];
  hasLanguage: boolean;
}

export interface TranslationCoverage {
  language: string;
  total: number;
  translated: number;
  rows: TranslationCoverageRow[];
}

/**
 * One row per installed mod for the chosen language. Switched-on mods come
 * first, and among equals the ones still missing the language come first,
 * because those are the ones the user is looking for.
 */
export function buildTranslationCoverage(
  mods: readonly TranslationModInput[],
  language: string
): TranslationCoverage {
  const wanted = normalizeLanguageFolder(language);
  const rows: TranslationCoverageRow[] = mods
    .filter((mod) => !mod.isDlc && !mod.isCore)
    .map((mod) => ({
      folder: mod.folder,
      name: mod.name || mod.folder,
      packageId: mod.packageId,
      enabled: Boolean(mod.enabled),
      languages: mod.languages,
      hasLanguage:
        wanted !== '' &&
        mod.languages.some(
          (entry) => entry.toLowerCase() === wanted.toLowerCase()
        ),
    }));

  rows.sort(
    (a, b) =>
      Number(b.enabled) - Number(a.enabled) ||
      Number(a.hasLanguage) - Number(b.hasLanguage) ||
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  );

  return {
    language: wanted,
    total: rows.length,
    translated: rows.filter((row) => row.hasLanguage).length,
    rows,
  };
}
