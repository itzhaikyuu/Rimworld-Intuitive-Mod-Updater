# RimWorld Intuitive Mod Updater (RIMU)

An all-in-one RimWorld mod management desktop app: browse the Steam Workshop, download and update mods via SteamCMD, manage multiple game instances with isolated mod lists and save data, and auto-provision ready-to-play instances with RimSort detection and standalone fallback.


RIMU is an independent, unofficial project. It is not affiliated with or endorsed by Ludeon Studios, Valve, or RimSort. RimWorld is a trademark of Ludeon Studios. Steam and SteamCMD are trademarks of Valve Corporation.

## The desktop app

The desktop app's releases are published here:
https://github.com/itzhaikyuu/Rimworld-Intuative-Mod-Updater/releases

- **Portable .exe** — run it anywhere, no install needed.
- **Setup .exe** — traditional Windows installer with optional install directory.

## Features

- **Multi-tab Steam Workshop browser** — browse, search, and right-click any mod link with a theme-matched context menu to queue it or open it in a background tab.
- **Sequential SteamCMD download queue** — downloads mods one at a time with progress tracking, automatic dependency resolution, and backups stored safely outside `Mods/`.
- **Live Steam Workshop mod updater** — scans your `Mods/` folder in parallel, queries Steam's `GetPublishedFileDetails` API for `time_updated`, and batch-updates outdated mods.
- **Instance management & migration** — create isolated RimWorld instances (`Mods/`, `SaveData/Config/ModsConfig.xml`, `SaveData/Saves/`) or migrate an existing single-install setup with live progress tracking.
- **Two-way RimSort & RimPy integration** — detects RimSort and RimPy, lets you choose which to use if both are installed, syncs `settings.json` / `config.ini`, and watches RimSort for external instance changes.
- **First-run setup & GitHub auto-updater** — first-run setup wizard, top-left update notifications, and one-click auto-update from GitHub Releases.
- **FCP & ESCP Git manager** — clone, update, and manage Fallout Collaboration Project (including Unity Assets) and Elder Scrolls Collaboration Project mod repos via Git with live `Not recommended` metadata parsing.
- **Themeable UI & smooth transitions** — Dark, Light, Fallout, Skyrim (Nord & Daedric), and RimWorld (Rim & Archotech) themes with fluid PS3-style page transitions.

## Reporting a bug

Open an issue here: https://github.com/itzhaikyuu/Rimworld-Intuative-Mod-Updater/issues

## Building from source

Node 20.19+ or 22.12+.

```
npm ci
npm run dev          # development server + Electron hot reload
npm run build        # production Vite + Electron build
npm run dist:win     # build + package Windows .exe (portable + installer)
```

The app downloads mods via SteamCMD, which it can auto-install on first run. No Steam account or RimWorld purchase is required to build the source — only to download Workshop mods at runtime.

## AI disclosure

This project was developed with substantial assistance from AI tooling. The architecture, implementation, and code were generated and refined through AI collaboration. I reviewed and directed the work, but the programming itself was largely AI-produced. I believe in being transparent about that.

## License

Released under the [AGPL-3.0 License](LICENSE).
