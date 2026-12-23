# Release checklist

Follow this in order for every release. Nothing is committed, tagged, pushed or
published until the version has been agreed and every check below has passed.

## 1. Decide the version

- Ask the maintainer which version this is (patch, minor, major, or an exact
  number). Do not guess, and do not reuse a tag: `git tag --list` and
  `package.json` must agree on what has already shipped.
- Write down why the number changes: fixes only → patch; new features → minor;
  breaking changes to config, file formats or the app's own contract → major.

## 2. Audit the working tree

```bash
npm run release:check
git status --short
git diff --stat
```

`release:check` is the gate. It must report **no blocking problems**, and every
warning must be resolved or explained:

- **Files that must never be committed:** `dist/`, `dist-electron/`, `release/`,
  `node_modules/`, any `.env*`, `data/config.json` (it holds a token and local
  paths), `NOTES.txt`, installers, logs, keys.
- **Secrets:** the script scans every tracked text file for tokens and private
  keys. A hit is a stop, not a warning.
- **Untracked paths:** the script lists them. Each one is either part of the
  release (add it deliberately) or debris (delete it). Nothing is "forgotten"
  because it happened to be unnoticed.
- **Large files:** anything over 2 MB in the repository gets explained.

Then read every changed file, not just the diff summary: `git diff` in chunks,
and open each new file once. This is the step that catches a stray debug log, a
misleading comment, or a half-finished feature.

## 3. Verify the build

```bash
npm run lint        # tsc --noEmit && oxlint
npm test
npm run i18n:check
npm run build       # vite build + electron main/preload
```

Run the app once (`npm run dev`) and use the thing that changed. A build that
compiles is not a feature that works.

Check the versions agree:

- `package.json` `version`
- `package-lock.json` root `version` and `packages[""].version`
- the version shown in the app (it reads `package.json` at runtime)

## 4. Build the installers

```bash
npm run release:win -- --version X.Y.Z
npm run dist:linux
npm run flatpak
```

The Windows command bumps the two version fields, runs the checks, builds, and
writes the Windows installers into `release/`. The Linux commands write the
AppImage and `RIMU-X.Y.Z-x86_64.flatpak` into `release/` too. Each build
removes older-version packages, renames the Windows installers to
`RIMU-Setup.exe` and `RIMU-Portable.exe`, and lists the files to upload. None
of them commit, tag, push or publish. `release/` stays out of git.

## 5. Commit and push the source

```bash
git add -A
git status --short          # read it again before committing
git commit -m "Release X.Y.Z: <one line about what changed>"
git push
```

Never `git add -A` blindly on a tree full of generated files; the status check
above is the point of the previous step.

## 6. Tag

```bash
git tag -a vX.Y.Z -m "RIMU X.Y.Z"
git push origin vX.Y.Z
```

The tag has to match `package.json` exactly. If the tag already exists, the
version was not bumped.

## 7. README

Regenerate it for the release. Rules:

- Plain language, written for someone who has never heard of the project.
- What it is, what it does, what it needs (Windows or Linux, RimWorld, Git for
  FCP/ESCP mods), how to install, where the config lives, how to uninstall.
- Real screenshots from this version, in `docs/screenshots/<version>/`.
- No marketing filler, no "revolutionary", no bullet soup, no badges that lie.
- Every feature listed must exist in the build being released. Delete anything
  that was removed this cycle.

## 8. Publish

Upload the installers, `latest.yml`, `latest-linux.yml` and the Linux packages
(AppImage and Flatpak) to the GitHub release for the tag. Name the Windows
assets `RIMU-Setup.exe` and `RIMU-Portable.exe` so they match `latest.yml`, or
the Windows auto-update cannot fetch them. The release page text comes from
`CHANGELOG.md`. Then:

- Download the published installer and install it.
- Check the version in the app matches the tag.
- Open the release page and confirm no source map, no token, no local path.

## Changing commit authorship

GitHub's contributors page is built from commit authors and co-author trailers.
`.mailmap` renames authors in `git log` but does **not** remove an existing
entry from the contributors graph; that needs the history rewritten and force
pushed.

```bash
# On a fresh clone, with no one else working on the branch:
pip install git-filter-repo
git filter-repo --mailmap ../authors.txt
```

`authors.txt` maps every old identity to the right one:

```
RimWorld Mod Updater <noreply@localhost> Your Name <you@example.com>
```

Then `git push --force --tags`. This rewrites every commit hash, invalidates
forks and open PRs, and cannot be undone by anyone who has not cloned the old
history. Do it only when the maintainer asks, and only when no one else has
based work on the branch. A second option is to leave the history alone and
accept the extra contributor entry.
