#!/usr/bin/env bash
# Builds the Flatpak bundle for RIMU on Linux.
#
# Needs: node 20+, npm, flatpak, flatpak-builder and the Flathub runtime
# org.freedesktop.Platform//25.08, the SDK org.freedesktop.Sdk//25.08 and the
# base app org.electronjs.Electron2.BaseApp//25.08.
#
# Output: release/RIMU-<version>-x86_64.flatpak.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

VERSION="$(node -p "require('./package.json').version")"

echo "==> Removing old packages"
node scripts/prepare-release.mjs
rm -f "$ROOT"/RIMU-*-x86_64.flatpak "$ROOT"/release/RIMU-*-x86_64.flatpak

echo "==> Building the Linux app (vite + electron main)"
npm run build

echo "==> Packaging the unpacked Linux app"
rm -rf release/linux-unpacked
npx --no-install electron-builder --linux dir --x64 --publish never

echo "==> Building the Flatpak"
rm -rf flatpak-build flatpak-repo
flatpak-builder --force-clean --repo=flatpak-repo \
  --default-branch=stable flatpak-build flatpak/com.rimworld.modupdater.yml

echo "==> Exporting the bundle"
mkdir -p release
rm -f "release/RIMU-${VERSION}-x86_64.flatpak"
flatpak build-bundle flatpak-repo "release/RIMU-${VERSION}-x86_64.flatpak" \
  com.rimworld.modupdater stable

node scripts/finalize-release.mjs

echo "Done: release/RIMU-${VERSION}-x86_64.flatpak"
