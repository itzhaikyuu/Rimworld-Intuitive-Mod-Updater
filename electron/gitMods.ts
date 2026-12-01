import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type {
  FcpGitStreamEvent,
  GithubModEntry,
  GithubRepoLookupResult,
  ModInstallResult,
} from '../src/types/mods';
import { resolveGitExecutable } from './collabProject';
import { ensureDir, getUserDataDir, readConfig } from './config';
import { resolveEffectivePaths } from './instances';
import { isConfinedChild, readModAboutXml } from './mods';

/**
 * Generic GitHub mod downloader (the RimSort "Git" source). Clones a public or
 * token-visible repository into the active mods folder, keeps its .git so it
 * can be updated later, and records what it installed in a small JSON file.
 */

interface GitModRecord {
  owner: string;
  repo: string;
  branch: string;
  url: string;
  installedAt: string;
}

type GitModManifest = Record<string, GitModRecord>;

function manifestPath(): string {
  return path.join(getUserDataDir(), 'git-mods.json');
}

async function readManifest(): Promise<GitModManifest> {
  try {
    const raw = await fsp.readFile(manifestPath(), 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const manifest: GitModManifest = {};
    for (const [folder, value] of Object.entries(
      parsed as Record<string, unknown>
    )) {
      if (!value || typeof value !== 'object') continue;
      const record = value as Partial<GitModRecord>;
      if (
        typeof record.owner !== 'string' ||
        typeof record.repo !== 'string' ||
        typeof record.url !== 'string'
      ) {
        continue;
      }
      manifest[folder] = {
        owner: record.owner,
        repo: record.repo,
        branch: typeof record.branch === 'string' ? record.branch : 'main',
        url: record.url,
        installedAt:
          typeof record.installedAt === 'string' ? record.installedAt : '',
      };
    }
    return manifest;
  } catch {
    return {};
  }
}

async function writeManifest(manifest: GitModManifest): Promise<void> {
  const target = manifestPath();
  const temp = `${target}.tmp`;
  await fsp.writeFile(temp, JSON.stringify(manifest, null, 2), 'utf-8');
  await fsp.rename(temp, target);
}

function isSafeSegment(value: string): boolean {
  return (
    /^[A-Za-z0-9._-]+$/.test(value) &&
    value !== '.' &&
    value !== '..' &&
    !value.startsWith('-')
  );
}

/** Accepts `owner/repo`, a github.com URL, or a clone URL. */
export function parseGithubRepoInput(
  input: string
): { owner: string; repo: string } | null {
  const raw = input.trim();
  if (!raw) return null;

  const urlMatch = raw.match(
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/?#\s]+)/i
  );
  const shortMatch = urlMatch
    ? null
    : raw.match(/^([^/\s]+)\/([^/\s]+?)(?:\.git)?$/);

  const owner = (urlMatch?.[1] ?? shortMatch?.[1] ?? '').trim();
  let repo = (urlMatch?.[2] ?? shortMatch?.[2] ?? '').trim();
  if (repo.toLowerCase().endsWith('.git')) {
    repo = repo.slice(0, -4);
  }
  if (!owner || !repo) return null;
  if (!isSafeSegment(owner) || !isSafeSegment(repo)) return null;
  return { owner, repo };
}

async function githubHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RIMU-Git-Mod-Downloader',
  };
  const cfg = await readConfig();
  const token = cfg.githubToken.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export async function lookupGithubRepo(
  input: string
): Promise<GithubRepoLookupResult> {
  const parsed = parseGithubRepoInput(input);
  if (!parsed) {
    return {
      ok: false,
      error:
        'Enter a repository as owner/repo, or paste a https://github.com/owner/repo link.',
    };
  }

  try {
    const res = await fetch(
      `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
      {
        headers: await githubHeaders(),
        signal: AbortSignal.timeout(15000),
      }
    );
    if (res.status === 404) {
      return {
        ok: false,
        error:
          'Repository not found. Check the name, or add a GitHub token in Settings if it is private.',
      };
    }
    if (res.status === 403) {
      return {
        ok: false,
        error:
          'GitHub API rate limit reached. Add a GitHub token in Settings to raise it.',
      };
    }
    if (!res.ok) {
      return { ok: false, error: `GitHub API error ${res.status}.` };
    }

    const json = (await res.json()) as {
      name?: string;
      full_name?: string;
      description?: string | null;
      default_branch?: string;
      html_url?: string;
      size?: number;
      updated_at?: string;
      archived?: boolean;
    };

    const branch = (json.default_branch || 'main').trim();
    return {
      ok: true,
      repo: {
        owner: parsed.owner,
        repo: json.name || parsed.repo,
        fullName: json.full_name || `${parsed.owner}/${parsed.repo}`,
        description: json.description || '',
        defaultBranch: branch,
        htmlUrl: json.html_url || `https://github.com/${parsed.owner}/${parsed.repo}`,
        sizeKb: typeof json.size === 'number' ? json.size : 0,
        updatedAt: json.updated_at || '',
        archived: Boolean(json.archived),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: `Could not reach GitHub: ${(err as Error).message}`,
    };
  }
}

/** Runs git, streaming each output line through `onLine`. */
function spawnGit(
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

    const handleChunk = (chunk: Buffer) => {
      for (const line of chunk.toString('utf-8').split(/\r?\n|\r/)) {
        if (line.trim()) onLine(line.trim());
      }
    };
    child.stdout?.on('data', handleChunk);
    child.stderr?.on('data', handleChunk);
    child.on('error', (err: NodeJS.ErrnoException) => {
      onLine(
        err.code === 'ENOENT'
          ? 'Git was not found. Install Git for Windows from https://git-scm.com/download/win and try again.'
          : `Error: ${err.message}`
      );
      resolve(1);
    });
    child.on('close', (code) => resolve(code ?? 1));
  });
}

function createLogger(emit: (event: FcpGitStreamEvent) => void) {
  return {
    log: (line: string) => emit({ type: 'log', line }),
    done: (ok: boolean, message: string) => emit({ type: 'done', ok, message }),
  };
}

export async function installGithubMod(
  input: string,
  emit: (event: FcpGitStreamEvent) => void
): Promise<ModInstallResult> {
  const { log, done } = createLogger(emit);

  const lookup = await lookupGithubRepo(input);
  if (!lookup.ok || !lookup.repo) {
    const error = lookup.error || 'Could not read that repository.';
    done(false, error);
    return { ok: false, error };
  }
  const repo = lookup.repo;

  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  await ensureDir(modsFolderPath);

  const folder = repo.repo;
  if (!isSafeSegment(folder)) {
    const error = 'That repository name cannot be used as a mod folder.';
    done(false, error);
    return { ok: false, error };
  }

  const dest = isConfinedChild(modsFolderPath, folder);
  if (!dest) {
    const error = 'Invalid destination folder.';
    done(false, error);
    return { ok: false, error };
  }

  if (fs.existsSync(dest)) {
    const error = `A folder named "${folder}" already exists in the mods folder. Use Update (or remove it first).`;
    done(false, error);
    return { ok: false, error };
  }

  // Clone next to the destination so the final move is a same-volume rename.
  const stagingName = `.rimu-git-${folder}-${Date.now()}`;
  const staging = isConfinedChild(modsFolderPath, stagingName);
  if (!staging) {
    const error = 'Invalid staging folder.';
    done(false, error);
    return { ok: false, error };
  }
  await fsp.rm(staging, { recursive: true, force: true });

  const cloneUrl = `${repo.htmlUrl}.git`;
  log(`Cloning ${repo.fullName} (${repo.defaultBranch})...`);
  const code = await spawnGit(
    [
      'clone',
      '--depth',
      '1',
      '--single-branch',
      '--branch',
      repo.defaultBranch,
      cloneUrl,
      staging,
    ],
    modsFolderPath,
    log
  );

  if (code !== 0) {
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
    const error = 'git clone failed — see the log above for the reason.';
    done(false, error);
    return { ok: false, error };
  }

  const about = await readModAboutXml(staging, folder);
  if (!about) {
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
    const error =
      'That repository has no About/About.xml at its root, so RimWorld cannot load it as a mod.';
    done(false, error);
    return { ok: false, error };
  }

  try {
    await fsp.rename(staging, dest);
  } catch (err) {
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
    const error = `Could not move the mod into place: ${(err as Error).message}`;
    done(false, error);
    return { ok: false, error };
  }

  const manifest = await readManifest();
  manifest[folder] = {
    owner: repo.owner,
    repo: repo.repo,
    branch: repo.defaultBranch,
    url: repo.htmlUrl,
    installedAt: new Date().toISOString(),
  };
  await writeManifest(manifest).catch(() => {});

  const message = `Installed ${about.name || folder} (${about.packageId}) from GitHub.`;
  log(message);
  done(true, message);
  return { ok: true, folder, packageId: about.packageId, name: about.name };
}

export async function listGithubMods(): Promise<{
  modsFolderPath: string;
  mods: GithubModEntry[];
}> {
  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  const manifest = await readManifest();
  const mods: GithubModEntry[] = [];

  for (const [folder, record] of Object.entries(manifest)) {
    if (!isSafeSegment(folder)) continue;
    const dir = isConfinedChild(modsFolderPath, folder);
    if (!dir) continue;
    const exists = fs.existsSync(dir);
    mods.push({
      folder,
      owner: record.owner,
      repo: record.repo,
      branch: record.branch,
      url: record.url,
      installedAt: record.installedAt,
      exists,
      hasGit: exists && fs.existsSync(path.join(dir, '.git')),
    });
  }

  mods.sort((a, b) => a.folder.localeCompare(b.folder));
  return { modsFolderPath, mods };
}

export async function updateGithubMod(
  folder: string,
  emit: (event: FcpGitStreamEvent) => void
): Promise<ModInstallResult> {
  const { log, done } = createLogger(emit);

  if (!isSafeSegment(folder)) {
    const error = 'Invalid mod folder.';
    done(false, error);
    return { ok: false, error };
  }

  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  const dir = isConfinedChild(modsFolderPath, folder);
  if (!dir || !fs.existsSync(dir) || !fs.existsSync(path.join(dir, '.git'))) {
    const error = `"${folder}" is not a git checkout in the mods folder any more.`;
    done(false, error);
    return { ok: false, error };
  }

  log(`Updating ${folder}...`);
  const code = await spawnGit(['pull', '--ff-only'], dir, log);
  if (code !== 0) {
    const error =
      'git pull failed. Local edits or a diverged branch can cause this — see the log.';
    done(false, error);
    return { ok: false, error };
  }

  const message = `Updated ${folder}.`;
  log(message);
  done(true, message);
  return { ok: true, folder };
}
