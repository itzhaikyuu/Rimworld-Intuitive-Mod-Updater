import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  listActiveModIds,
  mirrorModsConfig,
  pruneActiveModsInXml,
  pruneModsConfigToAvailable,
} from '../electron/modsConfigXml';

const XML = `<?xml version="1.0" encoding="utf-8"?>
<ModsConfigData>
  <version>1.6.0</version>
  <activeMods>
    <li>ludeon.rimworld</li>
    <li>brrainz.harmony</li>
    <li>author.kept</li>
    <li>author.deleted</li>
  </activeMods>
  <knownExpansions />
</ModsConfigData>
`;

test('lists active package ids', () => {
  assert.deepEqual(listActiveModIds(XML), [
    'ludeon.rimworld',
    'brrainz.harmony',
    'author.kept',
    'author.deleted',
  ]);
});

test('removes only mods missing from disk and keeps the rest in order', () => {
  const result = pruneActiveModsInXml(
    XML,
    new Set(['ludeon.rimworld', 'brrainz.harmony', 'author.kept'])
  );

  assert.deepEqual(result.removed, ['author.deleted']);
  assert.deepEqual(listActiveModIds(result.xml), [
    'ludeon.rimworld',
    'brrainz.harmony',
    'author.kept',
  ]);
  assert.ok(!result.xml.includes('author.deleted'));
  assert.ok(result.xml.includes('<version>1.6.0</version>'));
});

test('removes an inline single-entry active list', () => {
  const inline =
    '<ModsConfigData><activeMods><li>author.gone</li></activeMods></ModsConfigData>';
  const result = pruneActiveModsInXml(inline, new Set(['author.kept']));

  assert.deepEqual(result.removed, ['author.gone']);
  assert.deepEqual(listActiveModIds(result.xml), []);
});

test('writes the pruned config and keeps a backup', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-prune-'));
  const configPath = path.join(dir, 'ModsConfig.xml');
  try {
    fs.writeFileSync(configPath, XML, 'utf8');

    const result = await pruneModsConfigToAvailable(
      configPath,
      new Set(['ludeon.rimworld', 'brrainz.harmony', 'author.kept'])
    );

    assert.deepEqual(result.removed, ['author.deleted']);
    assert.equal(result.backedUp, true);
    assert.ok(fs.existsSync(`${configPath}.rimu-backup`));
    const saved = fs.readFileSync(configPath, 'utf8');
    assert.ok(!saved.includes('author.deleted'));
    assert.ok(fs.readFileSync(`${configPath}.rimu-backup`, 'utf8').includes('author.deleted'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('mirrors the instance list into the game config folder with a backup', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-mirror-'));
  const sourcePath = path.join(dir, 'instance', 'ModsConfig.xml');
  const targetPath = path.join(dir, 'game', 'Config', 'ModsConfig.xml');
  try {
    fs.mkdirSync(path.dirname(sourcePath), { recursive: true });
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(sourcePath, XML, 'utf8');
    fs.writeFileSync(targetPath, '<ModsConfigData><activeMods /></ModsConfigData>', 'utf8');

    const changed = await mirrorModsConfig(sourcePath, targetPath);

    assert.equal(changed, true);
    assert.equal(fs.readFileSync(targetPath, 'utf8'), XML);
    assert.ok(
      fs
        .readFileSync(`${targetPath}.rimu-backup`, 'utf8')
        .includes('<activeMods />')
    );

    // Identical content: no rewrite, no extra backup.
    const again = await mirrorModsConfig(sourcePath, targetPath);
    assert.equal(again, false);

    // Same file: never treated as a copy target.
    assert.equal(await mirrorModsConfig(sourcePath, sourcePath), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('does nothing when every mod exists or the available list is empty', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-prune-'));
  const configPath = path.join(dir, 'ModsConfig.xml');
  try {
    fs.writeFileSync(configPath, XML, 'utf8');

    const nothingMissing = await pruneModsConfigToAvailable(
      configPath,
      new Set(['ludeon.rimworld', 'brrainz.harmony', 'author.kept', 'author.deleted'])
    );
    const emptyAvailable = await pruneModsConfigToAvailable(configPath, []);

    assert.deepEqual(nothingMissing.removed, []);
    assert.deepEqual(emptyAvailable.removed, []);
    assert.ok(!fs.existsSync(`${configPath}.rimu-backup`));
    assert.equal(fs.readFileSync(configPath, 'utf8'), XML);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
