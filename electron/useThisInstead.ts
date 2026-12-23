import rawReplacements from '../data/useThisInstead.json';
import { gameLineFromVersion } from './loadOrderCheck';

/**
 * "Use This Instead" replacement suggestions.
 *
 * The community maintains a list of mods that have a newer replacement: a
 * continued version, a fixed fork, or a successor by another author. The list
 * ships with RIMU as a snapshot (data/useThisInstead.json, from the
 * emipa606/UseThisInstead project, MIT) and is only ever read here: nothing
 * in this module installs, removes or switches a mod.
 *
 * Matching is deliberately narrow. A Workshop mod is matched by its Workshop
 * id, never by its name. A local mod (no Workshop id) may match by its
 * packageId, but only when the old and new mods use different packageIds,
 * because a replaced mod and its replacement often keep the same id and then
 * the id alone cannot tell which one is installed.
 */

export interface ReplacementRule {
  oldWorkshopId: string;
  oldName: string;
  oldAuthor: string;
  oldPackageId: string;
  newWorkshopId: string;
  newName: string;
  newAuthor: string;
  newPackageId: string;
  oldVersions: string[];
  newVersions: string[];
}

export interface ReplacementCandidateMod {
  folder: string;
  name: string;
  packageId: string;
  workshopId?: string;
  enabled: boolean;
}

export interface ReplacementSuggestion {
  installedFolder: string;
  installedName: string;
  installedPackageId: string;
  installedWorkshopId: string;
  enabled: boolean;
  replacementName: string;
  replacementAuthor: string;
  replacementPackageId: string;
  replacementWorkshopId: string;
  replacementVersions: string[];
  alreadyInstalled: boolean;
}

function cleanText(value: unknown): string {
  return typeof value === 'string'
    ? value.trim()
    : value === null || value === undefined
      ? ''
      : String(value).trim();
}

function cleanVersions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.map(cleanText).filter(Boolean)));
}

/** A real Steam Workshop id: 5 to 12 digits and nothing else. */
export function isWorkshopId(value: unknown): boolean {
  return /^\d{5,12}$/.test(cleanText(value));
}

function workshopId(value: unknown): string {
  const text = cleanText(value);
  return isWorkshopId(text) ? text : '';
}

/**
 * Accepts the raw replacements file (or a single test list) and returns only
 * usable rules. A rule without a new name, or without any way to reach the
 * replacement, is dropped instead of producing a dead suggestion.
 */
export function normalizeReplacementRules(input: unknown): ReplacementRule[] {
  const container = input as { rules?: unknown; replacements?: unknown } | null;
  const list: unknown[] = Array.isArray(input)
    ? input
    : Array.isArray(container?.rules)
      ? (container!.rules as unknown[])
      : Array.isArray(container?.replacements)
        ? (container!.replacements as unknown[])
        : [];

  const rules: ReplacementRule[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const source = item as Record<string, unknown>;
    const rule: ReplacementRule = {
      oldWorkshopId: workshopId(source.oldWorkshopId),
      oldName: cleanText(source.oldName),
      oldAuthor: cleanText(source.oldAuthor),
      oldPackageId: cleanText(source.oldPackageId),
      newWorkshopId: workshopId(source.newWorkshopId),
      newName: cleanText(source.newName),
      newAuthor: cleanText(source.newAuthor),
      newPackageId: cleanText(source.newPackageId),
      oldVersions: cleanVersions(source.oldVersions),
      newVersions: cleanVersions(source.newVersions),
    };
    if (!rule.newName) continue;
    if (!rule.newWorkshopId && !rule.newPackageId) continue;
    const key = [
      rule.oldWorkshopId.toLowerCase(),
      rule.oldPackageId.toLowerCase(),
      rule.newWorkshopId,
      rule.newName.toLowerCase(),
    ].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    rules.push(rule);
  }
  return rules;
}

let bundledCache: ReplacementRule[] | null = null;

/** The replacement list that ships with the app, parsed once. */
export function bundledReplacementRules(): ReplacementRule[] {
  if (!bundledCache) bundledCache = normalizeReplacementRules(rawReplacements);
  return bundledCache;
}

/**
 * Whether a replacement is any use on this game version. A replacement that
 * does not list the installed game line is not suggested: the database marks
 * which lines each side supports, and offering a 1.6-only fork to a 1.5 game
 * is the exact mistake this check exists to avoid. No declared versions, or
 * an unknown game version, means "do not hide it".
 */
export function supportsGameLine(
  versions: readonly string[],
  gameLine?: string
): boolean {
  const line = gameLine ? gameLineFromVersion(gameLine) : '';
  if (!line || versions.length === 0) return true;
  return versions.some((version) => gameLineFromVersion(version) === line);
}

function pushRule(
  map: Map<string, ReplacementRule[]>,
  key: string,
  rule: ReplacementRule
): void {
  const list = map.get(key);
  if (list) list.push(rule);
  else map.set(key, [rule]);
}

export function findReplacementSuggestions(params: {
  mods: readonly ReplacementCandidateMod[];
  rules: readonly ReplacementRule[];
  /** Installed game version, e.g. `1.6.4109 rev435`. */
  gameLine?: string;
}): ReplacementSuggestion[] {
  const byWorkshop = new Map<string, ReplacementRule[]>();
  const byPackage = new Map<string, ReplacementRule[]>();
  for (const rule of params.rules) {
    if (rule.oldWorkshopId) pushRule(byWorkshop, rule.oldWorkshopId, rule);
    const oldPackage = rule.oldPackageId.trim().toLowerCase();
    if (oldPackage) pushRule(byPackage, oldPackage, rule);
  }

  const installedWorkshops = new Set<string>();
  const installedPackages = new Set<string>();
  for (const mod of params.mods) {
    const workshop = workshopId(mod.workshopId) || workshopId(mod.folder);
    if (workshop) installedWorkshops.add(workshop);
    const packageId = (mod.packageId ?? '').trim().toLowerCase();
    if (packageId) installedPackages.add(packageId);
  }

  const suggestions: ReplacementSuggestion[] = [];
  const seen = new Set<string>();

  for (const mod of params.mods) {
    const workshop = workshopId(mod.workshopId) || workshopId(mod.folder);
    const packageId = (mod.packageId ?? '').trim().toLowerCase();

    let candidates: ReplacementRule[] = [];
    if (workshop) {
      candidates = byWorkshop.get(workshop) ?? [];
    } else if (packageId) {
      candidates = (byPackage.get(packageId) ?? []).filter(
        (rule) =>
          rule.oldPackageId.trim().toLowerCase() !==
          rule.newPackageId.trim().toLowerCase()
      );
    }

    for (const rule of candidates) {
      if (!supportsGameLine(rule.newVersions, params.gameLine)) continue;

      // The replacement itself can appear as the "old" side of another rule.
      // Never tell the user to replace a mod with itself.
      if (rule.newWorkshopId && workshop === rule.newWorkshopId) continue;

      const newPackage = rule.newPackageId.trim().toLowerCase();
      const samePackageId =
        rule.oldPackageId.trim().toLowerCase() === newPackage;
      const alreadyInstalled =
        (rule.newWorkshopId !== '' &&
          installedWorkshops.has(rule.newWorkshopId)) ||
        (!samePackageId &&
          newPackage !== '' &&
          installedPackages.has(newPackage));

      const key = `${mod.folder}|${rule.newWorkshopId}|${newPackage}`;
      if (seen.has(key)) continue;
      seen.add(key);

      suggestions.push({
        installedFolder: mod.folder,
        installedName: mod.name || mod.folder,
        installedPackageId: mod.packageId,
        installedWorkshopId: workshop,
        enabled: Boolean(mod.enabled),
        replacementName: rule.newName,
        replacementAuthor: rule.newAuthor,
        replacementPackageId: rule.newPackageId,
        replacementWorkshopId: rule.newWorkshopId,
        replacementVersions: rule.newVersions,
        alreadyInstalled,
      });
    }
  }

  return suggestions.sort(
    (a, b) =>
      Number(b.enabled) - Number(a.enabled) ||
      a.installedName.localeCompare(b.installedName, undefined, {
        sensitivity: 'base',
      }) ||
      a.replacementName.localeCompare(b.replacementName, undefined, {
        sensitivity: 'base',
      })
  );
}

/** `1.0 – 1.5` for a version list; used in the plain-text copy list. */
export function versionRangeText(versions: readonly string[]): string {
  if (versions.length === 0) return '';
  const sorted = [...versions].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return sorted.length === 1 ? sorted[0] : `${sorted[0]} – ${sorted[sorted.length - 1]}`;
}
