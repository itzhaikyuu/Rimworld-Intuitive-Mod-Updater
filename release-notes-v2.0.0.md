# RIMU 2.0.0

RIMU now handles instances and load order on its own. RimSort and RimPy are optional instead of required.

## Sorting

- Load order sorting is built in, using RimSort's algorithm and the community rules database that ships with the app.
- Sorting runs on the active instance and leaves mods with no local `About.xml` at the end rather than dropping them.

<img width="1364" height="841" alt="Installed Mods with the load order sorted" src="https://github.com/user-attachments/assets/6967f48f-2aef-4041-af24-aa279c3f736b" />

## Instances

- RIMU manages instances directly instead of handing the folder to another app. RimSort and RimPy still work if you pick one in Settings.
- The Instances screen now covers creating, copying, backing up and removing setups, plus migrating an existing install.

<img width="1364" height="841" alt="Two instances, each with its own mods folder and load order" src="https://github.com/user-attachments/assets/9c9f9851-7699-4784-9ea9-29324b525768" />

## Downloads

- A downloaded mod is switched on and sorted into its proper place in the load order instead of being added to the bottom.
- The Downloads section of Settings has a toggle for that. Turned off, new mods stay disabled until you enable them.
- Right-clicking a mod in Updater or Installed Mods opens its Workshop page inside RIMU, or its folder on disk.

<img width="1364" height="841" alt="Right-click menu with Open in RIMU Workshop" src="https://github.com/user-attachments/assets/795e67ba-1f61-47d5-9740-414d5a820717" />

## App

- New layout with a sidebar, plus a Play screen that launches RimWorld with the active instance synced into the game folder.
- Mods can be installed from a local archive or a GitHub repo, not just from the Workshop.
- Settings → Advanced has a log viewer, a diagnostics panel, and a `paths.txt` report of every folder RIMU touches.
- Unused mods get their own panel instead of being buried in the list.

<img width="1364" height="841" alt="Updater view" src="https://github.com/user-attachments/assets/5fdcb8bf-c4da-475a-8860-751eff806ca6" />

<img width="1364" height="841" alt="Workshop browser" src="https://github.com/user-attachments/assets/a8f14593-cd4f-416f-858d-939dd4150f13" />

<img width="1364" height="841" alt="Settings, Advanced section" src="https://github.com/user-attachments/assets/d7842fa8-b029-4c6e-93d3-dffeb434920e" />

<img width="1364" height="841" alt="Launch dialog" src="https://github.com/user-attachments/assets/84f9f2a0-4a2e-4c2b-ba81-cee6cf02dfd3" />

## Upgrading

Settings, backups and your current mods folder carry over. Data from `%APPDATA%\rimworld-mod-updater` and `Documents\RimWorld Mod Updater\Instances` is migrated on first launch, with a prompt if both old and new folders already contain settings.

Download `RIMU Setup.exe` or `RIMU Portable.exe`. `latest.yml` is only used by the in-app updater.
