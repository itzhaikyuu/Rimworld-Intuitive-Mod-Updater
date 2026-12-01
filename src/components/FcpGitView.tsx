import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  RefreshCw,
  Search,
  Terminal,
  Trash2,
} from 'lucide-react';
import { FcpAvailableMod, FcpInstalledMod } from '../types/mods';
import { readUiPrefs, writeUiPrefs } from '../utils/uiPrefs';

export interface FcpRateLimitInfo {
  limit: string;
  remaining: string;
  authenticated: boolean;
}

interface FcpGitViewProps {
  projectName?: string;
  shortCode?: string;
  githubOrgName?: string;
  repoPrefix?: string;
  modsFolderPath: string;
  installed: FcpInstalledMod[];
  available: FcpAvailableMod[];
  rateLimit: FcpRateLimitInfo | null;
  githubError: string | null;
  loading: boolean;
  checkingRepos: string[];
  logs: string[];
  runningJob: string | null;
  onRefreshRepos: () => void;
  onCheckUpdates: (repos?: string[]) => void;
  onRunGitAction: (
    action: 'install' | 'update' | 'update-all' | 'migrate',
    repo?: string
  ) => void;
  onClearLogs: () => void;
}

export const FcpGitView: React.FC<FcpGitViewProps> = ({
  projectName = 'Fallout Collaboration Project',
  shortCode = 'FCP',
  githubOrgName = 'FalloutCollaborationProject',
  repoPrefix = 'FCP-*',
  modsFolderPath,
  installed,
  available,
  rateLimit,
  githubError,
  loading,
  checkingRepos,
  logs,
  runningJob,
  onRefreshRepos,
  onCheckUpdates,
  onRunGitAction,
  onClearLogs,
}) => {
  const [confirmMigrate, setConfirmMigrate] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'installed' | 'available'>(
    // Remembered per project, so FCP and ESCP each reopen on their own tab.
    () => readUiPrefs().collabSubTabs[shortCode] ?? 'installed'
  );
  const [search, setSearch] = useState('');

  useEffect(() => {
    writeUiPrefs({
      collabSubTabs: {
        ...readUiPrefs().collabSubTabs,
        [shortCode]: activeSubTab,
      },
    });
  }, [activeSubTab, shortCode]);
  const [logOpen, setLogOpen] = useState(false);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (logOpen) {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, logOpen]);

  const query = search.trim().toLowerCase();
  const filteredInstalled = installed.filter(
    (m) =>
      !query ||
      m.name.toLowerCase().includes(query) ||
      m.description.toLowerCase().includes(query)
  );
  const filteredAvailable = available.filter(
    (m) =>
      !query ||
      m.name.toLowerCase().includes(query) ||
      m.description.toLowerCase().includes(query)
  );

  const checkingSet = new Set(checkingRepos);
  const isCheckingAny = checkingRepos.length > 0;
  const gitInstalledCount = installed.filter((m) => m.isGit).length;
  const nonGitCount = installed.filter((m) => !m.isGit).length;
  const updatesPendingCount = installed.filter(
    (m) => m.isGit && typeof m.behind === 'number' && m.behind > 0
  ).length;

  const handleManualCheckUpdates = (repos?: string[]) => {
    setLogOpen(true);
    onCheckUpdates(repos);
  };

  const handleStartGitAction = (
    action: 'install' | 'update' | 'update-all' | 'migrate',
    repo?: string
  ) => {
    setLogOpen(true);
    onRunGitAction(action, repo);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--bg-canvas)]">
      {/* Top FCP Header & Action Bar */}
      <div className="px-4 lg:px-6 py-3.5 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <FolderGit2
              className="w-4 h-4 text-[var(--accent)] shrink-0"
              aria-hidden="true"
            />
            <span className="font-display text-[14.5px] font-semibold text-[var(--text-heading)]">
              {projectName} ({repoPrefix})
            </span>
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setActiveSubTab('installed')}
              className={`px-3 py-1 rounded text-[12px] font-medium whitespace-nowrap tabular-nums transition-colors ${
                activeSubTab === 'installed'
                  ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Installed Mods ({installed.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('available')}
              className={`px-3 py-1 rounded text-[12px] font-medium whitespace-nowrap tabular-nums transition-colors ${
                activeSubTab === 'available'
                  ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Install New ({available.length})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px]">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Filter ${repoPrefix} repos...`}
              className="w-full pl-8 pr-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <button
            type="button"
            disabled={loading || isCheckingAny || gitInstalledCount === 0}
            onClick={() => handleManualCheckUpdates()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-45 border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)] whitespace-nowrap transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[var(--accent)] ${
                isCheckingAny ? 'animate-spin' : ''
              }`}
              aria-hidden="true"
            />
            {isCheckingAny ? 'Checking...' : 'Check Updates'}
          </button>

          <button
            type="button"
            disabled={
              Boolean(runningJob) ||
              isCheckingAny ||
              updatesPendingCount === 0
            }
            onClick={() => handleStartGitAction('update-all')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-[var(--bg-surface-elevated)] disabled:text-[var(--text-muted)] disabled:border disabled:border-[var(--border-subtle)] disabled:opacity-60 disabled:cursor-not-allowed text-[12px] font-semibold text-[var(--accent-fg)] whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Update All ({updatesPendingCount})
          </button>
        </div>
      </div>

      {/* API / Rate Limit Strip */}
      <div className="px-4 lg:px-6 py-2 bg-[var(--bg-topbar)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
          <span>
            {installed.length} installed ({gitInstalledCount} Git ·{' '}
            {nonGitCount} Non-Git)
          </span>
          <span aria-hidden="true">·</span>
          <span>{available.length} available on GitHub</span>
          {isCheckingAny ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--status-info)] font-medium">
                Checking {checkingRepos.length} repo(s) for updates...
              </span>
            </>
          ) : updatesPendingCount > 0 ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--status-warn)] font-semibold">
                {updatesPendingCount} update(s) behind origin
              </span>
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-3 font-mono text-[11.5px] tabular-nums">
          {rateLimit && (
            <span>
              GitHub API: {rateLimit.remaining}/{rateLimit.limit} remaining (
              {rateLimit.authenticated ? 'PAT Active' : 'Unauthenticated'})
            </span>
          )}
          <button
            type="button"
            onClick={onRefreshRepos}
            className="text-[var(--accent-secondary)] hover:underline"
          >
            Refresh Repo List
          </button>
        </div>
      </div>

      {githubError && (
        <div className="mx-4 lg:mx-6 mt-3 px-4 py-2.5 rounded bg-[var(--bg-surface)] border border-[var(--status-err)]/50 text-[12.5px] text-[var(--status-err)] flex items-center justify-between gap-3">
          <span>{githubError}</span>
          <button
            type="button"
            onClick={onRefreshRepos}
            className="underline font-medium shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Main Content List */}
      <div className="flex-1 overflow-y-auto px-4 lg:px-6 py-4">
        {loading ? (
          <div className="py-16 px-4 text-center text-[13.5px] text-[var(--text-muted)] break-words">
            Fetching {githubOrgName} repositories and scanning{' '}
            <span className="font-mono break-all">{modsFolderPath}</span>...
          </div>
        ) : activeSubTab === 'installed' ? (
          filteredInstalled.length === 0 ? (
            <div className="py-16 text-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6">
              <p className="text-[14px] font-medium text-[var(--text-heading)] break-words">
                No {repoPrefix} folders installed in {modsFolderPath}
              </p>
              <p className="text-[12.5px] text-[var(--text-muted)] mt-1">
                Switch to Install New (Available on GitHub) to clone {shortCode}
                {' '}modules directly into your RimWorld Mods folder.
              </p>
              <button
                type="button"
                onClick={() => setActiveSubTab('available')}
                className="mt-4 px-4 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12.5px] font-semibold text-[var(--accent-fg)]"
              >
                Browse Available {repoPrefix} Repos ({available.length})
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
              {filteredInstalled.map((mod) => {
                const isCheckingRepo = checkingSet.has(mod.name);
                const hasRemoteUpdates =
                  typeof mod.behind === 'number' && mod.behind > 0;
                const updateDisabled =
                  Boolean(runningJob) || isCheckingRepo || !hasRemoteUpdates;

                return (
                  <div
                    key={mod.name}
                    className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[var(--bg-surface-hover)] transition-colors min-w-0"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="min-w-0 break-words font-display text-[14.5px] font-semibold text-[var(--text-heading)]">
                          {mod.name}
                        </span>
                        {mod.isGit ? (
                          <span className="inline-flex items-center gap-2 font-mono text-[12px] text-[var(--text-secondary)] tabular-nums">
                            <span className="inline-flex items-center gap-1 text-[var(--accent-secondary)]">
                              <GitBranch
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                              {mod.branch}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                              <GitCommitHorizontal
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                              {mod.shortHash}
                            </span>
                            {isCheckingRepo ? (
                              <span className="inline-flex items-center gap-1 font-medium text-[var(--status-info)]">
                                <RefreshCw
                                  className="w-3.5 h-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                                Checking origin...
                              </span>
                            ) : typeof mod.behind === 'number' ? (
                              <span
                                className={`inline-flex items-center gap-1 font-medium ${
                                  mod.behind > 0
                                    ? 'text-[var(--status-warn)]'
                                    : 'text-[var(--status-ok)]'
                                }`}
                              >
                                {mod.behind > 0 ? (
                                  <>
                                    <AlertTriangle
                                      className="w-3.5 h-3.5"
                                      aria-hidden="true"
                                    />
                                    {mod.behind} commit(s) behind origin
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2
                                      className="w-3.5 h-3.5"
                                      aria-hidden="true"
                                    />
                                    Up to date
                                  </>
                                )}
                              </span>
                            ) : null}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-mono text-[12px] font-medium text-[var(--status-warn)]">
                            <AlertTriangle
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                            Non-Git
                          </span>
                        )}
                      </div>

                      <p className="text-[12.5px] text-[var(--text-secondary)]">
                        {mod.description}
                      </p>
                      {mod.checkError && (
                        <p className="text-[11.5px] font-mono text-[var(--status-err)]">
                          {mod.checkError}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {mod.isGit ? (
                        <>
                          <button
                            type="button"
                            disabled={isCheckingRepo || Boolean(runningJob)}
                            onClick={() => handleManualCheckUpdates([mod.name])}
                            className="px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-45 border border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-primary)] whitespace-nowrap"
                          >
                            {isCheckingRepo ? 'Checking...' : 'Check'}
                          </button>
                          <button
                            type="button"
                            disabled={updateDisabled}
                            title={
                              isCheckingRepo
                                ? 'Checking repository for updates...'
                                : hasRemoteUpdates
                                  ? `Pull ${mod.behind} commit(s) from origin`
                                  : 'Repository is up to date (0 commits behind origin)'
                            }
                            onClick={() =>
                              handleStartGitAction('update', mod.name)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-[var(--bg-surface-elevated)] disabled:text-[var(--text-muted)] disabled:border disabled:border-[var(--border-subtle)] disabled:opacity-60 disabled:cursor-not-allowed text-[12px] font-semibold text-[var(--accent-fg)] whitespace-nowrap transition-colors"
                          >
                            <RefreshCw
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                            Update
                          </button>
                        </>
                      ) : confirmMigrate === mod.name ? (
                        <div className="flex flex-col items-end gap-1">
                          <span className="break-words text-[11.5px] font-semibold text-[var(--status-warn)]">
                            Convert {mod.name} to Git?
                          </span>
                          <span className="max-w-[320px] text-right text-[10.5px] leading-snug text-[var(--text-muted)]">
                            Your current folder is renamed into{' '}
                            <code className="break-all">
                              {modsFolderPath}/.{shortCode.toLowerCase()}
                              -non-git-backups
                            </code>{' '}
                            before the repository is cloned. Nothing is deleted.
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmMigrate(null);
                                handleStartGitAction('migrate', mod.name);
                              }}
                              className="rounded bg-[var(--status-warn)] px-2.5 py-1 text-[11.5px] font-semibold text-black hover:opacity-90"
                            >
                              Convert
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmMigrate(null)}
                              className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(runningJob)}
                          onClick={() => setConfirmMigrate(mod.name)}
                          title="Rename the current folder into a backup folder inside the mods folder, then clone the repository"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-[12px] font-semibold text-[var(--accent-fg)] whitespace-nowrap"
                        >
                          <FolderGit2
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
                          />
                          Convert to Git (keeps a copy)
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : filteredAvailable.length === 0 ? (
          <div className="py-16 text-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 text-[13px] text-[var(--text-muted)]">
            {available.length === 0 && !githubError
              ? `All available ${repoPrefix} repositories from GitHub are already installed locally.`
              : 'No repositories match your filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredAvailable.map((repo) => (
              <div
                key={repo.name}
                className="p-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] flex flex-col justify-between gap-3 transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <h3 className="font-display text-[14.5px] font-semibold text-[var(--text-heading)] break-all">
                        {repo.name}
                      </h3>
                      {repo.notRecommended && (
                        <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30 whitespace-nowrap">
                          Not recommended
                        </span>
                      )}
                    </div>
                    <a
                      href={repo.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open ${repo.name} on GitHub`}
                      className="text-[var(--accent-secondary)] hover:opacity-80 shrink-0 mt-0.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <p className="text-[12.5px] text-[var(--text-secondary)] line-clamp-2">
                    {repo.description}
                  </p>
                  <div className="font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">
                    Branch: {repo.defaultBranch} · Updated{' '}
                    {repo.updatedAt.slice(0, 10)}
                  </div>
                </div>

                <div className="flex items-center justify-end pt-2 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    disabled={Boolean(runningJob)}
                    onClick={() => handleStartGitAction('install', repo.name)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-[12px] font-semibold text-[var(--accent-fg)] whitespace-nowrap transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Install
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Live Git Output Log Panel */}
      <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-topbar)] shrink-0">
        <div className="px-4 lg:px-6 h-9 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setLogOpen((o) => !o)}
            className="inline-flex items-center gap-2 text-[12px] font-medium text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors"
          >
            <Terminal
              className="w-3.5 h-3.5 text-[var(--accent)]"
              aria-hidden="true"
            />
            <span>Git Output Log</span>
            {runningJob && (
              <span className="font-mono text-[11.5px] text-[var(--status-info)]">
                ({runningJob} running...)
              </span>
            )}
            <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              [{logs.length} lines]
            </span>
            {logOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            )}
          </button>

          {logs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex items-center gap-1 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <Trash2 className="w-3 h-3" />
              Clear Log
            </button>
          )}
        </div>

        {logOpen && (
          <div className="h-44 overflow-y-auto px-4 lg:px-6 py-2.5 bg-[var(--bg-inset)] border-t border-[var(--border-subtle)] font-mono text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
            {logs.length === 0 ? (
              <div className="text-[var(--text-muted)]">
                No Git operations executed yet. Click Install, Check Updates, or
                Update to stream live git output.
              </div>
            ) : (
              logs.map((line, idx) => (
                <div key={idx} className="whitespace-pre-wrap break-all">
                  {line}
                </div>
              ))
            )}
            <div ref={logEndRef} />
          </div>
        )}
      </div>
    </div>
  );
};
