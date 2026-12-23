import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RIMWORLD_APP_ID,
  buildWorkshopDownloadArgs,
} from '../electron/steamcmdBatch';

test('one download logs in once and verifies by default', () => {
  const args = buildWorkshopDownloadArgs('C:\\staging', '123456');
  const joined = args.join(' ');

  assert.equal(args.filter((arg) => arg === '+login').length, 1);
  assert.equal(joined.split('+workshop_download_item').length - 1, 1);
  assert.ok(joined.includes(`+workshop_download_item ${RIMWORLD_APP_ID} 123456 validate`));
  assert.equal(args[args.length - 1], '+quit');
});

test('a cached download keeps the login and skips the hash pass', () => {
  const args = buildWorkshopDownloadArgs('C:\\staging', '123456', {
    validate: false,
  });
  const joined = args.join(' ');

  assert.ok(!joined.includes('validate'));
  assert.equal(args.filter((arg) => arg === '+login').length, 1);
  assert.ok(joined.includes(`+workshop_download_item ${RIMWORLD_APP_ID} 123456`));
  assert.equal(args[args.length - 1], '+quit');
});
