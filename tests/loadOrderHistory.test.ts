import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  MAX_HISTORY_ENTRIES,
  readLoadOrderHistory,
  recordLoadOrderHistory,
} from '../electron/loadOrderHistory';

test('an unchanged list is not recorded twice', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'rimu-history-'));
  await recordLoadOrderHistory(dir, 'inst', ['a', 'b']);
  const afterSecond = await recordLoadOrderHistory(dir, 'inst', ['a', 'b']);
  assert.equal(afterSecond.length, 1);
  assert.deepEqual(afterSecond[0].ids, ['a', 'b']);
  assert.ok(afterSecond[0].createdAt);
  await fsp.rm(dir, { recursive: true, force: true });
});

test('a changed order becomes a new newest entry', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'rimu-history-'));
  await recordLoadOrderHistory(dir, 'inst', ['a', 'b']);
  const entries = await recordLoadOrderHistory(dir, 'inst', ['b', 'a']);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0].ids, ['b', 'a']);
  assert.deepEqual(entries[1].ids, ['a', 'b']);
  await fsp.rm(dir, { recursive: true, force: true });
});

test('instances keep separate histories', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'rimu-history-'));
  await recordLoadOrderHistory(dir, 'one', ['a']);
  await recordLoadOrderHistory(dir, 'two', ['b']);
  assert.deepEqual(
    (await readLoadOrderHistory(dir, 'one')).map((entry) => entry.ids),
    [['a']]
  );
  assert.deepEqual(
    (await readLoadOrderHistory(dir, 'two')).map((entry) => entry.ids),
    [['b']]
  );
  await fsp.rm(dir, { recursive: true, force: true });
});

test('old entries fall off once the cap is reached', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'rimu-history-'));
  for (let i = 0; i < MAX_HISTORY_ENTRIES + 5; i += 1) {
    await recordLoadOrderHistory(dir, 'inst', [`mod${i}`]);
  }
  const entries = await readLoadOrderHistory(dir, 'inst');
  assert.equal(entries.length, MAX_HISTORY_ENTRIES);
  assert.deepEqual(entries[0].ids, [`mod${MAX_HISTORY_ENTRIES + 4}`]);
  await fsp.rm(dir, { recursive: true, force: true });
});

test('a missing history file reads as empty instead of throwing', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'rimu-history-'));
  assert.deepEqual(await readLoadOrderHistory(dir, 'nope'), []);
  await fsp.rm(dir, { recursive: true, force: true });
});
