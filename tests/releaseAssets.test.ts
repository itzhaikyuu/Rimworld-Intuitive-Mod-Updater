import test from 'node:test';
import assert from 'node:assert/strict';
import { pickReleaseAsset, type ReleaseAsset } from '../electron/releaseAssets';

const assets: ReleaseAsset[] = [
  { name: 'RIMU Setup.exe', browser_download_url: 'https://example.test/setup' },
  {
    name: 'RIMU Portable.exe',
    browser_download_url: 'https://example.test/portable',
  },
  { name: 'latest.yml', browser_download_url: 'https://example.test/latest.yml' },
];

test('installed builds update with the setup asset', () => {
  assert.equal(pickReleaseAsset(assets, 'setup')?.name, 'RIMU Setup.exe');
});

test('portable builds update with the portable asset', () => {
  assert.equal(pickReleaseAsset(assets, 'portable')?.name, 'RIMU Portable.exe');
});

test('setup never falls back to the portable executable', () => {
  const setupOnlyMissing: ReleaseAsset[] = [
    { name: 'RIMU Portable.exe', browser_download_url: 'https://example.test/p' },
  ];
  assert.equal(pickReleaseAsset(setupOnlyMissing, 'setup'), null);
});

test('portable installs never receive the setup installer', () => {
  const setupOnly: ReleaseAsset[] = [
    { name: 'RIMU Setup.exe', browser_download_url: 'https://example.test/s' },
  ];
  assert.equal(pickReleaseAsset(setupOnly, 'portable'), null);
});

test('legacy single-executable releases still work for setup', () => {
  const legacy: ReleaseAsset[] = [
    { name: 'RIMU 1.0.0.exe', browser_download_url: 'https://example.test/old' },
  ];
  assert.equal(pickReleaseAsset(legacy, 'setup')?.name, 'RIMU 1.0.0.exe');
});
