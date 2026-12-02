/**
 * Arguments for running the downloaded NSIS update installer.
 *
 * A silent `/S` run is not usable here. This app ships an assisted (non
 * one-click) NSIS installer, and a silent run of it can exit 0 without copying
 * a single file — writing only its uninstall entry — which looks exactly like
 * "the Install button did nothing". Running the same wizard a manual download
 * would show is the one path that cannot fail without the user seeing it.
 *
 * `--updated` marks the run as an update so the installer replaces the old
 * copy, and `--force-run` is what makes it start RIMU again when it finishes.
 */
export function getInstallerArgs(
  platform: NodeJS.Platform = process.platform
): string[] {
  if (platform === 'win32') return ['--updated', '--force-run'];
  return ['/S'];
}
