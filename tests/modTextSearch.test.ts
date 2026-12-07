import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { findTextMatches, searchModsText } from '../electron/modTextSearch';

test('finds matching lines with 1-based line numbers', () => {
  const hits = findTextMatches('alpha\nBeta thing\nbeta again', 'beta');
  assert.deepEqual(hits, [
    { line: 2, text: 'Beta thing' },
    { line: 3, text: 'beta again' },
  ]);
});

test('an empty or one-character query matches nothing', () => {
  assert.deepEqual(findTextMatches('anything', ''), []);
});

test('respects the per-file limit', () => {
  const text = Array.from({ length: 50 }, () => 'needle').join('\n');
  assert.equal(findTextMatches(text, 'needle', 5).length, 5);
});

test('long lines are clipped', () => {
  const hits = findTextMatches(`${'x'.repeat(400)}needle`, 'needle');
  assert.equal(hits[0].text.length, 241);
  assert.ok(hits[0].text.endsWith('…'));
});

async function makeLibrary(): Promise<string> {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'rimu-textsearch-'));
  const mods = path.join(root, 'Mods');
  await fsp.mkdir(path.join(mods, 'CoolMod', 'Defs'), { recursive: true });
  await fsp.mkdir(path.join(mods, 'OtherMod', 'Patches'), { recursive: true });
  await fsp.mkdir(path.join(mods, 'CoolMod', 'Textures'), { recursive: true });
  await fsp.writeFile(
    path.join(mods, 'CoolMod', 'Defs', 'Things.xml'),
    '<Defs>\n  <ThingDef>CoolGun</ThingDef>\n</Defs>\n'
  );
  await fsp.writeFile(
    path.join(mods, 'OtherMod', 'Patches', 'Patch.xml'),
    '<Patch>\n  <!-- touches CoolGun -->\n</Patch>\n'
  );
  // A binary file that must never be read.
  await fsp.writeFile(
    path.join(mods, 'CoolMod', 'Textures', 'tex.dds'),
    'CoolGun'
  );
  return mods;
}

test('searches text files inside mod folders', async () => {
  const mods = await makeLibrary();
  const result = await searchModsText({ modsFolderPath: mods, query: 'coolgun' });
  assert.equal(result.matches.length, 2);
  assert.deepEqual(
    result.matches.map((m) => `${m.folder}/${m.file}:${m.line}`).sort(),
    ['CoolMod/Defs/Things.xml:2', 'OtherMod/Patches/Patch.xml:2']
  );
  // The .dds under Textures is skipped, so only the two XML files were read.
  assert.equal(result.scannedFiles, 2);
  await fsp.rm(path.dirname(mods), { recursive: true, force: true });
});

test('a short query returns nothing instead of the whole library', async () => {
  const mods = await makeLibrary();
  const result = await searchModsText({ modsFolderPath: mods, query: 'c' });
  assert.deepEqual(result.matches, []);
  await fsp.rm(path.dirname(mods), { recursive: true, force: true });
});

test('the per-mod cap is reported as a partial result', async () => {
  const mods = await makeLibrary();
  const result = await searchModsText({
    modsFolderPath: mods,
    query: 'coolgun',
    maxMatches: 1,
  });
  assert.equal(result.matches.length, 1);
  assert.equal(result.truncated, true);
  await fsp.rm(path.dirname(mods), { recursive: true, force: true });
});
