import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { folderSize, modFolderSizes } from '../electron/folderSizes';

async function tempRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'rimu-size-'));
}

test('measures a mod folder recursively and skips .git', async () => {
  const root = await tempRoot();
  await fs.mkdir(path.join(root, 'Textures'), { recursive: true });
  await fs.mkdir(path.join(root, '.git', 'objects'), { recursive: true });
  await fs.writeFile(path.join(root, 'About.xml'), 'x'.repeat(1024 * 1024));
  await fs.writeFile(
    path.join(root, 'Textures', 'a.png'),
    'x'.repeat(1024 * 1024)
  );
  await fs.writeFile(path.join(root, '.git', 'objects', 'blob'), 'x'.repeat(4096));

  const size = await folderSize(root);
  assert.equal(size.mb, 2);
  assert.equal(size.label, '2.00 MB');
  await fs.rm(root, { recursive: true, force: true });
});

test('reports an empty folder as unmeasured instead of 0 MB', async () => {
  const root = await tempRoot();
  const size = await folderSize(root);
  assert.equal(size.mb, 0);
  assert.equal(size.label, '');
  await fs.rm(root, { recursive: true, force: true });
});

test('returns no label for a folder that does not exist', async () => {
  const size = await folderSize(path.join(os.tmpdir(), 'rimu-size-missing'));
  assert.deepEqual(size, { label: '', mb: 0 });
});

test('sizes every named folder and keys them by name', async () => {
  const root = await tempRoot();
  await fs.mkdir(path.join(root, 'A'));
  await fs.mkdir(path.join(root, 'B'));
  await fs.writeFile(path.join(root, 'A', 'f'), 'x'.repeat(2048));

  const sizes = await modFolderSizes(root, ['A', 'B']);
  assert.equal(sizes.A.label, '0.01 MB');
  assert.equal(sizes.A.mb, 0.01);
  assert.equal(sizes.B.mb, 0);
  await fs.rm(root, { recursive: true, force: true });
});
