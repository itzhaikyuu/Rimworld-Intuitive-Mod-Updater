import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareSaveToActive,
  normalizePackageId,
  parseSaveMods,
} from '../electron/saveMods';

const saveHead = `<?xml version="1.0" encoding="utf-8"?>
<savegame>
  <meta>
    <gameVersion>1.6.4109 rev435</gameVersion>
    <modIds>
      <li>Ludeon.RimWorld</li>
      <li>brrainz.harmony</li>
      <li>unlimitedhugs.hugslib</li>
      <li>OskarPotocki.VanillaFactionsExpanded</li>
    </modIds>
    <modSteamIds>
      <li>2009463077</li>
      <li>818773962</li>
      <li>2010668334</li>
    </modSteamIds>
  </meta>
  <game>
    <name>Crashlanded</name>
  </game>
</savegame>`;

test('parses package ids, workshop ids and the game version', () => {
  const parsed = parseSaveMods(saveHead);
  assert.ok(parsed);
  assert.equal(parsed!.gameVersion, '1.6.4109 rev435');
  assert.deepEqual(parsed!.packageIds, [
    'ludeon.rimworld',
    'brrainz.harmony',
    'unlimitedhugs.hugslib',
    'oskarpotocki.vanillafactionsexpanded',
  ]);
  assert.deepEqual(parsed!.workshopIds, [
    '2009463077',
    '818773962',
    '2010668334',
  ]);
});

test('core is kept in the order the file lists it', () => {
  const parsed = parseSaveMods(saveHead);
  assert.equal(parsed!.packageIds[0], 'ludeon.rimworld');
});

test('survives a BOM and still finds the meta block', () => {
  const parsed = parseSaveMods(`\uFEFF${saveHead}`);
  assert.equal(parsed!.packageIds.length, 4);
});

test('a save without a meta block is not treated as a modded save', () => {
  assert.equal(parseSaveMods('<savegame><game/></savegame>'), null);
});

test('blank <li> entries are dropped', () => {
  const parsed = parseSaveMods(`<savegame><meta>
    <modIds>
      <li>ludeon.rimworld</li>
      <li>   </li>
      <li></li>
      <li>A.B</li>
    </modIds>
  </meta></savegame>`);
  assert.deepEqual(parsed!.packageIds, ['ludeon.rimworld', 'a.b']);
});

test('duplicate ids are collapsed without changing order', () => {
  const parsed = parseSaveMods(`<savegame><meta><modIds>
    <li>B.Mod</li><li>a.mod</li><li>b.mod</li>
  </modIds></meta></savegame>`);
  assert.deepEqual(parsed!.packageIds, ['b.mod', 'a.mod']);
});

test('compares a save against the active list', () => {
  const save = {
    packageIds: ['ludeon.rimworld', 'a.mod', 'b.mod', 'c.mod'],
    workshopIds: [],
  };
  const result = compareSaveToActive(
    save,
    ['ludeon.rimworld', 'a.mod', 'c.mod', 'extra.mod'],
    new Set(['ludeon.rimworld', 'a.mod', 'b.mod', 'c.mod'])
  );
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.inactive, ['b.mod']);
  assert.deepEqual(result.extraActive, ['extra.mod']);
  assert.deepEqual(result.orderChanged, []);
});

test('ids that are neither installed nor active count as missing', () => {
  const result = compareSaveToActive(
    { packageIds: ['ludeon.rimworld', 'gone.mod'], workshopIds: [] },
    ['ludeon.rimworld'],
    new Set(['ludeon.rimworld'])
  );
  assert.deepEqual(result.missing, ['gone.mod']);
});

test('a save mod that is active but not installed is not reported missing', () => {
  const result = compareSaveToActive(
    { packageIds: ['ludeon.rimworld', 'a.mod'], workshopIds: [] },
    ['ludeon.rimworld', 'a.mod'],
    new Set(['ludeon.rimworld'])
  );
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.inactive, []);
});

test('identical order produces no orderChanged entries', () => {
  const ids = ['ludeon.rimworld', 'a.mod', 'b.mod'];
  const result = compareSaveToActive(
    { packageIds: ids, workshopIds: [] },
    [...ids],
    new Set(ids)
  );
  assert.deepEqual(result.orderChanged, []);
});

test('a rotated order is reported', () => {
  const result = compareSaveToActive(
    { packageIds: ['a.mod', 'b.mod', 'c.mod'], workshopIds: [] },
    ['b.mod', 'c.mod', 'a.mod'],
    new Set(['a.mod', 'b.mod', 'c.mod'])
  );
  assert.deepEqual(result.orderChanged, ['a.mod']);
});

test('comparison normalizes case on both sides', () => {
  const result = compareSaveToActive(
    { packageIds: ['A.Mod'], workshopIds: [] },
    ['a.mod'],
    new Set(['A.MOD'])
  );
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.inactive, []);
  assert.deepEqual(result.extraActive, []);
  assert.deepEqual(result.orderChanged, []);
});

test('null-ish inputs do not throw', () => {
  const result = compareSaveToActive(
    { packageIds: [], workshopIds: [] },
    [],
    new Set()
  );
  assert.deepEqual(result, {
    missing: [],
    inactive: [],
    extraActive: [],
    orderChanged: [],
  });
  assert.equal(normalizePackageId('  A.B  '), 'a.b');
});
