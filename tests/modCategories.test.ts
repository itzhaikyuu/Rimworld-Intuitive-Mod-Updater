import test from 'node:test';
import assert from 'node:assert/strict';
import {
  categorizeMod,
  isSavedMod,
  MOD_CATEGORY_IDS,
} from '../src/utils/modCategories';

test('categorizeMod returns a known category id', () => {
  for (const id of MOD_CATEGORY_IDS) {
    assert.equal(typeof id, 'string');
  }
  assert.equal(categorizeMod({ name: 'Harmony', description: 'A framework library' }), 'framework');
  assert.equal(categorizeMod({ name: 'Some Mod', description: 'Russian translation' }), 'translations');
  assert.equal(categorizeMod({ name: 'Retexture Pack', description: 'new sprites' }), 'textures');
  assert.equal(categorizeMod({ name: 'Bugfix Collection', description: 'patches' }), 'patches');
  assert.equal(categorizeMod({ name: 'RimWorld Factions', description: 'races and gear' }), 'factions');
  assert.equal(categorizeMod({ name: 'Farming Expanded', description: 'biomes and plants' }), 'world');
  assert.equal(categorizeMod({ name: 'Better UI', description: 'interface tweaks' }), 'ui');
  assert.equal(categorizeMod({ name: 'Quests Reworked', description: 'gameplay mechanics' }), 'gameplay');
  assert.equal(categorizeMod({ name: 'Zebra', description: 'stripes' }), 'other');
});

test('isSavedMod reads the reserved tag case-insensitively', () => {
  assert.equal(isSavedMod({ tags: ['Saved'] }), true);
  assert.equal(isSavedMod({ tags: ['saved', 'other'] }), true);
  assert.equal(isSavedMod({ tags: ['other'] }), false);
  assert.equal(isSavedMod(undefined), false);
});
