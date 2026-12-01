import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { buildDependencySkipResult } from '../electron/dependencySkip';

const HARMONY_ID = '2009463077';
const here = path.dirname(fileURLToPath(import.meta.url));

function tempModsFolder(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-skip-'));
}

function writeHarmony(modDir: string): void {
  fs.mkdirSync(path.join(modDir, 'About'), { recursive: true });
  fs.writeFileSync(
    path.join(modDir, 'About', 'About.xml'),
    '<ModMetaData><name>Harmony</name><packageId>brrainz.harmony</packageId></ModMetaData>',
    'utf-8'
  );
  fs.writeFileSync(
    path.join(modDir, 'About', 'PublishedFileId.txt'),
    HARMONY_ID,
    'utf-8'
  );
}

test('a dependency downloaded under its workshop id is skipped', async () => {
  const modsFolder = tempModsFolder();
  writeHarmony(path.join(modsFolder, HARMONY_ID));

  const logs: string[] = [];
  const result = await buildDependencySkipResult({
    queueItemId: 'q-harmony',
    workshopId: HARMONY_ID,
    modsFolderPath: modsFolder,
    onProgress: (event) => {
      if (event.logLine) logs.push(event.logLine);
    },
  });

  assert.equal(result?.ok, true);
  assert.equal(result?.skipped, true);
  assert.equal(result?.modName, 'Harmony');
  assert.equal(result?.installedPath, path.join(modsFolder, HARMONY_ID));
  assert.match(logs.join('\n'), /already installed/);
});

test('a dependency installed under its Steam name is skipped too', async () => {
  const modsFolder = tempModsFolder();
  writeHarmony(path.join(modsFolder, 'Harmony'));

  const result = await buildDependencySkipResult({
    queueItemId: 'q-harmony',
    workshopId: HARMONY_ID,
    modsFolderPath: modsFolder,
  });

  assert.equal(result?.skipped, true);
  assert.equal(result?.installedPath, path.join(modsFolder, 'Harmony'));
});

test('a dependency that is not installed is not skipped', async () => {
  const modsFolder = tempModsFolder();
  const result = await buildDependencySkipResult({
    queueItemId: 'q-harmony',
    workshopId: HARMONY_ID,
    modsFolderPath: modsFolder,
  });

  assert.equal(result, null);
});

test('the real downloader skips an installed Harmony without running SteamCMD', async () => {
  const buildDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-e2e-build-'));
  const outfile = path.join(buildDir, 'harness.cjs');
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-e2e-user-'));
  const sentinel = path.join(userData, 'steamcmd-invoked.txt');

  await build({
    entryPoints: [path.join(here, 'e2e', 'downloader-skip-harness.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile,
    logLevel: 'silent',
    plugins: [
      {
        name: 'test-stubs',
        setup(pluginBuild) {
          pluginBuild.onResolve({ filter: /^electron$/ }, () => ({
            path: path.join(here, 'e2e', 'electron-stub.ts'),
          }));
          pluginBuild.onResolve({ filter: /^node:child_process$/ }, () => ({
            path: path.join(here, 'e2e', 'child-process-stub.ts'),
          }));
        },
      },
    ],
  });

  const stdout = execFileSync(process.execPath, [outfile], {
    encoding: 'utf-8',
    timeout: 60000,
    env: {
      ...process.env,
      RIMU_TEST_USER_DATA: userData,
      RIMU_SPAWN_SENTINEL: sentinel,
    },
  });

  const payload = JSON.parse(
    stdout.trim().split(/\r?\n/).pop() ?? '{}'
  ) as {
    result: { ok?: boolean; skipped?: boolean; modName?: string };
    logs: string[];
    harmonyPresent: boolean;
  };

  assert.equal(payload.result.ok, true);
  assert.equal(payload.result.skipped, true);
  assert.equal(payload.result.modName, 'Harmony');
  assert.equal(payload.harmonyPresent, true);
  assert.match(payload.logs.join('\n'), /already installed/);
  assert.equal(
    fs.existsSync(sentinel),
    false,
    'SteamCMD must never be invoked for an already-installed dependency'
  );

  fs.rmSync(buildDir, { recursive: true, force: true });
  fs.rmSync(userData, { recursive: true, force: true });
});
