export type BumpKind = 'patch' | 'minor' | 'major';

export const BUMP_KINDS: readonly BumpKind[] = ['patch', 'minor', 'major'];

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

export function parseVersion(value: string): [number, number, number] | null {
  const match = VERSION_PATTERN.exec(value.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function isValidVersion(value: string): boolean {
  return parseVersion(value) !== null;
}

export function bumpVersion(current: string, kind: BumpKind): string {
  const parsed = parseVersion(current);
  if (!parsed) {
    throw new Error(`Invalid current version "${current}".`);
  }
  if (!BUMP_KINDS.includes(kind)) {
    throw new Error(
      `Invalid bump kind "${kind}". Use one of: ${BUMP_KINDS.join(', ')}.`
    );
  }

  let [major, minor, patch] = parsed;
  if (kind === 'major') {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (kind === 'minor') {
    minor += 1;
    patch = 0;
  } else {
    patch += 1;
  }

  return `${major}.${minor}.${patch}`;
}

export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) {
    throw new Error(`Cannot compare invalid versions "${a}" and "${b}".`);
  }

  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) {
      return left[i] > right[i] ? 1 : -1;
    }
  }
  return 0;
}

export function isVersionGreater(candidate: string, current: string): boolean {
  return compareVersions(candidate, current) > 0;
}

/**
 * Resolves the version a release should use.
 *
 * Exactly one of `version` (explicit) or `bump` (default: patch) applies.
 */
export function resolveReleaseVersion(
  current: string,
  options: { bump?: BumpKind; version?: string } = {}
): string {
  if (options.version && options.bump) {
    throw new Error('Use either --version or --bump, not both.');
  }
  if (options.version) {
    if (!isValidVersion(options.version)) {
      throw new Error(`Invalid --version "${options.version}" (expected X.Y.Z).`);
    }
    return options.version.trim();
  }
  return bumpVersion(current, options.bump ?? 'patch');
}
