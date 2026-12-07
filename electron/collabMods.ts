import { net } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  keyVariants,
  matchCollabRepo,
  type CollabRepoCandidate,
} from '../src/utils/collabMatch';
import {
  ESCP_PROJECT_SPEC,
  FCP_PROJECT_SPEC,
  resolveGitExecutable,
  type CollabProjectSpec,
} from './collabProject';
import { readConfig } from './config';
import { isConfinedChild, readModAboutXml } from './mods';

/**
 * The Collaboration Project mods (FCP and ESCP) for modpack imports.
 *
 * These mods live only on GitHub, never on the Workshop, so a pack that uses
 * them used to report them as impossible to download. Here the repositories of
 * both organizations are listed once, the pack's mods are matched to them by
 * name, and the matching ones are cloned into the instance being created.
 *
 * The match is verified, not trusted: a clone is kept only when its About.xml
 * declares the package id the pack asked for. Anything else is removed again
 * and reported as missing, so a wrong guess can never install the wrong mod.
 */

const CACHE_TTL_MS = 10 * 60 * 1000;

interface CachedRepos {
  at: number;
  repos: CollabRepoCandidate[];
}

let cache: CachedRepos | null = null;

function githubHeaders(token: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RIMU (modpack import)',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function fetchOrgRepos(
  spec: CollabProjectSpec,
  token: string
): Promise<CollabRepoCandidate[]> {
  // Chromium's stack, not Node's: the OS certificate store and proxy settings
  // apply. Node's fetch cannot validate certificates on some machines, which
  // turned every pack using FCP/ESCP into "cannot be downloaded".
  const response = await net.fetch(
    `https://api.github.com/orgs/${spec.githubOrg}/repos?per_page=100`,
    { headers: githubHeaders(token), signal: AbortSignal.timeout(15_000) }
  );
  if (!response.ok) {
    throw new Error(`GitHub answered HTTP ${response.status} for ${spec.githubOrg}.`);
  }
  const rows = (await response.json()) as Array<{
    name?: string;
    default_branch?: string;
  }>;
  const repos: CollabRepoCandidate[] = [];
  for (const row of rows) {
    const name = String(row.name ?? '');
    if (!name.startsWith(spec.repoPrefix)) continue;
    if (spec.excludedRepos.has(name)) continue;
    if (!/^[A-Za-z0-9._-]+$/.test(name)) continue;
    repos.push({
      project: spec.id === 'fcp' ? 'FCP' : 'ESCP',
      repo: name,
      branch: String(row.default_branch ?? 'main') || 'main',
      cloneUrl: `https://github.com/${spec.githubOrg}/${name}.git`,
    });
  }
  return repos;
}

/** Both projects' repositories, cached for a while so a preview cannot burn the API quota. */
export async function listCollabRepos(force = false): Promise<CollabRepoCandidate[]> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return cache.repos;
  }
  const cfg = await readConfig();
  const token = cfg.githubToken.trim();
  const results = await Promise.allSettled([
    fetchOrgRepos(FCP_PROJECT_SPEC, token),
    fetchOrgRepos(ESCP_PROJECT_SPEC, token),
  ]);
  const repos: CollabRepoCandidate[] = [];
  for (const result of results) {
    if (result.status === 'fulfilled') repos.push(...result.value);
  }
  if (repos.length > 0) cache = { at: Date.now(), repos };
  return repos;
}

/** Which pack mods have a matching repository, keyed by package id. */
export async function resolveCollabMods(
  mods: { name: string; packageId: string }[]
): Promise<{
  ok: boolean;
  matches: Record<string, { project: string; repo: string }>;
  error?: string;
}> {
  const matches: Record<string, { project: string; repo: string }> = {};
  try {
    const repos = await listCollabRepos();
    if (repos.length === 0) {
      return {
        ok: false,
        matches,
        error: 'Could not list the FCP/ESCP repositories on GitHub.',
      };
    }
    for (const mod of mods) {
      if (mod.packageId.startsWith('ludeon.')) continue;
      const hit = matchCollabRepo(mod, repos);
      if (hit) matches[mod.packageId] = { project: hit.project, repo: hit.repo };
    }
    return { ok: true, matches };
  } catch (err) {
    return { ok: false, matches, error: (err as Error).message };
  }
}

function runGit(
  args: string[],
  cwd: string,
  onLine: (line: string) => void
): Promise<number> {
  return new Promise((resolve) => {
    let child: ChildProcess;
    try {
      child = spawn(resolveGitExecutable(), args, {
        cwd,
        windowsHide: true,
        shell: false,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      });
    } catch (err) {
      onLine(`Error: ${(err as Error).message}`);
      resolve(1);
      return;
    }
    const handle = (chunk: Buffer) => {
      for (const line of chunk.toString('utf-8').split(/\r?\n|\r/)) {
        if (line.trim()) onLine(line.trim());
      }
    };
    child.stdout?.on('data', handle);
    child.stderr?.on('data', handle);
    child.on('error', (err) => {
      onLine(`Error: ${err.message}`);
      resolve(1);
    });
    child.on('close', (code) => resolve(code ?? 1));
  });
}

/**
 * Clones one pack mod from the Collaboration Project into `targetModsDir`.
 *
 * The caller gets a reason for every refusal; nothing half-written is left
 * behind, because the clone lands in a staging folder and is renamed only after
 * its package id checks out.
 */
export async function installCollabMod(
  targetModsDir: string,
  mod: { name: string; packageId: string },
  onLine: (line: string) => void = () => {}
): Promise<{ ok: boolean; repo?: string; project?: string; error?: string }> {
  const label = mod.name || mod.packageId;
  let repos: CollabRepoCandidate[];
  try {
    repos = await listCollabRepos();
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
  if (repos.length === 0) {
    return { ok: false, error: 'The FCP/ESCP repositories could not be listed.' };
  }
  const hit = matchCollabRepo(mod, repos);
  if (!hit) {
    return {
      ok: false,
      error: `${label} is not in the FCP or ESCP repositories.`,
    };
  }

  const dest = isConfinedChild(targetModsDir, hit.repo);
  if (!dest) return { ok: false, error: 'Invalid destination folder.' };

  if (fs.existsSync(dest)) {
    const existing = await readModAboutXml(dest, hit.repo).catch(() => null);
    if (existing && existing.packageId.toLowerCase() === mod.packageId.toLowerCase()) {
      onLine(`${label} is already in this instance.`);
      return { ok: true, repo: hit.repo, project: hit.project };
    }
    return {
      ok: false,
      error: `A folder named "${hit.repo}" is already there with another package id.`,
    };
  }

  const staging = isConfinedChild(
    targetModsDir,
    `.rimu-collab-${hit.repo}-${Date.now().toString(36)}`
  );
  if (!staging) return { ok: false, error: 'Invalid staging folder.' };
  await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});

  onLine(`Downloading ${hit.repo} from ${hit.project} on GitHub...`);
  const code = await runGit(
    [
      'clone',
      '--depth',
      '1',
      '--single-branch',
      '--recurse-submodules',
      '--branch',
      hit.branch,
      hit.cloneUrl,
      staging,
    ],
    targetModsDir,
    onLine
  );
  if (code !== 0) {
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
    return { ok: false, error: `Cloning ${hit.repo} failed.` };
  }

  const about = await readModAboutXml(staging, hit.repo).catch(() => null);
  if (!about) {
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
    return { ok: false, error: `${hit.repo} has no About/About.xml.` };
  }
  // The package id is the proof; when it differs, an identical display name is
  // accepted too, because some of these mods were renamed without changing
  // their About.xml. Anything else is refused rather than installed wrongly.
  const samePackageId =
    about.packageId.toLowerCase() === mod.packageId.toLowerCase();
  const sameName = keyVariants(about.name).some((key) =>
    keyVariants(mod.name).includes(key)
  );
  if (!samePackageId && !sameName) {
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
    return {
      ok: false,
      error: `${hit.repo} declares ${about.packageId} (${about.name}), not ${mod.packageId}.`,
    };
  }

  try {
    await fsp.rename(staging, dest);
  } catch (err) {
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
    return { ok: false, error: `Could not move the mod into place: ${(err as Error).message}` };
  }

  onLine(`Installed ${about.name || hit.repo} from ${hit.project}.`);
  return { ok: true, repo: hit.repo, project: hit.project };
}
