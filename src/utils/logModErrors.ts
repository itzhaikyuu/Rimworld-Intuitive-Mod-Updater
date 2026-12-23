import type { LogReport } from './logAnalysis';

/**
 * Which installed mods the last game log points at.
 *
 * `analyzeLog` already groups the log into distinct problems and names the
 * mods behind each one; this turns that into a per-mod count so the Installed
 * Mods list can show a badge on the rows that appeared in the log, and a
 * single total for the banner that opens the log viewer.
 */

export interface ModLogCount {
  errors: number;
  warnings: number;
}

export interface LogErrorSummary {
  /** Keyed by lowercase packageId. */
  byPackageId: Record<string, ModLogCount>;
  /** Distinct error issues in the log, not raw lines. */
  totalErrors: number;
  /** Distinct warning issues in the log, not raw lines. */
  totalWarnings: number;
  totalIssues: number;
}

export function emptyLogErrorSummary(): LogErrorSummary {
  return { byPackageId: {}, totalErrors: 0, totalWarnings: 0, totalIssues: 0 };
}

function bump(
  map: Record<string, ModLogCount>,
  packageId: string,
  level: 'errors' | 'warnings'
): void {
  const key = packageId.trim().toLowerCase();
  if (!key) return;
  const entry = map[key] ?? { errors: 0, warnings: 0 };
  entry[level] += 1;
  map[key] = entry;
}

export function summarizeLogByMod(report: LogReport | null): LogErrorSummary {
  if (!report) return emptyLogErrorSummary();
  const byPackageId: Record<string, ModLogCount> = {};

  for (const issue of report.errors) {
    for (const mod of issue.mods) {
      bump(byPackageId, mod.packageId, 'errors');
    }
  }
  for (const issue of report.warnings) {
    for (const mod of issue.mods) {
      bump(byPackageId, mod.packageId, 'warnings');
    }
  }

  return {
    byPackageId,
    totalErrors: report.errors.length,
    totalWarnings: report.warnings.length,
    totalIssues: report.errors.length + report.warnings.length,
  };
}
