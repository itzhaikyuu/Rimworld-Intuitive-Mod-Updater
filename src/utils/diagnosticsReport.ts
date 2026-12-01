import type { DiagnosticsReport } from '../types/mods';

/** Plain-text version of the report, for pasting into a support thread. */
export function formatDiagnosticsReport(report: DiagnosticsReport): string {
  const lines: string[] = [
    `RIMU diagnostics — ${new Date(report.generatedAt).toLocaleString()}`,
    `RIMU ${report.env.appVersion} (${report.env.installKind}) · ${report.env.platform} ${report.env.arch} · Electron ${report.env.electron} · Node ${report.env.node}`,
    `Checks: ${report.summary.ok} ok, ${report.summary.warn} warning(s), ${report.summary.fail} failure(s)`,
    '',
    'Checks',
  ];

  for (const entry of report.checks) {
    lines.push(`  [${entry.status.toUpperCase()}] ${entry.label}: ${entry.detail}`);
    if (entry.hint) lines.push(`          ${entry.hint}`);
  }

  lines.push(
    '',
    'Paths',
    `  Mods folder:      ${report.paths.modsFolder}`,
    `  ModsConfig.xml:   ${report.paths.modsConfig}`,
    `  Game executable:  ${report.paths.gameExe || '(not found)'}`,
    `  RIMU data:        ${report.paths.userData}`,
    `  Backups:          ${report.paths.backups}`,
    `  Instances:        ${report.paths.instancesFolder}`,
    `  Player.log:       ${report.paths.playerLog}`,
    `  paths.txt:        ${report.paths.pathsFile}`,
    '',
    'Counts',
    `  Mod folders:            ${report.counts.mods}`,
    `  Active packageIds:      ${report.counts.active}`,
    `  Active but not on disk: ${report.counts.activeMissingOnDisk}`,
    `  Duplicate packageIds:   ${report.counts.duplicatePackageIds}`,
    `  Folders without About:  ${report.counts.withoutAbout}`,
    '',
    `Leftover staging folders: ${
      report.stagingFolders.length > 0 ? report.stagingFolders.join(', ') : 'none'
    }`
  );

  return lines.join('\n');
}
