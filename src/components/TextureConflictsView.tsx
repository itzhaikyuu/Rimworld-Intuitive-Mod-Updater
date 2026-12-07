import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Check, Image, Loader2, RefreshCw, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { desktopApi } from '../utils/desktopApi';
import { DownloadedMod } from '../types/mods';
import { orderWithWinner } from '../utils/texturePrecedence';

interface TextureConflictsViewProps {
  mods: DownloadedMod[];
  activeOrder: string[];
  onSetLoadOrder: (ids: string[]) => void | Promise<void>;
  onOpenModFolder: (folder: string) => void;
}

interface Conflict {
  path: string;
  mods: string[];
}

interface Report {
  conflicts: Conflict[];
  modsScanned: number;
  texturesScanned: number;
  truncated: boolean;
}

interface ConflictEntry {
  folder: string;
  name: string;
  packageId: string;
  /** Index in ModsConfig.xml, or -1 when the mod is not enabled. */
  rank: number;
}

/**
 * Which textures more than one installed mod provides. RimWorld loads the copy
 * from the mod that comes last in the load order, so picking a winner here
 * moves that mod after the others in ModsConfig.xml and changes nothing else.
 */
export const TextureConflictsView: React.FC<TextureConflictsViewProps> = ({
  mods,
  activeOrder,
  onSetLoadOrder,
  onOpenModFolder,
}) => {
  const { t } = useTranslation();
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [enlarged, setEnlarged] = useState<{
    src: string;
    name: string;
    path: string;
  } | null>(null);

  useEffect(() => {
    if (!enlarged) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setEnlarged(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enlarged]);

  const scan = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setReport(await desktopApi.scanTextureConflicts());
    } catch (err) {
      setError((err as Error).message);
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void scan();
  }, [scan]);

  const byFolder = useMemo(
    () =>
      new Map(
        mods.map((mod) => [
          mod.folder,
          { name: mod.name, packageId: mod.packageId.trim().toLowerCase() },
        ])
      ),
    [mods]
  );
  const rankByPackage = useMemo(
    () => new Map(activeOrder.map((id, index) => [id, index])),
    [activeOrder]
  );

  const entriesFor = (conflict: Conflict): ConflictEntry[] =>
    conflict.mods
      .map((folder) => {
        const mod = byFolder.get(folder);
        const packageId = mod?.packageId ?? '';
        return {
          folder,
          name: mod?.name ?? folder,
          packageId,
          rank: packageId ? rankByPackage.get(packageId) ?? -1 : -1,
        };
      })
      // Ascending load order, so the last entry is the copy the game uses.
      .sort((a, b) => {
        if (a.rank < 0 && b.rank < 0) return a.name.localeCompare(b.name);
        if (a.rank < 0) return 1;
        if (b.rank < 0) return -1;
        return a.rank - b.rank;
      });

  const makeWinner = async (entry: ConflictEntry, entries: ConflictEntry[]) => {
    if (pending || entry.rank < 0 || !entry.packageId) return;
    const enabledIds = entries
      .filter((other) => other.packageId && other.rank >= 0)
      .map((other) => other.packageId);
    if (enabledIds.length < 2) return;
    const next = orderWithWinner(activeOrder, entry.packageId, enabledIds);
    if (next === activeOrder) return;
    setPending(entry.packageId);
    try {
      await onSetLoadOrder(next);
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="flex flex-1 flex-col min-h-0 bg-[var(--bg-canvas)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 lg:px-6">
        <div className="flex items-start gap-2.5">
          <Image
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
            aria-hidden="true"
          />
          <div>
            <h2 className="text-[14.5px] font-semibold text-[var(--text-heading)]">
              {t('textureConflicts.title', 'Texture conflicts')}
            </h2>
            <p className="max-w-[70ch] text-[11.5px] leading-snug text-[var(--text-muted)]">
              {t(
                'textureConflicts.subtitle',
                'The mod that loads last supplies the texture. Pick a winner and its mod moves after the others in the load order.'
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void scan()}
          disabled={loading}
          title={t(
            'textureConflicts.rescanTitle',
            'Read the texture folders again'
          )}
          className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {t('textureConflicts.rescan', 'Rescan')}
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading && (
          <div className="flex items-center justify-center gap-2 px-5 py-12 text-[12px] text-[var(--text-muted)]">
            <Loader2
              className="h-4 w-4 animate-spin text-[var(--accent)]"
              aria-hidden="true"
            />
            {t('textureConflicts.scanning', 'Reading texture folders…')}
          </div>
        )}

        {error && (
          <p className="px-5 py-4 text-[12px] text-[var(--status-err)]">{error}</p>
        )}

        {!loading && !error && report && report.conflicts.length === 0 && (
          <p className="px-5 py-10 text-center text-[12px] text-[var(--text-muted)]">
            {t(
              'textureConflicts.empty',
              'No mod ships a texture that another mod also ships.'
            )}
          </p>
        )}

        {!loading && report && report.conflicts.length > 0 && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2 text-[11.5px] text-[var(--text-muted)] lg:px-6">
              <span>
                {t('textureConflicts.results', { count: report.conflicts.length })}
              </span>
              <span>
                {t('textureConflicts.scanned', {
                  count: report.texturesScanned,
                })}
              </span>
            </div>
            {report.truncated && (
              <p className="border-b border-[var(--border-subtle)] px-4 py-2 text-[11.5px] text-[var(--status-warn)] lg:px-6">
                {t(
                  'textureConflicts.truncated',
                  'Partial results — the scan stopped at its texture limit.'
                )}
              </p>
            )}
            <ul className="divide-y divide-[var(--border-subtle)]">
              {report.conflicts.map((conflict) => {
                const entries = entriesFor(conflict);
                const winner = [...entries]
                  .reverse()
                  .find((entry) => entry.rank >= 0);
                const anyEnabled = Boolean(winner);
                return (
                  <li
                    key={conflict.path}
                    className="px-4 py-2.5 lg:px-6"
                  >
                    <p className="break-all font-mono text-[11.5px] text-[var(--text-secondary)]">
                      {conflict.path}
                    </p>
                    <div className="mt-1 space-y-1">
                      {entries.map((entry) => {
                        const isWinner = winner?.packageId === entry.packageId;
                        return (
                          <div
                            key={entry.folder}
                            className="flex flex-wrap items-center gap-2"
                          >
                            <TextureThumbnail
                              folder={entry.folder}
                              relativePath={conflict.path}
                              name={entry.name}
                              onOpen={setEnlarged}
                            />
                            <button
                              type="button"
                              onClick={() => onOpenModFolder(entry.folder)}
                              title={t(
                                'textureConflicts.openFolder',
                                'Open mod folder'
                              )}
                              className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                                isWinner
                                  ? 'border-[var(--accent)]/50 bg-[var(--bg-selected)] text-[var(--accent)]'
                                  : 'border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]'
                              } hover:text-[var(--accent)]`}
                            >
                              {entry.name}
                            </button>
                            {isWinner ? (
                              <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                                <Check className="h-3 w-3" aria-hidden="true" />
                                {t('textureConflicts.winsNow', 'Wins now')}
                              </span>
                            ) : entry.rank < 0 ? (
                              <span className="text-[10.5px] uppercase tracking-wide text-[var(--text-muted)]">
                                {t('textureConflicts.disabled', 'Disabled')}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={pending !== null}
                                onClick={() => void makeWinner(entry, entries)}
                                className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent)] underline underline-offset-2 hover:text-[var(--text-primary)] disabled:opacity-50"
                              >
                                {pending === entry.packageId
                                  ? t('textureConflicts.moving', 'Moving…')
                                  : t('textureConflicts.makeWin', 'Make this win')}
                              </button>
                            )}
                          </div>
                        );
                      })}
                      {!anyEnabled && (
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {t(
                            'textureConflicts.noneEnabled',
                            'None of these mods is enabled, so none of them supplies this texture right now.'
                          )}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {enlarged && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={enlarged.name}
          onClick={() => setEnlarged(null)}
        >
          <div
            className="flex max-h-[92vh] max-w-[92vw] flex-col gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-semibold text-[var(--text-heading)]">
                  {enlarged.name}
                </p>
                <p className="break-all font-mono text-[11px] text-[var(--text-muted)]">
                  {enlarged.path}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEnlarged(null)}
                aria-label={t(
                  'textureConflicts.closePreview',
                  'Close preview'
                )}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={enlarged.src}
              alt={enlarged.name}
              className="max-h-[74vh] max-w-[80vw] object-contain [image-rendering:pixelated]"
            />
          </div>
        </div>
      )}
    </div>
  );
};

interface TexturePreviewData {
  dataUrl: string | null;
  ext: string;
  tooLarge: boolean;
  missing: boolean;
  /** Set when the read itself failed, e.g. the IPC channel is not available. */
  error?: string;
}

/** Same file is usually asked for again after scrolling away and back. */
const previewCache = new Map<string, TexturePreviewData>();
const previewRequests = new Map<string, Promise<TexturePreviewData>>();

function loadTexturePreview(
  folder: string,
  relativePath: string,
  fresh = false
): Promise<TexturePreviewData> {
  const key = `${folder.toLowerCase()}|${relativePath}`;
  if (fresh) previewCache.delete(key);
  else {
    const cached = previewCache.get(key);
    if (cached) return Promise.resolve(cached);
  }
  const pending = previewRequests.get(key);
  if (pending) return pending;
  const request = desktopApi
    .readTexturePreview({ folder, path: relativePath })
    .then((preview) => {
      previewCache.set(key, preview);
      return preview;
    })
    .catch((err: Error) => {
      // A refused or missing channel is not the same as a deleted texture, and
      // the message is the only thing that tells the user which one it is.
      const failed: TexturePreviewData = {
        dataUrl: null,
        ext: relativePath.split('.').pop() ?? '',
        tooLarge: false,
        missing: false,
        error: err.message || 'Unknown error',
      };
      console.warn(`[textures] preview failed for ${folder}/${relativePath}:`, err);
      return failed;
    })
    .finally(() => {
      previewRequests.delete(key);
    });
  previewRequests.set(key, request);
  return request;
}

/**
 * The texture itself, fetched once the row is near the viewport. A conflict
 * list can be long and each preview is a whole image, so nothing is read until
 * the row is on screen; clicking a loaded one opens it at full size.
 */
const TextureThumbnail: React.FC<{
  folder: string;
  relativePath: string;
  name: string;
  onOpen: (preview: { src: string; name: string; path: string }) => void;
}> = ({ folder, relativePath, name, onOpen }) => {
  const { t } = useTranslation();
  const ref = useRef<HTMLButtonElement | null>(null);
  const [inView, setInView] = useState(false);
  const [preview, setPreview] = useState<TexturePreviewData | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '240px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    loadTexturePreview(folder, relativePath, attempt > 0)
      .then((result) => {
        if (!cancelled) setPreview(result);
      })
      .catch(() => {
        if (!cancelled) setPreview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [inView, folder, relativePath, attempt]);

  const ready = preview?.dataUrl ?? null;
  const failed = preview?.error ?? null;
  // The IPC channel only exists once the main process has restarted, so the
  // "no Electron" message means the running build predates this feature.
  const reason = failed
    ? /desktop mode/i.test(failed)
      ? t(
          'textureConflicts.previewNeedsRestart',
          'Restart RIMU to load texture previews'
        )
      : t('textureConflicts.previewFailed', { error: failed })
    : preview
      ? preview.missing
        ? t('textureConflicts.previewMissing', 'File not found')
        : preview.tooLarge
          ? t('textureConflicts.previewTooLarge', 'Too big to preview')
          : t('textureConflicts.previewUnavailable', {
              ext: preview.ext.toUpperCase(),
            })
      : '';

  return (
    <button
      ref={ref}
      type="button"
      onClick={() => {
        if (ready) onOpen({ src: ready, name, path: relativePath });
        else if (failed) setAttempt((value) => value + 1);
      }}
      title={
        ready
          ? t('textureConflicts.enlarge', 'Open larger view')
          : reason
      }
      className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded border bg-[var(--bg-inset)] ${
        ready
          ? 'border-[var(--border-strong)] hover:border-[var(--accent)]'
          : 'border-dashed border-[var(--border-subtle)]'
      }`}
    >
      {ready ? (
        <img
          src={ready}
          alt=""
          draggable={false}
          className="h-full w-full object-contain [image-rendering:pixelated]"
        />
      ) : preview ? (
        <span className="px-1 text-center text-[9px] font-semibold uppercase leading-tight text-[var(--text-muted)]">
          {preview.ext || '—'}
        </span>
      ) : (
        <Loader2
          className="h-3.5 w-3.5 animate-spin text-[var(--text-muted)]"
          aria-hidden="true"
        />
      )}
    </button>
  );
};
