/**
 * RimWorld version compatibility for installed mods.
 *
 * RimWorld ships one major.minor line at a time (1.6, 1.7, ...). About.xml only
 * tells us which lines a mod was published for; it cannot prove whether a mod
 * loads on another line. So this module never claims a mod "does not work":
 * it reports the newest declared version and, when the running game is a newer
 * line, a warning that the mod was not published for it.
 */

export type ModCompatLevel = 'current' | 'behind' | 'newer' | 'unknown';

export interface ModCompatInfo {
  level: ModCompatLevel;
  /**
   * Version shown on the badge: the running game line when the mod supports
   * it, otherwise the newest line the mod declares. Empty when unknown.
   */
  latest: string;
  /** Every line the mod declares, oldest first, for the details panel. */
  declared: string[];
  /** Warning sentence; empty when there is nothing to warn about. */
  warning: string;
}

interface MinorVersion {
  major: number;
  minor: number;
  key: number;
  short: string;
}

function parseMinor(raw: string | undefined | null): MinorVersion | null {
  const match = /(\d{1,2})\.(\d{1,2})/.exec(raw ?? '');
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  return { major, minor, key: major * 1000 + minor, short: `${major}.${minor}` };
}

/** Trims a full version ("1.7.5005 rev1082") to the game line ("1.7"). */
export function gameVersionLine(version: string | undefined | null): string {
  return parseMinor(version)?.short ?? '';
}

export function modCompat(
  supportedVersions: string[],
  gameVersion: string | undefined | null
): ModCompatInfo {
  const parsed = (supportedVersions ?? [])
    .map(parseMinor)
    .filter((v): v is MinorVersion => v !== null);
  const sorted = Array.from(
    new Map(parsed.map((v) => [v.key, v])).values()
  ).sort((a, b) => a.key - b.key);

  if (sorted.length === 0) {
    return { level: 'unknown', latest: '', declared: [], warning: '' };
  }

  const latest = sorted[sorted.length - 1];
  const declared = sorted.map((v) => v.short);
  const game = parseMinor(gameVersion);
  if (game && sorted.some((v) => v.key === game.key)) {
    // The badge answers "does this work with my game?", so it shows the line
    // you are on rather than a future line the mod also lists.
    return { level: 'current', latest: game.short, declared, warning: '' };
  }
  if (!game) {
    return { level: 'unknown', latest: latest.short, declared, warning: '' };
  }

  if (latest.key > game.key) {
    return {
      level: 'newer',
      latest: latest.short,
      declared,
      warning: `Built for RimWorld ${latest.short}, newer than this install (${game.short}). It may need the newer game version.`,
    };
  }

  const linesBehind =
    game.major === latest.major
      ? game.minor - latest.minor
      : (game.major - latest.major) * 10;

  return {
    level: 'behind',
    latest: latest.short,
    declared,
    warning:
      linesBehind === 1
        ? `Built for RimWorld ${latest.short}; it may still work on ${game.short}. Check for errors if something misbehaves.`
        : `Built for RimWorld ${latest.short}, while this install runs ${game.short}. It may not work — check the mod page for a newer version.`,
  };
}
