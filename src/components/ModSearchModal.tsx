import React, { useState } from 'react';
import { FileSearch, Loader2, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { desktopApi } from '../utils/desktopApi';

interface ModSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Right-click style action: open the owning mod folder on disk. */
  onOpenModFolder: (folder: string) => void;
}

interface Match {
  folder: string;
  file: string;
  line: number;
  text: string;
}

/**
 * Search the text of every installed mod. Read-only: this only ever reads
 * files, so it is safe to leave open while the list is being edited.
 */
export const ModSearchModal: React.FC<ModSearchModalProps> = ({
  isOpen,
  onClose,
  onOpenModFolder,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [scannedFiles, setScannedFiles] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const runSearch = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const term = query.trim();
    if (term.length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const result = await desktopApi.searchModsText(term);
      setMatches(result.matches);
      setScannedFiles(result.scannedFiles);
      setTruncated(result.truncated);
    } catch (err) {
      setError((err as Error).message);
      setMatches(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mod-search-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="flex items-start gap-2.5">
            <FileSearch
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
              aria-hidden="true"
            />
            <div>
              <h2
                id="mod-search-title"
                className="text-[14.5px] font-semibold text-[var(--text-heading)]"
              >
                {t('modSearch.title', 'Search inside mods')}
              </h2>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                {t(
                  'modSearch.subtitle',
                  'Find a def, patch or setting across every installed mod. Read-only.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('modSearch.closeAria', 'Close mod search')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(event) => void runSearch(event)}
          className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-3"
        >
          <input
            type="text"
            value={query}
            autoFocus
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t(
              'modSearch.placeholder',
              'e.g. defName, ThingDef, a patch class'
            )}
            className="min-w-0 flex-1 rounded border border-[var(--border-strong)] bg-[var(--bg-inset)] px-3 py-1.5 font-mono text-[12px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={query.trim().length < 2 || loading}
            className="rounded bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {t('modSearch.search', 'Search')}
          </button>
        </form>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && (
            <div className="flex items-center justify-center gap-2 px-5 py-12 text-[12px] text-[var(--text-muted)]">
              <Loader2
                className="h-4 w-4 animate-spin text-[var(--accent)]"
                aria-hidden="true"
              />
              {t('modSearch.searching', 'Reading mod files…')}
            </div>
          )}

          {error && (
            <p className="px-5 py-4 text-[12px] text-[var(--status-err)]">{error}</p>
          )}

          {!loading && !error && matches === null && (
            <p className="px-5 py-8 text-center text-[12px] text-[var(--text-muted)]">
              {t('modSearch.hint', 'Type at least 2 characters, then press Enter.')}
            </p>
          )}

          {!loading && !error && matches !== null && matches.length === 0 && (
            <p className="px-5 py-8 text-center text-[12px] text-[var(--text-muted)]">
              {t('modSearch.empty', 'Nothing matched. Try a longer or different term.')}
            </p>
          )}

          {!loading && matches !== null && matches.length > 0 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-2 text-[11.5px] text-[var(--text-muted)]">
                <span>
                  {t('modSearch.results', { count: matches.length })} ·{' '}
                  {t('modSearch.scanned', { count: scannedFiles })}
                </span>
                {truncated && (
                  <span className="text-[var(--status-warn)]">
                    {t(
                      'modSearch.truncated',
                      'Partial results — the scan stopped at its limit.'
                    )}
                  </span>
                )}
              </div>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {matches.map((match) => (
                  <li
                    key={`${match.folder}/${match.file}:${match.line}`}
                    className="px-5 py-2.5"
                  >
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-[12px] font-medium text-[var(--text-heading)]">
                        {match.folder}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {match.file}:{match.line}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenModFolder(match.folder)}
                        className="ml-auto rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--accent)]"
                      >
                        {t('modSearch.openFolder', 'Open mod folder')}
                      </button>
                    </div>
                    <p className="mt-1 break-all font-mono text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                      {match.text}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
