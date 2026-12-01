/**
 * Can a mod already on disk be reused when importing a modpack?
 *
 * RimWorld ships one line at a time (1.6, 1.7, …). A copy that declares the
 * pack's line is fine; 1.6 mods on 1.7 are the one step back RIMU treats as
 * working. Anything two or more lines behind is "out of date": copying it may
 * load but often breaks, so the user is asked at the end instead of it being
 * reused silently.
 */

export type CopyVerdict = 'ok' | 'out-of-date' | 'newer';

/** What the import should do with a mod it found a copy of. */
export type CopyAction = 'copy' | 'hold' | 'download';

interface Line {
  major: number;
  minor: number;
  key: number;
  short: string;
}

function parseLine(raw: string | undefined | null): Line | null {
  const match = /(\d{1,2})\.(\d{1,2})/.exec(raw ?? '');
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  return { major, minor, key: major * 1000 + minor, short: `${major}.${minor}` };
}

/**
 * The one step back RIMU accepts: 1.6 mods are expected to run on 1.7.
 * Anything older (a 1.5 mod in a 1.6 or 1.7 pack) is out of date.
 */
function isToleratedStepBack(from: Line, to: Line): boolean {
  return from.short === '1.6' && to.short === '1.7';
}

/** Newest game line a mod declares, or '' when it declares none. */
export function newestDeclaredLine(versions: string[]): string {
  const parsed = (versions ?? [])
    .map(parseLine)
    .filter((line): line is Line => line !== null);
  if (parsed.length === 0) return '';
  return parsed.reduce((best, line) => (line.key > best.key ? line : best)).short;
}

export function copyVerdict(
  declaredVersions: string[],
  targetLine: string | undefined | null
): CopyVerdict {
  const target = parseLine(targetLine);
  if (!target) return 'ok';
  const parsed = (declaredVersions ?? [])
    .map(parseLine)
    .filter((line): line is Line => line !== null);
  // No <supportedVersions> block: nothing to judge, and the rest of the app
  // treats those mods as usable.
  if (parsed.length === 0) return 'ok';

  const newest = parsed.reduce((best, line) =>
    line.key > best.key ? line : best
  );
  if (newest.key === target.key) return 'ok';
  if (newest.key > target.key) return 'newer';
  if (isToleratedStepBack(newest, target)) return 'ok';
  return 'out-of-date';
}

/**
 * The whole decision table for one pack mod, in one place:
 *
 * - nothing to copy from, or a copy built for a newer line → download
 * - a usable copy → copy it
 * - an out-of-date copy → hold it and ask once the import is done
 */
export function copyAction(
  sourceFound: boolean,
  verdict: CopyVerdict | 'missing'
): CopyAction {
  if (!sourceFound || verdict === 'missing' || verdict === 'newer') {
    return 'download';
  }
  return verdict === 'ok' ? 'copy' : 'hold';
}
