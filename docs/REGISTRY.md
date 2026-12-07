# Running the shared modpack list

Setup and operation notes for the repository that feeds **Instances → Shared
modpacks**. These steps are for whoever maintains the list; they are deliberately
not part of `registry/README.md`, which is the page visitors see.

The template that gets copied into the list repository is the `registry/` folder.

## First-time setup

1. Create the repository. It has to be **public**: RIMU reads `index.json` from
   `raw.githubusercontent.com` with no token, and a private repository answers
   404 to every reader.
2. Copy the contents of `registry/` into the repository root:

   ```bash
   git clone https://github.com/<owner>/<list-repo>.git
   cp -r registry/. <list-repo>/
   cd <list-repo>
   mkdir -p packs
   node scripts/build-index.mjs
   git add -A
   git commit -m "Initial shared modpack list"
   git push
   ```

   `build-index.mjs` writes the first `index.json`. It has to exist before the
   workflow runs, because the workflow commits `packs index.json` and would fail
   on a missing path.

3. Repository → Settings → Actions → General → **Workflow permissions: Read and
   write**. The workflow declares `contents: write`, but this setting still
   overrides it, and without it the job cannot push a pack or a vote count.

4. Actions → *Accept modpack submissions* → **Run workflow** once. It should
   finish green with no commit: with no packs there is nothing to count. This
   proves the scripts and the permissions before a submission depends on them.

5. RIMU ships with the list built in (`DEFAULT_REGISTRY_REPO` in
   `src/utils/registryLinks.ts`). Open Instances → Shared modpacks and the
   subtitle should name the repository. Settings → Instances → Shared modpack
   list overrides it with any other `owner/repo`.

## How a pack reaches the repository

Submitters cannot write here, so RIMU uploads a list as a secret gist under the
submitter's own GitHub account and opens the issue with the gist's raw address.
That is why posting needs a token with the gist permission; reading the list
does not.

The address written into the issue has no revision in it
(`gistRawLatestUrl` strips the one GitHub returns), so it always serves the
newest copy of that gist. That is what makes an update possible without a new
link: the author edits the gist — its page is quoted in the issue body — and
comments `update` on the issue.

dpaste stays in RIMU for plain share links (a link a person opens in *Import
from link*). It cannot be the submission path: its certificate chain ends at a
Let's Encrypt root that neither Node's bundled store nor the runner image's store
carries, so the workflow cannot download from it at all.

## How the workflow runs

- **Issues (opened, edited, reopened):** validate the pasted share link, write
  `packs/<login>/<name>-<hash>.json` plus its `.meta.json` sidecar, rebuild
  `index.json`, commit, reply, close.
RIMU keeps the gist id per instance in `submissions.json` inside its user data
folder, which is what its Share dialog uses for **Update shared pack** (rebuild
the list from the instance, PATCH the same gist, comment `update` on the issue)
and **Remove from list** (comment `remove`). The issue number is not stored: it
is looked up by finding the gist's address in the issue body.

- **Comments by the issue's author or a maintainer:** `remove` (also `delete`,
  `unlist`, `withdraw`) deletes that issue's pack and closes the issue;
  `update` re-reads the link on the issue, or `update <link>` for a new address.
  The new document is validated before the old files are removed, so a bad one
  cannot take a live pack down with it.
- **`workflow_dispatch`:** the same vote pass as the schedule, for testing.
- **Cron, every 30 minutes:** count 👍/👎 on every submission issue and write
  `up`/`down` into `index.json`. Public repositories get unmetered standard
  runner minutes; a private repository's 2,000 monthly minutes would not survive
  ~1,440 runs a month.

## When something looks wrong

- **"There is no index.json in owner/repo"** — the first push did not include
  `index.json`, or the repository is private. Build it and push it again.
- **A submission closes as failed** — the reply quotes the reason. A dpaste link
  must still be live; shared links expire.
- **Votes do not change** — scheduled runs are delayed under load, and reactions
  only count once the account has cast them. Check the Actions tab for a failing
  run; a 403 there means the workflow permissions are still read-only.
- **The app lists nothing after a pack was added** — the app caches the list for
  the session; press Refresh in the Shared modpacks window.

## Changing the app's default list

`DEFAULT_REGISTRY_REPO` in `src/utils/registryLinks.ts`, exported through
`electron/registryUrls.ts`. Bump it and rebuild; existing users who set their own
repository in Settings keep it.
