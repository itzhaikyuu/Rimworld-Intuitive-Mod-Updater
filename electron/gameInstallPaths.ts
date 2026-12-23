import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

/**
 * RimWorld installs that Steam's library files cannot describe: GOG/DRM-free
 * copies, registry-recorded locations and repacks kept in an obvious folder.
 *
 * Every lookup here spawns `reg`, so this module is async and result-cached;
 * nothing in it may run on the startup path. Callers validate candidates with
 * `isRimWorldInstall` before using them.
 */

const execFileAsync = promisify(execFile);

/** A RimWorld install always ships Core with an About.xml. */
export function isRimWorldInstall(dir: string): boolean {
  if (!dir) return false;
  return [
    path.join(dir, 'Data', 'Core', 'About', 'About.xml'),
    // macOS keeps the game data inside the .app bundle.
    path.join(
      dir,
      'Contents',
      'Resources',
      'Data',
      'Core',
      'About',
      'About.xml'
    ),
  ].some((coreAbout) => fs.existsSync(coreAbout));
}

/**
 * Reads a registry key. A missing key is the normal case (no GOG games, no
 * Steam uninstall entry), so it returns '' instead of throwing and its
 * "ERROR: ..." output never reaches the app log.
 */
async function regQuery(key: string, ...extra: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync('reg', ['query', key, ...extra], {
      encoding: 'utf-8',
      windowsHide: true,
      timeout: 1500,
      maxBuffer: 1024 * 1024,
    });
    return stdout;
  } catch {
    return '';
  }
}

/** Steam records RimWorld's real location in its uninstall entry (app 294100). */
async function steamUninstallLocations(): Promise<string[]> {
  const keys = [
    'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Steam App 294100',
    'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Steam App 294100',
  ];
  const outputs = await Promise.all(
    keys.map((key) => regQuery(key, '/v', 'InstallLocation'))
  );
  return outputs
    .map(
      (output) =>
        /InstallLocation\s+REG_SZ\s+(.+)/i.exec(output)?.[1]?.trim() ?? ''
    )
    .filter(Boolean);
}

async function gogInstallLocations(): Promise<string[]> {
  // Every GOG entry carries a `path`; validation drops the non-RimWorld ones.
  const output = await regQuery('HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games', '/s');
  return Array.from(output.matchAll(/^\s*path\s+REG_SZ\s+(.+)$/gim))
    .map((match) => match[1].trim())
    .filter(Boolean);
}

const cachedByPlatform = new Map<string, string[]>();

/** Non-Steam install candidates for this machine. Cached for the session. */
export async function getNonSteamRimWorldCandidates(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir()
): Promise<string[]> {
  const cached = cachedByPlatform.get(platform);
  if (cached) return cached;

  const candidates: string[] = [];
  const push = (candidate: string) => {
    if (!candidate) return;
    const normalized = path.normalize(candidate);
    if (!candidates.includes(normalized)) candidates.push(normalized);
  };

  if (platform === 'darwin') {
    cachedByPlatform.set(platform, candidates);
    return candidates;
  }
  if (platform !== 'win32') {
    // Linux: GOG's default install folder, plus the usual /opt locations.
    // These are Linux paths, whatever machine runs the code.
    const pushPosix = (candidate: string) => {
      const normalized = path.posix.normalize(candidate);
      if (!candidates.includes(normalized)) candidates.push(normalized);
    };
    pushPosix(path.posix.join(home, 'GOG Games', 'RimWorld'));
    pushPosix('/opt/RimWorld');
    pushPosix('/opt/gog-games/RimWorld');
    pushPosix('/usr/local/games/RimWorld');
    cachedByPlatform.set(platform, candidates);
    return candidates;
  }

  const [steam, gog] = await Promise.all([
    steamUninstallLocations(),
    gogInstallLocations(),
  ]);

  [...steam, ...gog].forEach(push);

  const programs = env['ProgramFiles(x86)'] ?? '';
  if (programs) push(path.join(programs, 'GOG Galaxy', 'Games', 'RimWorld'));
  if (env.ProgramFiles) push(path.join(env.ProgramFiles, 'RimWorld'));
  // GOG's default Windows install is on the system drive, whatever letter it is.
  push(path.join(`${env.SystemDrive || 'C:'}${path.sep}`, 'GOG Games', 'RimWorld'));
  push(path.join(home, 'GOG Games', 'RimWorld'));

  cachedByPlatform.set(platform, candidates);
  return candidates;
}
