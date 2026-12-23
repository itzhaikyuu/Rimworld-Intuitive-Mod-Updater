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
import { FcpAvailableMod, FcpInstalledMod, CollabHistoryResult } from '../types/mods';
import { readUiPrefs, writeUiPrefs } from '../utils/uiPrefs';
import { useTranslation } from '../i18n';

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
  history: Record<string, CollabHistoryResult>;
  historyLoading: string[];
  onLoadHistory: (repo: string) => void;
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
  history,
  historyLoading,
  onLoadHistory,
}) => {
  const { t } = useTranslation();
  const [confirmMigrate, setConfirmMigrate] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'installed' | 'available'>(
    // Remembered per project, so FCP and ESCP each reopen on their own tab.
    () => readUiPrefs().collabSubTabs[shortCode] ?? 'installed'
  );
  const [search, setSearch] = useState('');

  // One changelog open at a time keeps the list readable and the API use low.
  const [historyOpen, setHistoryOpen] = useState<string | null>(null);

  const toggleHistory = (name: string) => {
    setHistoryOpen((current) => (current === name ? null : name));
  };

  // Fetch on open, including after an update clears the cached entry.
  useEffect(() => {
    if (!historyOpen) return;
    if (history[historyOpen] || historyLoading.includes(historyOpen)) return;
    onLoadHistory(historyOpen);
  }, [historyOpen, history, historyLoading, onLoadHistory]);

  const renderHistory = (name: string) => {
    if (historyOpen !== name) return null;
    const entry = history[name];
    const busy = historyLoading.includes(name);
    return (
      <div className="mt-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 space-y-1">
        {busy ? (
          <p className="text-[12px] text-[var(--text-muted)]">
            {t('fcp.changelogLoading')}
          </p>
        ) : !entry ? null : entry.error ? (
          <p className="font-mono text-[11.5px] text-[var(--status-err)]">
            {entry.error}
          </p>
        ) : entry.commits.length === 0 ? (
          <p className="text-[12px] text-[var(--text-muted)]">
            {t('fcp.changelogEmpty')}
          </p>
        ) : (
          entry.commits.map((commit) => (
            <div
              key={`${commit.incoming ? 'in' : 'local'}-${commit.hash}-${commit.date}`}
              className="flex min-w-0 items-baseline gap-2 text-[12px]"
            >
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                {commit.date}
              </span>
              <span
                className={`min-w-0 break-words ${
                  commit.incoming
                    ? 'text-[var(--status-warn)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {commit.subject}
              </span>
              {commit.incoming && (
                <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                  {t('fcp.changelogIncoming')}
                </span>
              )}
            </div>
          ))
        )}
      </div>
    );
  };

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
              {t('fcp.installedTab', { count: installed.length })}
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
              {t('fcp.installNewTab', { count: available.length })}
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
              placeholder={t('fcp.filterPlaceholder', { prefix: repoPrefix })}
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
            {isCheckingAny ? t('fcp.checking') : t('fcp.checkUpdates')}
          </button>

          <button
            type="button"
            disabled={
              Boolean(runningJob) ||
              isCheckingAny ||
              gitInstalledCount === 0
            }
            onClick={() => handleStartGitAction('update-all')}
            title={t(
              'fcp.updateAllTitle',
              'Fetch origin and update every installed Git repository to its latest commit'
            )}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-[var(--bg-surface-elevated)] disabled:text-[var(--text-muted)] disabled:border disabled:border-[var(--border-subtle)] disabled:opacity-60 disabled:cursor-not-allowed text-[12px] font-semibold text-[var(--accent-fg)] whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {updatesPendingCount > 0
              ? t('fcp.updateAll', { count: updatesPendingCount })
              : t('fcp.updateAllPlain', 'Update All')}
          </button>
        </div>
      </div>

      {/* API / Rate Limit Strip */}
      <div className="px-4 lg:px-6 py-2 bg-[var(--bg-topbar)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
          <span>
            {t('fcp.installedSummary', {
              installed: installed.length,
              git: gitInstalledCount,
              nonGit: nonGitCount,
            })}
          </span>
          <span aria-hidden="true">·</span>
          <span>{t('fcp.availableSummary', { count: available.length })}</span>
          {isCheckingAny ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--status-info)] font-medium">
                {t('fcp.checkingRepos', { count: checkingRepos.length })}
              </span>
            </>
          ) : updatesPendingCount > 0 ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--status-warn)] font-semibold">
                {t('fcp.updatesBehind', { count: updatesPendingCount })}
              </span>
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-3 font-mono text-[11.5px] tabular-nums">
          {rateLimit && (
            <span>
              {t('fcp.rateLimit', {
                remaining: rateLimit.remaining,
                limit: rateLimit.limit,
                status: rateLimit.authenticated
                  ? t('fcp.patActive')
                  : t('fcp.unauthenticated'),
              })}
            </span>
          )}
          <button
            type="button"
            onClick={onRefreshRepos}
            className="text-[var(--accent-secondary)] hover:underline"
          >
            {t('fcp.refreshRepoList')}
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
            {t('fcp.retry')}
          </button>
        </div>
      )}

      {/* Main Content List */}
      <div className="flex-1 overflow-y-auto px-4 lg:px-6 py-4">
        {loading ? (
          <div className="py-16 px-4 text-center text-[13.5px] text-[var(--text-muted)] break-words">
            {t('fcp.fetching', { org: githubOrgName })}{' '}
            <span className="font-mono break-all">{modsFolderPath}</span>...
          </div>
        ) : activeSubTab === 'installed' ? (
          filteredInstalled.length === 0 ? (
            <div className="py-16 text-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6">
              <p className="text-[14px] font-medium text-[var(--text-heading)] break-words">
                {t('fcp.emptyInstalled', {
                  prefix: repoPrefix,
                  path: modsFolderPath,
                })}
              </p>
              <p className="text-[12.5px] text-[var(--text-muted)] mt-1">
                {t('fcp.emptyInstalledHint', { code: shortCode })}
              </p>
              <button
                type="button"
                onClick={() => setActiveSubTab('available')}
                className="mt-4 px-4 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12.5px] font-semibold text-[var(--accent-fg)]"
              >
                {t('fcp.browseAvailable', {
                  prefix: repoPrefix,
                  count: available.length,
                })}
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
              {filteredInstalled.map((mod) => {
                const isCheckingRepo = checkingSet.has(mod.name);
                const hasRemoteUpdates =
                  typeof mod.behind === 'number' && mod.behind > 0;
                const updateDisabled = Boolean(runningJob) || isCheckingRepo;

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
                                {t('fcp.checkingOrigin')}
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
                                    {t('fcp.commitsBehind', {
                                      count: mod.behind,
                                    })}
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2
                                      className="w-3.5 h-3.5"
                                      aria-hidden="true"
                                    />
                                    {t('fcp.upToDate')}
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
                            {t('fcp.nonGit')}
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
                      {renderHistory(mod.name)}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleHistory(mod.name)}
                        aria-expanded={historyOpen === mod.name}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-primary)] whitespace-nowrap"
                      >
                        <GitCommitHorizontal
                          className="w-3.5 h-3.5 text-[var(--accent-secondary)]"
                          aria-hidden="true"
                        />
                        {t('fcp.changelog')}
                        {historyOpen === mod.name ? (
                          <ChevronUp
                            className="w-3 h-3 text-[var(--text-muted)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <ChevronDown
                            className="w-3 h-3 text-[var(--text-muted)]"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                      {mod.isGit ? (
                        <>
                          <button
                            type="button"
                            disabled={isCheckingRepo || Boolean(runningJob)}
                            onClick={() => handleManualCheckUpdates([mod.name])}
                            className="px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-45 border border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-primary)] whitespace-nowrap"
                          >
                            {isCheckingRepo ? t('fcp.checking') : t('fcp.check')}
                          </button>
                          <button
                            type="button"
                            disabled={updateDisabled}
                            title={
                              isCheckingRepo
                                ? t('fcp.checkingRepoTitle')
                                : hasRemoteUpdates
                                  ? t('fcp.pullCommits', { count: mod.behind })
                                  : t(
                                      'fcp.updateLatestTitle',
                                      'Fetch origin and update this repository to its latest commit'
                                    )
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
                            {t('updater.update')}
                          </button>
                        </>
                      ) : confirmMigrate === mod.name ? (
                        <div className="flex flex-col items-end gap-1">
                          <span className="break-words text-[11.5px] font-semibold text-[var(--status-warn)]">
                            {t('fcp.convertConfirmTitle', {
                              name: mod.name,
                            })}
                          </span>
                          <span className="max-w-[320px] text-right text-[10.5px] leading-snug text-[var(--text-muted)]">
                            {t('fcp.convertConfirmBody', {
                              path: modsFolderPath,
                            })}{' '}
                            <code className="break-all">
                              {modsFolderPath}/.{shortCode.toLowerCase()}
                              -non-git-backups
                            </code>{' '}
                            {t('fcp.convertConfirmBodySuffix')}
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
                              {t('fcp.convert')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmMigrate(null)}
                              className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                            >
                              {t('fcp.cancel')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(runningJob)}
                          onClick={() => setConfirmMigrate(mod.name)}
                          title={t('fcp.convertTitle')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-[12px] font-semibold text-[var(--accent-fg)] whitespace-nowrap"
                        >
                          <FolderGit2
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
                          />
                          {t('fcp.convertToGit')}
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
              ? t('fcp.allInstalled', { prefix: repoPrefix })
              : t('fcp.noMatches')}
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
                          {t('fcp.notRecommended')}
                        </span>
                      )}
                    </div>
                    <a
                      href={repo.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t('fcp.openOnGithub', { name: repo.name })}
                      className="text-[var(--accent-secondary)] hover:opacity-80 shrink-0 mt-0.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <p className="text-[12.5px] text-[var(--text-secondary)] line-clamp-2">
                    {repo.description}
                  </p>
                  <div className="font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">
                    {t('fcp.branchUpdated', {
                      branch: repo.defaultBranch,
                      date: repo.updatedAt.slice(0, 10),
                    })}
                  </div>
                  {renderHistory(repo.name)}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => toggleHistory(repo.name)}
                    aria-expanded={historyOpen === repo.name}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-primary)] whitespace-nowrap"
                  >
                    <GitCommitHorizontal
                      className="w-3.5 h-3.5 text-[var(--accent-secondary)]"
                      aria-hidden="true"
                    />
                    {t('fcp.changelog')}
                    {historyOpen === repo.name ? (
                      <ChevronUp
                        className="w-3 h-3 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronDown
                        className="w-3 h-3 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(runningJob)}
                    onClick={() => handleStartGitAction('install', repo.name)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-[12px] font-semibold text-[var(--accent-fg)] whitespace-nowrap transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    {t('fcp.install')}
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
            <span>{t('fcp.logTitle')}</span>
            {runningJob && (
              <span className="font-mono text-[11.5px] text-[var(--status-info)]">
                {t('fcp.jobRunning', { job: runningJob })}
              </span>
            )}
            <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              {t('fcp.logLines', { count: logs.length })}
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
              {t('fcp.clearLog')}
            </button>
          )}
        </div>

        {logOpen && (
          <div className="h-44 overflow-y-auto px-4 lg:px-6 py-2.5 bg-[var(--bg-inset)] border-t border-[var(--border-subtle)] font-mono text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
            {logs.length === 0 ? (
              <div className="text-[var(--text-muted)]">
                {t('fcp.logEmpty')}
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
