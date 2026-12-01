import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  migrateLegacyNameFolders,
  remapLegacyNameSegments,
  remapLegacyPathIfUsable,
} from '../electron/legacyNames';

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-legacy-names-'));
}

test('old-name path segments are rewritten to RIMU', () => {
  const base = path.join(tempDir(), 'Documents');
  assert.equal(
    remapLegacyNameSegments(
      path.join(base, 'RimWorld Mod Updater', 'Instances', 'Pack', 'Mods')
    ),
    path.join(base, 'RIMU', 'Instances', 'Pack', 'Mods')
  );
  assert.equal(
    remapLegacyNameSegments(path.join(base, 'rimworld-mod-updater', 'config.json')),
    path.join(base, 'RIMU', 'config.json')
  );
});

test('matching ignores case and does not touch similar sibling names', () => {
  const base = path.join(tempDir(), 'Documents');
  assert.equal(
    remapLegacyNameSegments(path.join(base, 'rimworld MOD updater', 'Instances')),
    path.join(base, 'RIMU', 'Instances')
  );
  assert.equal(
    remapLegacyNameSegments(
      path.join(base, 'RimWorld Mod Updater Backup', 'Instances')
    ),
    null
  );
});

test('paths without an old name are left alone', () => {
  assert.equal(
    remapLegacyNameSegments(path.join(tempDir(), 'RIMU', 'Instances')),
    null
  );
  assert.equal(remapLegacyNameSegments(''), null);
});

test('saved paths switch to RIMU only when the RIMU folder exists', () => {
  const root = tempDir();
  const oldPath = path.join(root, 'RimWorld Mod Updater', 'Instances', 'Pack');
  const newPath = path.join(root, 'RIMU', 'Instances', 'Pack');

  // Old folder only: keep using it, nothing was moved.
  fs.mkdirSync(oldPath, { recursive: true });
  assert.equal(remapLegacyPathIfUsable(oldPath), null);

  // RIMU folder appears (rename/merge succeeded): switch to it.
  fs.mkdirSync(newPath, { recursive: true });
  assert.equal(remapLegacyPathIfUsable(oldPath), newPath);

  // Old folder is gone for good: point at the RIMU location.
  const goneOld = path.join(root, 'RimWorld Mod Updater', 'Gone');
  assert.equal(
    remapLegacyPathIfUsable(goneOld),
    path.join(root, 'RIMU', 'Gone')
  );
});

test('an old-name folder is renamed and keeps its contents', async () => {
  const root = tempDir();
  const legacy = path.join(root, 'RimWorld Mod Updater');
  const target = path.join(root, 'RIMU');
  fs.mkdirSync(path.join(legacy, 'Instances', 'Pack'), { recursive: true });
  fs.writeFileSync(path.join(legacy, 'Instances', 'instances.json'), '[]', 'utf-8');

  const result = await migrateLegacyNameFolders([{ legacyRoot: legacy, newRoot: target }]);

  assert.deepEqual(result.renamed, [target]);
  assert.equal(fs.existsSync(legacy), false);
  assert.equal(
    fs.readFileSync(path.join(target, 'Instances', 'instances.json'), 'utf-8'),
    '[]'
  );
});

test('when both folders exist, missing entries are copied and nothing is overwritten', async () => {
  const root = tempDir();
  const legacy = path.join(root, 'RimWorld Mod Updater');
  const target = path.join(root, 'RIMU');
  fs.mkdirSync(path.join(legacy, 'Instances', 'Old'), { recursive: true });
  fs.writeFileSync(path.join(legacy, 'legacy.txt'), 'legacy', 'utf-8');
  fs.mkdirSync(path.join(target, 'Instances', 'New'), { recursive: true });
  fs.writeFileSync(path.join(target, 'shared.txt'), 'current', 'utf-8');
  fs.writeFileSync(path.join(legacy, 'shared.txt'), 'old', 'utf-8');

  const result = await migrateLegacyNameFolders([{ legacyRoot: legacy, newRoot: target }]);

  assert.deepEqual(result.merged, [target]);
  assert.equal(fs.existsSync(legacy), true, 'the old folder is kept as a backup');
  assert.equal(fs.readFileSync(path.join(target, 'shared.txt'), 'utf-8'), 'current');
  assert.equal(fs.readFileSync(path.join(target, 'legacy.txt'), 'utf-8'), 'legacy');
  assert.equal(fs.existsSync(path.join(target, 'Instances', 'Old')), true);
  assert.equal(fs.existsSync(path.join(target, 'Instances', 'New')), true);

  const second = await migrateLegacyNameFolders([{ legacyRoot: legacy, newRoot: target }]);
  assert.deepEqual(second.merged, []);
  assert.deepEqual(second.skipped, [target]);
});

test('a missing old folder is a no-op', async () => {
  const root = tempDir();
  const result = await migrateLegacyNameFolders([
    {
      legacyRoot: path.join(root, 'RimWorld Mod Updater'),
      newRoot: path.join(root, 'RIMU'),
    },
  ]);

  assert.deepEqual(result.renamed, []);
  assert.deepEqual(result.merged, []);
  assert.equal(fs.existsSync(path.join(root, 'RIMU')), false);
});
