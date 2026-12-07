import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Info,
  Loader2,
  RotateCcw,
  ScanSearch,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { desktopApi } from '../utils/desktopApi';
import type { DownloadedMod } from '../types/mods';

type Scope = 'all' | 'active';
type MaxSize = 0 | 512 | 1024 | 2048;

interface OptimizerScan {
  files: number;
  pngBytes: number;
  existingDds: number;
  tooSmall: number;
  convertible: number;
}

interface OptimizeResult {
  converted: number;
  skipped: number;
  bytesBefore: number;
  bytesAfter: number;
  errors: string[];
}

const MAX_SIZES: MaxSize[] = [0, 2048, 1024, 512];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

interface TextureOptimizerViewProps {
  mods: DownloadedMod[];
  /** Detected game version, e.g. "1.7.2560". Drives the 1.7 notice. */
  gameVersion?: string;
}

/** True for 1.7 and later, where the game compresses mod textures by itself. */
function compressesByItself(gameVersion?: string): boolean {
  const match = /^\s*\d+\.(\d+)/.exec(gameVersion ?? '');
  return match ? Number(match[1]) >= 7 : false;
}

/**
 * Bath texture conversion, laid out like the rest of RIMU: a header with the
 * actions, one thin strip of options, then the numbers the scan produced.
 */
export const TextureOptimizerView: React.FC<TextureOptimizerViewProps> = ({
  mods,
  gameVersion,
}) => {
  const { t } = useTranslation();
  const selfCompressing = compressesByItself(gameVersion);
  const [scope, setScope] = useState<Scope>('active');
  const [maxSize, setMaxSize] = useState<MaxSize>(0);
  const [forceReencode, setForceReencode] = useState(false);
  const [backupOriginals, setBackupOriginals] = useState(true);
  const [busy, setBusy] = useState<
    'scan' | 'run' | 'rollback' | 'cache' | null
  >(null);
  const [scan, setScan] = useState<OptimizerScan | null>(null);
  const [scannedAt, setScannedAt] = useState<string | null>(null);
  // The settings the visible numbers were measured with. Changing any of them
  // makes those numbers stale.
  const [scanFor, setScanFor] = useState<{
    scope: Scope;
    maxSize: MaxSize;
    forceReencode: boolean;
  } | null>(null);
  const [result, setResult] = useState<OptimizeResult | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const folders = useMemo(
    () =>
      mods
        .filter((mod) => (scope === 'active' ? mod.enabled : true))
        .map((mod) => mod.folder),
    [mods, scope]
  );

  useEffect(() => {
    const dispose = window.electronAPI?.onOptimizeProgress?.((event) =>
      setProgress({ done: event.done, total: event.total })
    );
    return () => dispose?.();
  }, []);

  // A saved scan stays on screen only while the options still match it.
  useEffect(() => {
    if (
      scanFor &&
      scanFor.scope === scope &&
      scanFor.maxSize === maxSize &&
      scanFor.forceReencode === forceReencode
    ) {
      return;
    }
    setScan(null);
    setScannedAt(null);
    setResult(null);
  }, [scope, maxSize, forceReencode, scanFor]);

  // Show the last scan on open instead of an empty page. The main process
  // keeps it in the user data folder and drops it when the files change.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const saved = await desktopApi.lastTextureOptimizerScan();
        if (!alive || !saved) return;
        setScope(saved.scope);
        setMaxSize(saved.maxSize as MaxSize);
        setForceReencode(saved.forceReencode);
        setScan(saved.scan);
        setScannedAt(saved.scannedAt || null);
        setScanFor({
          scope: saved.scope,
          maxSize: saved.maxSize as MaxSize,
          forceReencode: saved.forceReencode,
        });
      } catch {
        // Nothing saved yet is the normal first-run state.
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const runScan = async () => {
    setBusy('scan');
    setError(null);
    setNotice(null);
    try {
      const next = await desktopApi.scanTexturesForOptimizer({
        folders,
        forceReencode,
        maxSize,
        scope,
      });
      setScan(next);
      setScannedAt(new Date().toISOString());
      setScanFor({ scope, maxSize, forceReencode });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const runOptimize = async () => {
    setBusy('run');
    setError(null);
    setNotice(null);
    setResult(null);
    setProgress({ done: 0, total: 0 });
    try {
      setResult(
        await desktopApi.optimizeTextures({
          folders,
          forceReencode,
          maxSize,
          backupOriginals,
        })
      );
      setScan(null);
      setScannedAt(null);
      setScanFor(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const runRollback = async () => {
    setBusy('rollback');
    setError(null);
    setNotice(null);
    try {
      const undone = await desktopApi.rollbackTextureOptimization();
      setNotice(
        t('optimizer.rollbackDone', {
          removed: undone.removed,
          restored: undone.restored,
          defaultValue:
            'Removed {{removed}} DDS files and restored {{restored}} originals.',
        })
      );
      setScan(null);
      setScannedAt(null);
      setScanFor(null);
      setResult(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const resetCache = async () => {
    setBusy('cache');
    setError(null);
    setNotice(null);
    try {
      const outcome = await desktopApi.resetGameTextureCache();
      if (outcome.errors.length > 0) setError(outcome.errors.join(' · '));
      setNotice(
        outcome.moved.length > 0
          ? t('optimizer.cacheDone', {
              items: outcome.moved.join(' and '),
              defaultValue: '{{items}} moved to the Recycle Bin.',
            })
          : t(
              'optimizer.cacheNothing',
              'No TextureCache or ShaderCache was found next to the game data.'
            )
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const segment = (active: boolean) =>
    `px-2 py-1 rounded text-[11.5px] font-medium transition-colors ${
      active
        ? 'bg-[var(--bg-selected)] text-[var(--accent)]'
        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
    }`;

  const toggleChip = (active: boolean) =>
    `inline-flex items-center gap-1 px-2 py-1 rounded border text-[11.5px] font-medium transition-colors ${
      active
        ? 'border-[var(--accent)]/50 bg-[var(--bg-selected)] text-[var(--accent)]'
        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
    }`;

  const savings =
    result && result.bytesBefore > 0
      ? Math.max(0, result.bytesBefore - result.bytesAfter)
      : 0;
  const running = busy === 'run' && progress.total > 0;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 lg:px-6">
        <div className="min-w-0">
          <h2 className="font-display text-[15px] font-semibold text-[var(--text-heading)]">
            {t('optimizer.title', 'Texture Optimizer')}
          </h2>
          <p className="text-[11.5px] text-[var(--text-muted)]">
            {t(
              'optimizer.subtitle',
              'Converts PNG textures to DDS so the game loads them without decoding at startup.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void runScan()}
            disabled={busy !== null || folders.length === 0}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
          >
            {busy === 'scan' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t('optimizer.scan', 'Scan')}
          </button>
          <button
            type="button"
            onClick={() => void runRollback()}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
          >
            {busy === 'rollback' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t('optimizer.rollback', 'Rollback')}
          </button>
          <button
            type="button"
            onClick={() => void runOptimize()}
            disabled={busy !== null || folders.length === 0}
            className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-50"
          >
            {busy === 'run' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t('optimizer.start', 'Optimize')}
          </button>
        </div>
      </div>

      {/* Options: one strip, segmented like the rest of the app. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-[11.5px] text-[var(--text-muted)] lg:px-6">
        <span className="inline-flex items-center gap-1">
          {t('optimizer.scope', 'Scope')}
          <span className="inline-flex items-center gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5">
            <button
              type="button"
              className={segment(scope === 'all')}
              aria-pressed={scope === 'all'}
              onClick={() => setScope('all')}
            >
              {t('optimizer.scopeAll', 'All mods')}
            </button>
            <button
              type="button"
              className={segment(scope === 'active')}
              aria-pressed={scope === 'active'}
              onClick={() => setScope('active')}
            >
              {t('optimizer.scopeActive', 'Active only')}
            </button>
          </span>
          <span className="tabular-nums">
            {t('optimizer.modCount', {
              count: folders.length,
              defaultValue: '{{count}} mods',
            })}
          </span>
        </span>

        <span className="inline-flex items-center gap-1">
          {t('optimizer.maxSize', 'Max size')}
          <span className="inline-flex items-center gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5">
            {MAX_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                className={segment(maxSize === size)}
                aria-pressed={maxSize === size}
                onClick={() => setMaxSize(size)}
              >
                {size === 0 ? t('optimizer.noLimit', 'No limit') : `${size}px`}
              </button>
            ))}
          </span>
        </span>

        <button
          type="button"
          className={toggleChip(forceReencode)}
          aria-pressed={forceReencode}
          onClick={() => setForceReencode((v) => !v)}
        >
          {forceReencode && <Check className="h-3 w-3" aria-hidden="true" />}
          {t('optimizer.forceReencode', 'Re-encode existing DDS')}
        </button>
        <button
          type="button"
          className={toggleChip(backupOriginals)}
          aria-pressed={backupOriginals}
          onClick={() => setBackupOriginals((v) => !v)}
        >
          {backupOriginals && <Check className="h-3 w-3" aria-hidden="true" />}
          {t('optimizer.backupOriginals', 'Back up source PNG')}
        </button>

        <button
          type="button"
          onClick={() => void resetCache()}
          disabled={busy !== null}
          title={t(
            'optimizer.resetCacheHint',
            'Sends RimWorld’s TextureCache and ShaderCache to the Recycle Bin; the game rebuilds them on the next start.'
          )}
          className="ml-auto inline-flex items-center gap-1 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
        >
          {busy === 'cache' ? (
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          ) : (
            <Trash2 className="h-3 w-3" aria-hidden="true" />
          )}
          {t('optimizer.resetCache', 'Reset game texture cache')}
        </button>
      </div>

      {selfCompressing && (
        <div className="flex items-start gap-2 border-b border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-4 py-2 text-[11.5px] leading-snug text-[var(--text-primary)] lg:px-6">
          <Info
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warn)]"
            aria-hidden="true"
          />
          <p>
            {t('optimizer.v17Notice', { version: gameVersion })}
          </p>
        </div>
      )}

      {running && (
        <div className="h-0.5 w-full bg-[var(--bg-inset)]">
          <div
            className="h-full bg-[var(--accent)] transition-[width]"
            style={{
              width: `${Math.round((progress.done / progress.total) * 100)}%`,
            }}
          />
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 lg:px-6">
        {!scan && !result && !running ? (
          <div className="mx-auto mt-4 max-w-md rounded-lg border border-dashed border-[var(--border-strong)] px-5 py-7 text-center">
            <ScanSearch
              className="mx-auto h-6 w-6 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <p className="mt-2 text-[13px] font-medium text-[var(--text-heading)]">
              {t('optimizer.emptyTitle', 'Nothing measured yet')}
            </p>
            <p className="mt-1 text-[11.5px] leading-snug text-[var(--text-muted)]">
              {t(
                'optimizer.emptyBody',
                'Scan reads every PNG in the selected mods and reports what can be converted, changing nothing. Optimize does the conversion in one pass.'
              )}
            </p>
            <button
              type="button"
              onClick={() => void runScan()}
              disabled={busy !== null || folders.length === 0}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
            >
              {busy === 'scan' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {t('optimizer.scan', 'Scan')}
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(scan
                ? [
                    {
                      label: t('optimizer.tileConvertible', 'Can convert'),
                      value: scan.convertible.toLocaleString(),
                    },
                    {
                      label: t('optimizer.tilePng', 'PNG size'),
                      value: formatBytes(scan.pngBytes),
                    },
                    {
                      label: t('optimizer.tileSkipped', 'Left as is'),
                      value: scan.tooSmall.toLocaleString(),
                    },
                    {
                      label: t('optimizer.tileDds', 'Existing DDS'),
                      value: scan.existingDds.toLocaleString(),
                    },
                  ]
                : [
                    {
                      label: t('optimizer.tileConverted', 'Converted'),
                      value: (result?.converted ?? 0).toLocaleString(),
                    },
                    {
                      label: t('optimizer.tileSaving', 'Saved'),
                      value: formatBytes(savings),
                    },
                    {
                      label: t('optimizer.tileSkipped', 'Left as is'),
                      value: (result?.skipped ?? 0).toLocaleString(),
                    },
                    {
                      label: t('optimizer.tileErrors', 'Errors'),
                      value: (result?.errors.length ?? 0).toLocaleString(),
                    },
                  ]
              ).map((tile) => (
                <div
                  key={tile.label}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
                >
                  <p className="text-[10.5px] uppercase tracking-wide text-[var(--text-muted)]">
                    {tile.label}
                  </p>
                  <p className="font-display text-[17px] font-semibold tabular-nums text-[var(--text-heading)]">
                    {tile.value}
                  </p>
                </div>
              ))}
            </div>

            {scan && (
              <p className="mt-2 text-[11.5px] text-[var(--text-muted)]">
                {scannedAt && (
                  <span className="tabular-nums">
                    {t('optimizer.scannedAt', {
                      when: new Date(scannedAt).toLocaleString(),
                      defaultValue: 'Last scan: {{when}}.',
                    })}{' '}
                  </span>
                )}
                {t(
                  'optimizer.scanNote',
                  'Textures under 64 px, or with sides that are not a multiple of 4, are left alone. Rollback removes only the DDS files this tool wrote.'
                )}
              </p>
            )}
          </>
        )}

        {running && (
          <p className="mt-2 text-[11.5px] tabular-nums text-[var(--text-muted)]">
            {progress.done} / {progress.total}
          </p>
        )}

        {result && (
          <div className="mt-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[12px]">
            <p className="flex items-start gap-1.5 text-[var(--text-primary)]">
              <Check
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-ok)]"
                aria-hidden="true"
              />
              <span>
                {t('optimizer.result', {
                  converted: result.converted,
                  skipped: result.skipped,
                  saved: formatBytes(savings),
                  defaultValue:
                    'Converted {{converted}} textures, skipped {{skipped}}. That is {{saved}} less to read.',
                })}
              </span>
            </p>
            {result.errors.length > 0 && (
              <ul className="mt-1.5 space-y-0.5 border-t border-[var(--border-subtle)] pt-1.5 font-mono text-[11px] text-[var(--status-err)]">
                {result.errors.slice(0, 8).map((line) => (
                  <li key={line} className="break-words">
                    {line}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {notice && !result && (
          <p className="mt-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[12px] text-[var(--text-muted)]">
            {notice}
          </p>
        )}
        {error && (
          <p className="mt-3 rounded-md border border-[var(--status-err)]/40 bg-[var(--status-err)]/10 px-3 py-2 text-[12px] text-[var(--status-err)]">
            {error}
          </p>
        )}
      </div>
    </div>
  );
};
