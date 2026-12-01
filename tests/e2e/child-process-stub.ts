import fs from 'node:fs';

const sentinel = process.env.RIMU_SPAWN_SENTINEL;

function record(what: string): void {
  if (sentinel) {
    fs.writeFileSync(sentinel, what, 'utf-8');
  }
}

export function spawn(): never {
  record('spawn');
  throw new Error('SteamCMD must not be spawned for an installed dependency');
}

export function execFile(): never {
  record('execFile');
  throw new Error('SteamCMD must not be executed for an installed dependency');
}

export function exec(): never {
  record('exec');
  throw new Error('SteamCMD must not be executed for an installed dependency');
}

export function execFileSync(): never {
  record('execFileSync');
  throw new Error('SteamCMD must not be executed for an installed dependency');
}

export default { spawn, execFile, exec, execFileSync };
