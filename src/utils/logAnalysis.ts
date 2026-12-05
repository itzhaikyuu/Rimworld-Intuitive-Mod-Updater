/**
 * Turns RimWorld's `Player.log` into grouped, attributable problems.
 *
 * The raw log is still the source of truth and is shown unchanged by the log
 * viewer; this module only derives a short list of issues from it, so a
 * 12,000-line log can be read as "three things went wrong, and here is which
 * mod each one points at".
 *
 * Nothing here touches the filesystem or `electron`: the caller reads the log
 * and passes the lines plus the installed mods in.
 */

export interface LogModRef {
  packageId: string;
  folder: string;
  name: string;
}

export interface LogIssueMod {
  packageId: string;
  name: string;
}

export type LogIssueLevel = 'error' | 'warning';

export interface LogIssue {
  level: LogIssueLevel;
  /** First occurrence's text, trimmed, for display. */
  message: string;
  /** How many times the same problem was logged. */
  count: number;
  /** 1-based line number of the first occurrence. */
  firstLine: number;
  /** 1-based line number of the last occurrence. */
  lastLine: number;
  mods: LogIssueMod[];
  kind: string;
}

export interface LogReport {
  errors: LogIssue[];
  warnings: LogIssue[];
  counts: {
    errorLines: number;
    warningLines: number;
    issues: number;
  };
}

export type LogIssueKind =
  | 'xml-error'
  | 'missing-def'
  | 'harmony'
  | 'reflection'
  | 'texture-audio'
  | 'version'
  | 'other';

/** How far past an error to look for the mod behind it (stack trace, refs). */
const CONTEXT_LINES = 12;
/** Enough to name the usual one or two culprits without a wall of names. */
const MAX_ATTRIBUTED_MODS = 4;

const ERROR_PATTERN = /exception|\berrors?\b|failed|\bfatal\b|crash/i;
const WARNING_PATTERN = /\bwarnings?\b|\bwarn\b|could not|cannot|\bunknown\b|missing/i;

/**
 * Error lines in RimWorld's log. Deliberately narrow: "error" appears in
 * plenty of ordinary info lines, and marking half the log as errors makes the
 * summary useless.
 */
export function isErrorLine(line: string): boolean {
  return ERROR_PATTERN.test(line);
}

export function isWarningLine(line: string): boolean {
  if (isErrorLine(line)) return false;
  return WARNING_PATTERN.test(line);
}

/** Stack frames and source pointers belong to the line above them. */
function isContinuation(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  return (
    /^at\s/i.test(trimmed) ||
    /^at\s*\(/.test(trimmed) ||
    /^---/.test(trimmed) ||
    /^\((?:filename|file):/i.test(trimmed) ||
    /^(?:filename|file):/i.test(trimmed)
  );
}

/**
 * Key used to decide that two lines describe the same problem.
 *
 * Removes the parts that change between logins and between two occurrences of
 * one bug: timestamps, `[Ref …]` ids, hex ids, quoted object names, and the
 * `(Filename: … Line: …)` tail Unity appends. Numbers are kept, because "could
 * not find def Foo" and "could not find def Bar" are different problems even
 * when the def names are quoted and therefore normalized away.
 */
export function normalizeLogLine(line: string): string {
  let text = line.trim().toLowerCase();

  // Leading timestamp such as "[12:34:56]" or "[12:34:56.789]".
  text = text.replace(/^\[\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?\]\s*/, '');
  // Unity's source location, which differs per call site.
  text = text.replace(/\((?:filename|file):[^)]*\)/gi, ' ');
  // Unity object references, both "[Ref 1A2B]" and "[ref 0x1234]".
  text = text.replace(/\[ref[^\]]*\]/gi, '[ref]');
  text = text.replace(/0x[0-9a-f]+/g, '0x');
  text = text.replace(/\b[0-9a-f]{8,}\b/g, 'hex');
  // Quoted object names: the same message with a different def/thing inside.
  text = text.replace(/"[^"]*"/g, '"..."');
  text = text.replace(/`[^`]*`/g, '`...`');
  // Trailing repeat counters some loggers append, e.g. "… x3".
  text = text.replace(/\s*[x×]\s*\d+\s*$/, '');

  return text.replace(/\s+/g, ' ').trim();
}

/** Which of RimWorld's usual failure shapes this line looks like. */
export function classifyLogLine(line: string): LogIssueKind {
  if (/texture|\.png|\.dds|\.tga|sound|audio|\bwav\b/i.test(line)) {
    return 'texture-audio';
  }
  if (/xml error|parse error|error in xml|failed to parse|malformed/i.test(line)) {
    return 'xml-error';
  }
  if (
    /doesn't correspond to any field|does not correspond to any field|could not find|unknown def|no def named|def .* not found|cross-reference/i.test(
      line
    )
  ) {
    return 'missing-def';
  }
  if (/harmony|\bpatching\b|\bpatcher\b/i.test(line)) return 'harmony';
  if (
    /nullreferenceexception|missingmethodexception|typeloadexception|targetinvocationexception|missingfieldexception|invalidcastexception|argumentexception|keynotfoundexception|indexoutofrangeexception/i.test(
      line
    )
  ) {
    return 'reflection';
  }
  if (/\bversion\b|supportedversions|1\.[4-8]\.\d/i.test(line)) return 'version';
  return 'other';
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Count keyword hits in a block of text, case-insensitively. */
function countToken(haystack: string, needle: string): number {
  if (!needle) return 0;
  const pattern = new RegExp(
    `(^|[^a-z0-9])${escapeRegExp(needle)}([^a-z0-9]|$)`,
    'g'
  );
  let hits = 0;
  while (pattern.exec(haystack) !== null) {
    hits += 1;
    if (hits > 50) break;
  }
  return hits;
}

function countSubstring(haystack: string, needle: string): number {
  if (!needle) return 0;
  let hits = 0;
  let from = 0;
  for (;;) {
    const hit = haystack.indexOf(needle, from);
    if (hit === -1) break;
    hits += 1;
    from = hit + needle.length;
    if (hits > 50) break;
  }
  return hits;
}

/**
 * Which mods a block of log text points at.
 *
 * Three signals, each conservative: the packageId (unique, so any mention is
 * meaningful), the mod's folder as a path segment (`Mods/Folder/…`), and the
 * display name as a whole word at least six characters long so names like
 * "Core" or "Misc" cannot match half the log.
 */
function scoreMods(text: string, mods: LogModRef[]): LogIssueMod[] {
  const haystack = text.toLowerCase();
  const scored: { mod: LogIssueMod; score: number }[] = [];

  for (const mod of mods) {
    const packageId = (mod.packageId ?? '').trim().toLowerCase();
    const folder = (mod.folder ?? '').trim().toLowerCase();
    const name = (mod.name ?? '').trim().toLowerCase();

    let score = 0;
    if (packageId.length >= 4) score += countSubstring(haystack, packageId) * 3;

    if (folder.length >= 3 && /[a-z]/.test(folder)) {
      score += countSubstring(haystack, `mods/${folder}`) * 2;
      score += countSubstring(haystack, `mods\\${folder}`) * 2;
      score += countSubstring(haystack, `${folder}/`);
      score += countSubstring(haystack, `${folder}\\`);
    }

    if (name.length >= 6) score += countToken(haystack, name);

    if (score > 0) {
      scored.push({ mod: { packageId: mod.packageId, name: mod.name }, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.mod.name.localeCompare(b.mod.name));
  return scored.slice(0, MAX_ATTRIBUTED_MODS).map((entry) => entry.mod);
}

function compareIssues(a: LogIssue, b: LogIssue): number {
  return b.count - a.count || a.firstLine - b.firstLine;
}

/**
 * Group log lines into issues and attribute each to the mods it names.
 *
 * Two identical problems far apart in the log become one issue with a count,
 * which is what makes a repeated exception readable.
 */
export function analyzeLog(lines: string[], mods: LogModRef[]): LogReport {
  const issues: LogIssue[] = [];
  const byKey = new Map<string, number>();
  const modScores = new Map<number, Map<string, { mod: LogIssueMod; score: number }>>();

  let errorLines = 0;
  let warningLines = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (isContinuation(line)) continue;

    const level: LogIssueLevel | null = isErrorLine(line)
      ? 'error'
      : isWarningLine(line)
        ? 'warning'
        : null;
    if (!level) continue;

    if (level === 'error') errorLines += 1;
    else warningLines += 1;

    const key = `${level}:${normalizeLogLine(line)}`;
    // Stack frames are exactly where the mod's assembly path appears, so the
    // context keeps them even though they are not issues of their own.
    const context = lines.slice(index, index + CONTEXT_LINES + 1).join('\n');
    const attributed = scoreMods(`${line}\n${context}`, mods);

    const existing = byKey.get(key);
    if (existing === undefined) {
      const issueIndex = issues.length;
      byKey.set(key, issueIndex);
      const scores = new Map<string, { mod: LogIssueMod; score: number }>();
      for (const mod of attributed) scores.set(mod.packageId || mod.name, { mod, score: 1 });
      modScores.set(issueIndex, scores);
      issues.push({
        level,
        message: line.trim().replace(/\s+/g, ' '),
        count: 1,
        firstLine: index + 1,
        lastLine: index + 1,
        mods: attributed,
        kind: classifyLogLine(line),
      });
      continue;
    }

    const issue = issues[existing];
    issue.count += 1;
    issue.lastLine = index + 1;

    // A repeat can point at a mod the first occurrence did not name.
    const scores = modScores.get(existing);
    if (scores) {
      for (const mod of attributed) {
        const id = mod.packageId || mod.name;
        const seen = scores.get(id);
        if (seen) seen.score += 1;
        else scores.set(id, { mod, score: 1 });
      }
    }
  }

  for (const [issueIndex, scores] of modScores) {
    const ranked = [...scores.values()]
      .sort((a, b) => b.score - a.score || a.mod.name.localeCompare(b.mod.name))
      .slice(0, MAX_ATTRIBUTED_MODS)
      .map((entry) => entry.mod);
    if (ranked.length > 0) issues[issueIndex].mods = ranked;
  }

  const errors = issues.filter((issue) => issue.level === 'error').sort(compareIssues);
  const warnings = issues.filter((issue) => issue.level === 'warning').sort(compareIssues);

  return {
    errors,
    warnings,
    counts: { errorLines, warningLines, issues: issues.length },
  };
}

function formatIssue(issue: LogIssue, index: number): string {
  const repeat = issue.count > 1 ? ` x${issue.count}` : '';
  const lines =
    issue.count > 1 ? `line ${issue.firstLine}-${issue.lastLine}` : `line ${issue.firstLine}`;
  const mods =
    issue.mods.length > 0
      ? `\n   mods: ${issue.mods.map((mod) => (mod.name ? `${mod.name} (${mod.packageId})` : mod.packageId)).join(', ')}`
      : '';
  const message = issue.message.length > 200 ? `${issue.message.slice(0, 200)}…` : issue.message;
  return `${index + 1}. [${issue.kind}]${repeat} ${lines}: ${message}${mods}`;
}

/** Short plain-text report for a copy button. */
export function summarize(report: LogReport): string {
  const { counts } = report;
  const header = [
    'RIMU log summary',
    `${counts.errorLines} error line${counts.errorLines === 1 ? '' : 's'} in ${report.errors.length} distinct error${report.errors.length === 1 ? '' : 's'}`,
    `${counts.warningLines} warning line${counts.warningLines === 1 ? '' : 's'} in ${report.warnings.length} distinct warning${report.warnings.length === 1 ? '' : 's'}`,
  ].join('\n');

  const sections: string[] = [];
  if (report.errors.length > 0) {
    sections.push(
      ['Errors', ...report.errors.slice(0, 10).map((issue, index) => formatIssue(issue, index))].join(
        '\n'
      )
    );
  }
  if (report.warnings.length > 0) {
    sections.push(
      [
        'Warnings',
        ...report.warnings.slice(0, 10).map((issue, index) => formatIssue(issue, index)),
      ].join('\n')
    );
  }
  if (sections.length === 0) sections.push('No errors or warnings found in the log.');

  return [header, '', ...sections].join('\n');
}
