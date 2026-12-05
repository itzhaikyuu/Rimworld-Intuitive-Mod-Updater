import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkLoadOrderFromDisk } from '../electron/loadOrderCheck';
import { listKnownExpansions } from '../electron/modsConfigXml';

/**
 * The DLCs and Core live in `<game>/Data`, not in the Mods folder. A check that
 * only reads Mods reports every DLC dependency as missing on an install that
 * owns the expansion.
 */

function writeFile(filePath: string, contents: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents, 'utf-8');
}

function about(packageId: string, dependencies: string[] = []): string {
  const deps = dependencies.length
    ? `  <modDependencies>\n${dependencies
        .map((dep) => `    <li>\n      <packageId>${dep}</packageId>\n    </li>`)
        .join('\n')}\n  </modDependencies>\n`
    : '';
  return `<?xml version="1.0" encoding="utf-8"?>
<ModMetaData>
  <name>${packageId}</name>
  <packageId>${packageId}</packageId>
  <supportedVersions>
    <li>1.5</li>
  </supportedVersions>
${deps}</ModMetaData>
`;
}

function modsConfig(activeMods: string[], knownExpansions: string[]): string {
  const list = (ids: string[]) =>
    ids.map((id) => `    <li>${id}</li>`).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<ModsConfigData>
  <version>1.5.4104 rev435</version>
  <activeMods>
${list(activeMods)}
  </activeMods>
  <knownExpansions>
${list(knownExpansions)}
  </knownExpansions>
</ModsConfigData>
`;
}

function world(options: {
  activeMods: string[];
  knownExpansions: string[];
  mods: Record<string, string[]>;
  /** Data folder name -> package id inside its About.xml. */
  data?: Record<string, string>;
}): { gameFolderPath: string; modsFolderPath: string; modsConfigPath: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-loadorder-'));
  const gameFolderPath = path.join(root, 'RimWorld');
  const modsFolderPath = path.join(gameFolderPath, 'Mods');
  fs.mkdirSync(modsFolderPath, { recursive: true });

  for (const [folder, dependencies] of Object.entries(options.mods)) {
    writeFile(
      path.join(modsFolderPath, folder, 'About', 'About.xml'),
      about(folder, dependencies)
    );
  }
  for (const [folder, packageId] of Object.entries(options.data ?? {})) {
    writeFile(
      path.join(gameFolderPath, 'Data', folder, 'About', 'About.xml'),
      about(packageId)
    );
  }

  const modsConfigPath = path.join(root, 'Config', 'ModsConfig.xml');
  writeFile(
    modsConfigPath,
    modsConfig(options.activeMods, options.knownExpansions)
  );

  return { gameFolderPath, modsFolderPath, modsConfigPath };
}

test('a DLC in the game Data folder satisfies a dependency', async () => {
  const paths = world({
    activeMods: ['ludeon.rimworld.biotech', 'biotech.mod'],
    knownExpansions: ['ludeon.rimworld.biotech'],
    data: { Core: 'ludeon.rimworld', Biotech: 'ludeon.rimworld.biotech' },
    mods: { 'biotech.mod': ['ludeon.rimworld.biotech'] },
  });

  const result = await checkLoadOrderFromDisk({
    ...paths,
    gameLine: '1.5.4104 rev435',
  });
  assert.deepEqual(result, []);
});

test('without the game folder the same dependency reads as missing', async () => {
  const paths = world({
    activeMods: ['ludeon.rimworld.biotech', 'biotech.mod'],
    knownExpansions: ['ludeon.rimworld.biotech'],
    data: { Core: 'ludeon.rimworld', Biotech: 'ludeon.rimworld.biotech' },
    mods: { 'biotech.mod': ['ludeon.rimworld.biotech'] },
  });

  const result = await checkLoadOrderFromDisk({
    modsFolderPath: paths.modsFolderPath,
    modsConfigPath: paths.modsConfigPath,
    gameLine: '1.5.4104 rev435',
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].kind, 'missing-dependency');
});

test('an owned DLC that is not a known expansion counts as switched off', async () => {
  const paths = world({
    activeMods: ['biotech.mod'],
    knownExpansions: [],
    data: { Core: 'ludeon.rimworld', Biotech: 'ludeon.rimworld.biotech' },
    mods: { 'biotech.mod': ['ludeon.rimworld.biotech'] },
  });

  const result = await checkLoadOrderFromDisk({
    ...paths,
    gameLine: '1.5.4104 rev435',
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].kind, 'inactive-dependency');
});

test('known expansions are read from ModsConfig.xml', () => {
  const xml = modsConfig(['a.mod'], ['Ludeon.RimWorld.Royalty']);
  assert.deepEqual(listKnownExpansions(xml), ['ludeon.rimworld.royalty']);
  assert.deepEqual(listKnownExpansions('<ModsConfigData></ModsConfigData>'), []);
});
