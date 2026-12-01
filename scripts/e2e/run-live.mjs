import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import electronPath from 'electron';

/**
 * Live run: real SteamCMD download, real RimWorld launch.
 *
 * Everything RIMU writes goes into a sandbox; SteamCMD is copied there too, so
 * the real install is not updated. The user's own profile, Mods folder and
 * save-data folder are snapshotted first and checked afterwards.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '../..');
const keep = process.argv.includes('--keep');
const sandbox = path.join(os.tmpdir(), `rimu-live-${Date.now()}`);

const realProfile = path.join(
  process.env.APPDATA ?? path.join(os.homedir(), 'AppData/Roaming'),
  'RIMU'
);
const realDocuments = path.join(os.homedir(), 'Documents', 'RIMU');
const localLow = path.join(
  process.env.USERPROFILE ?? os.homedir(),
  'AppData',
  'LocalLow',
  'Ludeon Studios',
  'RimWorld by Ludeon Studios'
);

function snapshot(root, { deep = false } = {}) {
  const files = [];
  const walk = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!deep) {
          files.push(`${path.relative(root, full)}/`);
          continue;
        }
        walk(full);
      } else {
        files.push(path.relative(root, full));
      }
    }
  };
  walk(root);
  return files.sort();
}

function diff(before, after) {
  return {
    added: after.filter((entry) => !before.includes(entry)),
    removed: before.filter((entry) => !after.includes(entry)),
  };
}

function readConfigField(name) {
  try {
    const cfg = JSON.parse(
      fs.readFileSync(path.join(realProfile, 'config.json'), 'utf-8')
    );
    return typeof cfg[name] === 'string' ? cfg[name] : '';
  } catch {
    return '';
  }
}

async function warmSteamCmd(steamCmd) {
  return new Promise((resolve) => {
    const child = spawn(steamCmd, ['+quit'], {
      cwd: path.dirname(steamCmd),
      stdio: 'ignore',
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      child.kill();
      resolve();
    }, 180000);
    child.on('close', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function main() {
  fs.mkdirSync(sandbox, { recursive: true });

  const gameExe = readConfigField('rimWorldExePath');
  const realSteamCmd = readConfigField('steamCmdPath');
  if (!gameExe || !fs.existsSync(gameExe)) {
    console.error('No RimWorld executable configured; nothing to launch.');
    process.exit(2);
  }
  if (!realSteamCmd || !fs.existsSync(realSteamCmd)) {
    console.error('No SteamCMD configured; cannot test a download.');
    process.exit(2);
  }

  // A copy, so SteamCMD's self-update never touches the real install.
  const steamCmdCopy = path.join(sandbox, 'steamcmd', 'steamcmd.exe');
  fs.cpSync(path.dirname(realSteamCmd), path.dirname(steamCmdCopy), {
    recursive: true,
  });
  await warmSteamCmd(steamCmdCopy);

  const gameMods = path.join(path.dirname(gameExe), 'Mods');
  const before = {
    profile: snapshot(realProfile),
    documents: snapshot(realDocuments),
    gameMods: snapshot(gameMods),
    localLow: snapshot(localLow),
    localLowConfig: snapshot(path.join(localLow, 'Config')),
  };

  await build({
    entryPoints: [path.join(here, 'live.ts')],
    outfile: path.join(here, '.build', 'live.mjs'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    external: ['electron'],
    logLevel: 'warning',
  });

  const reportPath = path.join(sandbox, 'report.json');
  const exitCode = await new Promise((resolve) => {
    const child = spawn(electronPath, [path.join(here, 'launch.mjs')], {
      cwd: projectRoot,
      env: {
        ...process.env,
        RIMU_E2E_DIR: sandbox,
        RIMU_USER_DATA: path.join(sandbox, 'profile'),
        RIMU_E2E_REPORT: reportPath,
        RIMU_E2E_BUNDLE: 'live.mjs',
        RIMU_E2E_GAME_EXE: gameExe,
        RIMU_E2E_STEAMCMD: steamCmdCopy,
        ELECTRON_ENABLE_LOGGING: '0',
      },
      stdio: 'inherit',
    });
    child.on('close', (code) => resolve(code ?? 1));
  });

  const after = {
    profile: snapshot(realProfile),
    documents: snapshot(realDocuments),
    gameMods: snapshot(gameMods),
    localLow: snapshot(localLow),
    localLowConfig: snapshot(path.join(localLow, 'Config')),
  };

  let checks = [];
  try {
    checks = JSON.parse(fs.readFileSync(reportPath, 'utf-8')).checks ?? [];
  } catch {
    checks = [];
  }
  const failed = checks.filter((check) => !check.ok);

  console.log('');
  for (const [label, key] of [
    ['%APPDATA%\\RIMU', 'profile'],
    ['Documents\\RIMU', 'documents'],
    ['<game>\\Mods', 'gameMods'],
    ['LocalLow config', 'localLowConfig'],
  ]) {
    const delta = diff(before[key], after[key]);
    const clean = delta.added.length === 0 && delta.removed.length === 0;
    console.log(`${label} untouched: ${clean ? 'yes' : 'NO'}`);
    if (!clean) {
      console.log('  added:', delta.added.slice(0, 8));
      console.log('  removed:', delta.removed.slice(0, 8));
    }
  }

  console.log(`Checks: ${checks.length - failed.length}/${checks.length} passed (exit ${exitCode})`);
  for (const check of failed) {
    console.log(`FAIL ${check.id} :: ${String(check.detail).slice(0, 700)}`);
  }
  console.log(`Sandbox: ${sandbox}`);
  if (!keep) fs.rmSync(sandbox, { recursive: true, force: true });
  process.exit(exitCode === 0 && failed.length === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('live runner failed:', err);
  process.exit(2);
});
