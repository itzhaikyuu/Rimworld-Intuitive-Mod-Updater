import assert from 'node:assert/strict';
import test from 'node:test';
import { listActiveModIds, moveActiveModInXml } from '../electron/modsConfigXml';

const xmlOf = (ids: string[]) =>
  `<?xml version="1.0"?>\n<ModsConfigData>\n  <activeMods>\n${ids
    .map((id) => `    <li>${id}</li>`)
    .join('\n')}\n  </activeMods>\n  <knownExpansions />\n</ModsConfigData>\n`;

const BASE = ['ludeon.rimworld', 'a.one', 'b.two', 'c.three'];

test('moves a mod one slot up', () => {
  const result = moveActiveModInXml(xmlOf(BASE), 'B.TWO', { direction: 'up' });
  assert.equal(result.changed, true);
  assert.deepEqual(result.order, ['ludeon.rimworld', 'b.two', 'a.one', 'c.three']);
});

test('moves a mod one slot down', () => {
  const result = moveActiveModInXml(xmlOf(BASE), 'a.one', { direction: 'down' });
  assert.deepEqual(result.order, ['ludeon.rimworld', 'b.two', 'a.one', 'c.three']);
});

test('the first mod after Core cannot move up', () => {
  const result = moveActiveModInXml(xmlOf(BASE), 'a.one', { direction: 'up' });
  assert.equal(result.changed, false);
  assert.deepEqual(result.order, BASE);
});

test('nothing moves above Core', () => {
  const result = moveActiveModInXml(xmlOf(BASE), 'c.three', {
    before: 'ludeon.rimworld',
  });
  assert.deepEqual(result.order, ['ludeon.rimworld', 'c.three', 'a.one', 'b.two']);
});

test('Core never moves', () => {
  for (const move of [
    { direction: 'down' as const },
    { before: 'c.three' },
    { after: 'c.three' },
  ]) {
    const result = moveActiveModInXml(xmlOf(BASE), 'ludeon.rimworld', move);
    assert.equal(result.changed, false);
    assert.deepEqual(result.order, BASE);
  }
});

test('drops before and after another mod', () => {
  const before = moveActiveModInXml(xmlOf(BASE), 'c.three', { before: 'a.one' });
  assert.deepEqual(before.order, ['ludeon.rimworld', 'c.three', 'a.one', 'b.two']);

  const after = moveActiveModInXml(xmlOf(BASE), 'a.one', { after: 'c.three' });
  assert.deepEqual(after.order, ['ludeon.rimworld', 'b.two', 'c.three', 'a.one']);
});

test('a stale target or an inactive mod changes nothing', () => {
  assert.equal(
    moveActiveModInXml(xmlOf(BASE), 'not.installed', { direction: 'up' }).changed,
    false
  );
  assert.equal(
    moveActiveModInXml(xmlOf(BASE), 'a.one', { before: 'gone.mod' }).changed,
    false
  );
  assert.equal(
    moveActiveModInXml(xmlOf(BASE), 'a.one', { after: 'gone.mod' }).changed,
    false
  );
});

test('dropping a mod where it already is reports no change', () => {
  const result = moveActiveModInXml(xmlOf(BASE), 'b.two', { after: 'a.one' });
  assert.equal(result.changed, false);
  assert.deepEqual(result.order, BASE);
});

test('the written list keeps every other entry', () => {
  const xml = xmlOf(BASE);
  const { order } = moveActiveModInXml(xml, 'a.one', { direction: 'down' });
  assert.deepEqual([...order].sort(), [...listActiveModIds(xml)].sort());
});
