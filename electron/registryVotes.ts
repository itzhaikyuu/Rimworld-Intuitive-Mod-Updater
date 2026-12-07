import { app, net } from 'electron';
import { readConfig } from './config';
import {
  normalizeRepoSlug,
  reactionContent,
  registryIssueApiUrl,
  type RegistryVote,
} from './registryUrls';

/**
 * Voting on a shared modpack.
 *
 * There is no RIMU server: a vote is a 👍 or 👎 reaction on the GitHub issue
 * that submitted the pack, and the repository's workflow turns the reactions
 * into the counts the list shows. That means voting needs the user's own GitHub
 * token, the same one the app already uses for other GitHub work; reading the
 * list needs nothing.
 *
 * One reaction per account per pack: pressing the same vote again removes it,
 * and switching votes replaces the old reaction instead of adding a second.
 */

const TIMEOUT_MS = 20_000;
/** Reads are given less time than writes: a stuck refresh should fail fast. */
const READ_TIMEOUT_MS = 8_000;
const MAX_REACTIONS = 300;

interface Reaction {
  id: number;
  content: string;
  login: string;
  /** When the reaction was made, so it can be compared with the index time. */
  createdAt: string;
}

export interface RegistryVoteResult {
  ok: boolean;
  up?: number;
  down?: number;
  myVote?: RegistryVote;
  error?: string;
}

let loginCache: { token: string; login: string } | null = null;

function headers(token: string): Record<string, string> {
  const base: Record<string, string> = {
    // The reactions endpoints still answer to the older media type, and it
    // costs nothing to send it alongside the current one.
    Accept:
      'application/vnd.github.squirrel-girl-preview+json, application/vnd.github+json',
    'User-Agent': `RIMU/${app.getVersion()} (shared modpack votes)`,
  };
  // Reactions on a public issue are readable without one, which is what lets
  // the counts stay right when the token is missing or refused.
  if (token) base.Authorization = `Bearer ${token}`;
  return base;
}

/**
 * GitHub's own explanation, when it sends one.
 *
 * A bare status hid the difference between a rate limit and a token that may
 * not touch issues, and 403 covered both.
 */
async function refusal(response: Response): Promise<string> {
  let detail = '';
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body?.message === 'string') detail = body.message.trim();
  } catch {
    // Some refusals have no JSON body.
  }
  const status = response.status;
  if (status === 401) {
    return 'GitHub refused the token. Add a new one in Settings → General.';
  }
  if (status === 403 && /rate limit/i.test(detail)) {
    return 'GitHub is rate limiting this token. Try again in a few minutes.';
  }
  if (status === 403) {
    return `GitHub refused the reaction: the token may not write to issues. Use a classic token with public_repo, or a fine-grained one with Issues: Read and write.${detail ? ` (${detail})` : ''}`;
  }
  if (status === 404) {
    return 'That pack’s issue is not reachable. It may have been deleted.';
  }
  return `GitHub answered HTTP ${status}${detail ? `: ${detail}` : ''}.`;
}

function failureMessage(status: number): string {
  if (status === 401) {
    return 'GitHub refused the token. Add a new one in Settings → General.';
  }
  if (status === 403) {
    return 'GitHub is rate limiting this token. Try again in a few minutes.';
  }
  if (status === 404) {
    return 'That pack’s issue is not reachable. It may have been deleted.';
  }
  return `GitHub answered HTTP ${status}.`;
}

async function currentLogin(token: string): Promise<string> {
  if (loginCache?.token === token) return loginCache.login;
  const response = await net.fetch('https://api.github.com/user', {
    headers: headers(token),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(failureMessage(response.status));
  const body = (await response.json()) as { login?: unknown };
  const login = typeof body.login === 'string' ? body.login : '';
  if (!login) throw new Error('GitHub did not report the account behind this token.');
  loginCache = { token, login };
  return login;
}

async function listReactions(
  repo: string,
  issue: number,
  token: string,
  timeoutMs: number = TIMEOUT_MS
): Promise<{ ok: true; reactions: Reaction[] } | { ok: false; error: string }> {
  const base = registryIssueApiUrl(repo, issue);
  if (!base) return { ok: false, error: 'That pack has no submission issue.' };

  const reactions: Reaction[] = [];
  for (let page = 1; page <= 3; page += 1) {
    // GitHub answers these with `Cache-Control: public, max-age=60`, and the
    // embedded browser honours it: twenty refreshes inside a minute all read
    // the same stale list. Never cache them, and vary the URL so no other cache
    // can answer either.
    const response = await net.fetch(
      `${base}?per_page=100&page=${page}&rimu=${Date.now()}`,
      {
        headers: { ...headers(token), 'Cache-Control': 'no-cache' },
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      }
    );
    if (!response.ok) {
      return { ok: false, error: failureMessage(response.status) };
    }
    const rows = (await response.json()) as Array<{
      id?: unknown;
      content?: unknown;
      created_at?: unknown;
      user?: { login?: unknown } | null;
    }>;
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const row of rows) {
      if (typeof row.id !== 'number') continue;
      reactions.push({
        id: row.id,
        content: typeof row.content === 'string' ? row.content : '',
        login: typeof row.user?.login === 'string' ? row.user.login : '',
        createdAt: typeof row.created_at === 'string' ? row.created_at : '',
      });
      if (reactions.length >= MAX_REACTIONS) break;
    }
    if (rows.length < 100) break;
  }
  return { ok: true, reactions };
}

function tally(reactions: Reaction[], login: string): {
  up: number;
  down: number;
  myVote: RegistryVote;
} {
  let up = 0;
  let down = 0;
  let myVote: RegistryVote = 0;
  for (const reaction of reactions) {
    if (reaction.login === login) {
      if (reaction.content === '+1') myVote = 1;
      else if (reaction.content === '-1') myVote = -1;
    }
    if (reaction.content === '+1') up += 1;
    else if (reaction.content === '-1') down += 1;
  }
  return { up, down, myVote };
}

/**
 * The counts and this account's own vote for a set of packs, read from the
 * submission issues themselves.
 *
 * The remembered vote that this used to rely on was only ever this machine's
 * guess: unliking on GitHub left RIMU showing a vote that no longer existed.
 * One request per issue answers both numbers and the button state, so there is
 * nothing to keep in sync. A list with more than a couple of dozen packs only
 * checks the first ones, and the rest fall back to the index counts.
 */
/**
 * Every pack's reaction counts and the viewer's own vote, in one request.
 *
 * Reading the issues one at a time meant one request per pack for every
 * refresh, which is slow and burns the rate limit fast enough that a few
 * refreshes in a row start failing. GraphQL answers all of them at once and
 * reports whether the viewer reacted to each group.
 */
async function graphVotes(
  repo: string,
  issues: number[],
  token: string
): Promise<{
  ok: boolean;
  votes?: Record<number, { up: number; down: number; myVote: RegistryVote }>;
  error?: string;
}> {
  const [owner, name] = repo.split('/');
  const fields = issues
    .map(
      (issue) =>
        `i${issue}: issue(number: ${issue}) { reactionGroups { content viewerHasReacted users { totalCount } } }`
    )
    .join(' ');
  const query = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields} } }`;

  const response = await net.fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { ...headers(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { owner, name } }),
    cache: 'no-store',
    signal: AbortSignal.timeout(READ_TIMEOUT_MS),
  });
  if (!response.ok) return { ok: false, error: await refusal(response) };

  const body = (await response.json()) as {
    data?: { repository?: Record<string, unknown> | null } | null;
    errors?: Array<{ message?: unknown }>;
  };
  if (body.errors?.length) {
    const message = body.errors[0]?.message;
    return {
      ok: false,
      error:
        typeof message === 'string' ? message : 'GitHub rejected the vote query.',
    };
  }
  const repository = body.data?.repository;
  if (!repository) {
    return { ok: false, error: 'GitHub returned nothing for that repository.' };
  }

  const votes: Record<
    number,
    { up: number; down: number; myVote: RegistryVote }
  > = {};
  for (const issue of issues) {
    const found = repository[`i${issue}`] as
      | {
          reactionGroups?: Array<{
            content?: unknown;
            viewerHasReacted?: unknown;
            users?: { totalCount?: unknown } | null;
          }>;
        }
      | undefined;
    if (!found) continue;
    let up = 0;
    let down = 0;
    let myVote: RegistryVote = 0;
    for (const group of found.reactionGroups ?? []) {
      const total = Number(group?.users?.totalCount ?? 0) || 0;
      if (group.content === 'THUMBS_UP') {
        up = total;
        if (group.viewerHasReacted === true) myVote = 1;
      } else if (group.content === 'THUMBS_DOWN') {
        down = total;
        if (group.viewerHasReacted === true) myVote = -1;
      }
    }
    votes[issue] = { up, down, myVote };
  }
  return { ok: true, votes };
}

export async function issueVotes(input: {
  repo: string;
  issues: number[];
}): Promise<{
  ok: boolean;
  votes?: Record<number, { up: number; down: number; myVote: RegistryVote }>;
  /** Set when the counts are right but the account's own vote could not be read. */
  note?: string;
  error?: string;
}> {
  const repo = normalizeRepoSlug(input.repo);
  if (!repo) return { ok: false, error: 'No shared list repository is set.' };

  const issues = Array.isArray(input.issues)
    ? [...new Set(input.issues)]
        .filter((n) => Number.isInteger(n) && n > 0)
        .slice(0, 30)
    : [];
  if (issues.length === 0) return { ok: true, votes: {} };

  const token = (await readConfig()).githubToken.trim();

  try {
    if (token) {
      const batched = await graphVotes(repo, issues, token);
      if (batched.ok) return { ok: true, votes: batched.votes, note: undefined };

      // The counts can still be read without a token, so a token that cannot
      // answer must not leave the rows showing the numbers the list was built
      // with. The note names what went wrong with the account.
      const anonymous: Record<
        number,
        { up: number; down: number; myVote: RegistryVote }
      > = {};
      for (const issue of issues) {
        const listed = await listReactions(repo, issue, '', READ_TIMEOUT_MS);
        if (!listed.ok) return { ok: false, error: batched.error };
        const counts = tally(listed.reactions, '');
        anonymous[issue] = { up: counts.up, down: counts.down, myVote: 0 };
      }
      return { ok: true, votes: anonymous, note: batched.error };
    }

    const votes: Record<
      number,
      { up: number; down: number; myVote: RegistryVote }
    > = {};
    for (const issue of issues) {
      const listed = await listReactions(repo, issue, '', READ_TIMEOUT_MS);
      if (!listed.ok) return { ok: false, error: listed.error };
      const counts = tally(listed.reactions, '');
      votes[issue] = { up: counts.up, down: counts.down, myVote: 0 };
    }
    return {
      ok: true,
      votes,
      note: 'Add a GitHub token in Settings → General to see and cast your own vote.',
    };
  } catch (err) {
    return {
      ok: false,
      error:
        (err as Error)?.name === 'TimeoutError'
          ? 'GitHub did not answer in time.'
          : (err as Error).message,
    };
  }
}

export async function voteRegistryPack(input: {
  repo: string;
  issue: number;
  value: RegistryVote;
}): Promise<RegistryVoteResult> {
  const repo = normalizeRepoSlug(input.repo);
  if (!repo) {
    return { ok: false, error: 'No shared list repository is set.' };
  }
  const base = registryIssueApiUrl(repo, input.issue);
  if (!base) {
    return { ok: false, error: 'That pack has no submission issue to vote on.' };
  }
  if (input.value !== 1 && input.value !== -1 && input.value !== 0) {
    return { ok: false, error: 'A vote is 1, -1 or 0.' };
  }

  const cfg = await readConfig();
  const token = cfg.githubToken.trim();
  if (!token) {
    return {
      ok: false,
      error:
        'Voting uses your own GitHub account. Add a GitHub token in Settings → General, then try again.',
    };
  }

  const wanted = reactionContent(input.value);

  const remove = async (id: number): Promise<string | null> => {
    const response = await net.fetch(`${base}/${id}`, {
      method: 'DELETE',
      headers: headers(token),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // 404 means it is already gone, which is the outcome we wanted.
    if (!response.ok && response.status !== 404) return refusal(response);
    return null;
  };

  try {
    const login = await currentLogin(token);

    // The reaction list lags a write by a moment, so it cannot be trusted as
    // "before" state: switching a vote used to find nothing to remove, post the
    // opposite reaction next to it, and leave the issue with one of each. The
    // wanted reaction is created first, then the account's other reactions are
    // found and removed until only the wanted one is left.
    if (wanted) {
      const response = await net.fetch(base, {
        method: 'POST',
        headers: { ...headers(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: wanted }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // 200 means the reaction was already there, which is just as good.
      if (!response.ok) return { ok: false, error: await refusal(response) };
    }

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const listed = await listReactions(repo, input.issue, token);
      if (!listed.ok) return { ok: false, error: listed.error };

      const mine = listed.reactions.filter((row) => row.login === login);
      const extras = mine.filter((row) => row.content !== wanted);
      const hasWanted = wanted ? mine.some((row) => row.content === wanted) : true;

      if (extras.length === 0 && hasWanted) {
        // What is on the issue now is what the row shows; no local arithmetic.
        const counts = tally(listed.reactions, login);
        return {
          ok: true,
          up: counts.up,
          down: counts.down,
          myVote: input.value,
        };
      }

      for (const reaction of extras) {
        const error = await remove(reaction.id);
        if (error) return { ok: false, error };
      }
      if (attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, 900));
      }
    }

    return {
      ok: false,
      error:
        'GitHub still shows an earlier vote next to this one. Try again in a moment; the extra reaction is on the issue, not in RIMU.',
    };
  } catch (err) {
    const failure = err as Error;
    return {
      ok: false,
      error:
        failure?.name === 'TimeoutError'
          ? 'GitHub did not answer in time.'
          : failure.message,
    };
  }
}
