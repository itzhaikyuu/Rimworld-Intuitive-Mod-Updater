import React from 'react';
import { AlertTriangle, Loader2, PackageOpen, X } from 'lucide-react';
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
  if (!preview && !result && !installing) return null;

  const pack = preview?.pack;
  const packLine = pack ? gameLineOf(pack.gameVersion) : '';
  const lineMismatch = Boolean(
    packLine && currentGameLine && packLine !== currentGameLine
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
                    ? 'Modpack import stopped'
                    : 'Modpack installed'
                  : 'Modpack could not be installed'}
              </h2>
              <p className="mt-0.5 break-words text-[11.5px] text-[var(--text-muted)]">
                {result.ok
                  ? `“${result.instanceName ?? 'Modpack'}” is now one of your instances.`
                  : result.error}
              </p>
            </div>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-auto px-5 py-4 text-[12px] text-[var(--text-secondary)]">
              {result.ok && (
                <>
                  <p>
                    {result.installed ?? 0} mods downloaded
                    {result.copied ? `, ${result.copied} copied from disk` : ''}
                    {result.skipped ? `, ${result.skipped} already installed` : ''}.
                  </p>
                  {result.importedSetupName && (
                    <p>
                      Your previous mods are kept as the “
                      {result.importedSetupName}” instance.
                    </p>
                  )}
                  {(result.outOfDate?.length ?? 0) > 0 && (
                    <div className="space-y-2 rounded border border-[var(--status-err)]/40 bg-[var(--status-err)]/5 px-3 py-2">
                      <p className="break-words font-medium text-[var(--text-primary)]">
                        {result.outOfDate?.length} mod
                        {result.outOfDate?.length === 1 ? ' is' : 's are'} out of
                        date in that folder, so a fresh copy was not available.
                        They were left out.
                      </p>
                      <ul className="space-y-0.5">
                        {result.outOfDate?.map((item) => (
                          <li key={item.folder} className="break-words">
                            {item.name}
                            {item.declared
                              ? ` — built for RimWorld ${item.declared}`
                              : ''}
                          </li>
                        ))}
                      </ul>
                      <p className="text-[11px] text-[var(--status-err)]">
                        Copying them may cause issues, since they were not built
                        for this game version.
                      </p>
                      {onCopyOutOfDate && (
                        <button
                          type="button"
                          disabled={copyingOutOfDate}
                          onClick={onCopyOutOfDate}
                          className="inline-flex items-center gap-1.5 rounded border border-[var(--status-err)]/50 px-2.5 py-1 text-[11.5px] font-medium text-[var(--status-err)] hover:bg-[var(--status-err)]/10 disabled:opacity-50"
                        >
                          {copyingOutOfDate ? 'Copying…' : 'Copy them anyway'}
                        </button>
                      )}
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
                        {result.failed?.length} mod
                        {result.failed?.length === 1 ? '' : 's'} could not be
                        downloaded:
                      </p>
                      <ul className="space-y-0.5">
                        {result.failed?.map((item) => (
                          <li key={`${item.name}-${item.error}`} className="break-words">
                            {item.name} — {item.error}
                          </li>
                        ))}
                      </ul>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        The load order still includes everything that did install.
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
                Done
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
                Installing “{pack?.name ?? 'modpack'}”
              </h2>
              <p className="mt-0.5 break-words text-[11.5px] text-[var(--text-muted)]">
                {progress?.log ??
                  'Preparing the instance and the download list...'}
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
                  ? `Mod ${Math.min(progress.index || 1, progress.total)} of ${progress.total}`
                  : 'Starting...'}
                {progress?.modName ? ` · ${progress.modName}` : ''}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Downloads run one at a time through SteamCMD. Stopping keeps the
                mods already installed.
              </p>
            </div>
            <div className="flex items-center justify-end border-t border-[var(--border-subtle)] px-5 py-3">
              <button
                type="button"
                onClick={onStop}
                className="rounded border border-[var(--border-strong)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Stop after this mod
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
                        RimWorld {gameLineOf(pack.gameVersion) || pack.gameVersion}
                      </span>
                    )}
                    <span>
                      {pack.mods.length} mod{pack.mods.length === 1 ? '' : 's'}
                    </span>
                    {pack.author && <span>by {pack.author}</span>}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onDismiss}
                  aria-label="Close"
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
                    This pack is built for RimWorld {packLine}, and RIMU is set up
                    for {currentGameLine}. Mods that are not built for your
                    version may not load.
                  </p>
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
                        Reuse mods I already have instead of downloading them
                      </span>
                    </label>
                    {copyFrom && (
                      <>
                        <select
                          value={copyFrom}
                          onChange={(e) => onChangeCopyFrom(e.target.value)}
                          aria-label="Folder to reuse mods from"
                          className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--text-primary)]"
                        >
                          {copySources.map((source) => (
                            <option key={source.folder} value={source.folder}>
                              {source.label}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Only mods this pack lists are copied, and only when
                          they are not built for a newer RimWorld version than
                          the pack targets.
                        </p>
                      </>
                    )}
                  </div>
                )}
                {!instanceMode && (
                  <div className="space-y-2 rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3 py-2">
                    <p className="break-words text-[11.5px] text-[var(--text-primary)]">
                      RIMU is using your single Mods folder right now. Importing a
                      modpack switches RIMU to <strong>instance mode</strong>, so the
                      pack gets its own Mods folder and load order. Your game’s Mods
                      folder is left exactly as it is.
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
                        Also copy my current mods into an instance of their own, so
                        I can switch back to them later
                      </span>
                    </label>
                  </div>
                )}
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  Import creates an instance from the Workshop through SteamCMD,
                  so only missing mods download and no files travel inside the
                  modpack.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
                <button
                  type="button"
                  onClick={onDismiss}
                  className="text-[11.5px] text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={onInstall}
                  className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                >
                  <PackageOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Install modpack
                </button>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
};
