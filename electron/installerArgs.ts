/**
 * Arguments for running the downloaded NSIS update installer.
 *
 * `--updated` marks the run as an update so the installer replaces the old
 * copy, `/S` keeps it silent, and `--force-run` is what makes it start RIMU
 * again when it finishes. This is the same argv electron-updater's
 * quitAndInstall uses, and it is only reliable once RIMU has actually exited:
 * an assisted NSIS installer backs out while the app is running. The update
 * helper waits for that exit before calling this.
 */
export function getInstallerArgs(
  platform: NodeJS.Platform = process.platform
): string[] {
  if (platform === 'win32') return ['--updated', '/S', '--force-run'];
  return ['/S'];
}
