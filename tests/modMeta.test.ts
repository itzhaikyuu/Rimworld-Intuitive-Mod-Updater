import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyModMeta,
  normalizeTags,
  parseModMeta,
  sanitizeNote,
  type ModMetaMap,
} from '../electron/modMeta';

test('tags split on commas, trim, dedupe case-insensitively and keep casing', () => {
  assert.deepEqual(normalizeTags([' QoL , qol', 'Textures', '', '   ']), [
    'QoL',
    'Textures',
  ]);
  assert.deepEqual(normalizeTags('nope'), []);
});

test('tags are capped in count and length', () => {
  const many = Array.from({ length: 30 }, (_, i) => `tag${i}`);
  assert.equal(normalizeTags(many).length, 12);
  assert.equal(normalizeTags(['x'.repeat(80)])[0].length, 24);
});

test('notes keep newlines but are capped', () => {
  assert.equal(sanitizeNote('a\r\nb'), 'a\nb');
  assert.equal(sanitizeNote('x'.repeat(9000)).length, 4000);
  assert.equal(sanitizeNote(42), '');
});

test('apply sets, patches and removes entries', () => {
  const withTags = applyModMeta({}, 'Ludeon.RimWorld', { tags: ['core'] }, 'now');
  assert.deepEqual(withTags['ludeon.rimworld'].tags, ['core']);

  const patched = applyModMeta(withTags, 'ludeon.rimworld', { note: 'hello' }, 'later');
  assert.deepEqual(patched['ludeon.rimworld'].tags, ['core']);
  assert.equal(patched['ludeon.rimworld'].note, 'hello');

  const cleared = applyModMeta(patched, 'ludeon.rimworld', { tags: [], note: '' }, 'z');
  assert.deepEqual(cleared, {});
});

test('parsing survives junk and keeps good entries', () => {
  const meta: ModMetaMap = {
    'a.mod': { tags: ['x'], note: 'n', updatedAt: '2026-01-01T00:00:00.000Z' },
  };
  const parsed = parseModMeta(JSON.stringify({ mods: meta }));
  assert.deepEqual(parsed, meta);
  assert.deepEqual(parseModMeta('{"mods": {"b.mod": 5}}'), {});
  assert.deepEqual(parseModMeta('nonsense'), {});
});
