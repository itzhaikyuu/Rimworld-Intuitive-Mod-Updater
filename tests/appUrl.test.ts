import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isAppUrl } from '../electron/appUrl';

const DEV = { devServerUrl: 'http://localhost:5173', distDir: 'C:\\app\\dist' };

test('the dev server origin is the app', () => {
  assert.equal(isAppUrl('http://localhost:5173/', DEV), true);
  assert.equal(isAppUrl('http://localhost:5173/?theme=dark', DEV), true);
  assert.equal(isAppUrl('http://localhost:5173/src/App.tsx', DEV), true);
});

test('lookalike hosts are not the app', () => {
  assert.equal(isAppUrl('http://localhost:5173.evil.com/', DEV), false);
  assert.equal(isAppUrl('http://localhost:5173.evil.com/steal', DEV), false);
  assert.equal(isAppUrl('https://localhost:5173/', DEV), false);
  assert.equal(isAppUrl('http://localhost:51730/', DEV), false);
  assert.equal(isAppUrl('http://evil.com/?x=http://localhost:5173', DEV), false);
});

test('production only trusts the built dist folder', () => {
  const prod = { distDir: 'C:\\app\\dist' };
  const indexUrl = pathToFileURL(path.join('C:\\app\\dist', 'index.html')).href;
  assert.equal(isAppUrl(indexUrl, prod), true);
  assert.equal(isAppUrl(`${indexUrl}?theme=dark`, prod), true);

  const outsideUrl = pathToFileURL(path.join('C:\\app\\dist-evil', 'index.html')).href;
  assert.equal(isAppUrl(outsideUrl, prod), false);
  assert.equal(isAppUrl('file:///C:/Windows/System32/drivers/etc/hosts', prod), false);
  assert.equal(isAppUrl('https://steamcommunity.com/', prod), false);
});

test('unparseable targets are refused', () => {
  assert.equal(isAppUrl('not a url', DEV), false);
  assert.equal(isAppUrl('', { distDir: 'C:\\app\\dist' }), false);
});
