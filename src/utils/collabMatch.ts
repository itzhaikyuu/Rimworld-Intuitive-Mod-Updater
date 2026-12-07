/**
 * Matching a pack's mod to a repository in the FCP or ESCP GitHub organization.
 *
 * A pack records only what RimWorld knows: a mod name and a package id. The
 * Collaboration Project names its repositories after the mod, but not always
 * the same way: the pack says `FCP - Power Armors` and the repository is
 * `FCP-Power-Armor`, the pack says `FCP - The Enclave` and the repository is
 * `FCP-Enclave`. So both sides are reduced to a set of keys: punctuation is
 * dropped, a leading "the" is ignored, the project prefix is optional, and a
 * trailing plural is optional.
 *
 * It is still a guess until the cloned About.xml is read, which is why the
 * installer checks the package id before keeping anything.
 */

export interface CollabRepoCandidate {
  /** Which project the repository belongs to, for display. */
  project: 'FCP' | 'ESCP';
  repo: string;
  branch: string;
  cloneUrl: string;
}

const IGNORED_TOKENS = new Set(['the']);

export function normalizeModKey(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Every key a name or repository can be recognized by.
 *
 * `FCP - Power Armors` yields `fcppowerarmors`, `powerarmors`, and the
 * singular forms, which is what makes it meet `FCP-Power-Armor`.
 */
export function keyVariants(value: string): string[] {
  const tokens = String(value ?? '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .filter((token) => !IGNORED_TOKENS.has(token));
  if (tokens.length === 0) return [];

  const keys = new Set<string>();
  keys.add(tokens.join(''));
  if (
    tokens.length > 1 &&
    (tokens[0] === 'fcp' || tokens[0] === 'escp')
  ) {
    keys.add(tokens.slice(1).join(''));
  }

  for (const key of [...keys]) {
    // Only the last word is treated as a possible plural.
    const match = /^([a-z0-9]*?)([a-z]{4,})s$/.exec(key);
    if (match) keys.add(`${match[1]}${match[2]}`);
  }
  return [...keys];
}

/** The useful keys for one pack mod, best first. */
export function modMatchKeys(mod: {
  name: string;
  packageId: string;
}): string[] {
  const keys = [...keyVariants(mod.name)];
  // The whole package id, never just its last segment: a pack mod called
  // `other.animals` must not be answered with FCP-Animals.
  keys.push(...keyVariants(mod.packageId));
  return [...new Set(keys)];
}

/**
 * The repository a pack mod most likely comes from, or null.
 *
 * The display name is compared first, then the package id (`fcp.animals` and
 * `FCP-Animals` reduce to the same keys). Segments of a package id are never
 * compared on their own, because `other.animals` would then match an unrelated
 * repository.
 */
export function matchCollabRepo(
  mod: { name: string; packageId: string },
  repos: CollabRepoCandidate[]
): CollabRepoCandidate | null {
  const byKey = new Map<string, CollabRepoCandidate>();
  for (const repo of repos) {
    for (const key of keyVariants(repo.repo)) {
      if (key && !byKey.has(key)) byKey.set(key, repo);
    }
  }
  for (const key of modMatchKeys(mod)) {
    const hit = byKey.get(key);
    if (hit) return hit;
  }
  return null;
}
