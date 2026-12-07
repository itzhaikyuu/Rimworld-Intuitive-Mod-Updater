import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  clearLastScan,
  limitSize,
  optimizeTextures,
  readLastScan,
  readManifest,
  readPngSize,
  rollbackTextures,
  scanTextures,
  writeLastScan,
} from '../electron/textureOptimizer';
import type { RgbaImage } from '../electron/dxt';

function solid(size: number, alpha = 255): RgbaImage {
  const rgba = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    rgba[i * 4] = 200;
    rgba[i * 4 + 1] = 60;
    rgba[i * 4 + 2] = 20;
    rgba[i * 4 + 3] = alpha;
  }
  return { width: size, height: size, rgba };
}

async function makeWorkspace() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'rimu-optimizer-'));
  const mods = path.join(root, 'Mods');
  const textures = path.join(mods, 'CoolMod', 'Textures', 'Things');
  await fsp.mkdir(textures, { recursive: true });
  await fsp.writeFile(path.join(textures, 'Thing_a.png'), 'not really a png');
  return { root, mods, textures };
}

test('converting writes a DDS next to the PNG and records it', async () => {
  const { root, mods, textures } = await makeWorkspace();
  const result = await optimizeTextures({
    modsFolderPath: mods,
    folders: ['CoolMod'],
    backupRoot: path.join(root, 'backups'),
    manifestDir: root,
    decode: async () => solid(64),
  });
  assert.equal(result.converted, 1);
  assert.equal(result.skipped, 0);
  assert.ok(await fsp.stat(path.join(textures, 'Thing_a.dds')));
  // The PNG stays put unless the user asked for backups.
  assert.ok(await fsp.stat(path.join(textures, 'Thing_a.png')));
  const manifest = await readManifest(root);
  assert.equal(manifest.createdDds.length, 1);
  await fsp.rm(root, { recursive: true, force: true });
});

test('rollback removes the DDS it wrote and restores a backed-up PNG', async () => {
  const { root, mods, textures } = await makeWorkspace();
  await optimizeTextures({
    modsFolderPath: mods,
    folders: ['CoolMod'],
    backupOriginals: true,
    backupRoot: path.join(root, 'backups'),
    manifestDir: root,
    decode: async () => solid(64),
  });
  await assert.rejects(fsp.stat(path.join(textures, 'Thing_a.png')));

  const undone = await rollbackTextures({ manifestDir: root });
  assert.equal(undone.removed, 1);
  assert.equal(undone.restored, 1);
  assert.ok(await fsp.stat(path.join(textures, 'Thing_a.png')));
  await assert.rejects(fsp.stat(path.join(textures, 'Thing_a.dds')));
  const cleared = await readManifest(root);
  assert.deepEqual(cleared.createdDds, []);
  assert.deepEqual(cleared.backups, []);
  await fsp.rm(root, { recursive: true, force: true });
});

test('re-encoding an existing DDS keeps the original for rollback', async () => {
  const { root, mods, textures } = await makeWorkspace();
  const existing = path.join(textures, 'Thing_a.dds');
  await fsp.writeFile(existing, 'old dds bytes');
  await optimizeTextures({
    modsFolderPath: mods,
    folders: ['CoolMod'],
    forceReencode: true,
    backupRoot: path.join(root, 'backups'),
    manifestDir: root,
    decode: async () => solid(64),
  });
  const manifest = await readManifest(root);
  assert.ok(manifest.backups.some((entry) => entry.original === existing));

  await rollbackTextures({ manifestDir: root });
  assert.equal(await fsp.readFile(existing, 'utf-8'), 'old dds bytes');
  await fsp.rm(root, { recursive: true, force: true });
});

test('tiny textures are skipped instead of encoded', async () => {
  const { root, mods, textures } = await makeWorkspace();
  await fsp.writeFile(path.join(textures, 'Tiny.png'), 'x');
  const result = await optimizeTextures({
    modsFolderPath: mods,
    folders: ['CoolMod'],
    backupRoot: path.join(root, 'backups'),
    manifestDir: root,
    // Every file decodes to 32 px, below the 64 px floor.
    decode: async () => solid(32),
  });
  assert.equal(result.converted, 0);
  assert.equal(result.skipped, 2);
  await fsp.rm(root, { recursive: true, force: true });
});

function pngHeader(width: number, height: number): Buffer {
  const header = Buffer.alloc(24);
  header.writeUInt32BE(0x89504e47, 0);
  header.writeUInt32BE(0x0d0a1a0a, 4);
  header.writeUInt32BE(13, 8);
  header.write('IHDR', 12, 'ascii');
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  return header;
}

test('scan reads dimensions from the PNG header, not by decoding', async () => {
  const { root, mods, textures } = await makeWorkspace();
  await fsp.writeFile(path.join(textures, 'Big.png'), pngHeader(256, 128));
  await fsp.writeFile(path.join(textures, 'Odd.png'), pngHeader(100, 100));
  await fsp.writeFile(path.join(textures, 'Small.png'), pngHeader(32, 32));

  const scan = await scanTextures({ modsFolderPath: mods, folders: ['CoolMod'] });
  assert.equal(scan.files, 4);
  assert.equal(scan.convertible, 2);
  assert.equal(scan.tooSmall, 2);
  await fsp.rm(root, { recursive: true, force: true });
});

test('scan counts DDS files that are already there', async () => {
  const { root, mods, textures } = await makeWorkspace();
  await fsp.writeFile(path.join(textures, 'Already.dds'), 'x');
  await fsp.writeFile(path.join(textures, 'Also.dds'), 'x');

  const plain = await scanTextures({ modsFolderPath: mods, folders: ['CoolMod'] });
  assert.equal(plain.existingDds, 2);
  // The tile reports what is on disk either way; the flag only decides whether
  // Optimize rewrites those files.
  const forced = await scanTextures({
    modsFolderPath: mods,
    folders: ['CoolMod'],
    forceReencode: true,
  });
  assert.equal(forced.existingDds, 2);
  await fsp.rm(root, { recursive: true, force: true });
});

test('readPngSize rejects files that are not PNGs', async () => {
  const { root, textures } = await makeWorkspace();
  assert.equal(
    await readPngSize(path.join(textures, 'Thing_a.png')),
    null
  );
  await fsp.rm(root, { recursive: true, force: true });
});

test('limitSize halves until both sides fit, and leaves small images alone', () => {
  const big = solid(1024);
  assert.equal(limitSize(big, 0).width, 1024);
  assert.equal(limitSize(big, 512).width, 512);
  assert.equal(limitSize(big, 2048).width, 1024);
  assert.equal(limitSize(solid(128), 512).width, 128);
});

test('the last scan survives until it is cleared', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'rimu-last-scan-'));
  const record = {
    modsFolderPath: path.join(dir, 'Mods'),
    scope: 'active' as const,
    maxSize: 1024 as const,
    forceReencode: true,
    scannedAt: '2026-12-07T10:00:00.000Z',
    scan: {
      files: 900,
      pngBytes: 4_000_000,
      existingDds: 12,
      tooSmall: 700,
      convertible: 200,
    },
  };
  await writeLastScan(dir, record);
  assert.deepEqual(await readLastScan(dir), record);
  await clearLastScan(dir);
  assert.equal(await readLastScan(dir), null);
  // Clearing a scan that is already gone is not an error.
  await clearLastScan(dir);
  await fsp.rm(dir, { recursive: true, force: true });
});

test('a saved scan with impossible numbers is ignored', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'rimu-bad-scan-'));
  await fsp.writeFile(
    path.join(dir, 'texture-optimizer-scan.json'),
    JSON.stringify({
      modsFolderPath: 'C:/Mods',
      scope: 'active',
      maxSize: 0,
      forceReencode: false,
      scannedAt: '',
      scan: {
        files: 10,
        pngBytes: 100,
        existingDds: 0,
        tooSmall: 0,
        convertible: '6',
      },
    }),
    'utf-8'
  );
  assert.equal(await readLastScan(dir), null);
  await fsp.rm(dir, { recursive: true, force: true });
});
