import test from 'node:test';
import assert from 'node:assert/strict';
import { SteamLoadGate } from '../src/utils/steamLoadGate';

const tick = (ms = 15) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until the condition holds, so the assertions do not depend on timing. */
async function waitFor(
  condition: () => boolean,
  timeoutMs = 2000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition() && Date.now() < deadline) {
    await tick(5);
  }
}

test('only maxConcurrent loads start until a slot is released', async () => {
  const gate = new SteamLoadGate({ maxConcurrent: 1, minGapMs: 0 });
  const started: string[] = [];

  void gate.acquire().then(() => started.push('first'));
  const second = gate.acquire().then(() => started.push('second'));

  await waitFor(() => started.length === 1);
  // Give the gate time to start a second load it should not start.
  await tick(30);
  assert.deepEqual(started, ['first']);
  assert.equal(gate.pending, 1);

  gate.release();
  await waitFor(() => started.length === 2);
  assert.deepEqual(started, ['first', 'second']);
  assert.equal(gate.pending, 0);

  gate.release();
  await second;
});

test('two loads run together when maxConcurrent is two', async () => {
  const gate = new SteamLoadGate({ maxConcurrent: 2, minGapMs: 0 });
  const started: string[] = [];

  void gate.acquire().then(() => started.push('a'));
  void gate.acquire().then(() => started.push('b'));
  void gate.acquire().then(() => started.push('c'));

  await waitFor(() => started.length >= 2);
  await tick(30);
  assert.deepEqual(started.slice(0, 2), ['a', 'b']);
  assert.equal(started.length, 2);

  gate.release();
  await waitFor(() => started.length === 3);
  assert.deepEqual(started, ['a', 'b', 'c']);

  gate.release();
  gate.release();
});

test('pacing can be slowed down after Steam rate limits', async () => {
  const gate = new SteamLoadGate({ maxConcurrent: 1, minGapMs: 0 });
  gate.setMinGapMs(40);
  assert.equal(gate.pacingMs, 40);

  const started: number[] = [];
  const before = Date.now();
  void gate.acquire().then(() => started.push(Date.now() - before));
  await waitFor(() => started.length === 1);

  gate.release();
  void gate.acquire().then(() => started.push(Date.now() - before));
  await waitFor(() => started.length === 2);

  // The second start waited for the pacing gap instead of firing immediately.
  assert.ok(started[1] >= 30, `second start after ${started[1]}ms`);
  gate.release();
});
