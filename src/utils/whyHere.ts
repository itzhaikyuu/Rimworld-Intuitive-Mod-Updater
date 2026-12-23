import { packageIdFromDependency } from './requiredBy';

/**
 * Why a mod sits where it does in the active load order.
 *
 * The sorter decides the position; this explains it from what the mods
 * declare: which dependencies have to load before it, which active mods need
 * it loaded first, and whether the current order already respects both.
 * Read-only, so the answer is the same list the sorter sees.
 */

export interface WhyHereMod {
  packageId: string;
  name: string;
  folder?: string;
  enabled: boolean;
  dependencies?: readonly string[];
}

export interface PlacementEntry {
  packageId: string;
  name: string;
  /** 1-based position in the active list, or 0 when not active. */
  position: number;
  /** True when the order already puts the mod on the right side. */
  ok: boolean;
}

export interface WhyHereResult {
  /** 1-based position in the active list, or 0 when the mod is off. */
  position: number;
  total: number;
  requires: PlacementEntry[];
  requiredBy: PlacementEntry[];
  /** Plain sentences about anything out of place. */
  problems: string[];
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

export function explainPlacement(
  packageId: string,
  activeOrder: readonly string[],
  mods: readonly WhyHereMod[]
): WhyHereResult {
  const target = normalize(packageId);
  const order = activeOrder.map(normalize);
  const total = order.length;
  const index = target ? order.indexOf(target) : -1;
  const position = index >= 0 ? index + 1 : 0;
  const mod = mods.find((entry) => normalize(entry.packageId) === target) ?? null;

  const positionOf = (id: string): number => {
    const at = order.indexOf(normalize(id));
    return at >= 0 ? at + 1 : 0;
  };
  const nameOf = (id: string): string =>
    mods.find((entry) => normalize(entry.packageId) === normalize(id))?.name ||
    id;

  const requires: PlacementEntry[] = [];
  const seenRequires = new Set<string>();
  for (const dependency of mod?.dependencies ?? []) {
    const depId = packageIdFromDependency(dependency);
    if (!depId || depId === target || seenRequires.has(depId)) continue;
    seenRequires.add(depId);
    const depPosition = positionOf(depId);
    requires.push({
      packageId: depId,
      name: nameOf(depId),
      position: depPosition,
      // A dependency that is not active cannot be checked against the order.
      ok: position === 0 || depPosition === 0 || depPosition < position,
    });
  }

  const requiredBy: PlacementEntry[] = [];
  for (const other of mods) {
    const otherId = normalize(other.packageId);
    if (!otherId || otherId === target) continue;
    const wants = (other.dependencies ?? []).some(
      (dependency) => packageIdFromDependency(dependency) === target
    );
    if (!wants) continue;
    const otherPosition = positionOf(otherId);
    requiredBy.push({
      packageId: otherId,
      name: other.name || other.folder || otherId,
      position: otherPosition,
      ok: position === 0 || otherPosition === 0 || otherPosition > position,
    });
  }
  requiredBy.sort((a, b) => {
    if (a.position === 0 && b.position === 0) return a.name.localeCompare(b.name);
    if (a.position === 0) return 1;
    if (b.position === 0) return -1;
    return a.position - b.position;
  });

  const problems: string[] = [];
  for (const entry of requires) {
    if (!entry.ok) {
      problems.push(
        `${entry.name} loads at #${entry.position}, after this mod. Move it above.`
      );
    }
  }
  for (const entry of requiredBy) {
    if (!entry.ok) {
      problems.push(
        `${entry.name} loads at #${entry.position}, before this mod. Move it below.`
      );
    }
  }

  return { position, total, requires, requiredBy, problems };
}
