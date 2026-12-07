export const REGISTRY_SCHEMA = 'rimu.registry/1';
export const MAX_REGISTRY_ENTRIES = 500;

/** A vote is a GitHub reaction: 👍 or 👎 on the submission issue. */
export type RegistryVote = 1 | -1 | 0;

export function reactionContent(vote: RegistryVote): '+1' | '-1' | '' {
  return vote === 1 ? '+1' : vote === -1 ? '-1' : '';
}

/** `owner/repo` in the form GitHub uses; a pasted URL is accepted too. */
/**
 * The list RIMU ships with. Without a default, Shared modpacks is invisible
 * until someone edits the config, which nobody would do.
 */
export const DEFAULT_REGISTRY_REPO = 'itzhaikyuu/rimu-modpacks';

export function normalizeRepoSlug(input: string | undefined | null): string | null {
  const trimmed = String(input ?? '')
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
  const match = /^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/.exec(
    trimmed
  );
  if (!match) return null;
  return `${match[1]}/${match[2]}`;
}

/** The generated index at the repository root. */
export function registryIndexUrl(
  repo: string,
  branch: 'main' | 'master' = 'main'
): string {
  return `https://raw.githubusercontent.com/${repo}/${branch}/index.json`;
}

/**
 * The raw address of one pack file. Only paths inside `packs/` are accepted, so
 * an entry in a hand-edited index cannot point at an arbitrary file.
 */
export function registryPackUrl(repo: string, file: string): string | null {
  const cleaned = String(file ?? '').trim().replace(/^\/+/, '');
  if (!/^packs\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\.json$/.test(cleaned)) {
    return null;
  }
  if (cleaned.split('/').some((part) => part === '.' || part === '..')) {
    return null;
  }
  return `https://raw.githubusercontent.com/${repo}/main/${cleaned}`;
}

/**
 * GitHub's new-token form with the scopes RIMU uses already ticked: `gist` for
 * posting a list to the shared list, `public_repo` for voting on one. Sending
 * people here beats telling them which scopes to remember.
 */
export const GITHUB_TOKEN_URL =
  'https://github.com/settings/tokens/new?scopes=gist,public_repo&description=RIMU';

/** A pack's submission issue, where its votes live. */
export function registryIssueUrl(repo: string, issue: number): string | null {
  if (!Number.isInteger(issue) || issue <= 0) return null;
  return `https://github.com/${repo}/issues/${issue}`;
}

/** The API addresses the app uses to read and cast a vote. */
export function registryIssueApiUrl(repo: string, issue: number): string | null {
  if (!Number.isInteger(issue) || issue <= 0) return null;
  return `https://api.github.com/repos/${repo}/issues/${issue}/reactions`;
}

/**
 * Where GitHub's issue form for a submission lives, with the paste link and the
 * pack's name filled in. Opening it is the whole upload: the submitter's own
 * GitHub account owns the issue, and the registry's workflow files it under
 * that account.
 */
/**
 * The issue whose body carries this gist's address.
 *
 * A submission is a gist, and the issue that follows quotes its address. That
 * address is what ties an issue to the instance that posted it, so it is also
 * how an update finds the right issue again without storing a number that only
 * exists after the author submits the form.
 */
export function issueForGist(
  issues: Array<{ number?: unknown; body?: unknown; html_url?: unknown }>,
  gistId: string
): { number: number; url: string } | null {
  const needle = String(gistId ?? '').trim();
  if (!needle) return null;
  for (const issue of issues) {
    const body = typeof issue?.body === 'string' ? issue.body : '';
    if (!body.includes(`/${needle}/`)) continue;
    const number = Number(issue?.number ?? 0);
    if (!Number.isInteger(number) || number <= 0) continue;
    return {
      number,
      url: typeof issue.html_url === 'string' ? issue.html_url : '',
    };
  }
  return null;
}

/**
 * A gist's raw address without the revision pinned in it.
 *
 * GitHub hands back `<gist>/raw/<revision>/<file>`, which keeps serving that
 * one revision forever. Stripping the revision leaves an address that always
 * serves the newest copy, which is what lets an author change their pack by
 * editing the gist instead of producing a new link.
 */
export function gistRawLatestUrl(rawUrl: string): string {
  const match = /^(https:\/\/gist\.githubusercontent\.com\/[^/]+\/[a-f0-9]+)\/raw\/[a-f0-9]+\/(.+)$/i.exec(
    String(rawUrl ?? '').trim()
  );
  return match ? `${match[1]}/raw/${match[2]}` : String(rawUrl ?? '').trim();
}

export function issueSubmitUrl(
  repo: string,
  params: {
    name: string;
    link: string;
    gameLine?: string;
    /** The gist's page, where the author edits the document later. */
    editUrl?: string;
  }
): string {
  const title = `[Modpack] ${params.name}`.slice(0, 200);
  const body = [
    'Modpack link:',
    params.link,
    '',
    params.gameLine ? `Built for RimWorld ${params.gameLine}` : '',
    '',
    params.editUrl
      ? `To change this pack later, edit the gist at ${params.editUrl} and comment \`update\` on this issue. To take it down, comment \`remove\`.`
      : '',
    '',
    'Submitted from RIMU. The link has to stay reachable until the bot has read it.',
  ].join('\n');
  const query = new URLSearchParams({
    template: 'submit-modpack.md',
    title,
    body,
  });
  return `https://github.com/${repo}/issues/new?${query.toString()}`;
}
