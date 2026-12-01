/**
 * Arguments for running the downloaded NSIS update installer.
 *
 * A silent install is the reason the app didn't come back after updating:
 * electron-builder only relaunches the installed app after a silent run when
 * `--force-run` is passed (`--updated` only marks it as an update). This is the
 * same argv electron-updater's quitAndInstall uses.
 */
export function getInstallerArgs(
  platform: NodeJS.Platform = process.platform
): string[] {
  if (platform === 'win32') return ['--updated', '/S', '--force-run'];
  return ['/S'];
}
