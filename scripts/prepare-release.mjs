#!/usr/bin/env node
/**
 * Removes old-version packages before a build.
 *
 * AppImage and Flatpak file names include the version, so a new build would
 * sit next to the old one in release/ (and in the project root for old
 * Flatpak builds). This script deletes every RIMU-<other version> package so
 * only the current version can be uploaded by mistake.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = process.env.npm_package_version
  ? process.env.npm_package_version
  : JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const releaseDir = path.join(root, 'release');
const versionedPackage = /^RIMU-(\d+\.\d+\.\d+)-x86_64\.(AppImage|flatpak)$/i;

function removeOldPackages(dir) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const match = name.match(versionedPackage);
    if (!match || match[1] === version) continue;
    fs.rmSync(path.join(dir, name), { force: true });
    console.log(`Removed old package: ${path.relative(root, path.join(dir, name))}`);
  }
}

removeOldPackages(releaseDir);
removeOldPackages(root);
