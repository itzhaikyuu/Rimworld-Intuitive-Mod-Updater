import type { MainTab } from '../types/mods';

/**
 * Tab order for the main navigation.
 *
 * The tabs can be dragged into any order the user likes; this keeps that order
 * sane across builds: unknown ids from an older/newer version are dropped,
 * duplicates are collapsed, and a tab that was not in the stored order (a newly
 * added one) is appended instead of disappearing.
 */

export const DEFAULT_NAV_ORDER: MainTab[] = [
  'updater',
  'downloader',
  'downloaded',
  'textures',
  'troubleshooting',
  'fcp',
  'escp',
  'instances',
  'shared',
  'git',
];

export function isMainTab(value: unknown): value is MainTab {
  return (
    typeof value === 'string' &&
    (DEFAULT_NAV_ORDER as readonly string[]).includes(value)
  );
}

export function sanitizeNavOrder(raw: unknown): MainTab[] {
  const seen = new Set<MainTab>();
  const order: MainTab[] = [];
  if (Array.isArray(raw)) {
    for (const value of raw) {
      if (!isMainTab(value) || seen.has(value)) continue;
      seen.add(value);
      order.push(value);
    }
  }
  for (const id of DEFAULT_NAV_ORDER) {
    if (!seen.has(id)) order.push(id);
  }
  return order;
}

/** Sorts a visible tab list by the saved order, leaving unknown ids last. */
export function orderNavItems<T extends { id: MainTab }>(
  items: T[],
  order: MainTab[]
): T[] {
  const rank = new Map(order.map((id, index) => [id, index]));
  return [...items].sort(
    (a, b) =>
      (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length)
  );
}

/**
 * Moves one tab inside the list the user can actually see. Tabs hidden by the
 * current mode keep their relative place after the visible ones.
 */
export function moveNavItem(
  visibleIds: MainTab[],
  fullOrder: MainTab[],
  id: MainTab,
  targetIndex: number
): MainTab[] {
  const from = visibleIds.indexOf(id);
  if (from === -1) return sanitizeNavOrder(fullOrder);
  const nextVisible = [...visibleIds];
  nextVisible.splice(from, 1);
  const clamped = Math.max(0, Math.min(targetIndex, nextVisible.length));
  nextVisible.splice(clamped, 0, id);
  const rest = sanitizeNavOrder(fullOrder).filter(
    (entry) => !nextVisible.includes(entry)
  );
  return [...nextVisible, ...rest];
}
