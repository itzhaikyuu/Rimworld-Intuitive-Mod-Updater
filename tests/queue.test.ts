import test from 'node:test';
import assert from 'node:assert/strict';
import type { QueueItem } from '../src/types/mods';
import {
  initialQueueState,
  queueReducer,
  type QueueState,
} from '../src/utils/queue';

function item(id: string, overrides: Partial<QueueItem> = {}): QueueItem {
  return {
    id,
    workshopId: id.replace(/\D/g, '') || '123456789',
    name: `Mod ${id}`,
    source: 'Workshop',
    sizeLabel: '1.00 MB',
    sizeMb: 1,
    progress: 0,
    status: 'Queued',
    targetFolder: 'C:\\Mods',
    addedAt: '12:00:00',
    ...overrides,
  };
}

function enqueue(state: QueueState, items: QueueItem[], paused = false) {
  return queueReducer(state, { type: 'ENQUEUE', items, paused });
}

test('enqueue starts the first item and leaves the rest queued', () => {
  const state = enqueue(initialQueueState, [item('a'), item('b')]);

  assert.equal(state.activeDownloadId, 'a');
  assert.equal(state.items[0]?.status, 'Downloading');
  assert.equal(state.items[0]?.progress, 5);
  assert.equal(state.items[1]?.status, 'Queued');
});

test('enqueue while paused does not start a download', () => {
  const state = enqueue(initialQueueState, [item('a')], true);

  assert.equal(state.activeDownloadId, null);
  assert.equal(state.items[0]?.status, 'Queued');
});

test('only one item downloads at a time', () => {
  let state = enqueue(initialQueueState, [item('a'), item('b')]);
  state = enqueue(state, [item('c')]);

  assert.equal(state.activeDownloadId, 'a');
  assert.equal(state.items.filter((i) => i.status === 'Downloading').length, 1);
});

test('completing the active item promotes the next queued item', () => {
  let state = enqueue(initialQueueState, [item('a'), item('b')]);
  state = queueReducer(state, {
    type: 'COMPLETE_ITEM',
    id: 'a',
    modName: 'Renamed Mod',
    paused: false,
  });

  assert.equal(state.items[0]?.status, 'Extracted');
  assert.equal(state.items[0]?.name, 'Renamed Mod');
  assert.equal(state.items[0]?.progress, 100);
  assert.equal(state.activeDownloadId, 'b');
  assert.equal(state.items[1]?.status, 'Downloading');
});

test('failing the active item promotes the next queued item', () => {
  let state = enqueue(initialQueueState, [item('a'), item('b')]);
  state = queueReducer(state, {
    type: 'FAIL_ITEM',
    id: 'a',
    errorMessage: 'SteamCMD crashed',
    paused: false,
  });

  assert.equal(state.items[0]?.status, 'Error');
  assert.equal(state.items[0]?.errorMessage, 'SteamCMD crashed');
  assert.equal(state.activeDownloadId, 'b');
});

test('completion does not start anything while paused', () => {
  let state = enqueue(initialQueueState, [item('a'), item('b')]);
  state = queueReducer(state, {
    type: 'COMPLETE_ITEM',
    id: 'a',
    paused: true,
  });

  assert.equal(state.activeDownloadId, null);
  assert.equal(state.items[1]?.status, 'Queued');
});

test('START_ITEM only starts a queued item when nothing is active', () => {
  let state = enqueue(initialQueueState, [item('a'), item('b')]);
  const blocked = queueReducer(state, { type: 'START_ITEM', id: 'b' });
  assert.equal(blocked.activeDownloadId, 'a');

  state = queueReducer(state, { type: 'REMOVE_ITEM', id: 'a' });
  const started = queueReducer(state, { type: 'START_ITEM', id: 'b' });
  assert.equal(started.activeDownloadId, 'b');
});

test('progress never regresses and only applies to downloading items', () => {
  let state = enqueue(initialQueueState, [item('a'), item('b')]);
  state = queueReducer(state, {
    type: 'UPDATE_PROGRESS',
    id: 'a',
    progress: 60,
    statusText: 'Halfway',
  });
  state = queueReducer(state, {
    type: 'UPDATE_PROGRESS',
    id: 'a',
    progress: 20,
  });
  state = queueReducer(state, {
    type: 'UPDATE_PROGRESS',
    id: 'b',
    progress: 90,
  });

  assert.equal(state.items[0]?.progress, 60);
  assert.equal(state.items[0]?.speedMbps, 'Halfway');
  assert.equal(state.items[1]?.progress, 0);
});

test('retrying an errored item re-queues it without interrupting the active item', () => {
  let state = enqueue(initialQueueState, [item('a'), item('b')]);
  state = queueReducer(state, {
    type: 'FAIL_ITEM',
    id: 'a',
    errorMessage: 'boom',
    paused: false,
  });
  state = queueReducer(state, { type: 'RETRY_ITEM', id: 'a', paused: false });

  assert.equal(state.activeDownloadId, 'b');
  assert.equal(state.items[0]?.status, 'Queued');
  assert.equal(state.items[0]?.errorMessage, undefined);
});

test('RETRY_ALL_ERRORS re-queues every errored item', () => {
  let state = enqueue(initialQueueState, [item('a'), item('b'), item('c')]);
  state = queueReducer(state, {
    type: 'FAIL_ITEM',
    id: 'a',
    errorMessage: 'x',
    paused: false,
  });
  state = queueReducer(state, {
    type: 'FAIL_ITEM',
    id: 'b',
    errorMessage: 'y',
    paused: false,
  });
  state = queueReducer(state, { type: 'RETRY_ALL_ERRORS', paused: false });

  assert.equal(state.activeDownloadId, 'c');
  assert.deepEqual(
    state.items.map((i) => i.status),
    ['Queued', 'Queued', 'Downloading']
  );
});

test('CLEAR_COMPLETED removes only extracted items', () => {
  let state = enqueue(initialQueueState, [item('a'), item('b')]);
  state = queueReducer(state, { type: 'COMPLETE_ITEM', id: 'a', paused: false });
  state = queueReducer(state, { type: 'CLEAR_COMPLETED' });

  assert.deepEqual(
    state.items.map((i) => i.id),
    ['b']
  );
});

test('SET_TARGET_FOLDER only rewrites queued items', () => {
  let state = enqueue(initialQueueState, [item('a'), item('b')]);
  state = queueReducer(state, {
    type: 'SET_TARGET_FOLDER',
    path: 'D:\\OtherMods',
  });

  assert.equal(state.items[0]?.targetFolder, 'C:\\Mods');
  assert.equal(state.items[1]?.targetFolder, 'D:\\OtherMods');
});

test('removing a queued item does not start another download', () => {
  let state = enqueue(initialQueueState, [item('a'), item('b'), item('c')]);
  state = queueReducer(state, {
    type: 'COMPLETE_ITEM',
    id: 'a',
    paused: true,
  });
  state = queueReducer(state, { type: 'REMOVE_ITEM', id: 'b' });

  assert.equal(state.activeDownloadId, null);
  assert.deepEqual(
    state.items.map((entry) => entry.status),
    ['Extracted', 'Queued']
  );
});
