import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_MODPACK_MODS,
  MODPACK_SCHEMA,
  buildModpack,
  gameLineOf,
  modpackFileName,
  normalizeLoadOrder,
  orderForInstalled,
  parseModpack,
  serializeModpack,
} from '../electron/modpack';

const NOW = new Date('2026-01-02T03:04:05.000Z');

function sample() {
  return buildModpack({
    name: 'Vanilla Plus',
    version: '1.3.0',
    gameVersion: '1.6.4109 rev435',
    description: 'A small, balanced pack.',
    author: 'someone',
    mods: [
      { workshopId: '2009463077', packageId: 'brrainz.harmony', name: 'Harmony' },
      { workshopId: '', packageId: 'local.mod', name: 'Local mod' },
      { workshopId: '123456789', packageId: 'not a package id', name: 'Bad' },
    ],
    loadOrder: ['brrainz.harmony', 'ludeon.rimworld', 'brrainz.harmony'],
    now: NOW,
  });
}

test('builds a modpack with a normalised load order', () => {
  const pack = sample();
  assert.equal(pack.schema, MODPACK_SCHEMA);
  // Core is moved to the front and duplicates removed.
  assert.deepEqual(pack.loadOrder, ['ludeon.rimworld', 'brrainz.harmony']);
  // A mod without a valid package id is dropped, not exported broken.
  assert.equal(pack.mods.length, 2);
  assert.equal(pack.id, 'vanilla-plus');
});

test('a built modpack survives a round trip through a file', () => {
  const original = sample();
  const parsed = parseModpack(serializeModpack(original));
  assert.equal(parsed.name, original.name);
  assert.equal(parsed.version, '1.3.0');
  assert.equal(parsed.gameVersion, '1.6.4109 rev435');
  assert.equal(parsed.mods.length, 2);
  assert.deepEqual(parsed.loadOrder, original.loadOrder);
  assert.equal(gameLineOf(parsed.gameVersion), '1.6');
});

test('rejects files that are not modpacks, with a readable message', () => {
  assert.throws(() => parseModpack('not json'), /not a RIMU modpack/i);
  assert.throws(() => parseModpack('{}'), /not a RIMU modpack/i);
  assert.throws(
    () => parseModpack(JSON.stringify({ schema: 'rimu.modpack/9', name: 'x', mods: [] })),
    /does not understand/i
  );
  assert.throws(
    () => parseModpack(JSON.stringify({ schema: MODPACK_SCHEMA, name: 'x', mods: [] })),
    /does not list any usable mods/i
  );
});

test('ignores unsafe or malformed entries in an imported file', () => {
  const parsed = parseModpack(
    JSON.stringify({
      schema: MODPACK_SCHEMA,
      name: 'Pack',
      mods: [
        { workshopId: 'javascript:alert(1)', packageId: 'ok.mod', name: 'Fine' },
        { workshopId: '2009463077', packageId: '../escape', name: 'No' },
        { workshopId: '2009463077', packageId: 'ok.mod', name: 'Duplicate' },
      ],
      loadOrder: ['OK.MOD', 'bad id!', 'ludeon.rimworld'],
    })
  );
  assert.equal(parsed.mods.length, 1);
  assert.equal(parsed.mods[0]?.workshopId, '');
  assert.deepEqual(parsed.loadOrder, ['ludeon.rimworld', 'ok.mod']);
});

test('caps how many mods a file can claim', () => {
  const mods = Array.from({ length: MAX_MODPACK_MODS + 20 }, (_, index) => ({
    workshopId: '',
    packageId: `mod.${index}`,
    name: `Mod ${index}`,
  }));
  const pack = buildModpack({ name: 'Big', mods, loadOrder: [], now: NOW });
  assert.equal(pack.mods.length, MAX_MODPACK_MODS);
});

test('load order written for an install only lists installed mods', () => {
  const order = orderForInstalled(
    ['brrainz.harmony', 'missing.mod', 'ludeon.rimworld'],
    ['brrainz.harmony', 'ludeon.rimworld', 'other.mod']
  );
  assert.deepEqual(order, ['ludeon.rimworld', 'brrainz.harmony', 'other.mod']);
});

test('export file names are usable on Windows', () => {
  assert.equal(
    modpackFileName('My: Pack/1', '2.0.0'),
    'My-Pack-1-2.0.0.rimu-modpack'
  );
  assert.equal(modpackFileName('', ''), 'modpack.rimu-modpack');
});

test('normalizeLoadOrder drops empty and duplicate ids', () => {
  assert.deepEqual(normalizeLoadOrder(['', 'a.mod', 'A.MOD', 'b.mod']), [
    'a.mod',
    'b.mod',
  ]);
});
