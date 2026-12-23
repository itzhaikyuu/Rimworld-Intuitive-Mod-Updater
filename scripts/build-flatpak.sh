#!/usr/bin/env bash
# Builds the Flatpak bundle for RIMU on Linux.
#
# Needs: node 20+, npm, flatpak, flatpak-builder and the Flathub runtime
# org.freedesktop.Platform//25.08, the SDK org.freedesktop.Sdk//25.08 and the
# base app org.electronjs.Electron2.BaseApp//25.08.
#
# Output: RIMU-<version>-x86_64.flatpak in the project root.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

VERSION="$(node -p "require('./package.json').version")"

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
rm -f "RIMU-${VERSION}-x86_64.flatpak"
flatpak build-bundle flatpak-repo "RIMU-${VERSION}-x86_64.flatpak" \
  com.rimworld.modupdater stable

echo "Done: RIMU-${VERSION}-x86_64.flatpak"
