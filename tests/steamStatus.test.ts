import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSteamStatus, classifySteamResponse } from '../electron/steamStatus';

test('a normal Steam answer is ok', () => {
  const status = classifySteamResponse(200);
  assert.equal(status.level, 'ok');
  assert.equal(status.httpStatus, 200);
});

test('HTTP 429 is reported as rate limiting, not an outage', () => {
  const status = classifySteamResponse(429);
  assert.equal(status.level, 'issues');
  assert.match(status.message, /rate limit/i);
  assert.match(status.detail, /few at a time/);
});

test('a Steam server error counts as down', () => {
  for (const code of [500, 502, 503]) {
    const status = classifySteamResponse(code);
    assert.equal(status.level, 'down', `HTTP ${code}`);
    assert.equal(status.httpStatus, code);
  }
});

test('an unreachable Steam is down with the network error as detail', async () => {
  const status = await checkSteamStatus({
    timeoutMs: 100,
    fetchImpl: (async () => {
      throw new Error('getaddrinfo ENOTFOUND steamcommunity.com');
    }) as unknown as typeof fetch,
  });
  assert.equal(status.level, 'down');
  assert.equal(status.httpStatus, null);
  assert.match(status.detail, /ENOTFOUND/);
});

test('a timeout is reported as no answer from Steam', async () => {
  const status = await checkSteamStatus({
    timeoutMs: 20,
    fetchImpl: ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      })) as unknown as typeof fetch,
  });
  assert.equal(status.level, 'down');
  assert.match(status.detail, /No answer from Steam/);
});
