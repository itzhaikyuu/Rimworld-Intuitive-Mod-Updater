import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RIMWORLD_APP_ID,
  buildWorkshopBatchArgs,
  parseBatchOutputLine,
} from '../electron/steamcmdBatch';

test('one batch spends a single login on every item', () => {
  const args = buildWorkshopBatchArgs('C:\\staging', [
    '111111',
    '222222',
    '333333',
  ]);
  const joined = args.join(' ');

  assert.equal(args.filter((arg) => arg === '+login').length, 1);
  assert.equal(joined.split('+workshop_download_item').length - 1, 3);
  assert.ok(joined.includes(`+workshop_download_item ${RIMWORLD_APP_ID} 111111 validate`));
  assert.ok(joined.includes(`+workshop_download_item ${RIMWORLD_APP_ID} 333333 validate`));
  assert.equal(args[args.length - 1], '+quit');
});

test('attributes output lines to the item Steam names', () => {
  const downloading = parseBatchOutputLine('Downloading item 294100 123456 ...');
  assert.equal(downloading.workshopId, '123456');
  assert.equal(downloading.sawSuccess, false);

  const success = parseBatchOutputLine(
    'Success. Downloaded item 294100 123456 to "C:\\staging" (1234567 bytes)'
  );
  assert.equal(success.workshopId, '123456');
  assert.equal(success.sawSuccess, true);

  const failure = parseBatchOutputLine(
    'ERROR! Download item 294100 654321 failed (Failure).'
  );
  assert.equal(failure.workshopId, '654321');
  assert.equal(failure.isError, true);
});

test('reads percentage and byte counters the way SteamCMD prints them', () => {
  const parsed = parseBatchOutputLine('progress: 44.60 (1234567 / 2768291)');

  assert.equal(Math.round(parsed.percent ?? 0), 45);
  assert.equal(parsed.downloadedBytes, 1234567);
  assert.equal(parsed.totalBytes, 2768291);
  assert.equal(parsed.workshopId, null);
});

test('ignores login noise that carries no progress', () => {
  const parsed = parseBatchOutputLine(
    'Logging in user anonymous to Steam Public...'
  );

  assert.equal(parsed.percent, null);
  assert.equal(parsed.downloadedBytes, null);
  assert.equal(parsed.workshopId, null);
  assert.equal(parsed.isError, false);
});
