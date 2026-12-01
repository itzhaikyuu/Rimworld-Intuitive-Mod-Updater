import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import electronPath from 'electron';

/**
 * End-to-end run against a throwaway world.
 *
 * Bundles the scenario script, starts Electron on a sandbox profile, and proves
 * afterwards that the user's real RIMU folders were not written to.
 *
 *   node scripts/e2e/run.mjs            (removes the sandbox afterwards)
 *   node scripts/e2e/run.mjs --keep     (keeps it for inspection)
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '../..');
const keep = process.argv.includes('--keep');
const sandbox = path.join(os.tmpdir(), `rimu-e2e-${Date.now()}`);

const realProfile = path.join(
  process.env.APPDATA ?? path.join(os.homedir(), 'AppData/Roaming'),
  'RIMU'
);
const realDocuments = path.join(os.homedir(), 'Documents', 'RIMU');

function snapshot(root) {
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
      if (entry.isDirectory()) walk(full);
      else {
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch {
          size = -1;
        }
        files.push(`${path.relative(root, full)}:${size}`);
      }
    }
  };
  walk(root);
  return files.sort();
}

function diff(before, after) {
  const added = after.filter((entry) => !before.includes(entry));
  const removed = before.filter((entry) => !after.includes(entry));
  return { added, removed };
}

async function main() {
  fs.mkdirSync(sandbox, { recursive: true });
  const profile = path.join(sandbox, 'profile');
  fs.mkdirSync(profile, { recursive: true });

  await build({
    entryPoints: [path.join(here, 'scenarios.ts')],
    outfile: path.join(here, '.build', 'backend.mjs'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    external: ['electron'],
    logLevel: 'warning',
  });

  const before = {
    profile: snapshot(realProfile),
    documents: snapshot(realDocuments),
  };

  const reportPath = path.join(sandbox, 'report.json');
  const exitCode = await new Promise((resolve) => {
    const child = spawn(
      electronPath,
      [path.join(here, 'launch.mjs')],
      {
        cwd: projectRoot,
        env: {
          ...process.env,
          RIMU_E2E_DIR: sandbox,
          RIMU_USER_DATA: profile,
          RIMU_E2E_REPORT: reportPath,
          ELECTRON_ENABLE_LOGGING: '0',
        },
        stdio: 'inherit',
      }
    );
    child.on('close', (code) => resolve(code ?? 1));
  });

  const after = {
    profile: snapshot(realProfile),
    documents: snapshot(realDocuments),
  };

  let checks = [];
  try {
    checks = JSON.parse(fs.readFileSync(reportPath, 'utf-8')).checks ?? [];
  } catch {
    checks = [];
  }

  const leakedProfile = diff(before.profile, after.profile);
  const leakedDocuments = diff(before.documents, after.documents);
  const untouched =
    leakedProfile.added.length === 0 &&
    leakedProfile.removed.length === 0 &&
    leakedDocuments.added.length === 0 &&
    leakedDocuments.removed.length === 0;

  const failed = checks.filter((check) => !check.ok);
  console.log('');
  console.log(`Real %APPDATA%\\RIMU untouched: ${untouched ? 'yes' : 'NO'}`);
  if (!untouched) {
    console.log('  added in profile:', leakedProfile.added.slice(0, 10));
    console.log('  removed in profile:', leakedProfile.removed.slice(0, 10));
    console.log('  added in Documents:', leakedDocuments.added.slice(0, 10));
    console.log('  removed in Documents:', leakedDocuments.removed.slice(0, 10));
  }
  console.log(`Sandbox: ${sandbox}`);
  console.log(
    `Checks: ${checks.length - failed.length}/${checks.length} passed (exit ${exitCode})`
  );

  if (!keep && untouched) fs.rmSync(sandbox, { recursive: true, force: true });
  process.exit(exitCode === 0 && untouched ? 0 : 1);
}

main().catch((err) => {
  console.error('E2E runner failed:', err);
  process.exit(2);
});
