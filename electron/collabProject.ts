import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  FcpCheckUpdatesResult,
  FcpGitStreamEvent,
  FcpReposResult,
} from '../src/types/mods';
import { ensureDir, readConfig } from './config';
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
  excludedRepos: new Set(['FCP-Mod-Updater', 'Collaboration-Project-Updater']),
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

function resolveGitExecutable(): string {
  const winCandidates = [
    'C:\\Program Files\\Git\\cmd\\git.exe',
    'C:\\Program Files\\Git\\bin\\git.exe',
    'C:\\Program Files (x86)\\Git\\cmd\\git.exe',
  ];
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
            (r.name.startsWith(spec.repoPrefix) ||
              (spec.id === 'fcp' && r.name.toLowerCase().includes('unity'))) &&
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
    const descLower = (repo.description || '').toLowerCase();
    const repoMeta = repo as { topics?: string[]; archived?: boolean };
    const topics: string[] = Array.isArray(repoMeta.topics) ? repoMeta.topics : [];
    const notRecommended =
      Boolean(repoMeta.archived) ||
      descLower.includes('not recommended') ||
      descLower.includes('deprecated') ||
      descLower.includes('archived') ||
      topics.includes('not-recommended') ||
      topics.includes('deprecated') ||
      repo.name === 'FCP-Peoples-Republic-of-China' ||
      repo.name === 'FCP-United-States';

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
      const code = await spawnAndStream(['pull', '--progress'], target);
      sendDone(
        code === 0,
        code === 0
          ? `Updated ${repoName}`
          : `git pull exited with code ${code}`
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
        const code = await spawnAndStream(['pull', '--progress'], target);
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
