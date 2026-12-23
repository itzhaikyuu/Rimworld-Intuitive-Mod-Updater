/**
 * Platform-specific path examples for the UI.
 *
 * A Linux build must show Linux paths and a Windows build must show Windows
 * paths, so placeholders and hints are built here instead of being hard-coded
 * in a component or a translation file.
 */

export type DesktopPlatform = 'windows' | 'linux' | 'macos';
/** How the game runs on Linux: the native build, or the Windows build via Proton/Wine. */
export type LinuxRuntimeMode = 'native' | 'proton' | 'wine';

export const STEAM_COMPAT_PREFIX_EXAMPLE =
  '~/.local/share/Steam/steamapps/compatdata/294100/pfx';

function platformFromUserAgent(userAgent: string): DesktopPlatform {
  if (/Windows/i.test(userAgent)) return 'windows';
  if (/Mac/i.test(userAgent)) return 'macos';
  return 'linux';
}

let cached: DesktopPlatform | null = null;

/** The OS the app is running on: preload's process.platform, else the user agent. */
export function currentDesktopPlatform(): DesktopPlatform {
  if (cached) return cached;
  const fromBridge = window.electronAPI?.platform;
  if (fromBridge === 'win32') cached = 'windows';
  else if (fromBridge === 'darwin') cached = 'macos';
  else if (fromBridge === 'linux') cached = 'linux';
  else {
    const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
    cached = platformFromUserAgent(ua);
  }
  return cached;
}

/** True when Linux runs the Windows build of the game through Proton/Wine. */
function usesWindowsBuild(runtime: LinuxRuntimeMode): boolean {
  return runtime === 'proton' || runtime === 'wine';
}

/** The RimWorld executable name(s) on this platform, e.g. for hints. */
export function rimWorldExeNames(
  platform: DesktopPlatform = currentDesktopPlatform(),
  linuxRuntime: LinuxRuntimeMode = 'native'
): string {
  if (platform === 'windows' || (platform === 'linux' && usesWindowsBuild(linuxRuntime))) {
    return 'RimWorld.exe (1.7) or RimWorldWin64.exe (1.6)';
  }
  if (platform === 'macos') return 'RimWorldMac.app';
  return 'RimWorldLinux';
}

/** One executable file name, for previews that cannot show a choice. */
export function rimWorldExeFileName(
  platform: DesktopPlatform = currentDesktopPlatform()
): string {
  if (platform === 'windows') return 'RimWorld.exe';
  if (platform === 'macos') return 'RimWorldMac.app';
  return 'RimWorldLinux';
}

/** Example game executable path shown as an input placeholder. */
export function rimWorldExePlaceholder(
  platform: DesktopPlatform = currentDesktopPlatform(),
  linuxRuntime: LinuxRuntimeMode = 'native'
): string {
  if (platform === 'windows') {
    return '...\\common\\RimWorld\\RimWorld.exe (1.7) or RimWorldWin64.exe (1.6)';
  }
  if (platform === 'macos') return '/Applications/RimWorldMac.app';
  if (usesWindowsBuild(linuxRuntime)) {
    return '~/.local/share/Steam/steamapps/common/RimWorld/RimWorld.exe (1.7) or RimWorldWin64.exe (1.6)';
  }
  return '~/.local/share/Steam/steamapps/common/RimWorld/RimWorldLinux';
}

/** Where RimWorld keeps ModsConfig.xml by default on this platform. */
export function modsConfigDefaultPath(
  platform: DesktopPlatform = currentDesktopPlatform(),
  linuxRuntime: LinuxRuntimeMode = 'native',
  prefix?: string
): string {
  if (platform === 'windows') {
    return '%USERPROFILE%\\AppData\\LocalLow\\Ludeon Studios\\RimWorld by Ludeon Studios\\Config\\ModsConfig.xml';
  }
  if (platform === 'macos') {
    return '~/Library/Application Support/RimWorld/Config/ModsConfig.xml';
  }
  if (usesWindowsBuild(linuxRuntime)) {
    const base =
      prefix?.trim() ||
      (linuxRuntime === 'proton'
        ? STEAM_COMPAT_PREFIX_EXAMPLE
        : '~/.wine');
    const user = linuxRuntime === 'proton' ? 'steamuser' : '<user>';
    return `${base}/drive_c/users/${user}/AppData/LocalLow/Ludeon Studios/RimWorld by Ludeon Studios/Config/ModsConfig.xml`;
  }
  return '~/.config/unity3d/Ludeon Studios/RimWorld by Ludeon Studios/Config/ModsConfig.xml';
}

/** SteamCMD's file or program name on this platform. */
export function steamCmdProgramName(
  platform: DesktopPlatform = currentDesktopPlatform()
): string {
  return platform === 'windows' ? 'SteamCMD.exe' : 'SteamCMD';
}
