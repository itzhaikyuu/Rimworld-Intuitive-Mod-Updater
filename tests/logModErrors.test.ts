import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeLog } from '../src/utils/logAnalysis';
import {
  emptyLogErrorSummary,
  summarizeLogByMod,
} from '../src/utils/logModErrors';

test('summarizeLogByMod counts distinct issues per mod', () => {
  const lines = [
    'Exception in Harmony patch of some.mod',
    'NullReferenceException: bad thing (at line 1)',
    'Could not find def Foo for other.mod',
  ];
  const report = analyzeLog(lines, [
    { packageId: 'some.mod', folder: 'SomeMod', name: 'Some Mod' },
    { packageId: 'other.mod', folder: 'OtherMod', name: 'Other Mod' },
  ]);
  const summary = summarizeLogByMod(report);
  assert.equal(summary.totalErrors, report.errors.length);
  assert.equal(summary.byPackageId['some.mod'].errors >= 1, true);
});

test('summarizeLogByMod handles a missing report', () => {
  assert.deepEqual(summarizeLogByMod(null), emptyLogErrorSummary());
});
