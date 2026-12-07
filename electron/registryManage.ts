import { app, net } from 'electron';
import { readConfig } from './config';
import { buildInstanceModpackText } from './modpackShare';
import {
  forgetSubmission,
  readSubmission,
  saveSubmission,
  type Submission,
} from './submissions';
import { issueForGist, normalizeRepoSlug } from './registryUrls';

/**
 * Updating and removing a pack you already listed.
 *
 * The author's instance is the source of truth: an update rebuilds the mod list
 * from it, writes that into the same gist the submission created, and then
 * comments `update` on the submission issue. The repository's workflow reads
 * the issue's link (which always serves the gist's newest revision) and swaps
 * the published file. Nothing here needs a new link from the author, which is
 * the point: a gist's address cannot be re-made by hand.
 */

const TIMEOUT_MS = 20_000;

export interface ManageResult {
  ok: boolean;
  /** The submission issue, so the app can point at the same place. */
  issueUrl?: string;
  /** `none`, `no-token`, `no-issue` or `failed`. */
  code?: string;
  error?: string;
}

function headers(token: string, json = false): Record<string, string> {
  const base: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': `RIMU/${app.getVersion()} (shared modpack update)`,
    Authorization: `Bearer ${token}`,
  };
  if (json) base['Content-Type'] = 'application/json';
  return base;
}

async function githubMessage(response: Response): Promise<string> {
  let detail = '';
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body?.message === 'string') detail = body.message.trim();
  } catch {
    // Not every refusal carries a body.
  }
  if (response.status === 401) {
    return 'GitHub refused the token. Add a new one in Settings → General.';
  }
  if (response.status === 403) {
    return `GitHub refused the request: the token needs the gist and public_repo permissions.${
      detail ? ` (${detail})` : ''
    }`;
  }
  if (response.status === 404) {
    return 'GitHub could not find that gist or issue. It may have been deleted.';
  }
  return `GitHub answered HTTP ${response.status}${detail ? `: ${detail}` : ''}`;
}

async function findIssue(
  repo: string,
  gistId: string,
  login: string,
  token: string
): Promise<{ number: number; url: string } | null> {
  const response = await net.fetch(
    `https://api.github.com/repos/${repo}/issues?state=all&per_page=100&creator=${encodeURIComponent(login)}`,
    { headers: headers(token), cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) }
  );
  if (!response.ok) throw new Error(await githubMessage(response));
  const rows = (await response.json()) as Array<{
    number?: unknown;
    body?: unknown;
    html_url?: unknown;
  }>;
  return issueForGist(Array.isArray(rows) ? rows : [], gistId);
}

async function currentLogin(token: string): Promise<string> {
  const response = await net.fetch('https://api.github.com/user', {
    headers: headers(token),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(await githubMessage(response));
  const body = (await response.json()) as { login?: unknown };
  const login = typeof body?.login === 'string' ? body.login : '';
  if (!login) throw new Error('GitHub did not report the account behind this token.');
  return login;
}

/** Re-uploads the instance's current mod list and asks for a rebuild. */
export async function updateSubmission(instanceId: string): Promise<ManageResult> {
  const submission = readSubmission(instanceId);
  if (!submission) {
    return {
      ok: false,
      code: 'none',
      error: 'This instance has not been posted to the shared list from RIMU.',
    };
  }

  const token = String((await readConfig()).githubToken ?? '').trim();
  if (!token) {
    return {
      ok: false,
      code: 'no-token',
      error:
        'Updating the shared list needs your GitHub token. Add one in Settings → General.',
    };
  }

  const built = await buildInstanceModpackText(instanceId);
  if (!built.ok || !built.text) {
    return { ok: false, error: built.error ?? 'The mod list could not be built.' };
  }

  try {
    // The gist is replaced in place, so its address keeps working and the issue
    // that already points at it does not have to change.
    const patched = await net.fetch(
      `https://api.github.com/gists/${submission.gistId}`,
      {
        method: 'PATCH',
        headers: headers(token, true),
        body: JSON.stringify({ files: { [submission.file]: { content: built.text } } }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    if (!patched.ok) {
      return { ok: false, code: 'failed', error: await githubMessage(patched) };
    }

    const login = await currentLogin(token);
    const issue = await findIssue(submission.repo, submission.gistId, login, token);
    if (!issue) {
      return {
        ok: false,
        code: 'no-issue',
        error:
          'GitHub has no submission issue carrying this pack. Post it to the shared list again from this instance.',
      };
    }

    const comment = await net.fetch(
      `https://api.github.com/repos/${submission.repo}/issues/${issue.number}/comments`,
      {
        method: 'POST',
        headers: headers(token, true),
        body: JSON.stringify({ body: 'update' }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    if (!comment.ok) {
      return { ok: false, code: 'failed', error: await githubMessage(comment) };
    }

    saveSubmission(instanceId, {
      ...submission,
      at: new Date().toISOString(),
    } satisfies Submission);

    return { ok: true, issueUrl: issue.url };
  } catch (err) {
    return {
      ok: false,
      code: 'failed',
      error:
        (err as Error)?.name === 'TimeoutError'
          ? 'GitHub did not answer in time.'
          : (err as Error).message,
    };
  }
}

/** Asks the repository workflow to take this pack down. */
export async function removeSubmission(instanceId: string): Promise<ManageResult> {
  const submission = readSubmission(instanceId);
  if (!submission) {
    return {
      ok: false,
      code: 'none',
      error: 'This instance has not been posted to the shared list from RIMU.',
    };
  }

  const token = String((await readConfig()).githubToken ?? '').trim();
  if (!token) {
    return {
      ok: false,
      code: 'no-token',
      error: 'Removing the shared list entry needs your GitHub token.',
    };
  }

  try {
    const login = await currentLogin(token);
    const issue = await findIssue(submission.repo, submission.gistId, login, token);
    if (!issue) {
      return {
        ok: false,
        code: 'no-issue',
        error:
          'GitHub has no submission issue carrying this pack. There is nothing to remove.',
      };
    }

    const comment = await net.fetch(
      `https://api.github.com/repos/${submission.repo}/issues/${issue.number}/comments`,
      {
        method: 'POST',
        headers: headers(token, true),
        body: JSON.stringify({ body: 'remove' }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    if (!comment.ok) {
      return { ok: false, code: 'failed', error: await githubMessage(comment) };
    }

    forgetSubmission(instanceId);
    return { ok: true, issueUrl: issue.url };
  } catch (err) {
    return {
      ok: false,
      code: 'failed',
      error:
        (err as Error)?.name === 'TimeoutError'
          ? 'GitHub did not answer in time.'
          : (err as Error).message,
    };
  }
}

/** Whether this instance has something on the list, without touching GitHub. */
export function submissionOf(instanceId: string): Submission | null {
  return readSubmission(instanceId);
}

export function repoOf(submission: Submission | null): string | null {
  return submission ? normalizeRepoSlug(submission.repo) : null;
}
