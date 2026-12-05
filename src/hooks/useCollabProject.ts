import { useCallback, useRef, useState } from 'react';
import type { FcpRateLimitInfo } from '../components/FcpGitView';
import type {
  CollabHistoryResult,
  FcpAvailableMod,
  FcpCheckUpdatesResult,
  FcpGitStreamEvent,
  FcpInstalledMod,
  FcpReposResult,
} from '../types/mods';

export interface CollabProjectApi {
  shortCode: 'FCP' | 'ESCP';
  getRepos: () => Promise<FcpReposResult>;
  checkUpdates: (repos?: string[]) => Promise<FcpCheckUpdatesResult>;
  /** Recent commits for one repo; the view calls it when a changelog opens. */
  getHistory?: (repo: string) => Promise<CollabHistoryResult>;
  runGitAction?: (
    action: 'install' | 'update' | 'update-all' | 'migrate',
    repo?: string
  ) => Promise<void>;
  onGitEvent?: (cb: (event: FcpGitStreamEvent) => void) => () => void;
  fallbackStreamEndpoint?: string;
}

export function useCollabProject(
  api: CollabProjectApi,
  activeModsFolderPath: string,
  onAfterMutate: () => Promise<void>
) {
  const [installed, setInstalled] = useState<FcpInstalledMod[]>([]);
  const [available, setAvailable] = useState<FcpAvailableMod[]>([]);
  const [rateLimit, setRateLimit] = useState<FcpRateLimitInfo | null>(null);
  const [githubError, setGithubError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingRepos, setCheckingRepos] = useState<string[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [runningJob, setRunningJob] = useState<string | null>(null);
  const [history, setHistory] = useState<Record<string, CollabHistoryResult>>({});
  const [historyLoading, setHistoryLoading] = useState<string[]>([]);

  const esRef = useRef<EventSource | null>(null);
  const ipcUnsubRef = useRef<(() => void) | null>(null);
  const installedRef = useRef<FcpInstalledMod[]>(installed);
  installedRef.current = installed;

  const appendLog = useCallback((line: string) => {
    setLogs((prev) => [...prev.slice(-300), line]);
  }, []);

  const checkUpdates = useCallback(
    async (
      repos?: string[],
      installedSnapshot?: FcpInstalledMod[],
      targetFolderPath?: string
    ) => {
      const sourceList = installedSnapshot ?? installedRef.current;
      const targetNames =
        repos && repos.length > 0
          ? repos
          : sourceList.filter((m) => m.isGit).map((m) => m.name);

      if (targetNames.length === 0) return;

      setCheckingRepos((prev) =>
        Array.from(new Set([...prev, ...targetNames]))
      );
      appendLog(
        `[${api.shortCode}] Running silent git fetch origin & rev-list check in ${targetFolderPath ?? activeModsFolderPath}...`
      );

      try {
        const data = await api.checkUpdates(targetNames);
        const results = data.results ?? {};

        setInstalled((prev) =>
          prev.map((mod) => {
            const r = results[mod.name];
            if (!r) return mod;
            return {
              ...mod,
              isGit: r.isGit,
              branch: r.branch || mod.branch,
              shortHash: r.shortHash || mod.shortHash,
              behind: r.behind,
              ahead: r.ahead,
              checkError: r.error,
            };
          })
        );

        for (const [repoName, r] of Object.entries(results)) {
          if (!r.isGit) {
            appendLog(`[${repoName}] Non-Git folder`);
          } else if (r.error) {
            appendLog(`[${repoName}] Check error: ${r.error}`);
          } else {
            appendLog(
              `[${repoName}] ${r.branch} @ ${r.shortHash} — ${r.behind} behind, ${r.ahead} ahead`
            );
          }
        }
      } catch (err) {
        appendLog(`[Error] ${(err as Error).message}`);
      } finally {
        const cleared = new Set(targetNames);
        setCheckingRepos((prev) => prev.filter((name) => !cleared.has(name)));
      }
    },
    [api, appendLog, activeModsFolderPath]
  );

  const loadReposAndCheck = useCallback(
    async (autoCheckUpdates: boolean, targetFolderPath?: string) => {
      setLoading(true);
      setGithubError(null);
      try {
        const data = await api.getRepos();
        const nextInstalled = data.installedMods ?? [];
        setInstalled(nextInstalled);
        setAvailable(data.availableMods ?? []);
        setRateLimit(data.rateLimit ?? null);
        if (data.githubError) {
          setGithubError(data.githubError);
        }
        setLoading(false);

        if (autoCheckUpdates) {
          const gitRepoNames = nextInstalled
            .filter((m) => m.isGit)
            .map((m) => m.name);
          if (gitRepoNames.length > 0) {
            void checkUpdates(
              gitRepoNames,
              nextInstalled,
              targetFolderPath ?? data.modsFolderPath
            );
          }
        }
      } catch (err) {
        setGithubError((err as Error).message);
        setLoading(false);
      }
    },
    [api, checkUpdates]
  );

  const runGitAction = useCallback(
    (action: 'install' | 'update' | 'update-all' | 'migrate', repo?: string) => {
      if (runningJob) return;
      esRef.current?.close();
      ipcUnsubRef.current?.();

      const label =
        action === 'update-all'
          ? 'Update All'
          : `${action} ${repo || ''}`.trim();
      setRunningJob(label);
      appendLog(`=== Starting ${label} in ${activeModsFolderPath} ===`);

      if (api.onGitEvent && api.runGitAction) {
        const unsub = api.onGitEvent((event) => {
          if (event.type === 'log' && event.line) {
            appendLog(event.line);
          } else if (event.type === 'done') {
            appendLog(
              event.ok
                ? `[Done] ${event.message ?? ''}`
                : `[Failed] ${event.message ?? ''}`
            );
            unsub();
            ipcUnsubRef.current = null;
            setRunningJob(null);
            // Commits changed on disk; an open changelog refetches.
            setHistory({});
            void loadReposAndCheck(true);
            void onAfterMutate();
          }
        });
        ipcUnsubRef.current = unsub;
        api.runGitAction(action, repo).catch((err) => {
          appendLog(`[Failed] ${(err as Error).message}`);
          unsub();
          ipcUnsubRef.current = null;
          setRunningJob(null);
        });
        return;
      }

      if (!api.fallbackStreamEndpoint) {
        appendLog('[Failed] Streaming endpoint not available outside Electron.');
        setRunningJob(null);
        return;
      }

      const params = new URLSearchParams({ action });
      if (repo) params.set('repo', repo);

      const es = new EventSource(
        `${api.fallbackStreamEndpoint}?${params.toString()}`
      );
      esRef.current = es;

      es.addEventListener('log', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as {
            line: string;
          };
          appendLog(payload.line);
        } catch {
          // ignore parse issues
        }
      });

      es.addEventListener('done', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as {
            ok: boolean;
            message: string;
          };
          appendLog(
            payload.ok
              ? `[Done] ${payload.message}`
              : `[Failed] ${payload.message}`
          );
        } catch {
          appendLog('[Done]');
        }
        es.close();
        esRef.current = null;
        setRunningJob(null);
        setHistory({});
        void loadReposAndCheck(true);
        void onAfterMutate();
      });

      es.onerror = () => {
        appendLog('[Stream disconnected]');
        es.close();
        esRef.current = null;
        setRunningJob(null);
      };
    },
    [
      runningJob,
      activeModsFolderPath,
      appendLog,
      api,
      loadReposAndCheck,
      onAfterMutate,
    ]
  );

  const cleanup = useCallback(() => {
    esRef.current?.close();
    ipcUnsubRef.current?.();
  }, []);

  // One fetch per repo: the view asks again only for a repo without an entry.
  const loadHistory = useCallback(
    async (repo: string) => {
      if (!api.getHistory) return;
      setHistoryLoading((prev) =>
        prev.includes(repo) ? prev : [...prev, repo]
      );
      try {
        const result = await api.getHistory(repo);
        setHistory((prev) => ({ ...prev, [repo]: result }));
      } catch (err) {
        setHistory((prev) => ({
          ...prev,
          [repo]: {
            source: 'github',
            commits: [],
            error: (err as Error).message,
          },
        }));
      } finally {
        setHistoryLoading((prev) => prev.filter((name) => name !== repo));
      }
    },
    [api]
  );

  const clearLogs = useCallback(() => setLogs([]), []);

  return {
    installed,
    available,
    rateLimit,
    githubError,
    loading,
    checkingRepos,
    logs,
    runningJob,
    history,
    historyLoading,
    checkUpdates,
    loadReposAndCheck,
    runGitAction,
    loadHistory,
    clearLogs,
    cleanup,
  };
}
