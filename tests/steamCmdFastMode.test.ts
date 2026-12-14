import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWorkshopBatchArgs,
  buildWorkshopDownloadArgs,
} from '../electron/steamcmdBatch';
import {
  buildSessionDownloadCommand,
  isDownloadFailureLine,
  isDownloadSuccessLine,
  isSteamCmdPrompt,
} from '../electron/steamCmdSession';

test('a cached download keeps the login and skips the hash pass', () => {
  const cached = buildWorkshopDownloadArgs('C:\\staging', '123456', {
    validate: false,
  });
  assert.ok(!cached.includes('validate'));
  assert.equal(cached.filter((arg) => arg === '+login').length, 1);
  assert.ok(cached.includes('123456'));
  assert.equal(cached[cached.length - 1], '+quit');

  // The default path is unchanged.
  const plain = buildWorkshopDownloadArgs('C:\\staging', '123456');
  assert.ok(plain.includes('validate'));
});

test('a cached batch drops a validate per item but keeps one login', () => {
  const args = buildWorkshopBatchArgs('C:\\staging', ['111111', '222222'], {
    validate: false,
  });
  const joined = args.join(' ');
  assert.ok(!joined.includes('validate'));
  assert.equal(args.filter((arg) => arg === '+login').length, 1);
  assert.equal(joined.split('+workshop_download_item').length - 1, 2);
});

test('reads the prompt and the per-item end of a SteamCMD session', () => {
  assert.equal(isSteamCmdPrompt('Steam>'), true);
  assert.equal(isSteamCmdPrompt('  Loading Steam API...OK'), false);

  const success =
    'Success. Downloaded item 294100 123456 to "C:\\staging" (1234567 bytes)';
  assert.equal(isDownloadSuccessLine(success, '123456'), true);
  assert.equal(isDownloadSuccessLine(success, '999999'), false);

  const failure = 'ERROR! Download item 294100 654321 failed (Failure).';
  assert.equal(isDownloadFailureLine(failure, '654321'), true);
  assert.equal(isDownloadFailureLine(failure, '123456'), false);
});

test('sends one command line per item into the running process', () => {
  assert.equal(
    buildSessionDownloadCommand(' 123456 '),
    'workshop_download_item 294100 123456\n'
  );
});
