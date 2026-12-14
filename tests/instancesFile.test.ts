import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  parseInstances,
  readInstancesFile,
  salvageInstances,
  writeInstancesFile,
} from '../electron/instancesFile';
import type { GameInstance } from '../src/types/mods';

function tempFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-instances-file-'));
  return path.join(dir, 'instances.json');
}

function instance(id: string, name: string, modsFolderPath: string): GameInstance {
  return {
    id,
    name,
    modsFolderPath,
    modsConfigPath: '',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const pack = instance('pack-1', 'Pack', 'C:\\Instances\\Pack\\Mods');
const other = instance('other-1', 'Other', 'C:\\Instances\\Other\\Mods');

test('a written list reads back unchanged and keeps a backup', async () => {
  const file = tempFile();
  await writeInstancesFile(file, [pack]);
  await writeInstancesFile(file, [pack, other]);

  assert.deepEqual(await readInstancesFile(file), [pack, other]);
  const backup = fs.readFileSync(`${file}.bak`, 'utf-8');
  assert.match(backup, /pack-1/);
  assert.doesNotMatch(backup, /other-1/);
});

test('saves at the same time do not mix in the file', async () => {
  const file = tempFile();
  await Promise.all(
    Array.from({ length: 12 }, (_, index) =>
      writeInstancesFile(file, [instance(`id-${index}`, `Pack ${index}`, `C:\\P${index}\\Mods`)])
    )
  );

  const parsed = parseInstances(fs.readFileSync(file, 'utf-8'));
  assert.ok(parsed);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 'id-11');
  assert.deepEqual(
    fs.readdirSync(path.dirname(file)).filter((name) => name.endsWith('.tmp')),
    []
  );
});

test('two glued lists are recovered without losing an instance', async () => {
  const file = tempFile();
  // This is the shape a mixed write left behind.
  fs.writeFileSync(
    file,
    `{"instances":[${JSON.stringify(pack)}]}{"id":"other-1","name":"Other","modsFolderPath":"C:\\\\Instances\\\\Other\\\\Mods"}]}`,
    'utf-8'
  );

  assert.equal(parseInstances(fs.readFileSync(file, 'utf-8')), null);
  const ids = salvageInstances(fs.readFileSync(file, 'utf-8')).map((item) => item.id);
  assert.deepEqual(ids, ['pack-1', 'other-1']);

  const recovered = await readInstancesFile(file);
  assert.deepEqual(
    recovered.map((item) => item.id),
    ['pack-1', 'other-1']
  );
  // The repaired list is written back, so the next read is a plain read.
  assert.deepEqual(parseInstances(fs.readFileSync(file, 'utf-8')), recovered);
  assert.ok(
    fs
      .readdirSync(path.dirname(file))
      .some((name) => name.startsWith('instances.json.corrupt-'))
  );
});

test('a file with no recoverable entry falls back to the backup', async () => {
  const file = tempFile();
  // The backup is the list from before the newest save.
  await writeInstancesFile(file, [pack]);
  await writeInstancesFile(file, [pack, other]);
  fs.writeFileSync(file, '{"instances":[{"id":', 'utf-8');

  const recovered = await readInstancesFile(file);
  assert.deepEqual(
    recovered.map((item) => item.id),
    ['pack-1']
  );
});

test('a missing file is an empty list, not an error', async () => {
  assert.deepEqual(await readInstancesFile(tempFile()), []);
});
