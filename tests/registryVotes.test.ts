import assert from 'node:assert/strict';
import test from 'node:test';
import { applyVote, nextVote, sortEntries } from '../src/utils/registryVotes.ts';

test('pressing the vote you already have takes it back', () => {
  assert.equal(nextVote(0, 1), 1);
  assert.equal(nextVote(1, 1), 0);
  assert.equal(nextVote(1, -1), -1);
  assert.equal(nextVote(-1, -1), 0);
});

test('a replacement vote moves one count up and the other down', () => {
  assert.deepEqual(applyVote({ up: 3, down: 1 }, 1, -1), { up: 2, down: 2 });
  assert.deepEqual(applyVote({ up: 3, down: 1 }, 0, 1), { up: 4, down: 1 });
  assert.deepEqual(applyVote({ up: 3, down: 1 }, 1, 0), { up: 2, down: 1 });
  // Counts are never allowed to go below zero on a stale row.
  assert.deepEqual(applyVote({ up: 0, down: 0 }, 1, 0), { up: 0, down: 0 });
});

test('top sorts by score, then by newest', () => {
  const rows = [
    { file: 'a', updatedAt: '2026-01-01', up: 1, down: 0, issue: 1 },
    { file: 'b', updatedAt: '2026-02-01', up: 1, down: 0, issue: 2 },
    { file: 'c', updatedAt: '2025-12-01', up: 5, down: 0, issue: 3 },
  ];
  assert.deepEqual(
    sortEntries(rows, 'top').map((row) => row.file),
    ['c', 'b', 'a']
  );
  assert.deepEqual(
    sortEntries(rows, 'new').map((row) => row.file),
    ['b', 'a', 'c']
  );
});
