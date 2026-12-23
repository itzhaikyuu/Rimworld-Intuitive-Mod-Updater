import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Parses the `"path" "D:\\SteamLibrary"` entries of libraryfolders.vdf. */
export function parseSteamLibraryFolders(content: string): string[] {
  const folders: string[] = [];
  for (const match of content.matchAll(/"path"\s+"([^"]+)"/g)) {
    const folder = match[1].replace(/\\\\/g, '\\');
    if (folder && !folders.includes(folder)) folders.push(folder);
  }
  return folders;
}

/** Standard Steam install locations for the current platform. */
export function getSteamRootCandidates(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  home: string
): string[] {
  const roots: string[] = [];
  const push = (candidate?: string) => {
    if (!candidate) return;
    const normalized = path.normalize(candidate);
    if (!roots.includes(normalized)) roots.push(normalized);
  };

  if (platform === 'win32') {
    // path.join would use this machine's separator; Windows paths keep `\`.
    const winJoin = path.win32.join;
    push(env['ProgramFiles(x86)'] && winJoin(env['ProgramFiles(x86)'], 'Steam'));
    push(env.ProgramFiles && winJoin(env.ProgramFiles, 'Steam'));
    push(
      env.ProgramW6432 && winJoin(env.ProgramW6432, 'Steam')
    );
  } else if (platform === 'darwin') {
    push(path.join(home, 'Library', 'Application Support', 'Steam'));
  } else {
    push(path.join(home, '.local', 'share', 'Steam'));
    push(path.join(home, '.steam', 'steam'));
    push(path.join(home, '.steam', 'root'));
    // Steam installed as a Flatpak (the usual Linux desktop package).
    push(
      path.join(
        home,
        '.var',
        'app',
        'com.valvesoftware.Steam',
        '.local',
        'share',
        'Steam'
      )
    );
    push(
      path.join(
        home,
        '.var',
        'app',
        'com.valvesoftware.Steam',
        '.steam',
        'steam'
      )
    );
    // Steam from the Snap store.
    push(
      path.join(home, 'snap', 'steam', 'common', '.local', 'share', 'Steam')
    );
  }
  return roots;
}

function readLibraryFolders(steamRoot: string): string[] {
  try {
    return parseSteamLibraryFolders(
      fs.readFileSync(
        path.join(steamRoot, 'steamapps', 'libraryfolders.vdf'),
        'utf-8'
      )
    );
  } catch {
    return [];
  }
}

/** Every Steam library folder: the install root plus any libraries it lists. */
export function getSteamLibraryFolders(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir()
): string[] {
  const libraries: string[] = [];
  for (const root of getSteamRootCandidates(platform, env, home)) {
    if (!libraries.includes(root)) libraries.push(root);
    for (const library of readLibraryFolders(root)) {
      if (!libraries.includes(library)) libraries.push(library);
    }
  }
  return libraries;
}

/** RimWorld install candidates across every detected Steam library. */
export function getRimWorldGameCandidates(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir()
): string[] {
  const libraries = getSteamLibraryFolders(platform, env, home);
  if (platform === 'darwin') {
    return [
      ...libraries.map((library) =>
        path.join(
          library,
          'steamapps',
          'common',
          'RimWorld',
          'RimWorldMac.app'
        )
      ),
      '/Applications/RimWorldMac.app',
    ];
  }
  return libraries.map((library) =>
    path.join(library, 'steamapps', 'common', 'RimWorld')
  );
}
