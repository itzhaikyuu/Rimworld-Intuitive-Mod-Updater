import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  setActiveModInXml,
  writeModActiveToModsConfig,
} from '../electron/modsConfigXml';

const CRLF_XML = [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<ModsConfigData>',
  '  <version>1.6.1234 rev1</version>',
  '  <activeMods>',
  '    <li>ludeon.rimworld</li>',
  '    <li>brrainz.harmony</li>',
  '    <li>some.mod</li>',
  '  </activeMods>',
  '  <knownExpansions>',
  '    <li>ludeon.rimworld.royalty</li>',
  '  </knownExpansions>',
  '</ModsConfigData>',
  '',
].join('\r\n');

test('enabling appends the package id to activeMods and keeps the rest', () => {
  const { xml, changed } = setActiveModInXml(CRLF_XML, 'New.Mod', true);
  assert.equal(changed, true);
  assert.match(
    xml,
    /<li>some\.mod<\/li>\r\n {4}<li>new\.mod<\/li>\r\n {2}<\/activeMods>/
  );
  assert.equal((xml.match(/<li>new\.mod<\/li>/g) ?? []).length, 1);
  assert.match(xml, /<knownExpansions>\r\n {4}<li>ludeon\.rimworld\.royalty<\/li>/);
  assert.ok(xml.includes('<version>1.6.1234 rev1</version>'));
});

test('disabling removes only that entry and leaves no blank line', () => {
  const { xml, changed } = setActiveModInXml(
    CRLF_XML,
    'BRRAINZ.HARMONY',
    false
  );
  assert.equal(changed, true);
  assert.ok(!xml.includes('brrainz.harmony'));
  assert.ok(!xml.includes('BRRAINZ.HARMONY'));
  assert.match(
    xml,
    /<li>ludeon\.rimworld<\/li>\r\n {4}<li>some\.mod<\/li>\r\n {2}<\/activeMods>/
  );
});

test('an already-active or already-disabled mod is a no-op', () => {
  assert.equal(setActiveModInXml(CRLF_XML, 'ludeon.rimworld', true).changed, false);
  assert.equal(setActiveModInXml(CRLF_XML, 'not.installed', false).changed, false);
  assert.equal(
    setActiveModInXml(CRLF_XML, 'ludeon.rimworld', true).xml,
    CRLF_XML
  );
});

test('invalid ids and documents without activeMods are rejected', () => {
  assert.throws(() => setActiveModInXml(CRLF_XML, 'bad<script>', true));
  assert.throws(() => setActiveModInXml('<ModsConfigData/>', 'a.b', true));
});

test('writeModActiveToModsConfig writes the toggle to ModsConfig.xml', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'rimu-modstoggle-'));
  try {
    const configPath = path.join(dir, 'ModsConfig.xml');
    await fsp.writeFile(configPath, CRLF_XML, 'utf-8');

    const disabled = await writeModActiveToModsConfig(
      configPath,
      'some.mod',
      false
    );
    assert.equal(disabled.changed, true);
    assert.equal(disabled.path, configPath);

    const afterDisable = await fsp.readFile(configPath, 'utf-8');
    assert.ok(!afterDisable.includes('<li>some.mod</li>'));
    assert.ok(fs.existsSync(configPath));

    const enabled = await writeModActiveToModsConfig(
      configPath,
      'some.mod',
      true
    );
    assert.equal(enabled.changed, true);
    assert.match(await fsp.readFile(configPath, 'utf-8'), /<li>some\.mod<\/li>/);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});
