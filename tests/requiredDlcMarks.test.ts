import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRequiredDlcScript,
  DLC_STORE_APP_IDS,
  REQUIRED_DLC_STATUS_CSS,
} from '../electron/steamPageScripts';

test('the script carries the enabled packages in lowercase', () => {
  const script = buildRequiredDlcScript(['  Ludeon.RimWorld.Anomaly  ']);
  assert.match(script, /new Set\(\["ludeon\.rimworld\.anomaly"\]\)/);
});

test('only the packages passed in count as enabled', () => {
  const script = buildRequiredDlcScript(['ludeon.rimworld.royalty']);
  assert.ok(script.includes('new Set(["ludeon.rimworld.royalty"])'));
  assert.ok(!/new Set\(\[[^\]]*odyssey/.test(script));
});

test('the script knows every DLC store app id', () => {
  const script = buildRequiredDlcScript([]);
  for (const [appId, packageId] of Object.entries(DLC_STORE_APP_IDS)) {
    assert.ok(script.includes(`"${appId}":"${packageId}"`), appId);
  }
});

test('both marks exist in the script', () => {
  const script = buildRequiredDlcScript([]);
  assert.ok(script.includes('✓'));
  assert.ok(script.includes('✗'));
});

test('the status line has a green and a red style', () => {
  assert.ok(REQUIRED_DLC_STATUS_CSS.includes('.rimu-dlc-ok'));
  assert.ok(REQUIRED_DLC_STATUS_CSS.includes('.rimu-dlc-missing'));
});
