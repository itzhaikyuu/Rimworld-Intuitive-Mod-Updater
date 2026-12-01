/**
 * Which mod manager owns a new instance.
 *
 * Kept free of Electron imports so it can be unit tested without booting the
 * app, the same way `configMerge.ts` is.
 *
 * RIMU sorts and manages instances itself now, so having RimSort installed no
 * longer means new instances are created inside RimSort's folder. RimSort and
 * RimPy remain available, but only as explicit choices; 'auto' means standalone.
 */

export type InstanceBackend = 'rimsort' | 'rimpy' | 'standalone';

export function resolveInstanceBackend(
  requested: 'auto' | InstanceBackend,
  rimSortPresent: boolean
): InstanceBackend {
  if (requested === 'rimsort') return rimSortPresent ? 'rimsort' : 'standalone';
  if (requested === 'rimpy') return 'rimpy';
  return 'standalone';
}
