import test from 'node:test';
import assert from 'node:assert/strict';
import { isRimWorldTaskLine } from '../electron/gameProcess';

test('tasklist lines for a running RimWorld are recognised', () => {
  assert.equal(
    isRimWorldTaskLine('"RimWorldWin64.exe","20384","Console","1","1,536,128 K"'),
    true
  );
  assert.equal(
    isRimWorldTaskLine('"RimWorld.exe","4800","Console","1","800,000 K"'),
    true
  );
  assert.equal(isRimWorldTaskLine('"rimworldwin64.exe","1","Console","1","1 K"'), true);
});

test('other processes do not count as RimWorld', () => {
  assert.equal(isRimWorldTaskLine('"RIMU.exe","999","Console","1","200,000 K"'), false);
  assert.equal(isRimWorldTaskLine('"steam.exe","100","Console","1","50,000 K"'), false);
  assert.equal(isRimWorldTaskLine('"RimWorldMyModderTool.exe","1","Console","1","1 K"'), false);
  assert.equal(isRimWorldTaskLine(''), false);
  assert.equal(isRimWorldTaskLine('INFO: No tasks are running which match the specified criteria.'), false);
});
