import test from 'node:test';
import assert from 'node:assert/strict';
import {
  copyAction,
  copyVerdict,
  newestDeclaredLine,
} from '../src/utils/modpackCopyCompat';

test('a mod declaring the pack line can be copied', () => {
  assert.equal(copyVerdict(['1.7'], '1.7'), 'ok');
  assert.equal(copyVerdict(['1.5', '1.6', '1.7'], '1.7'), 'ok');
});

test('1.6 mods are reusable on 1.7', () => {
  assert.equal(copyVerdict(['1.6'], '1.7'), 'ok');
});

test('a 1.5 mod on a 1.7 pack is out of date', () => {
  assert.equal(copyVerdict(['1.5'], '1.7'), 'out-of-date');
  assert.equal(copyVerdict(['1.4', '1.5'], '1.6'), 'out-of-date');
});

test('a mod built for a newer line is reported separately', () => {
  assert.equal(copyVerdict(['1.8'], '1.7'), 'newer');
});

test('an undeclared or unknown target is left alone', () => {
  assert.equal(copyVerdict([], '1.7'), 'ok');
  assert.equal(copyVerdict(['1.5'], ''), 'ok');
});

test('reports the newest declared line', () => {
  assert.equal(newestDeclaredLine(['1.5', '1.7', '1.6']), '1.7');
  assert.equal(newestDeclaredLine([]), '');
});

test('the copy decision table covers every case', () => {
  // Nothing to copy from: always download.
  assert.equal(copyAction(false, 'missing'), 'download');
  assert.equal(copyAction(false, 'ok'), 'download');
  assert.equal(copyAction(false, 'out-of-date'), 'download');
  assert.equal(copyAction(false, 'newer'), 'download');

  // A usable copy is copied; an old one is held for the user's answer.
  assert.equal(copyAction(true, 'ok'), 'copy');
  assert.equal(copyAction(true, 'out-of-date'), 'hold');

  // A newer build is never reused.
  assert.equal(copyAction(true, 'newer'), 'download');
  assert.equal(copyAction(true, 'missing'), 'download');
});

test('the verdict feeds the action the way the import expects', () => {
  const cases: [string[], string, string][] = [
    [['1.7'], '1.7', 'copy'],
    [['1.6'], '1.7', 'copy'],
    [[], '1.7', 'copy'],
    [['1.5'], '1.7', 'hold'],
    [['1.8'], '1.7', 'download'],
  ];
  for (const [declared, target, expected] of cases) {
    assert.equal(
      copyAction(true, copyVerdict(declared, target)),
      expected,
      `${declared.join(',') || 'none'} on ${target}`
    );
  }
});
