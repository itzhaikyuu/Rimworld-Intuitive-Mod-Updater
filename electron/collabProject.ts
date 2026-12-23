import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  CollabCommitEntry,
  CollabHistoryResult,
  FcpCheckUpdatesResult,
  FcpGitStreamEvent,
  FcpReposResult,
} from '../src/types/mods';
import { ensureDir, readConfig } from './config';
import { isRepoNotRecommended } from './collabFlags';
import { resolveEffectivePaths } from './instances';
import { isConfinedChild } from './mods';

const execFileAsync = promisify(execFile);

export interface CollabProjectSpec {
  id: 'fcp' | 'escp';
  githubOrg: string;
  repoPrefix: string;
  displayName: string;
  defaultDescription: string;
  localDescription: string;
  backupDirName: string;
  excludedRepos: Set<string>;
}

export const FCP_PROJECT_SPEC: CollabProjectSpec = {
  id: 'fcp',
  githubOrg: 'FalloutCollaborationProject',
  repoPrefix: 'FCP-',
  displayName: 'FCP',
  defaultDescription: 'Fallout Collaboration Project module.',
  localDescription: 'Local Fallout Collaboration Project folder detected on disk.',
  backupDirName: '.fcp-non-git-backups',
  // FCP-UnityAssets is not offered by the Collaboration Project app, so RIMU
  // should not list it either.
  excludedRepos: new Set([
    'FCP-Mod-Updater',
    'Collaboration-Project-Updater',
    'FCP-UnityAssets',
  ]),
};

export const ESCP_PROJECT_SPEC: CollabProjectSpec = {
  id: 'escp',
  githubOrg: 'ElderScrollsCollaborationProject',
  repoPrefix: 'ESCP-',
  displayName: 'ESCP',
  defaultDescription: 'Elder Scrolls Collaboration Project module.',
  localDescription: 'Local Elder Scrolls Collaboration Project folder detected on disk.',
  backupDirName: '.escp-non-git-backups',
  excludedRepos: new Set([]),
};

export function resolveGitExecutable(): string {
  const programFiles = process.env.ProgramFiles;
  const programFilesX86 = process.env['ProgramFiles(x86)'];
  const winCandidates = [
    programFiles && path.join(programFiles, 'Git', 'cmd', 'git.exe'),
    programFiles && path.join(programFiles, 'Git', 'bin', 'git.exe'),
    programFilesX86 && path.join(programFilesX86, 'Git', 'cmd', 'git.exe'),
  ].filter((candidate): candidate is string => Boolean(candidate));
  for (const candidate of winCandidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return 'git';
}

function isValidCollabRepoName(spec: CollabProjectSpec, repo: string): boolean {
  return (
    repo.startsWith(spec.repoPrefix) &&
    /^[A-Za-z0-9._-]+$/.test(repo) &&
    !spec.excludedRepos.has(repo) &&
    !repo.includes('..')
  );
}

async function runGit(
  cwd: string,
  args: string[]
): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync(resolveGitExecutable(), args, {
    cwd,
    timeout: 30000,
    maxBuffer: 1024 * 1024 * 8,
    windowsHide: true,
    shell: false,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
    },
  });
}

async function getGitRepoInfo(repoDir: string) {
  const gitDir = path.join(repoDir, '.git');
  if (!fs.existsSync(gitDir)) {
    return { isGit: false as const };
  }
  try {
    const [{ stdout: branchOut }, { stdout: hashOut }, { stdout: remoteOut }] =
      await Promise.all([
        runGit(repoDir, ['rev-parse', '--abbrev-ref', 'HEAD']),
        runGit(repoDir, ['rev-parse', '--short', 'HEAD']),
        runGit(repoDir, ['config', '--get', 'remote.origin.url']).catch(() => ({
          stdout: '',
        })),
      ]);
    return {
      isGit: true as const,
      branch: branchOut.trim() || 'main',
      shortHash: hashOut.trim() || 'unknown',
      remoteUrl: remoteOut.trim(),
    };
  } catch {
    return { isGit: false as const };
  }
}

export async function getCollabRepos(
  spec: CollabProjectSpec
): Promise<FcpReposResult> {
  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  await ensureDir(modsFolderPath);

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RimWorld-Mod-Updater',
  };
  if (cfg.githubToken.trim()) {
    headers.Authorization = `Bearer ${cfg.githubToken.trim()}`;
  }

  let githubRepos: Array<{
    id: number;
    name: string;
    full_name: string;
    html_url: string;
    description: string | null;
    archived?: boolean;
    topics?: string[];
    default_branch: string;
    updated_at: string;
    stargazers_count: number;
    size: number;
  }> = [];

  let rateLimit = {
    limit: cfg.githubToken.trim() ? '5000' : '60',
    remaining: '—',
    authenticated: Boolean(cfg.githubToken.trim()),
  };
  let githubError: string | null = null;

  try {
    const ghRes = await fetch(
      `https://api.github.com/orgs/${spec.githubOrg}/repos?per_page=100`,
      { headers, signal: AbortSignal.timeout(15000) }
    );
    rateLimit = {
      limit: ghRes.headers.get('x-ratelimit-limit') || rateLimit.limit,
      remaining: ghRes.headers.get('x-ratelimit-remaining') || '—',
      authenticated: Boolean(cfg.githubToken.trim()),
    };

    if (!ghRes.ok) {
      const errBody = await ghRes.text();
      githubError = `GitHub API ${ghRes.status}: ${errBody.slice(0, 160)}`;
    } else {
      const allRepos = (await ghRes.json()) as typeof githubRepos;
      githubRepos = allRepos
        .filter(
          (r) =>
            r.name.startsWith(spec.repoPrefix) &&
            !spec.excludedRepos.has(r.name)
        )
        .sort((a, b) => a.name.localeCompare(b.name));
    }
  } catch (err) {
    githubError = (err as Error).message;
  }

  const diskEntries = await fsp.readdir(modsFolderPath, {
    withFileTypes: true,
  });
  const localDirs = diskEntries
    .filter(
      (e) =>
        e.isDirectory() &&
        e.name.startsWith(spec.repoPrefix) &&
        !spec.excludedRepos.has(e.name)
    )
    .map((e) => e.name);

  const localDetailsMap = new Map<
    string,
    {
      isGit: boolean;
      branch?: string;
      shortHash?: string;
      remoteUrl?: string;
      localPath: string;
    }
  >();

  for (const dirName of localDirs) {
    const fullDir = path.join(modsFolderPath, dirName);
    const gitInfo = await getGitRepoInfo(fullDir);
    localDetailsMap.set(dirName, {
      ...gitInfo,
      localPath: fullDir,
    });
  }

  const installedMods = [];
  const availableMods = [];
  const matchedNames = new Set<string>();

  for (const repo of githubRepos) {
    const notRecommended = isRepoNotRecommended(repo);

    const local = localDetailsMap.get(repo.name);
    if (local) {
      matchedNames.add(repo.name);
      installedMods.push({
        name: repo.name,
        description: repo.description || spec.defaultDescription,
        htmlUrl: repo.html_url,
        defaultBranch: repo.default_branch || 'main',
        updatedAt: repo.updated_at,
        stars: repo.stargazers_count,
        sizeKb: repo.size,
        isGit: local.isGit,
        branch: local.branch || repo.default_branch || 'main',
        shortHash: local.shortHash || null,
        localPath: local.localPath,
        inGithubOrg: true,
        notRecommended,
      });
    } else {
      availableMods.push({
        name: repo.name,
        description: repo.description || spec.defaultDescription,
        htmlUrl: repo.html_url,
        defaultBranch: repo.default_branch || 'main',
        updatedAt: repo.updated_at,
        stars: repo.stargazers_count,
        sizeKb: repo.size,
        notRecommended,
      });
    }
  }

  for (const dirName of localDirs) {
    if (matchedNames.has(dirName)) continue;
    const local = localDetailsMap.get(dirName)!;
    installedMods.push({
      name: dirName,
      description: spec.localDescription,
      htmlUrl: `https://github.com/${spec.githubOrg}/${dirName}`,
      defaultBranch: local.branch || 'main',
      updatedAt: new Date().toISOString(),
      stars: 0,
      sizeKb: 0,
      isGit: local.isGit,
      branch: local.branch || 'main',
      shortHash: local.shortHash || null,
      localPath: local.localPath,
      inGithubOrg: false,
    });
  }

  return {
    modsFolderPath,
    installedMods,
    availableMods,
    rateLimit,
    githubError,
  };
}

export async function checkCollabUpdates(
  spec: CollabProjectSpec,
  repos?: string[]
): Promise<FcpCheckUpdatesResult> {
  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  await ensureDir(modsFolderPath);
  const entries = await fsp.readdir(modsFolderPath, {
    withFileTypes: true,
  });

  const targetNames =
    Array.isArray(repos) && repos.length > 0
      ? repos.filter((r) => isValidCollabRepoName(spec, r))
      : entries
          .filter(
            (e) => e.isDirectory() && isValidCollabRepoName(spec, e.name)
          )
          .map((e) => e.name);

  const results: FcpCheckUpdatesResult['results'] = {};

  for (const repoName of targetNames) {
    const repoDir = isConfinedChild(modsFolderPath, repoName);
    if (!repoDir || !fs.existsSync(repoDir)) continue;

    const info = await getGitRepoInfo(repoDir);
    if (!info.isGit) {
      results[repoName] = { isGit: false, behind: 0, ahead: 0 };
      continue;
    }

    const branch = info.branch;
    if (!/^[A-Za-z0-9._/-]+$/.test(branch) || branch.startsWith('-')) {
      results[repoName] = {
        isGit: true,
        branch,
        shortHash: info.shortHash,
        behind: 0,
        ahead: 0,
        error: 'Invalid branch name',
      };
      continue;
    }

    try {
      await runGit(repoDir, ['fetch', 'origin']);
      const { stdout: countOut } = await runGit(repoDir, [
        'rev-list',
        '--left-right',
        '--count',
        `origin/${branch}...HEAD`,
      ]);
      const parts = countOut.trim().split(/\s+/);
      const behind = Number.parseInt(parts[0] || '0', 10) || 0;
      const ahead = Number.parseInt(parts[1] || '0', 10) || 0;
      results[repoName] = {
        isGit: true,
        branch,
        shortHash: info.shortHash,
        behind,
        ahead,
      };
    } catch (err) {
      results[repoName] = {
        isGit: true,
        branch,
        shortHash: info.shortHash,
        behind: 0,
        ahead: 0,
        error: (err as Error).message,
      };
    }
  }

  return { results };
}

/**
 * Brings one repository to the latest commit on its origin branch.
 *
 * `git pull` stops when the working tree has local edits, when the local branch
 * is ahead of or diverged from origin (a local commit), or when the branch has
 * no upstream set. A mod updater should replace the installed files with the
 * upstream ones, so this fetches and resets hard to origin/<branch> instead.
 * Untracked files stay where they are.
 */
async function updateGitRepo(
  target: string,
  spawnAndStream: (commandArgs: string[], cwd: string) => Promise<number>,
  sendLog: (line: string) => void
): Promise<number> {
  const fetchCode = await spawnAndStream(['fetch', 'origin', '--prune'], target);
  if (fetchCode !== 0) return fetchCode;

  let branch = '';
  try {
    branch = (
      await runGit(target, ['rev-parse', '--abbrev-ref', 'HEAD'])
    ).stdout.trim();
  } catch {
    branch = '';
  }
  if (!branch || branch === 'HEAD') {
    // Detached HEAD: fall back to the branch origin points at.
    try {
      const { stdout } = await runGit(target, [
        'symbolic-ref',
        '--short',
        'refs/remotes/origin/HEAD',
      ]);
      branch = stdout.trim().replace(/^origin\//, '');
    } catch {
      branch = '';
    }
  }
  if (!branch || !/^[A-Za-z0-9._/-]+$/.test(branch) || branch.startsWith('-')) {
    sendLog('Could not find the origin branch to update from.');
    return 1;
  }

  const resetCode = await spawnAndStream(
    ['reset', '--hard', `origin/${branch}`],
    target
  );
  if (resetCode !== 0) return resetCode;
  const submoduleCode = await spawnAndStream(
    ['submodule', 'update', '--init', '--recursive'],
    target
  );
  if (submoduleCode !== 0) {
    sendLog(
      'The repository was updated, but a submodule could not be updated.'
    );
    return submoduleCode;
  }
  return 0;
}

export async function runCollabGitAction(
  spec: CollabProjectSpec,
  action: 'install' | 'update' | 'update-all' | 'migrate',
  repo: string | undefined,
  emit: (event: FcpGitStreamEvent) => void
): Promise<void> {
  const sendLog = (line: string) => emit({ type: 'log', line });
  const sendDone = (ok: boolean, message: string) =>
    emit({ type: 'done', ok, message });

  const gitBin = resolveGitExecutable();

  const spawnAndStream = (commandArgs: string[], cwd: string): Promise<number> => {
    return new Promise((resolve) => {
      sendLog(`$ git ${commandArgs.join(' ')}`);
      const child = spawn(gitBin, commandArgs, {
        cwd,
        windowsHide: true,
        shell: false,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: '0',
        },
      });

      const handleChunk = (chunk: Buffer) => {
        const text = chunk.toString('utf-8');
        for (const rawLine of text.split(/\r?\n|\r/)) {
          if (rawLine.trim()) {
            sendLog(rawLine);
          }
        }
      };

      child.stdout?.on('data', handleChunk);
      child.stderr?.on('data', handleChunk);
      child.on('error', (err) => {
        sendLog(`Error: ${err.message}`);
        resolve(1);
      });
      child.on('close', (code) => {
        resolve(code ?? 1);
      });
    });
  };

  try {
    const cfg = await readConfig();
    const { modsFolderPath } = await resolveEffectivePaths(cfg);
    await ensureDir(modsFolderPath);
    const repoName = repo ?? '';

    if (action === 'install') {
      if (!isValidCollabRepoName(spec, repoName)) {
        sendLog(`Rejected invalid repository name: ${repoName}`);
        sendDone(false, 'Invalid repository name');
        return;
      }
      const target = isConfinedChild(modsFolderPath, repoName);
      if (!target) {
        sendDone(false, 'Invalid target path');
        return;
      }
      if (fs.existsSync(target)) {
        sendLog(`Folder ${repoName} already exists inside ${modsFolderPath}.`);
        sendDone(false, 'Folder already exists');
        return;
      }

      const repoUrl = `https://github.com/${spec.githubOrg}/${repoName}.git`;
      const code = await spawnAndStream(
        ['clone', '--progress', '--recurse-submodules', repoUrl],
        modsFolderPath
      );
      sendDone(
        code === 0,
        code === 0
          ? `Successfully cloned ${repoName}`
          : `git clone exited with code ${code}`
      );
      return;
    }

    if (action === 'migrate') {
      if (!isValidCollabRepoName(spec, repoName)) {
        sendDone(false, 'Invalid repository name');
        return;
      }
      const target = isConfinedChild(modsFolderPath, repoName);
      if (!target) {
        sendDone(false, 'Invalid target path');
        return;
      }

      if (fs.existsSync(target)) {
        const backupRoot = path.join(modsFolderPath, spec.backupDirName);
        await ensureDir(backupRoot);
        const backupDest = path.join(backupRoot, `${repoName}-${Date.now()}`);
        sendLog(`Backing up existing Non-Git folder to ${backupDest}...`);
        await fsp.rename(target, backupDest);
      }

      const repoUrl = `https://github.com/${spec.githubOrg}/${repoName}.git`;
      const code = await spawnAndStream(
        ['clone', '--progress', '--recurse-submodules', repoUrl],
        modsFolderPath
      );
      sendDone(
        code === 0,
        code === 0
          ? `Migrated ${repoName} to Git repository`
          : `Migration failed with exit code ${code}`
      );
      return;
    }

    if (action === 'update') {
      if (!isValidCollabRepoName(spec, repoName)) {
        sendDone(false, 'Invalid repository name');
        return;
      }
      const target = isConfinedChild(modsFolderPath, repoName);
      if (!target || !fs.existsSync(path.join(target, '.git'))) {
        sendLog(`No .git folder found for ${repoName}.`);
        sendDone(false, 'Not a Git repository');
        return;
      }
      const code = await updateGitRepo(target, spawnAndStream, sendLog);
      sendDone(
        code === 0,
        code === 0
          ? `Updated ${repoName}`
          : `git update exited with code ${code}`
      );
      return;
    }

    if (action === 'update-all') {
      const entries = await fsp.readdir(modsFolderPath, {
        withFileTypes: true,
      });
      const gitRepos = entries
        .filter(
          (e) =>
            e.isDirectory() &&
            isValidCollabRepoName(spec, e.name) &&
            fs.existsSync(path.join(modsFolderPath, e.name, '.git'))
        )
        .map((e) => e.name);

      if (gitRepos.length === 0) {
        sendLog(`No Git-backed ${spec.repoPrefix}* repositories found to update.`);
        sendDone(true, 'Nothing to update');
        return;
      }

      let failures = 0;
      for (const name of gitRepos) {
        sendLog(`--- Updating ${name} ---`);
        const target = path.join(modsFolderPath, name);
        const code = await updateGitRepo(target, spawnAndStream, sendLog);
        if (code !== 0) failures += 1;
      }
      sendDone(
        failures === 0,
        failures === 0
          ? `Updated ${gitRepos.length} ${spec.displayName} repository(s)`
          : `Completed with ${failures} error(s)`
      );
      return;
    }

    sendDone(false, 'Unknown git action');
  } catch (err) {
    const msg = (err as Error).message;
    sendLog(`Fatal error: ${msg}`);
    sendDone(false, msg);
  }
}

/**
 * A short changelog for one collaboration repo.
 *
 * The installed case needs no network: the clone already holds its history, and
 * `git fetch origin` from the update check has refreshed `origin/<branch>`, so
 * the commits an update would bring can be listed locally too. Repos that are
 * not installed on this PC have no local history, so their recent commits come
 * from one GitHub API call, made only when the row is opened.
 */
export const HISTORY_COMMIT_LIMIT = 5;

const GIT_LOG_FORMAT = '%H%x1f%ad%x1f%s';

function parseGitLog(stdout: string): CollabCommitEntry[] {
  return stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [hash = '', date = '', ...subject] = line.split('\u001f');
      return {
        hash: hash.slice(0, 7),
        date: date.trim(),
        subject: subject.join('\u001f').trim(),
      };
    })
    .filter((commit) => Boolean(commit.subject));
}

async function readGitLog(
  repoDir: string,
  limit: number,
  revision?: string
): Promise<CollabCommitEntry[]> {
  const args = [
    'log',
    '-n',
    String(limit),
    '--date=short',
    `--pretty=format:${GIT_LOG_FORMAT}`,
  ];
  if (revision) args.push(revision);
  const { stdout } = await runGit(repoDir, args);
  return parseGitLog(stdout);
}

async function fetchGithubHistory(
  spec: CollabProjectSpec,
  repoName: string,
  limit: number,
  token: string
): Promise<CollabHistoryResult> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RimWorld-Mod-Updater',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const res = await fetch(
      `https://api.github.com/repos/${spec.githubOrg}/${repoName}/commits?per_page=${limit}`,
      { headers, signal: AbortSignal.timeout(15000) }
    );
    // 409 is what GitHub answers for a repository with no commits yet.
    if (res.status === 409) {
      return { source: 'github', commits: [] };
    }
    if (!res.ok) {
      const body = await res.text();
      return {
        source: 'github',
        commits: [],
        error: `GitHub API ${res.status}: ${body.slice(0, 160)}`,
      };
    }
    const raw = (await res.json()) as Array<{
      sha?: string;
      commit?: {
        message?: string;
        author?: { date?: string };
        committer?: { date?: string };
      };
    }>;
    if (!Array.isArray(raw)) {
      return { source: 'github', commits: [] };
    }
    const commits = raw
      .map((entry) => ({
        hash: (entry.sha ?? '').slice(0, 7),
        date: (
          entry.commit?.author?.date ??
          entry.commit?.committer?.date ??
          ''
        ).slice(0, 10),
        subject: (entry.commit?.message ?? '').split('\n')[0].trim(),
      }))
      .filter((commit) => Boolean(commit.subject));
    return { source: 'github', commits };
  } catch (err) {
    return { source: 'github', commits: [], error: (err as Error).message };
  }
}

export async function getCollabHistory(
  spec: CollabProjectSpec,
  repoName: string,
  limit = HISTORY_COMMIT_LIMIT
): Promise<CollabHistoryResult> {
  const name = String(repoName ?? '');
  if (!isValidCollabRepoName(spec, name)) {
    throw new Error('Invalid repository name');
  }
  const cap = Math.min(Math.max(Math.floor(limit) || HISTORY_COMMIT_LIMIT, 1), 20);

  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  const repoDir = isConfinedChild(modsFolderPath, name);
  if (!repoDir) throw new Error('Invalid target path');

  if (fs.existsSync(path.join(repoDir, '.git'))) {
    const info = await getGitRepoInfo(repoDir);
    if (info.isGit) {
      const branch = info.branch ?? 'main';
      if (!/^[A-Za-z0-9._/-]+$/.test(branch) || branch.startsWith('-')) {
        return {
          source: 'git',
          branch,
          behind: 0,
          commits: [],
          error: 'Invalid branch name',
        };
      }

      let behind = 0;
      let incoming: CollabCommitEntry[] = [];
      try {
        const { stdout } = await runGit(repoDir, [
          'rev-list',
          '--count',
          `HEAD..origin/${branch}`,
        ]);
        behind = Number.parseInt(stdout.trim(), 10) || 0;
        if (behind > 0) {
          incoming = (
            await readGitLog(repoDir, cap, `HEAD..origin/${branch}`)
          ).map((commit) => ({ ...commit, incoming: true }));
        }
      } catch {
        // No remote-tracking branch yet, e.g. before the first fetch.
      }

      let local: CollabCommitEntry[] = [];
      let error: string | undefined;
      try {
        local = await readGitLog(repoDir, cap);
      } catch (err) {
        error = (err as Error).message;
      }

      return { source: 'git', branch, behind, commits: [...incoming, ...local], error };
    }
  }

  return fetchGithubHistory(spec, name, cap, cfg.githubToken.trim());
}
