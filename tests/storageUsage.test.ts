import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  clearStorageArea,
  formatBytes,
  measurePathBytes,
  measureStorageAreas,
  type StorageAreaInput,
} from '../electron/storageUsage';
import { pruneOldBackups } from '../electron/modBackups';

const roots: string[] = [];

function tempRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-storage-'));
  roots.push(dir);
  return dir;
}

function writeFile(target: string, bytes: number): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, Buffer.alloc(bytes, 1));
}

function backupFolder(
  root: string,
  modId: string,
  stamp: string,
  bytes = 16
): string {
  const dir = path.join(root, `${modId}-${stamp}`);
  writeFile(path.join(dir, 'About', 'About.xml'), 8);
  writeFile(path.join(dir, 'Textures', 'thing.png'), bytes);
  return dir;
}

after(() => {
  for (const dir of roots) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('nested files are summed and labelled', async () => {
  const root = tempRoot();
  writeFile(path.join(root, 'a.bin'), 1024);
  writeFile(path.join(root, 'nested', 'b.bin'), 2048);
  writeFile(path.join(root, 'nested', 'deeper', 'c.bin'), 4096);

  assert.equal(await measurePathBytes(root), 7168);

  const report = await measureStorageAreas([
    { key: 'backups', path: root },
    { key: 'staging', path: path.join(root, 'missing') },
  ]);

  assert.equal(report.areas[0].bytes, 7168);
  assert.equal(report.areas[0].key, 'backups');
  assert.match(report.areas[0].label, /KB|MB/);
  // A folder that does not exist is empty, not an error.
  assert.deepEqual(report.areas[1], {
    key: 'staging',
    path: path.join(root, 'missing'),
    bytes: 0,
    label: '',
  });
  assert.equal(report.totalBytes, 7168);
});

test('a .git folder is not counted', async () => {
  const root = tempRoot();
  writeFile(path.join(root, 'About', 'About.xml'), 32);
  writeFile(path.join(root, '.git', 'objects', 'pack.idx'), 9000);

  assert.equal(await measurePathBytes(root), 32);
});

test('clearing an area frees its bytes and keeps the folder', async () => {
  const root = tempRoot();
  const backups = path.join(root, 'backups');
  const staging = path.join(root, 'staging');
  writeFile(path.join(backups, 'one.bin'), 1000);
  writeFile(path.join(backups, 'sub', 'two.bin'), 1000);
  writeFile(path.join(staging, 'keep.bin'), 500);

  const areas: StorageAreaInput[] = [
    { key: 'backups', path: backups },
    { key: 'staging', path: staging },
  ];

  const result = await clearStorageArea(areas, 'backups');
  assert.equal(result.ok, true);
  assert.equal(result.freedBytes, 2000);
  assert.equal(fs.existsSync(backups), true);
  assert.deepEqual(fs.readdirSync(backups), []);
  assert.equal(await measurePathBytes(staging), 500);

  const unknown = await clearStorageArea(areas, 'textureBackups');
  assert.equal(unknown.ok, false);
  assert.match(unknown.error ?? '', /Unknown storage area/);
});

test('a missing area clears without an error', async () => {
  const root = tempRoot();
  const result = await clearStorageArea(
    [{ key: 'staging', path: path.join(root, 'nothing-here') }],
    'staging'
  );
  assert.deepEqual(result, { ok: true, freedBytes: 0 });
});

test('pruning keeps the newest backups of each mod', async () => {
  const root = tempRoot();
  const oldest = backupFolder(root, 'ModA', '2026-01-01T00-00-00-000Z', 1000);
  const middle = backupFolder(root, 'ModA', '2026-02-01T00-00-00-000Z', 1000);
  const newest = backupFolder(root, 'ModA', '2026-03-01T00-00-00-000Z', 1000);
  const otherMod = backupFolder(root, 'ModB', '2026-01-05T00-00-00-000Z', 1000);
  // Not a RIMU backup, so it is never touched.
  const unrelated = path.join(root, 'My own folder');
  writeFile(path.join(unrelated, 'notes.txt'), 100);

  const result = await pruneOldBackups(root, 2);

  assert.equal(result.removed, 1);
  assert.ok(result.freedBytes >= 1000);
  assert.equal(fs.existsSync(oldest), false);
  assert.equal(fs.existsSync(middle), true);
  assert.equal(fs.existsSync(newest), true);
  assert.equal(fs.existsSync(otherMod), true);
  assert.equal(fs.existsSync(unrelated), true);
});

test('keeping all removes nothing', async () => {
  const root = tempRoot();
  backupFolder(root, 'ModA', '2026-01-01T00-00-00-000Z');
  backupFolder(root, 'ModA', '2026-02-01T00-00-00-000Z');

  assert.deepEqual(await pruneOldBackups(root, 0), {
    removed: 0,
    freedBytes: 0,
  });
  assert.equal(fs.readdirSync(root).length, 2);
});

test('sizes read the way a folder listing shows them', () => {
  assert.equal(formatBytes(0), '');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(4096), '4 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.00 MB');
  assert.equal(formatBytes(123.4 * 1024 * 1024), '123.4 MB');
  assert.equal(formatBytes(2.25 * 1024 * 1024 * 1024), '2.25 GB');
});
