import { app, net, shell } from 'electron';
import { readConfig } from './config';
import { buildInstanceModpackText } from './modpackShare';
import {
  gistRawLatestUrl,
  issueSubmitUrl,
  normalizeRepoSlug,
} from './registryUrls';
import { saveSubmission } from './submissions';

/**
 * Posting a mod list to the shared list.
 *
 * The list lives in a GitHub repository that no submitter can write to, so the
 * document has to reach it another way. It goes up as a secret gist under the
 * submitter's own account, and the issue that follows carries the gist's raw
 * address; the repository's workflow reads that address and files the pack
 * under the submitter's name.
 *
 * A gist is a write, so this needs the user's GitHub token. Reading the list,
 * previewing a pack and importing one still need nothing. dpaste is left to
 * plain "share link" copies, which RIMU's own users open; its certificate chain
 * is one GitHub's runners do not trust, so it cannot be the submission path.
 */

const TIMEOUT_MS = 20_000;
const MAX_GIST_BYTES = 900_000;

const GIST_SCOPE_HELP =
  'The GitHub token cannot create gists. Use a classic token with the gist scope, or a fine-grained token with Gists: Read and write.';

export interface RegistrySubmitResult {
  ok: boolean;
  /** The issue GitHub should open, filled in with the gist's address. */
  issueUrl?: string;
  gistUrl?: string;
  error?: string;
  /** `no-repo`, `no-token`, `no-gist-scope` or `failed`. */
  code?: string;
}

function headers(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': `RIMU/${app.getVersion()} (shared modpack submit)`,
    Authorization: `Bearer ${token}`,
  };
}

function slugOf(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'modpack'
  );
}

function packName(text: string): string {
  try {
    const parsed = JSON.parse(text) as { name?: unknown };
    const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
    return name.slice(0, 120) || 'Modpack';
  } catch {
    return 'Modpack';
  }
}

/**
 * Posts an instance's list to the shared list and returns the issue GitHub
 * should open. The gist is created only after the token is known to be able to
 * create one, so a missing permission fails before anything is uploaded.
 */
export async function submitModpackToRegistry(
  instanceId: string,
  repoInput: string
): Promise<RegistrySubmitResult> {
  const repo = normalizeRepoSlug(repoInput);
  if (!repo) {
    return {
      ok: false,
      code: 'no-repo',
      error: 'No shared list repository is set. Add one in Settings → Instances.',
    };
  }

  const config = await readConfig();
  const token = String(config.githubToken ?? '').trim();
  if (!token) {
    return {
      ok: false,
      code: 'no-token',
      error:
        'Posting to the shared list needs a GitHub token. Add one in Settings → General; it needs the gist permission.',
    };
  }

  // Who the token belongs to, and what a classic token is allowed to do. A
  // fine-grained token sends no scope header, so its gist permission can only
  // be checked by the create request itself.
  try {
    const response = await net.fetch('https://api.github.com/user', {
      headers: headers(token),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 401) {
      return {
        ok: false,
        code: 'no-token',
        error: 'GitHub refused the token. Add a new one in Settings → General.',
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        error: `GitHub answered HTTP ${response.status} while checking the token.`,
      };
    }
    const scopes = response.headers.get('x-oauth-scopes');
    if (scopes) {
      const list = scopes.split(',').map((scope) => scope.trim());
      if (!list.includes('gist')) {
        return { ok: false, code: 'no-gist-scope', error: GIST_SCOPE_HELP };
      }
    }
  } catch (err) {
    return {
      ok: false,
      error: `Could not reach GitHub: ${(err as Error).message}`,
    };
  }

  const built = await buildInstanceModpackText(instanceId);
  if (!built.ok || !built.text) {
    return { ok: false, error: built.error ?? 'The mod list could not be built.' };
  }
  if (built.text.length > MAX_GIST_BYTES) {
    return {
      ok: false,
      error: 'This list is too large to post. Export it as a file and share that instead.',
    };
  }

  const name = packName(built.text);
  const filename = `${slugOf(name)}.rimu-modpack.json`;

  let gistId = '';
  let gistUrl = '';
  let rawUrl = '';
  try {
    const response = await net.fetch('https://api.github.com/gists', {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify({
        description: `RIMU mod list: ${name}`,
        public: false,
        files: { [filename]: { content: built.text } },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 401) {
      return {
        ok: false,
        code: 'no-token',
        error: 'GitHub refused the token. Add a new one in Settings → General.',
      };
    }
    if (response.status === 403 || response.status === 404) {
      return { ok: false, code: 'no-gist-scope', error: GIST_SCOPE_HELP };
    }
    if (response.status === 422) {
      return {
        ok: false,
        error: 'GitHub rejected the gist. The list may be too large for it.',
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        error: `GitHub answered HTTP ${response.status} while creating the gist.`,
      };
    }
    const body = (await response.json()) as {
      id?: unknown;
      html_url?: unknown;
      files?: Record<string, { raw_url?: unknown }>;
    };
    gistId = typeof body.id === 'string' ? body.id : '';
    gistUrl = typeof body.html_url === 'string' ? body.html_url : '';
    // The revision is stripped: the issue has to keep pointing at the newest
    // copy, or editing the gist later would change nothing the bot can see.
    rawUrl = gistRawLatestUrl(String(body.files?.[filename]?.raw_url ?? ''));
    if (!rawUrl) {
      return { ok: false, error: 'GitHub did not return an address for the gist.' };
    }
  } catch (err) {
    return {
      ok: false,
      error: `Could not reach GitHub: ${(err as Error).message}`,
    };
  }

  // Remembered so this instance can update or take the pack down later; the
  // issue number is found again from the gist's address when it is needed.
  if (gistId) {
    saveSubmission(instanceId, {
      repo,
      gistId,
      file: filename,
      gistUrl,
      at: new Date().toISOString(),
    });
  }

  const issueUrl = issueSubmitUrl(repo, {
    name,
    link: rawUrl,
    editUrl: gistUrl,
  });
  try {
    await shell.openExternal(issueUrl);
  } catch {
    // The URL is returned either way; the dialog shows it if the browser
    // could not be opened.
  }
  return { ok: true, issueUrl, gistUrl };
}
