# Changelog

## 2.5.0 — 2026-12-23

### Linux support
- Added Linux builds: an AppImage and a Flatpak. The AppImage can update itself from a new GitHub release, like the Windows builds. The Flatpak tells you to update through Flatpak.
- Added a Linux game runtime setting: run the native Linux game, or run the Windows game through Proton or Wine. RIMU finds the Proton prefix, reads saves and `ModsConfig.xml` inside it, and shows a clear error when Proton or Wine is missing.
- RIMU rewrites old Windows paths in `config.json` and `instances.json` to Linux folders on first start. The old config is kept as `config.json.bak`.
- RIMU finds Steam in standard, Flatpak, Snap and GOG locations on Linux. SteamCMD works on Linux.

### Installed Mods
- Added a RimWorld log error banner. It shows the number of errors and warnings from the last game log. Mods that the log points at get a badge. You can close the banner, or hide it for good in Settings.
- Added warnings for mods installed in more than one folder.
- Added the Translation Finder window. It shows how many installed mods include your language, with Missing, Translated and All tabs. You can open a mod folder, search the Workshop for a translation, and copy the missing list.
- Added the Newer Replacements window for mods that have a community-listed replacement.
- Added the "Why is this mod here?" window. It shows why a mod sits at its load-order position.
- Added automatic category filters, a saved-mods filter, and a "For your game version" filter.
- Added automatic mod update downloads (off by default). RIMU checks Steam at launch and on a schedule, pauses while RimWorld is open, and skips version-locked mods.
- Added a load-order problem banner and a button to restore a mod's previous backup.

### Downloads and SteamCMD
- RIMU now keeps one SteamCMD process open for the queue and downloads mods one at a time. This removes the old batch download path and its repeated logins.
- Fixed staging cleanup so RIMU never deletes SteamCMD's download files while the SteamCMD process is still running.

### Modpacks and instances
- Added a modpack compare window. It shows what one modpack has that the other lacks, and can save a merged modpack list.
- Modpack installs can copy mod settings files into the new instance.
- Added backup and clone actions for instances, and fixes for instance lists and paths.

### FCP and ESCP Git tab
- Update and Update All now always work. They run `fetch origin --prune`, reset to `origin/<branch>`, and update submodules. RIMU now reports when a submodule update fails.
- The repository list refreshes when you open the Git tab, switch between FCP and ESCP, change the Mods folder, or delete a mod folder.

### App updates and packaging
- Windows setup and portable builds keep their automatic update popup.
- Linux AppImage builds use the same startup update check and popup, then replace themselves and restart.
- Added Flatpak packaging files and build script. Updated the README with Linux download and Windows-to-Linux migration notes.
- Made old platform wording neutral so the Linux build no longer says Explorer or Windows auto-detect.
- Updated all six languages for the new text.
