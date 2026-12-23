# RimWorld Intuitive Mod Updater (RIMU)

RIMU is a desktop mod manager for RimWorld. It browses the Steam Workshop without leaving the app, keeps your `Mods/` folder and load order up to date through SteamCMD, and lets you run several setups side by side without them stepping on each other.

RIMU is an independent, unofficial project. It is not affiliated with or endorsed by Ludeon Studios, Valve, or RimSort. RimWorld is a trademark of Ludeon Studios. Steam and SteamCMD are trademarks of Valve Corporation.

## The desktop app

Releases are published here:
https://github.com/itzhaikyuu/Rimworld-Intuitive-Mod-Updater/releases

- **Portable .exe** — run it anywhere, no install needed.
- **Setup .exe** — traditional Windows installer with optional install directory.
- **AppImage (Linux)** — `RIMU-<version>-x86_64.AppImage`. Mark it executable and run it; it can update itself from a new release.
- **Flatpak (Linux)** — `RIMU-<version>-x86_64.flatpak`. Install it with `flatpak install --user RIMU-<version>-x86_64.flatpak`.

SteamCMD is fetched automatically on first run if it isn't on the PC yet. On Linux the AppImage and Flatpak look for Steam in `~/.local/share/Steam`, Flatpak Steam (`~/.var/app/com.valvesoftware.Steam`), Snap Steam and GOG installs.

### Moving from a Windows PC (Linux)

Copy these folders from Windows to the same kind of place on Linux, then start RIMU once:

| Windows | Linux |
| --- | --- |
| `%APPDATA%\RIMU` | `~/.config/RIMU` (Flatpak: `~/.var/app/com.rimworld.modupdater/config/RIMU`) |
| `Documents\RIMU` | `~/Documents/RIMU` |
| `%USERPROFILE%\AppData\LocalLow\Ludeon Studios\RimWorld by Ludeon Studios` | `~/.config/unity3d/Ludeon Studios/RimWorld by Ludeon Studios` |

The last row is RimWorld's own data: saves, `ModsConfig.xml` and `Prefs.xml`. The game reads it directly on Linux.

`config.json` and `instances.json` still hold `C:\...` paths after the copy. On first start RIMU rewrites them to the Linux folders: `~/Documents/RIMU`, `~/.config/RIMU`, the RimWorld install it finds, and the Linux game executable. Your mods folders, instances and load orders keep working. The old config is kept as `config.json.bak`.

## Screenshots

![RIMU](docs/screenshots/00-hero.png)

Updater: every installed mod, with real Workshop changes and version warnings.

![Updater](docs/screenshots/2.4.0/01-updater.png)

Installed Mods: the load order, with sorting, search, undo and a check for mods that fight each other.

![Installed Mods](docs/screenshots/2.4.0/02-installed-mods.png)

Instances: each setup owns its Mods folder, load order and saves.

![Instances](docs/screenshots/2.4.0/04-instances.png)

Shared modpacks: packs other players publish on GitHub, installed in one click.

![Shared modpacks](docs/screenshots/2.4.0/05-shared-modpacks.png)

Git: clone and update the FCP and ESCP collaboration repos without leaving the app.

![Git projects](docs/screenshots/2.4.0/06-git.png)

Textures: convert PNG textures to DDS so the game stops decoding them at startup.

![Texture optimizer](docs/screenshots/2.4.0/03-textures.png)

Texture conflicts: the same texture shipped by several mods, with the copy that wins and a one-click reorder.

![Texture conflicts](docs/screenshots/2.4.0/08-texture-conflicts.png)

Settings → Downloads controls what happens to a mod once it lands.

![Download settings](docs/screenshots/2.4.0/07-settings.png)

## Features

- **Browse and queue** — a multi-tab Workshop browser with search and bookmarks. Right-click any mod to queue it, and downloads run one at a time so one bad download can't take the rest down with it.
- **Right-click any mod** — every row in Updater and Installed Mods has a right-click menu: jump straight to that mod's Workshop page inside RIMU, or open its folder on disk.
- **Know what's actually outdated** — RIMU scans your `Mods/` folder and asks Steam which Workshop items have changed, so you see the real update list instead of guessing.
- **Updates you can undo** — mods are backed up outside `Mods/` before they're replaced, so a broken update is a restore, not a reinstall.
- **Separate setups** — keep different mod lists as isolated instances, each with its own config and saves, or migrate an existing install into one.
- **New downloads fit the list** — a freshly downloaded mod is switched on and sorted into the active load order, so it lands where the rules put it instead of at the bottom. Prefer to enable mods yourself? Turn it off in Settings and downloads stay disabled.
- **Sorts on its own** — RIMU manages instances and load order itself, with no sorting app needed. If you still use RimSort or RimPy, pick it in Settings and RIMU keeps its folders in sync.
- **Group projects** — one Git tab for the FCP and ESCP collaboration repos: clone and update them, and see at a glance which of their mods are marked as not recommended.
- **Shared modpacks** — browse packs other players published, sort them by votes or date, and install one straight into an instance. Packs carry a description and a thumbnail, and only their author can change or remove them.
- **Smaller textures, faster loads** — the Texture tab finds every PNG in your mods and converts it to DDS, with a rollback for anything that came out wrong.
- **Themes** — Dark, Light, Fallout, Skyrim and RimWorld presets, plus a Custom theme where you pick your own accent and background, because a mod manager someone uses every day shouldn't be ugly.

## Reporting a bug

Open an issue here: https://github.com/itzhaikyuu/Rimworld-Intuitive-Mod-Updater/issues

## Building from source

Node 20.19+ or 22.12+.

```
npm ci
npm run dev          # development server + Electron hot reload
npm test             # the test suite
npm run lint         # type check and lint
npm run build        # production Vite + Electron build
npm run dist:win     # build + package Windows .exe (portable + installer)
npm run dist:linux   # build + package the Linux AppImage
npm run flatpak      # build the Linux Flatpak bundle
```

No Steam account is required, and RIMU supports any version of RimWorld.

## How the app is put together

RIMU is an Electron app with three processes, and most bugs live in the boundaries between them:

- `src/` — the renderer: React plus Vite, no router. `src/App.tsx` holds application state, tab switching and the download-queue effects; `src/components/` holds the views.
- `electron/preload.ts` — the only bridge. It exposes `window.electronAPI`, one method per IPC channel, with no Node access, so UI code can't touch the filesystem directly.
- `electron/main.ts` — the main process: every file write, SteamCMD run, Git command and config change is an `ipcMain.handle` here.

The renderer never imports from `electron/`. It calls `src/utils/desktopApi.ts`, which wraps `window.electronAPI` and returns working fallbacks in a plain browser, so a missing desktop method fails quietly instead of crashing the page.

### Where the work happens

| Area | Files |
| --- | --- |
| Config defaults, validation, migration | `electron/config.ts`, `electron/configMerge.ts` |
| Instances (registry, provisioning, copying mods and saves) | `electron/instances.ts`, `electron/instanceProvisioner.ts`, `electron/instanceMods.ts` |
| Load order | `electron/loadOrder.ts` (a port of RimSort's sorter), `electron/modsConfigXml.ts` (editing `ModsConfig.xml` without disturbing the rest of the file) |
| Downloads and updates | `electron/steamcmd.ts` (SteamCMD runs and staging), `electron/workshop.ts` (Steam's published-file API), `electron/downloadedMods.ts` (turning a Workshop ID into the folder that was installed) |
| Optional RimSort / RimPy sync | `electron/rimsort.ts`, `electron/rimpy.ts`, `electron/sorterImport.ts` |
| Shared types | `src/types/mods.ts` (app data), `src/types/electron.d.ts` (the bridge) |
| UI | `src/components/*View.tsx`, with translations in `src/i18n/locales/*.json` |

### Adding a feature

1. Put the disk or network work in a module under `electron/`, as a plain function that takes paths in and returns data. Keep `electron` imports out of it where you can.
2. Expose it in four places: `ipcMain.handle` in `electron/main.ts`, a method on `electron/preload.ts`, its signature in `src/types/electron.d.ts`, and a wrapper in `src/utils/desktopApi.ts`.
3. Call it from the view that needs it. Keep `App.tsx` for state that several tabs share.
4. Add a test where the logic allows it, and run `npm test` before opening a pull request.

Modules that import from `electron` can't be loaded by a plain Node test, which is why the readable logic lives in files that don't. `npm test` runs the `tests/*.test.ts` suite with `node:test` through `tsx`.

### Development scripts

```
npm run dev          # Vite + Electron with hot reload
npm run dev:sandbox  # same, on a throwaway user-data folder, with writing IPC refused
npm run dev:mock     # runs the first-launch settings-conflict prompt without a second folder
npm test             # the test suite
npm run lint         # type check and lint
npm run e2e          # scripted end-to-end run
```

## Publishing a release

`npm run release:win` bumps the patch version, runs the checks, builds, and packages the Windows builds. Use `release:minor` / `release:major` to bump further, `-- --version 1.4.0` for a specific version, or `-- --no-bump` to package what's already there. `npm run dist:linux` builds the AppImage and `npm run flatpak` builds the Flatpak bundle.

All release files are written to `release/` under the exact names to upload. Each build removes older-version packages first, so `release/` never holds two versions. These files belong on the GitHub release for the same tag:

- `RIMU-Setup.exe`
- `RIMU-Portable.exe`
- `latest.yml`
- `RIMU-<version>-x86_64.AppImage`
- `latest-linux.yml`
- `RIMU-<version>-x86_64.flatpak`

`latest.yml` is what lets the Windows in-app updater check the installer hasn't been tampered with before running it, so the uploaded asset names must match the names inside it (`RIMU-Setup.exe`). The Linux AppImage reads the latest GitHub release and replaces itself with the matching AppImage asset. Releases without `latest.yml` still work, but the Windows updater can then only confirm that the download URL matches the latest release asset. The release script never commits, tags or publishes — push the version bump yourself.

## Where settings are stored

`%APPDATA%\RIMU` holds `config.json`, update downloads and mod backups; standalone instances live in `Documents\RIMU\Instances`.

Earlier builds used `%APPDATA%\rimworld-mod-updater` and `Documents\RimWorld Mod Updater\Instances`. On first launch RIMU migrates them: it renames the old folder when the new one doesn't exist, copies in anything missing when it does, and leaves the old folder as a backup rather than deleting it.

If both folders already hold their own settings, RIMU asks once which one to keep. Only that folder stays — the other is removed — so you never end up with two copies of your settings. If the question can't be answered at all, RIMU asks again on the next launch and after that leaves both folders alone.

## AI disclosure

This project was developed with substantial assistance from AI tooling. The architecture, implementation, and code were generated and refined through AI collaboration. I reviewed and directed the work, but the programming itself was largely AI-produced. I believe in being transparent about that.

## Credits and upstream attribution

- **RimSort** (https://github.com/RimSort/RimSort, GPL-3.0): the load-order algorithm in `electron/loadOrder.ts` is a TypeScript port of RimSort's sorter, and RIMU reads RimSort's settings and rule databases at runtime. GPL-3.0 code can be combined with this AGPL-3.0 project as long as the combined work stays AGPL-3.0 and its source is available.
- **Community Rules Database** (https://github.com/RimSort/Community-Rules-Database, CC0-1.0): the community load-order rules, dedicated to the public domain. A copy ships in `data/communityRules.json` so RIMU sorts correctly for users who don't have RimSort installed; it's only used when no local DB is found, and can be refreshed by replacing the file from upstream.

## License

Released under the [AGPL-3.0 License](LICENSE).
