import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateRemainingSeconds,
  formatBytes,
  itemTotalBytes,
  summarizeDownloads,
} from '../src/utils/downloadBytes';
import type { QueueItem } from '../src/types/mods';

const MB = 1024 * 1024;

function item(overrides: Partial<QueueItem>): QueueItem {
  return {
    id: 'q-1',
    workshopId: '123456789',
    name: 'Mod',
    source: 'Workshop',
    sizeLabel: '1.0 MB',
    sizeMb: 1,
    progress: 0,
    status: 'Queued',
    targetFolder: 'C:/Mods',
    addedAt: '00:00:00',
    ...overrides,
  };
}

test('formats sizes in the unit a download is judged by', () => {
  assert.equal(formatBytes(0), '0 MB');
  assert.equal(formatBytes(-5), '0 MB');
  assert.equal(formatBytes(Number.NaN), '0 MB');
  assert.equal(formatBytes(512 * 1024), '512 KB');
  assert.equal(formatBytes(12.4 * MB), '12.4 MB');
  assert.equal(formatBytes(1.32 * 1024 * MB), '1.32 GB');
});

test('prefers SteamCMD bytes over the Workshop API size', () => {
  assert.equal(itemTotalBytes(item({ sizeMb: 2 })), 2 * MB);
  assert.equal(
    itemTotalBytes(item({ sizeMb: 2, totalBytes: 5 * MB })),
    5 * MB
  );
  assert.equal(itemTotalBytes(item({ sizeMb: 0 })), 0);
});

test('summarises a batch of queued and downloading mods', () => {
  const summary = summarizeDownloads([
    item({ id: 'done', status: 'Extracted', sizeMb: 10 }),
    item({
      id: 'now',
      status: 'Downloading',
      sizeMb: 100,
      downloadedBytes: 25 * MB,
    }),
    item({ id: 'next', status: 'Queued', sizeMb: 50 }),
    item({ id: 'err', status: 'Error', sizeMb: 7 }),
  ]);

  assert.equal(summary.activeCount, 2);
  assert.equal(summary.totalBytes, 150 * MB);
  assert.equal(summary.downloadedBytes, 25 * MB);
  assert.equal(summary.percent, 17);
  assert.equal(summary.unknownSizeCount, 0);
});

test('a mod SteamCMD already reports bytes for grows the total', () => {
  const summary = summarizeDownloads([
    item({ id: 'deps', status: 'Downloading', sizeMb: 0, totalBytes: 40 * MB, downloadedBytes: 10 * MB }),
  ]);
  assert.equal(summary.totalBytes, 40 * MB);
  assert.equal(summary.downloadedBytes, 10 * MB);
  assert.equal(summary.unknownSizeCount, 0);
});

test('unknown sizes are counted instead of guessed', () => {
  const summary = summarizeDownloads([
    item({ id: 'unknown', status: 'Queued', sizeMb: 0 }),
    item({ id: 'known', status: 'Queued', sizeMb: 4 }),
  ]);
  assert.equal(summary.unknownSizeCount, 1);
  assert.equal(summary.totalBytes, 4 * MB);
  assert.equal(summary.percent, 0);
});

test('downloaded bytes never exceed the item total', () => {
  const summary = summarizeDownloads([
    item({ status: 'Downloading', sizeMb: 1, downloadedBytes: 9 * MB }),
  ]);
  assert.equal(summary.downloadedBytes, 1 * MB);
  assert.equal(summary.percent, 100);
});

test('remaining time follows the average speed since the item started', () => {
  const started = 1_000_000;
  const seconds = estimateRemainingSeconds(
    item({
      status: 'Downloading',
      sizeMb: 20,
      downloadedBytes: 10 * MB,
      startedAtMs: started,
    }),
    started + 10_000
  );
  // 10 MB in 10 s means the other 10 MB needs 10 s more.
  assert.equal(seconds, 10);
});

test('no estimate without a start time, a size or some progress', () => {
  const started = 1_000_000;
  const now = started + 60_000;
  assert.equal(
    estimateRemainingSeconds(
      item({ status: 'Queued', downloadedBytes: 1 * MB }),
      now
    ),
    null
  );
  assert.equal(
    estimateRemainingSeconds(item({ sizeMb: 0, startedAtMs: started }), now),
    null
  );
  assert.equal(
    estimateRemainingSeconds(item({ startedAtMs: started }), now),
    null
  );
  // A finished item has nothing left to wait for.
  assert.equal(
    estimateRemainingSeconds(
      item({ downloadedBytes: 1 * MB, sizeMb: 1, startedAtMs: started }),
      now
    ),
    null
  );
});

test('the first seconds of a download give no estimate', () => {
  const started = 1_000_000;
  assert.equal(
    estimateRemainingSeconds(
      item({ sizeMb: 20, downloadedBytes: MB, startedAtMs: started }),
      started + 1_000
    ),
    null
  );
});
