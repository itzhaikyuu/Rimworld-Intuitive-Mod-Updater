/**
 * Which active mods need a given mod.
 *
 * RimWorld only reports a missing dependency when the game starts, so switching
 * a mod off in a list looks harmless until the next launch fails. The installed
 * mods carry their About.xml dependency list, so the reverse answer — "what
 * breaks if this goes" — can be given in the list itself.
 */

/** The part of an installed mod this needs. */
export interface DependencyCarrier {
  folder: string;
  name: string;
  packageId: string;
  enabled: boolean;
  /**
   * Declared dependencies. The scan writes each one as
   * `"Display Name (author.package.id)"` or
   * `"Display Name (author.package.id · 123456789)"`, so the package id is read
   * back out of the text.
   */
  dependencies?: readonly string[];
}

/**
 * `"Harmony (brrainz.harmony · 2009463077)"` → `brrainz.harmony`.
 * A plain package id is returned as it is.
 */
export function packageIdFromDependency(text: string): string {
  const value = text.trim().toLowerCase();
  if (!value) return '';
  const parenthesized = value.match(/\(([^)]*)\)/);
  if (parenthesized) {
    const inside = parenthesized[1].split('·')[0].trim();
    return inside;
  }
  return value;
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Display names of the enabled mods that declare `targetPackageId` as a
 * dependency. The target is never listed as needing itself, because several
 * mods name their own package id in their dependency block. Names are sorted
 * and de-duplicated, so one mod listed twice counts once.
 */
export function activeModsRequiring(
  targetPackageId: string,
  mods: readonly DependencyCarrier[]
): string[] {
  const target = normalize(targetPackageId);
  if (!target) return [];

  const names = new Set<string>();
  for (const mod of mods) {
    if (!mod.enabled) continue;
    if (normalize(mod.packageId) === target) continue;
    const wants = (mod.dependencies ?? []).some(
      (dependency) => packageIdFromDependency(dependency) === target
    );
    if (wants) names.add(mod.name.trim() || mod.folder);
  }

  return [...names].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );
}

/**
 * Splits a long list into the names that fit on one menu line and a remainder
 * count, so the row never grows the menu.
 */
export function summarizeRequiredBy(
  names: readonly string[],
  max = 3
): { names: string[]; more: number } {
  const visible = names.slice(0, Math.max(0, max));
  return { names: visible, more: Math.max(0, names.length - visible.length) };
}
