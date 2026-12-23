#!/bin/sh
# RIMU inside the Flatpak sandbox.
#
# Chromium's own sandbox needs user namespaces, which Flatpak blocks. zypak
# (shipped in the Electron base app) passes the sandbox work to Flatpak.
exec zypak-wrapper.sh /app/rimu/rimu "$@"
