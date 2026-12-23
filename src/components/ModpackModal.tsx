import React, { useEffect, useState } from 'react';
import { AlertTriangle, Github, Loader2, PackageOpen, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { desktopApi } from '../utils/desktopApi';
import type {
  ModpackInstallProgress,
  ModpackInstallResult,
  ModpackSummary,
} from '../types/electron';

/**
 * Confirms a modpack before anything is downloaded, then shows the install's
 * progress. A modpack is only a list of Workshop ids, so the confirmation is
 * about size and game version rather than about running unknown code.
 */

export interface ModpackPreviewState {
  path: string;
  pack: ModpackSummary;
}

interface ModpackModalProps {
  preview: ModpackPreviewState | null;
  progress: ModpackInstallProgress | null;
  result: ModpackInstallResult | null;
  installing: boolean;
  /** Game line RIMU is currently pointed at, e.g. "1.6". */
  currentGameLine?: string;
  /** False when RIMU still uses one shared Mods folder. */
  instanceMode: boolean;
  /** Existing Mods folders whose mods can be copied instead of downloaded. */
  copySources: { label: string; folder: string }[];
  /** Chosen source folder, or '' to download everything. */
  copyFrom: string;
  onChangeCopyFrom: (folder: string) => void;
  /** Keep the current single-install mods as their own instance first. */
  importCurrentSetup: boolean;
  onToggleImportCurrentSetup: (value: boolean) => void;
  onInstall: () => void;
  onDismiss: () => void;
  onStop: () => void;
  onCloseResult: () => void;
  /** Copies the out-of-date copies the import held back. */
  onCopyOutOfDate?: () => void;
  copyingOutOfDate?: boolean;
}

function gameLineOf(version: string): string {
  const match = version.match(/(\d+)\.(\d+)/);
  return match ? `${match[1]}.${match[2]}` : '';
}

export const ModpackModal: React.FC<ModpackModalProps> = ({
  preview,
  progress,
  result,
  installing,
  currentGameLine,
  instanceMode,
  copySources,
  copyFrom,
  onChangeCopyFrom,
  importCurrentSetup,
  onToggleImportCurrentSetup,
  onInstall,
  onDismiss,
  onStop,
  onCloseResult,
  onCopyOutOfDate,
  copyingOutOfDate,
}) => {
  const { t } = useTranslation();
  /** Pack mods that a Collaboration Project repository will supply. */
  const [collabMatches, setCollabMatches] = useState<
    Record<string, { project: string; repo: string }>
  >({});

  useEffect(() => {
    const mods = preview?.pack?.mods ?? [];
    if (mods.length === 0) {
      setCollabMatches({});
      return;
    }
    let cancelled = false;
    void desktopApi
      .collabAvailability(mods)
      .then((result) => {
        if (!cancelled) setCollabMatches(result.matches ?? {});
      })
      .catch(() => {
        if (!cancelled) setCollabMatches({});
      });
    return () => {
      cancelled = true;
    };
  }, [preview?.path, preview?.pack?.id]);

  if (!preview && !result && !installing) return null;

  const pack = preview?.pack;
  const packLine = pack ? gameLineOf(pack.gameVersion) : '';
  const lineMismatch = Boolean(
    packLine && currentGameLine && packLine !== currentGameLine
  );
  // Mods with no Workshop id can never be downloaded, so the warning belongs
  // here, before the user commits to an install, not only in the result.
  const unavailable = pack
    ? pack.mods.filter(
        (mod) => !mod.workshopId && !mod.packageId.startsWith('ludeon.')
      )
    : [];
  // FCP and ESCP mods are fetched from GitHub, so they are not "unavailable":
  // saying they cannot be downloaded would be wrong for most of this list.
  const fromGit = unavailable.filter((mod) => collabMatches[mod.packageId]);
  const notOnWorkshop = unavailable.filter(
    (mod) => !collabMatches[mod.packageId]
  );

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/50 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modpack-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        {result ? (
          <>
            <div className="border-b border-[var(--border-subtle)] px-5 py-3">
              <h2
                id="modpack-title"
                className="break-words text-[14.5px] font-semibold text-[var(--text-heading)]"
              >
                {result.ok
                  ? result.cancelled
                    ? t('modpack.stopped', 'Modpack import stopped')
                    : t('modpack.installed', 'Modpack installed')
                  : t('modpack.failed', 'Modpack could not be installed')}
              </h2>
              <p className="mt-0.5 break-words text-[11.5px] text-[var(--text-muted)]">
                {result.ok
                  ? t('modpack.installedAs', {
                      name:
                        result.instanceName ??
                        t('modpack.defaultName', 'Modpack'),
                    })
                  : result.error}
              </p>
            </div>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-auto px-5 py-4 text-[12px] text-[var(--text-secondary)]">
              {result.ok && (
                <>
                  <p>
                    {t('modpack.summaryDownloaded', {
                      count: result.installed ?? 0,
                    })}
                    {result.copied
                      ? t('modpack.summaryCopied', { count: result.copied })
                      : ''}
                    {result.skipped
                      ? t('modpack.summarySkipped', { count: result.skipped })
                      : ''}
                    {t('modpack.summaryPeriod', '.')}
                  </p>
                  {(result.settings ?? 0) > 0 && (
                    <p>
                      {t('modpack.settingsSaved', {
                        count: result.settings ?? 0,
                      })}
                    </p>
                  )}
                  {result.importedSetupName && (
                    <p>
                      {t('modpack.keptAs', {
                        name: result.importedSetupName,
                      })}
                    </p>
                  )}
                  {(result.outOfDate?.length ?? 0) > 0 && (
                    <div className="space-y-2 rounded border border-[var(--status-err)]/40 bg-[var(--status-err)]/5 px-3 py-2">
                      <p className="break-words font-medium text-[var(--text-primary)]">
                        {t('modpack.outOfDate', {
                          count: result.outOfDate?.length ?? 0,
                        })}
                      </p>
                      <ul className="space-y-0.5">
                        {result.outOfDate?.map((item) => (
                          <li key={item.folder} className="break-words">
                            {item.name}
                            {item.declared
                              ? t('modpack.builtFor', {
                                  version: item.declared,
                                })
                              : ''}
                          </li>
                        ))}
                      </ul>
                      <p className="text-[11px] text-[var(--status-err)]">
                        {t(
                          'modpack.copyRisk',
                          'Copying them may cause issues, since they were not built for this game version.'
                        )}
                      </p>
                      {onCopyOutOfDate && (
                        <button
                          type="button"
                          disabled={copyingOutOfDate}
                          onClick={onCopyOutOfDate}
                          className="inline-flex items-center gap-1.5 rounded border border-[var(--status-err)]/50 px-2.5 py-1 text-[11.5px] font-medium text-[var(--status-err)] hover:bg-[var(--status-err)]/10 disabled:opacity-50"
                        >
                          {copyingOutOfDate
                            ? t('modpack.copying', 'Copying…')
                            : t('modpack.copyAnyway', 'Copy them anyway')}
                        </button>
                      )}
                    </div>
                  )}
                  {(result.notOnWorkshop?.length ?? 0) > 0 && (
                    <div className="space-y-1 rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3 py-2">
                      <p className="font-medium text-[var(--text-primary)]">
                        {t('modpack.notOnWorkshop', {
                          count: result.notOnWorkshop?.length ?? 0,
                        })}
                      </p>
                      <ul className="space-y-0.5">
                        {result.notOnWorkshop?.map((item) => (
                          <li key={item.packageId} className="break-words">
                            {item.name}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {result.warning && (
                    <p className="break-words rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3 py-2 text-[11.5px] text-[var(--text-primary)]">
                      {result.warning}
                    </p>
                  )}
                  {(result.failed?.length ?? 0) > 0 && (
                    <div className="space-y-1 rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3 py-2">
                      <p className="font-medium text-[var(--text-primary)]">
                        {t('modpack.failedCount', {
                          count: result.failed?.length ?? 0,
                        })}
                      </p>
                      <ul className="space-y-0.5">
                        {result.failed?.map((item) => (
                          <li key={`${item.name}-${item.error}`} className="break-words">
                            {item.name} — {item.error}
                          </li>
                        ))}
                      </ul>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {t(
                          'modpack.loadOrderNote',
                          'The load order still includes everything that did install.'
                        )}
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="flex items-center justify-end border-t border-[var(--border-subtle)] px-5 py-3">
              <button
                type="button"
                autoFocus
                onClick={onCloseResult}
                className="rounded bg-[var(--accent)] px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
              >
                {t('modpack.done', 'Done')}
              </button>
            </div>
          </>
        ) : installing ? (
          <>
            <div className="border-b border-[var(--border-subtle)] px-5 py-3">
              <h2
                id="modpack-title"
                className="flex items-center gap-2 break-words text-[14.5px] font-semibold text-[var(--text-heading)]"
              >
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--accent)]" aria-hidden="true" />
                {t('modpack.installing', {
                  name: pack?.name ?? t('modpack.genericPack', 'modpack'),
                })}
              </h2>
              <p className="mt-0.5 break-words text-[11.5px] text-[var(--text-muted)]">
                {progress?.log ??
                  t(
                    'modpack.preparing',
                    'Preparing the instance and the download list...'
                  )}
              </p>
            </div>
            <div className="space-y-2 px-5 py-4">
              <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-inset)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
                  style={{ width: `${Math.max(2, progress?.percent ?? 0)}%` }}
                />
              </div>
              <p className="text-[11.5px] text-[var(--text-secondary)]">
                {progress && progress.total > 0
                  ? t('modpack.progress', {
                      index: Math.min(progress.index || 1, progress.total),
                      total: progress.total,
                    })
                  : t('modpack.starting', 'Starting...')}
                {progress?.modName ? ` · ${progress.modName}` : ''}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {t(
                  'modpack.sequentialNote',
                  'Downloads run one at a time through SteamCMD. Stopping keeps the mods already installed.'
                )}
              </p>
            </div>
            <div className="flex items-center justify-end border-t border-[var(--border-subtle)] px-5 py-3">
              <button
                type="button"
                onClick={onStop}
                className="rounded border border-[var(--border-strong)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                {t('modpack.stopAfter', 'Stop after this mod')}
              </button>
            </div>
          </>
        ) : (
          pack && (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3">
                <div className="min-w-0">
                  <h2
                    id="modpack-title"
                    className="break-words text-[14.5px] font-semibold text-[var(--text-heading)]"
                  >
                    {pack.name}
                  </h2>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    {pack.version && (
                      <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-1.5 py-0.5 font-mono">
                        v{pack.version}
                      </span>
                    )}
                    {pack.gameVersion && (
                      <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-1.5 py-0.5">
                        {t('modpack.rimWorldLine', {
                          line: gameLineOf(pack.gameVersion) || pack.gameVersion,
                        })}
                      </span>
                    )}
                    <span>
                      {t('modpack.modCount', { count: pack.mods.length })}
                    </span>
                    {pack.author && (
                      <span>{t('modpack.byAuthor', { author: pack.author })}</span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onDismiss}
                  aria-label={t('settings.close', 'Close')}
                  className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-2 overflow-auto px-5 py-4">
                {pack.description && (
                  <p className="whitespace-pre-line break-words text-[12px] leading-relaxed text-[var(--text-secondary)]">
                    {pack.description}
                  </p>
                )}
                {lineMismatch && (
                  <p className="flex items-start gap-1.5 break-words rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3 py-2 text-[11.5px] text-[var(--text-primary)]">
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warn)]"
                      aria-hidden="true"
                    />
                    {t('modpack.lineMismatch', {
                      pack: packLine,
                      current: currentGameLine,
                    })}
                  </p>
                )}
                {fromGit.length > 0 && (
                  <div className="space-y-1 rounded border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3 py-2">
                    <p className="flex items-start gap-1.5 break-words text-[11.5px] font-medium text-[var(--text-primary)]">
                      <Github
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                        aria-hidden="true"
                      />
                      {t('modpack.previewFromGit', {
                        count: fromGit.length,
                        defaultValue:
                          '{{count}} mods come from FCP/ESCP on GitHub and will be installed from there:',
                      })}
                    </p>
                    <ul className="space-y-0.5 pl-5 text-[11.5px] text-[var(--text-secondary)]">
                      {fromGit.map((item) => (
                        <li key={item.packageId} className="break-words">
                          {item.name || item.packageId}
                          <span className="ml-1 text-[var(--text-muted)]">
                            {collabMatches[item.packageId]?.repo}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {t(
                        'modpack.previewFromGitHint',
                        'They are cloned into the new instance while the rest downloads. Git has to be installed.'
                      )}
                    </p>
                  </div>
                )}
                {notOnWorkshop.length > 0 && (
                  <div className="space-y-1 rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3 py-2">
                    <p className="flex items-start gap-1.5 break-words text-[11.5px] font-medium text-[var(--text-primary)]">
                      <AlertTriangle
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warn)]"
                        aria-hidden="true"
                      />
                      {t('modpack.previewNotOnWorkshop', {
                        count: notOnWorkshop.length,
                      })}
                    </p>
                    <ul className="space-y-0.5 pl-5 text-[11.5px] text-[var(--text-secondary)]">
                      {notOnWorkshop.map((item) => (
                        <li key={item.packageId} className="break-words">
                          {item.name || item.packageId}
                        </li>
                      ))}
                    </ul>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {t(
                        'modpack.previewNotOnWorkshopHint',
                        'Turn on “Reuse mods I already have” and pick a folder that contains them, or they will be left out.'
                      )}
                    </p>
                  </div>
                )}
                {copySources.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="flex items-start gap-2 text-[11.5px] text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={Boolean(copyFrom)}
                        onChange={(e) =>
                          onChangeCopyFrom(
                            e.target.checked ? copySources[0].folder : ''
                          )
                        }
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                      />
                      <span className="min-w-0 break-words">
                        {t(
                          'modpack.reuse',
                          'Reuse mods I already have instead of downloading them'
                        )}
                      </span>
                    </label>
                    {copyFrom && (
                      <>
                        <select
                          value={copyFrom}
                          onChange={(e) => onChangeCopyFrom(e.target.value)}
                          aria-label={t(
                            'modpack.reuseAria',
                            'Folder to reuse mods from'
                          )}
                          className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--text-primary)]"
                        >
                          {copySources.map((source) => (
                            <option key={source.folder} value={source.folder}>
                              {source.label}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {t(
                            'modpack.reuseHint',
                            'Only mods this pack lists are copied, and only when they are not built for a newer RimWorld version than the pack targets.'
                          )}
                        </p>
                      </>
                    )}
                  </div>
                )}
                {!instanceMode && (
                  <div className="space-y-2 rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3 py-2">
                    <p className="break-words text-[11.5px] text-[var(--text-primary)]">
                      {t(
                        'modpack.singleFolderBefore',
                        'RIMU is using your single Mods folder right now. Importing a modpack switches RIMU to'
                      )}{' '}
                      <strong>{t('modpack.instanceMode', 'instance mode')}</strong>
                      {t(
                        'modpack.singleFolderAfter',
                        ', so the pack gets its own Mods folder and load order. Your game’s Mods folder is left exactly as it is.'
                      )}
                    </p>
                    <label className="flex items-start gap-2 text-[11.5px] text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={importCurrentSetup}
                        onChange={(e) =>
                          onToggleImportCurrentSetup(e.target.checked)
                        }
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                      />
                      <span className="min-w-0 break-words">
                        {t(
                          'modpack.importCurrent',
                          'Also copy my current mods into an instance of their own, so I can switch back to them later'
                        )}
                      </span>
                    </label>
                  </div>
                )}
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  {t(
                    'modpack.importHint',
                    'Import creates an instance from the Workshop through SteamCMD, so only missing mods download and no files travel inside the modpack.'
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
                <button
                  type="button"
                  onClick={onDismiss}
                  className="text-[11.5px] text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline"
                >
                  {t('modpack.cancel', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={onInstall}
                  className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                >
                  <PackageOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('modpack.install', 'Install modpack')}
                </button>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
};
