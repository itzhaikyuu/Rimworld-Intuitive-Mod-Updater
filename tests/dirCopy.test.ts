import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  copyDirectoryContents,
  copyMissingDirectoryContents,
  directoryHasContent,
} from '../electron/dirCopy';

async function tempRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'rimu-dircopy-'));
}

test('copyMissingDirectoryContents copies scenarios without overwriting', async () => {
  const root = await tempRoot();
  const source = path.join(root, 'Scenarios');
  const target = path.join(root, 'Instance', 'SaveData', 'Scenarios');
  await fs.mkdir(source, { recursive: true });
  await fs.writeFile(path.join(source, 'Scenarios.rsc'), 'original');
  await fs.writeFile(path.join(source, 'Crashlanded.rsc'), 'crash');

  // Existing file in the target must win.
  await fs.mkdir(target, { recursive: true });
  await fs.writeFile(path.join(target, 'Scenarios.rsc'), 'user-edited');

  const copied = await copyMissingDirectoryContents(source, target);

  assert.equal(copied, 1);
  assert.equal(
    await fs.readFile(path.join(target, 'Scenarios.rsc'), 'utf8'),
    'user-edited'
  );
  assert.equal(
    await fs.readFile(path.join(target, 'Crashlanded.rsc'), 'utf8'),
    'crash'
  );
});

test('copyMissingDirectoryContents creates a missing target folder', async () => {
  const root = await tempRoot();
  const source = path.join(root, 'Scenarios');
  const target = path.join(root, 'new', 'Scenarios');
  await fs.mkdir(source, { recursive: true });
  await fs.writeFile(path.join(source, 'Only.rsc'), 'x');

  const copied = await copyMissingDirectoryContents(source, target);

  assert.equal(copied, 1);
  assert.equal(await fs.readFile(path.join(target, 'Only.rsc'), 'utf8'), 'x');
});

test('copyMissingDirectoryContents is a no-op when the source is absent', async () => {
  const root = await tempRoot();
  const copied = await copyMissingDirectoryContents(
    path.join(root, 'missing'),
    path.join(root, 'target')
  );
  assert.equal(copied, 0);
});

test('copyDirectoryContents overwrites and reports entry count', async () => {
  const root = await tempRoot();
  const source = path.join(root, 'Config');
  const target = path.join(root, 'Instance', 'SaveData', 'Config');
  await fs.mkdir(source, { recursive: true });
  await fs.writeFile(path.join(source, 'ModsConfig.xml'), 'new');

  await fs.mkdir(target, { recursive: true });
  await fs.writeFile(path.join(target, 'ModsConfig.xml'), 'old');

  const copied = await copyDirectoryContents(source, target);

  assert.equal(copied, 1);
  assert.equal(
    await fs.readFile(path.join(target, 'ModsConfig.xml'), 'utf8'),
    'new'
  );
});

test('directoryHasContent distinguishes missing, empty, and populated folders', async () => {
  const root = await tempRoot();
  const empty = path.join(root, 'empty');
  await fs.mkdir(empty, { recursive: true });

  assert.equal(await directoryHasContent(path.join(root, 'missing')), false);
  assert.equal(await directoryHasContent(empty), false);

  await fs.writeFile(path.join(empty, 'scenario.rsc'), 'x');
  assert.equal(await directoryHasContent(empty), true);
});
