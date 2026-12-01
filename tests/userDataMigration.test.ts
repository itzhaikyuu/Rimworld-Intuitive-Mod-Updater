import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { migrateUserDataDir } from '../electron/userDataMigration';

async function tempRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'rimu-migrate-'));
}

async function exists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function seed(dir: string): Promise<void> {
  await fs.mkdir(path.join(dir, 'instances', 'save-1'), { recursive: true });
  await fs.writeFile(
    path.join(dir, 'config.json'),
    JSON.stringify({ theme: 'fallout-pipboy' })
  );
  await fs.writeFile(path.join(dir, 'instances', 'save-1', 'data.txt'), 'hello');
}

test('moves the legacy folder and deletes the source', async () => {
  const root = await tempRoot();
  const from = path.join(root, 'rimworld-mod-updater');
  const to = path.join(root, 'RIMU');
  await seed(from);

  const result = await migrateUserDataDir(from, to);

  assert.equal(result.status, 'moved');
  assert.equal(result.removedSource, true);
  assert.equal(await exists(from), false);
  assert.equal(
    await fs.readFile(path.join(to, 'config.json'), 'utf8'),
    JSON.stringify({ theme: 'fallout-pipboy' })
  );
  assert.equal(
    await fs.readFile(path.join(to, 'instances', 'save-1', 'data.txt'), 'utf8'),
    'hello'
  );
});

test('does nothing when the legacy folder is absent', async () => {
  const root = await tempRoot();
  const from = path.join(root, 'rimworld-mod-updater');
  const to = path.join(root, 'RIMU');

  const result = await migrateUserDataDir(from, to);

  assert.equal(result.status, 'no-source');
  assert.equal(result.removedSource, false);
  assert.equal(await exists(to), false);
});

test('treats identical paths (including case) as same-path', async () => {
  const root = await tempRoot();
  const from = path.join(root, 'RIMU');
  await seed(from);

  const same = await migrateUserDataDir(from, from);
  assert.equal(same.status, 'same-path');

  const dotted = await migrateUserDataDir(from, path.join(root, '.', 'RIMU'));
  assert.equal(dotted.status, 'same-path');
  assert.equal(await exists(path.join(from, 'config.json')), true);
});

test('never overwrites a target that already has a config', async () => {
  const root = await tempRoot();
  const from = path.join(root, 'rimworld-mod-updater');
  const to = path.join(root, 'RIMU');
  await seed(from);
  await seed(to);
  await fs.writeFile(
    path.join(to, 'config.json'),
    JSON.stringify({ theme: 'target-theme' })
  );

  const result = await migrateUserDataDir(from, to);

  assert.equal(result.status, 'target-exists');
  assert.equal(result.removedSource, false);
  assert.equal(
    await fs.readFile(path.join(to, 'config.json'), 'utf8'),
    JSON.stringify({ theme: 'target-theme' })
  );
  assert.equal(await exists(path.join(from, 'config.json')), true);
});

test('fills in a config-less target without deleting the source', async () => {
  const root = await tempRoot();
  const from = path.join(root, 'rimworld-mod-updater');
  const to = path.join(root, 'RIMU');
  await seed(from);
  await fs.mkdir(to, { recursive: true });
  await fs.writeFile(path.join(to, 'cache.bin'), 'keep-me');

  const result = await migrateUserDataDir(from, to);

  assert.equal(result.status, 'merged');
  assert.equal(result.removedSource, false);
  assert.equal(
    await fs.readFile(path.join(to, 'config.json'), 'utf8'),
    JSON.stringify({ theme: 'fallout-pipboy' })
  );
  assert.equal(await fs.readFile(path.join(to, 'cache.bin'), 'utf8'), 'keep-me');
  assert.equal(await exists(path.join(from, 'config.json')), true);
});

test('rolls back a partially merged target so no config is left behind', async () => {
  const root = await tempRoot();
  const from = path.join(root, 'rimworld-mod-updater');
  const to = path.join(root, 'RIMU');
  await fs.mkdir(from, { recursive: true });
  await fs.writeFile(path.join(from, 'aaa.txt'), 'copied-first');
  await fs.writeFile(path.join(from, 'config.json'), '{"theme":"x"}');
  await fs.writeFile(path.join(from, 'zzz-blocked'), 'fails');
  await fs.mkdir(to, { recursive: true });
  await fs.writeFile(path.join(to, 'keep.bin'), 'keep');

  const result = await migrateUserDataDir(from, to, {
    copy: async (source, target) => {
      if (source.endsWith('zzz-blocked')) throw new Error('EBUSY: locked');
      await fs.cp(source, target, { recursive: true });
    },
  });

  assert.equal(result.status, 'failed');
  // Earlier successful copies must be undone...
  assert.equal(await exists(path.join(to, 'aaa.txt')), false);
  assert.equal(await exists(path.join(to, 'config.json')), false);
  // ...pre-existing target content and the source stay untouched.
  assert.equal(await fs.readFile(path.join(to, 'keep.bin'), 'utf8'), 'keep');
  assert.equal(await exists(path.join(from, 'aaa.txt')), true);
});

test('falls back to copy+delete when rename fails', async () => {
  const root = await tempRoot();
  const from = path.join(root, 'rimworld-mod-updater');
  const to = path.join(root, 'RIMU');
  await seed(from);

  let renameCalls = 0;
  const result = await migrateUserDataDir(from, to, {
    rename: async (source, target) => {
      renameCalls += 1;
      // Simulate EXDEV (cross-volume rename) once, then behave normally.
      if (renameCalls === 1) throw new Error('EXDEV: cross-device link');
      await fs.rename(source, target);
    },
  });

  assert.equal(result.status, 'copied');
  assert.equal(result.removedSource, true);
  assert.equal(renameCalls, 2);
  assert.equal(await exists(from), false);
  assert.equal(
    await fs.readFile(path.join(to, 'instances', 'save-1', 'data.txt'), 'utf8'),
    'hello'
  );

  const leftovers = (await fs.readdir(root)).filter((n) => n.includes('.migrating-'));
  assert.deepEqual(leftovers, []);
});

test('keeps the source intact when copy fails', async () => {
  const root = await tempRoot();
  const from = path.join(root, 'rimworld-mod-updater');
  const to = path.join(root, 'RIMU');
  await seed(from);

  const result = await migrateUserDataDir(from, to, {
    rename: async () => {
      throw new Error('EXDEV: cross-device link');
    },
    copy: async () => {
      throw new Error('EIO: i/o error');
    },
  });

  assert.equal(result.status, 'failed');
  assert.equal(result.removedSource, false);
  assert.equal(await exists(path.join(from, 'config.json')), true);
  assert.equal(await exists(to), false);

  const leftovers = (await fs.readdir(root)).filter((n) => n.includes('.migrating-'));
  assert.deepEqual(leftovers, []);
});

test('asks which settings to keep and adopts the older ones', async () => {
  const root = await tempRoot();
  const from = path.join(root, 'rimworld-mod-updater');
  const to = path.join(root, 'RIMU');
  await seed(from);
  await fs.mkdir(to, { recursive: true });
  await fs.writeFile(
    path.join(to, 'config.json'),
    JSON.stringify({ theme: 'target-theme' })
  );

  let asked = 0;
  const result = await migrateUserDataDir(from, to, {
    resolveConflict: () => {
      asked += 1;
      return 'source';
    },
  });

  assert.equal(asked, 1);
  assert.equal(result.status, 'moved');
  assert.equal(result.removedSource, true);
  assert.equal(
    await fs.readFile(path.join(to, 'config.json'), 'utf8'),
    JSON.stringify({ theme: 'fallout-pipboy' })
  );
  assert.equal(await exists(from), false);
  assert.deepEqual(await fs.readdir(root), ['RIMU']);
});

test('keeps the current settings and removes the older folder', async () => {
  const root = await tempRoot();
  const from = path.join(root, 'rimworld-mod-updater');
  const to = path.join(root, 'RIMU');
  await seed(from);
  await fs.mkdir(to, { recursive: true });
  await fs.writeFile(
    path.join(to, 'config.json'),
    JSON.stringify({ theme: 'target-theme' })
  );

  const result = await migrateUserDataDir(from, to, {
    resolveConflict: () => 'target',
  });

  assert.equal(result.status, 'kept-target');
  assert.equal(result.removedSource, true);
  assert.equal(
    await fs.readFile(path.join(to, 'config.json'), 'utf8'),
    JSON.stringify({ theme: 'target-theme' })
  );
  assert.equal(await exists(from), false);
  assert.deepEqual(await fs.readdir(root), ['RIMU']);
});

test('copies the older settings in when the target cannot be renamed over', async () => {
  const root = await tempRoot();
  const from = path.join(root, 'rimworld-mod-updater');
  const to = path.join(root, 'RIMU');
  await seed(from);
  await fs.mkdir(to, { recursive: true });
  await fs.writeFile(path.join(to, 'config.json'), '{"theme":"target-theme"}');

  let renameCalls = 0;
  const result = await migrateUserDataDir(from, to, {
    resolveConflict: () => 'source',
    rename: async (source, target) => {
      renameCalls += 1;
      if (renameCalls === 1) throw new Error('EXDEV: cross-device link');
      await fs.rename(source, target);
    },
  });

  assert.equal(result.status, 'copied');
  assert.equal(result.removedSource, true);
  assert.equal(
    await fs.readFile(path.join(to, 'config.json'), 'utf8'),
    JSON.stringify({ theme: 'fallout-pipboy' })
  );
  assert.equal(await exists(from), false);
});

test('leaves both folders alone when the question cannot be answered', async () => {
  const root = await tempRoot();
  const from = path.join(root, 'rimworld-mod-updater');
  const to = path.join(root, 'RIMU');
  await seed(from);
  await fs.mkdir(to, { recursive: true });
  await fs.writeFile(path.join(to, 'config.json'), '{"theme":"target-theme"}');

  const result = await migrateUserDataDir(from, to, {
    resolveConflict: () => {
      throw new Error('no display');
    },
  });

  assert.equal(result.status, 'target-exists');
  assert.equal(result.removedSource, false);
  assert.equal(await exists(path.join(from, 'config.json')), true);
  assert.equal(await exists(path.join(to, 'config.json')), true);
});
