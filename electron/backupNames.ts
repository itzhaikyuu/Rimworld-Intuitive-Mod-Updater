/**
 * Backup file names.
 *
 * Backups written by this build look like
 * `<instance>-<timestamp>-<instance id>.zip`, so a restore can find the
 * instance it came from even after a rename. Older builds wrote
 * `<instance>-<timestamp>.zip` (sometimes `-backup.zip`), and those fall back to
 * matching the leading name against the live instances.
 *
 * Kept free of Electron imports so it can be unit tested directly.
 */

export const BACKUP_STAMP_PATTERN = /-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}/;

export interface ParsedBackupName {
  /** Display name, with the folder-safe dashes turned back into spaces. */
  name: string;
  /** ISO timestamp, or '' when the name carries none. */
  createdAt: string;
  /** Id of the instance the backup came from, or '' for older archives. */
  instanceId: string;
}

export function parseBackupFileName(fileName: string): ParsedBackupName {
  const base = fileName.replace(/\.zip$/i, '');
  const namePart = base.replace(
    /-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}.*$/,
    ''
  );
  const rest = base.slice(namePart.length);
  const match = /^-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})(?:-(.+))?$/.exec(rest);
  const stamp = match?.[1] ?? '';
  let instanceId = match?.[2] ?? '';
  // Early PowerShell fallbacks appended `-backup`; that is not an instance id.
  if (/^backup$/i.test(instanceId)) instanceId = '';

  return {
    name: namePart.replace(/-/g, ' ').trim() || 'Restored instance',
    createdAt: stamp
      ? `${stamp.replace(/T(\d{2})-(\d{2})-(\d{2})$/, 'T$1:$2:$3')}Z`
      : '',
    instanceId,
  };
}

/** The folder-safe instance name a backup file was written for. */
export function backupNameSlug(fileName: string): string {
  // Everything from the timestamp on (stamp, id, old `-backup` marker) is not
  // part of the name.
  return fileName
    .replace(/\.zip$/i, '')
    .replace(/-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}.*$/, '')
    .toLowerCase();
}
