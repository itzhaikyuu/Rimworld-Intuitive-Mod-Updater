import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeOrderIds,
  parseSavedLoadOrders,
  upsertSavedLoadOrder,
  type SavedLoadOrder,
} from '../electron/loadOrders';

const entry = (id: string, name = id): SavedLoadOrder => ({
  id,
  name,
  instanceId: 'inst-1',
  ids: ['ludeon.rimworld'],
  createdAt: '2026-01-01T00:00:00.000Z',
});

test('normalises ids: lowercase, dedupe, invalid dropped, order kept', () => {
  assert.deepEqual(
    normalizeOrderIds(['A.Mod', 'a.mod', '', 'bad id!', 'b.mod']),
    ['a.mod', 'b.mod']
  );
  assert.deepEqual(normalizeOrderIds('nope'), []);
});

test('parsing rejects malformed entries instead of throwing', () => {
  const parsed = parseSavedLoadOrders(
    JSON.stringify({
      loadOrders: [
        { ...entry('ok') },
        { id: 'missing-fields' },
        { ...entry('bad-ids'), ids: [1, 2] },
      ],
    })
  );
  assert.deepEqual(
    parsed.map((o) => o.id),
    ['ok']
  );
  assert.deepEqual(parseSavedLoadOrders('not json'), []);
  assert.deepEqual(parseSavedLoadOrders('{}'), []);
});

test('upsert puts the newest first and replaces the same id', () => {
  const first = upsertSavedLoadOrder([], entry('one'));
  const second = upsertSavedLoadOrder(first, entry('two'));
  assert.deepEqual(
    second.map((o) => o.id),
    ['two', 'one']
  );
  const replaced = upsertSavedLoadOrder(second, { ...entry('one'), name: 'renamed' });
  assert.equal(replaced.length, 2);
  assert.equal(replaced[0].name, 'renamed');
});

test('upsert caps the list', () => {
  let list: SavedLoadOrder[] = [];
  for (let i = 0; i < 120; i += 1) list = upsertSavedLoadOrder(list, entry(`o${i}`));
  assert.equal(list.length, 100);
  assert.equal(list[0].id, 'o119');
});
