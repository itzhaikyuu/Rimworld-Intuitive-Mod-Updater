#!/usr/bin/env node
/**
 * Puts every release file in release/ under the exact name to upload.
 *
 * - Renames the Windows installers to RIMU-Setup.exe and RIMU-Portable.exe,
 *   the names written inside latest.yml.
 * - Moves a current-version Flatpak from the project root into release/.
 * - Deletes old-version packages, .blockmap files and other old leftovers.
 * - Prints the list of files to upload to the GitHub release.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'), 'utf8')
).version;
const releaseDir = path.join(root, 'release');
fs.mkdirSync(releaseDir, { recursive: true });

const uploadNames = [
  ['RIMU Setup.exe', 'RIMU-Setup.exe'],
  ['RIMU Portable.exe', 'RIMU-Portable.exe'],
];
for (const [from, to] of uploadNames) {
  const source = path.join(releaseDir, from);
  const target = path.join(releaseDir, to);
  if (!fs.existsSync(source)) continue;
  fs.rmSync(target, { force: true });
  fs.renameSync(source, target);
  console.log(`Renamed release/${from} -> release/${to}`);
}

const rootFlatpak = path.join(root, `RIMU-${version}-x86_64.flatpak`);
if (fs.existsSync(rootFlatpak)) {
  const target = path.join(releaseDir, path.basename(rootFlatpak));
  fs.rmSync(target, { force: true });
  fs.renameSync(rootFlatpak, target);
  console.log(`Moved ${path.basename(rootFlatpak)} into release/`);
}

const versionedPackage = /^RIMU-(\d+\.\d+\.\d+)-x86_64\.(AppImage|flatpak)$/i;
for (const dir of [releaseDir, root]) {
  for (const name of fs.readdirSync(dir)) {
    const isOldPackage = (() => {
      const match = name.match(versionedPackage);
      return Boolean(match) && match[1] !== version;
    })();
    if (!isOldPackage && !/\.blockmap$/i.test(name)) continue;
    fs.rmSync(path.join(dir, name), { force: true });
    console.log(`Removed ${path.relative(root, path.join(dir, name))}`);
  }
}

const expected = [
  'RIMU-Setup.exe',
  'RIMU-Portable.exe',
  `RIMU-${version}-x86_64.AppImage`,
  `RIMU-${version}-x86_64.flatpak`,
  'latest.yml',
  'latest-linux.yml',
];
console.log(`\nFiles to upload to the GitHub v${version} release (from release/):`);
for (const name of expected) {
  const file = path.join(releaseDir, name);
  if (!fs.existsSync(file)) {
    console.log(`  - ${name} (not built)`);
    continue;
  }
  const sizeMb = (fs.statSync(file).size / 1024 / 1024).toFixed(1);
  console.log(`  - ${name} (${sizeMb} MB)`);
}
