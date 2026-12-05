import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileArchive,
  FolderOpen,
  GitBranch,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  FcpGitStreamEvent,
  GithubModEntry,
  GithubRepoLookupResult,
} from '../types/mods';
import { useTranslation } from '../i18n';

type InstallTab = 'github' | 'file';

interface ModInstallModalProps {
  isOpen: boolean;
  initialTab: InstallTab;
  modsFolderPath: string;
  onClose: () => void;
  onInstalled: (message: string) => void;
}

const MAX_LOG_LINES = 80;

const MODE_COPY: Record<
  InstallTab,
  { titleKey: string; title: string; subtitleKey: string; subtitle: string }
> = {
  github: {
    titleKey: 'modInstall.githubTitle',
    title: 'Install from GitHub',
    subtitleKey: 'modInstall.githubSubtitle',
    subtitle: 'Clone a mod repository into the mods folder.',
  },
  file: {
    titleKey: 'modInstall.fileTitle',
    title: 'Install from file',
    subtitleKey: 'modInstall.fileSubtitle',
    subtitle:
      'Copy a .zip, .7z, .rar or other archive, or an unpacked folder, into the mods folder.',
  },
};

/**
 * RimSort-style extra mod sources. The Installed Mods toolbar has one button
 * per source, and each opens its own single-purpose page: opening "From file"
 * never shows the GitHub form, and vice versa.
 */
export const ModInstallModal: React.FC<ModInstallModalProps> = ({
  isOpen,
  initialTab,
  modsFolderPath,
  onClose,
  onInstalled,
}) => {
  const { t } = useTranslation();
  const [githubInput, setGithubInput] = useState('');
  const [lookup, setLookup] = useState<GithubRepoLookupResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [logs, setLogs] = useState<string[]>([]);
  const [archivePath, setArchivePath] = useState('');
  const [folderPath, setFolderPath] = useState('');
  const [gitMods, setGitMods] = useState<GithubModEntry[]>([]);
  const [pendingReplace, setPendingReplace] = useState<{
    kind: 'archive' | 'folder';
    source: string;
    folder: string;
  } | null>(null);
  const [updatingFolder, setUpdatingFolder] = useState<string | null>(null);
  const onInstalledRef = useRef(onInstalled);
  onInstalledRef.current = onInstalled;

  const appendLog = useCallback((line: string) => {
    setLogs((prev) => [...prev.slice(-(MAX_LOG_LINES - 1)), line]);
  }, []);

  const refreshGitMods = useCallback(async () => {
    const api = window.electronAPI;
    if (!api?.listGithubMods) return;
    try {
      const res = await api.listGithubMods();
      setGitMods(res.mods.filter((mod) => mod.exists));
    } catch {
      setGitMods([]);
    }
  }, []);

  const handleStreamEvent = useCallback(
    (event: FcpGitStreamEvent) => {
      if (event.type === 'log' && event.line) appendLog(event.line);
    },
    [appendLog]
  );

  useEffect(() => {
    if (!isOpen) return;
    setMessage(null);
    setLogs([]);
    setLookup(null);
    setGithubInput('');
    setArchivePath('');
    setFolderPath('');
    setPendingReplace(null);
    void refreshGitMods();
  }, [isOpen, initialTab, refreshGitMods]);

  useEffect(() => {
    if (!isOpen) return;
    const offGithub = window.electronAPI?.onGithubModEvent?.(handleStreamEvent);
    const offLocal = window.electronAPI?.onLocalModEvent?.(handleStreamEvent);
    return () => {
      offGithub?.();
      offLocal?.();
    };
  }, [isOpen, handleStreamEvent]);

  if (!isOpen) return null;

  const api = window.electronAPI;

  const handleCheckRepo = async () => {
    if (!api?.lookupGithubMod || !githubInput.trim() || checking) return;
    setChecking(true);
    setLookup(null);
    setMessage(null);
    try {
      setLookup(await api.lookupGithubMod(githubInput.trim()));
    } catch (err) {
      setLookup({ ok: false, error: (err as Error).message });
    } finally {
      setChecking(false);
    }
  };

  const handleGithubInstall = async () => {
    if (!api?.installGithubMod || !githubInput.trim() || busy) return;
    setBusy(true);
    setMessage(null);
    setLogs([]);
    try {
      const res = await api.installGithubMod(githubInput.trim());
      if (res.ok) {
        const text = t('modInstall.installedFromGithubMessage', {
          name: res.name || res.folder,
        });
        setMessage({ ok: true, text });
        setLookup(null);
        setGithubInput('');
        onInstalledRef.current(text);
        await refreshGitMods();
      } else {
        setMessage({
          ok: false,
          text: res.error || t('modInstall.installFailed'),
        });
      }
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async (folder: string) => {
    if (!api?.updateGithubMod || busy) return;
    setUpdatingFolder(folder);
    setMessage(null);
    setLogs([]);
    try {
      const res = await api.updateGithubMod(folder);
      if (res.ok) {
        const text = t('modInstall.updatedMessage', { folder });
        setMessage({ ok: true, text });
        onInstalledRef.current(text);
      } else {
        setMessage({
          ok: false,
          text: res.error || t('modInstall.updateFailed'),
        });
      }
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setUpdatingFolder(null);
    }
  };

  const handlePickArchive = async () => {
    if (!api?.pickModArchive) return;
    const picked = await api.pickModArchive();
    if (picked) {
      setArchivePath(picked);
      setMessage(null);
    }
  };

  const handlePickFolder = async () => {
    if (!api?.selectDirectory) return;
    const picked = await api.selectDirectory(modsFolderPath);
    if (picked) {
      setFolderPath(picked);
      setMessage(null);
    }
  };

  const handleLocalInstall = async (
    kind: 'archive' | 'folder',
    replaceExisting = false,
    sourceOverride?: string
  ) => {
    if (!api || busy) return;
    const source =
      sourceOverride ?? (kind === 'archive' ? archivePath : folderPath);
    if (!source) return;
    setBusy(true);
    setMessage(null);
    setLogs([]);
    setPendingReplace(null);
    try {
      const options = { replaceExisting };
      const res =
        kind === 'archive'
          ? await api.installLocalModArchive(source, options)
          : await api.installLocalModFolder(source, options);
      if (res.ok) {
        const name = res.name || res.folder;
        const text = res.replaced
          ? t('modInstall.installedWithBackupMessage', { name })
          : t('modInstall.installedMessage', { name });
        setMessage({ ok: true, text });
        setArchivePath('');
        setFolderPath('');
        onInstalledRef.current(text);
      } else if (res.needsReplace && res.folder) {
        // Nothing has been written yet; the user has to confirm the overwrite.
        setPendingReplace({ kind, source, folder: res.folder });
      } else {
        setMessage({
          ok: false,
          text: res.error || t('modInstall.installFailed'),
        });
      }
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-md p-4">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="min-w-0">
            <h2 className="text-[14.5px] font-semibold text-[var(--text-heading)]">
              {t(MODE_COPY[initialTab].titleKey, MODE_COPY[initialTab].title)}
            </h2>
            <p className="break-words text-[11.5px] text-[var(--text-muted)]">
              {t(
                MODE_COPY[initialTab].subtitleKey,
                MODE_COPY[initialTab].subtitle
              )}{' '}
              {t('modInstall.into')}{' '}
              <span className="font-mono break-all">{modsFolderPath}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('settings.close')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {initialTab === 'github' && (
            <>
              <p className="text-[12px] text-[var(--text-secondary)]">
                {t('modInstall.githubHelpStart')}{' '}
                <code>owner/repo</code>
                {t('modInstall.githubHelpMiddle')}{' '}
                <code>About/About.xml</code>{' '}
                {t('modInstall.githubHelpEnd')}
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={githubInput}
                  onChange={(e) => setGithubInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleCheckRepo();
                  }}
                  placeholder="https://github.com/owner/repo"
                  spellCheck={false}
                  className="min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-1.5 font-mono text-[12px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCheckRepo()}
                  disabled={!githubInput.trim() || checking || busy}
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] disabled:opacity-50"
                >
                  {checking ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {t('modInstall.check')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleGithubInstall()}
                  disabled={!githubInput.trim() || busy}
                  className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {busy ? t('modInstall.installing') : t('fcp.install')}
                </button>
              </div>

              {lookup && lookup.ok && lookup.repo && (
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-[12px]">
                  <div className="font-semibold text-[var(--text-heading)]">
                    {lookup.repo.fullName}
                    {lookup.repo.archived && (
                      <span className="ml-2 rounded bg-[var(--status-warn)]/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--status-warn)]">
                        {t('modInstall.archived')}
                      </span>
                    )}
                  </div>
                  {lookup.repo.description && (
                    <p className="mt-0.5 text-[var(--text-muted)]">
                      {lookup.repo.description}
                    </p>
                  )}
                  <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                    {t('modInstall.branchSize', {
                      branch: lookup.repo.defaultBranch,
                      size: (lookup.repo.sizeKb / 1024).toFixed(1),
                    })}
                  </p>
                </div>
              )}
              {lookup && !lookup.ok && (
                <p className="text-[12px] text-[var(--status-warn)]">
                  {lookup.error}
                </p>
              )}

              {gitMods.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11.5px] font-semibold text-[var(--text-muted)]">
                    {t('modInstall.installedFromGithub')}
                  </div>
                  {gitMods.map((mod) => (
                    <div
                      key={mod.folder}
                      className="flex items-center justify-between gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[12px] text-[var(--text-primary)]">
                          {mod.folder}
                        </div>
                        <div className="truncate font-mono text-[10.5px] text-[var(--text-muted)]">
                          {mod.owner}/{mod.repo} · {mod.branch}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleUpdate(mod.folder)}
                        disabled={busy || updatingFolder === mod.folder}
                        className="inline-flex shrink-0 items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 text-[11.5px] text-[var(--text-primary)] disabled:opacity-50"
                      >
                        {updatingFolder === mod.folder ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        )}
                        {t('updater.update')}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {initialTab === 'file' && (
            <>
              <p className="text-[12px] text-[var(--text-secondary)]">
                {t('modInstall.fileHelpStart')}{' '}
                <code>.zip, .7z, .rar, .tar.gz</code>{' '}
                {t('modInstall.fileHelpMiddle')} <code>About/About.xml</code>.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePickArchive()}
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)]"
                >
                  <FileArchive className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('modInstall.chooseZip')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleLocalInstall('archive')}
                  disabled={!archivePath || busy}
                  className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {t('modInstall.installArchive')}
                </button>
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--text-muted)]">
                  {archivePath || t('modInstall.noArchiveSelected')}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePickFolder()}
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)]"
                >
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('modInstall.chooseFolder')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleLocalInstall('folder')}
                  disabled={!folderPath || busy}
                  className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {t('modInstall.installFolder')}
                </button>
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--text-muted)]">
                  {folderPath || t('modInstall.noFolderSelected')}
                </span>
              </div>
            </>
          )}

          {pendingReplace && (
            <div className="space-y-1.5 rounded border border-[var(--status-warn)]/60 bg-[var(--status-warn)]/10 px-3 py-2.5">
              <p className="text-[12px] font-semibold text-[var(--text-heading)]">
                {t('modInstall.replaceTitle', {
                  folder: pendingReplace.folder,
                })}
              </p>
              <p className="text-[11.5px] leading-snug text-[var(--text-secondary)]">
                {t('modInstall.replaceBody')}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void handleLocalInstall(
                      pendingReplace.kind,
                      true,
                      pendingReplace.source
                    )
                  }
                  className="rounded bg-[var(--status-warn)] px-2.5 py-1 text-[11.5px] font-semibold text-black hover:opacity-90 disabled:opacity-50"
                >
                  {t('modInstall.replaceAction')}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingReplace(null)}
                  className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                >
                  {t('fcp.cancel')}
                </button>
              </div>
            </div>
          )}

          {message && (
            <p
              className={`text-[12px] font-medium ${
                message.ok ? 'text-[var(--status-ok)]' : 'text-[var(--status-err)]'
              }`}
            >
              {message.text}
            </p>
          )}

          {logs.length > 0 && (
            <pre className="max-h-32 overflow-y-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-2 font-mono text-[11px] leading-relaxed text-[var(--text-muted)] whitespace-pre-wrap">
              {logs.join('\n')}
            </pre>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-5 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            {t('settings.close')}
          </button>
        </div>
      </div>
    </div>
  );
};
