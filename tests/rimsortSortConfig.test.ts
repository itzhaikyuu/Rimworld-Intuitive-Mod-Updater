import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadRimSortSortConfig } from '../electron/rimsortSortConfig';

test('bundled community rules are used when RimSort is not installed', async () => {
  const previousLocalAppData = process.env.LOCALAPPDATA;
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-norimsort-'));
  process.env.LOCALAPPDATA = path.join(tempRoot, 'empty-localappdata');
  fs.mkdirSync(process.env.LOCALAPPDATA, { recursive: true });

  const configPath = path.join(tempRoot, 'ModsConfig.xml');
  fs.writeFileSync(
    configPath,
    [
      '<ModsConfigData>',
      '  <version>1.6.1234 rev1</version>',
      '  <activeMods></activeMods>',
      '</ModsConfigData>',
    ].join('\r\n'),
    'utf8'
  );

  try {
    const cfg = await loadRimSortSortConfig(configPath);
    assert.ok(cfg.rules.size > 100, `expected bundled rules, got ${cfg.rules.size}`);
    assert.deepEqual(cfg.sources, ['bundled:communityRules.json']);
    assert.equal(cfg.settings.gameVersion, '1.6.1234 rev1');
    assert.equal(cfg.settings.preferVersioned, true);
    const harmony = cfg.rules.get('brrainz.harmony');
    assert.ok(harmony, 'Harmony rule should come from the bundled DB');
    assert.ok(harmony.loadBefore.includes('unlimitedhugs.hugslib'));
    assert.equal(harmony.loadFirst, false);
  } finally {
    if (previousLocalAppData === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = previousLocalAppData;
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});
