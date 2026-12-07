import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Loader2,
  Package,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { desktopApi } from '../utils/desktopApi';
import {
  applyVote,
  nextVote,
  scoreOf,
  sortEntries,
  type RegistryVote,
} from '../utils/registryVotes';
import type { ModpackSummary } from '../types/electron';

/**
 * The shared modpack list.
 *
 * Everything lives in one GitHub repository: packs are filed there by its own
 * workflow from submission issues, and votes are reactions on those issues,
 * counted into the index by that workflow. There is no server, and RIMU only
 * reads; a vote is cast with the user's own GitHub token.
 *
 * Importing goes through the normal modpack confirmation, so nothing downloads
 * until the list has been read and checked.
 */

interface SharedPacksModalProps {
  isOpen: boolean;
  /** GitHub `owner/repo` already resolved to the built-in list when unset. */
  registryRepo: string;
  /** `inline` fills the page it is put in instead of covering the window. */
  variant?: 'modal' | 'inline';
  onClose: () => void;
  onImported?: (preview: { path: string; pack: ModpackSummary }) => void;
}

interface Entry {
  name: string;
  author: string;
  version: string;
  gameVersion: string;
  description: string;
  mods: number;
  file: string;
  url: string;
  updatedAt: string;
  issue: number;
  up: number;
  down: number;
  /** Small `data:image/...` picture, when the author gave one. */
  thumbnail?: string;
}

export const SharedPacksModal: React.FC<SharedPacksModalProps> = ({
  isOpen,
  registryRepo,
  variant = 'modal',
  onClose,
  onImported,
}) => {
  const inline = variant === 'inline';
  const { t } = useTranslation();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'top' | 'new'>('top');
  const [importing, setImporting] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  /** Why the vote counts are not what GitHub currently holds. */
  const [votesNote, setVotesNote] = useState<{
    text: string;
    /** True when the counts came from the index instead of the issues. */
    stale: boolean;
  } | null>(null);
  /** Counts and the account's own vote, per pack file, read from GitHub. */
  const [votes, setVotes] = useState<
    Record<string, { up: number; down: number; myVote: RegistryVote }>
  >({});
  const [voting, setVoting] = useState<string | null>(null);
  /** Description and picture read from a pack's own document, per pack file. */
  const [packInfo, setPackInfo] = useState<
    Record<string, { description?: string; thumbnail?: string }>
  >({});

  const load = async () => {
    setLoading(true);
    setError(null);
    setVotesNote(null);
    try {
      const result = await desktopApi.listSharedModpacks();
      setEntries(result.entries);
      setError(result.ok ? null : (result.error ?? null));

      // A pack accepted before the index carried a description or picture still
      // has both inside its own document. A few are read directly per visit,
      // which fills their cards without waiting for an index rebuild.
      const missingCards = result.entries
        .filter((entry) => !entry.thumbnail || !entry.description)
        .slice(0, 12);
      void Promise.all(
        missingCards.map(async (entry) => {
          const info = await desktopApi.fetchPackInfo(entry.url);
          if (!info.ok) return;
          setPackInfo((all) => ({ ...all, [entry.file]: info }));
        })
      );

      // Counts come from the issues, not from the index: the index is written by
      // the repository workflow every half hour and is stale the moment anyone
      // votes. If the token is missing or GitHub refuses, the rows fall back to
      // the index counts and pressing a button reports the problem.
      const issues = result.entries
        .filter((entry) => entry.issue > 0)
        .map((entry) => entry.issue)
        .slice(0, 30);
      if (issues.length > 0) {
        const counts = await desktopApi.sharedVotes(issues);
        if (counts.ok && counts.votes) {
          const byFile: Record<
            string,
            { up: number; down: number; myVote: RegistryVote }
          > = {};
          for (const entry of result.entries) {
            const found = counts.votes[entry.issue];
            if (found) byFile[entry.file] = found;
          }
          setVotes(byFile);
          if (counts.note) setVotesNote({ text: counts.note, stale: false });
        } else {
          setVotes({});
          setVotesNote({
            text:
              counts.error ??
              'GitHub did not say why the votes could not be read.',
            stale: true,
          });
        }
      } else {
        setVotes({});
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setImportError(null);
    setVotes({});
    setPackInfo({});
    void load();
    // The list is fetched once per open; the repo only changes in Settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, registryRepo]);

  useEffect(() => {
    if (!isOpen || inline) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, inline, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const withCounts = entries.map((entry) => {
      const counted = votes[entry.file];
      return counted ? { ...entry, up: counted.up, down: counted.down } : entry;
    });
    const matches = q
      ? withCounts.filter((entry) =>
          [entry.name, entry.author, entry.description, entry.gameVersion]
            .join(' ')
            .toLowerCase()
            .includes(q)
        )
      : withCounts;
    return sortEntries(matches, sort);
  }, [entries, votes, query, sort]);

  if (!isOpen) return null;

  const importPack = async (entry: Entry) => {
    setImporting(entry.file);
    setImportError(null);
    try {
      const result = await desktopApi.fetchModpackLink(entry.url);
      if (!result.ok || !result.path || !result.pack) {
        setImportError(
          result.error ??
            t('sharedPacks.importFailed', 'That pack could not be read.')
        );
        return;
      }
      onImported?.({ path: result.path, pack: result.pack });
      onClose();
    } catch (err) {
      setImportError((err as Error).message);
    } finally {
      setImporting(null);
    }
  };

  const castVote = async (entry: Entry, pressed: 1 | -1) => {
    if (voting || !entry.issue) return;
    const before = votes[entry.file] ?? {
      up: entry.up,
      down: entry.down,
      myVote: 0 as RegistryVote,
    };
    const next = nextVote(before.myVote, pressed);
    const optimistic = applyVote(before, before.myVote, next);

    setVotes((all) => ({ ...all, [entry.file]: { ...optimistic, myVote: next } }));
    setVoting(entry.file);
    setError(null);
    try {
      const result = await desktopApi.voteSharedModpack({
        issue: entry.issue,
        value: next,
      });
      if (!result.ok) {
        setVotes((all) => ({ ...all, [entry.file]: before }));
        setError(
          result.error ?? t('sharedPacks.voteFailed', 'Your vote was not saved.')
        );
        return;
      }
      setVotes((all) => ({
        ...all,
        [entry.file]: {
          up: result.up ?? optimistic.up,
          down: result.down ?? optimistic.down,
          myVote: result.myVote ?? next,
        },
      }));
    } catch (err) {
      setVotes((all) => ({ ...all, [entry.file]: before }));
      setError((err as Error).message);
    } finally {
      setVoting(null);
    }
  };

  return (
    <div
      className={
        inline
          ? 'flex min-h-0 flex-1 px-4 py-4 lg:px-6'
          : 'fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md'
      }
      role={inline ? 'region' : 'dialog'}
      aria-modal={inline ? undefined : true}
      aria-labelledby="shared-packs-title"
    >
      <div
        className={`flex min-h-0 flex-col overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl ${
          inline ? 'w-full flex-1 rounded-lg' : 'max-h-[82vh] w-full max-w-2xl rounded-lg'
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="min-w-0">
            <h2
              id="shared-packs-title"
              className="text-[14.5px] font-semibold text-[var(--text-heading)]"
            >
              {t('sharedPacks.title', 'Shared modpacks')}
            </h2>
            <p className="break-words text-[11.5px] text-[var(--text-muted)]">
              {registryRepo
                ? t('sharedPacks.subtitleRepo', {
                    repo: registryRepo,
                    defaultValue:
                      'Read from {{repo}}. Packs are added by their own authors on GitHub.',
                  })
                : t(
                    'sharedPacks.subtitleNoRepo',
                    'No list is set up yet. Add a registry repository in Settings → Instances.'
                  )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading || !registryRepo}
              title={t('sharedPacks.refresh', 'Refresh')}
              aria-label={t('sharedPacks.refresh', 'Refresh')}
              className="rounded p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            {!inline && (
              <button
                type="button"
                onClick={onClose}
                aria-label={t('settings.close', 'Close')}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('sharedPacks.search', 'Search by name or author')}
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] py-1.5 pl-7 pr-2.5 text-[12px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
          <div className="flex shrink-0 rounded border border-[var(--border-subtle)] p-0.5">
            {(['top', 'new'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setSort(option)}
                className={`rounded px-2 py-1 text-[11px] font-medium ${
                  sort === option
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                }`}
              >
                {option === 'top'
                  ? t('sharedPacks.sortTop', 'Top')
                  : t('sharedPacks.sortNew', 'Newest')}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {error && (
            <p className="mb-2 break-words rounded border border-[var(--status-err)]/40 bg-[var(--status-err)]/10 px-2.5 py-1.5 text-[11.5px] text-[var(--status-err)]">
              {error}
            </p>
          )}
          {importError && (
            <p className="mb-2 break-words rounded border border-[var(--status-err)]/40 bg-[var(--status-err)]/10 px-2.5 py-1.5 text-[11.5px] text-[var(--status-err)]">
              {importError}
            </p>
          )}
          {votesNote && (
            <p
              className="mb-2 break-words rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1.5 text-[11.5px] text-[var(--text-muted)]"
              title={votesNote.text}
            >
              {votesNote.stale
                ? t('sharedPacks.votesFromIndex', {
                    error: votesNote.text,
                    defaultValue:
                      'Votes could not be read from GitHub, so these are the numbers the list was built with: {{error}}',
                  })
                : votesNote.text}
            </p>
          )}

          {!loading && !error && filtered.length === 0 && (
            <div className="py-8 text-center">
              <Package
                className="mx-auto h-6 w-6 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <p className="mt-2 text-[12.5px] font-medium text-[var(--text-heading)]">
                {entries.length === 0
                  ? t('sharedPacks.empty', 'Nothing has been shared yet')
                  : t('sharedPacks.noMatches', 'No pack matches that search')}
              </p>
            </div>
          )}

          <ul className="space-y-1.5">
            {filtered.map((entry) => {
              const counted = votes[entry.file];
              const mine: RegistryVote = counted?.myVote ?? 0;
              const counts = {
                up: counted?.up ?? entry.up,
                down: counted?.down ?? entry.down,
              };
              const info = packInfo[entry.file];
              const thumbnail = entry.thumbnail || info?.thumbnail || '';
              const description = entry.description || info?.description || '';
              return (
                <li
                  key={entry.file}
                  className="flex items-start gap-3 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2"
                >
                  <div className="flex shrink-0 flex-col items-center">
                    <button
                      type="button"
                      onClick={() => void castVote(entry, 1)}
                      disabled={voting !== null || !entry.issue}
                      title={
                        entry.issue
                          ? t('sharedPacks.upvote', 'Upvote')
                          : t(
                              'sharedPacks.noVotesYet',
                              'This pack has no submission issue to vote on.'
                            )
                      }
                      aria-label={t('sharedPacks.upvote', 'Upvote')}
                      aria-pressed={mine === 1}
                      className={`rounded p-0.5 transition-colors disabled:opacity-40 ${
                        mine === 1
                          ? 'text-[var(--status-ok)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span className="text-[11.5px] font-semibold tabular-nums text-[var(--text-primary)]">
                      {scoreOf(counts)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void castVote(entry, -1)}
                      disabled={voting !== null || !entry.issue}
                      title={
                        entry.issue
                          ? t('sharedPacks.downvote', 'Downvote')
                          : t(
                              'sharedPacks.noVotesYet',
                              'This pack has no submission issue to vote on.'
                            )
                      }
                      aria-label={t('sharedPacks.downvote', 'Downvote')}
                      aria-pressed={mine === -1}
                      className={`rounded p-0.5 transition-colors disabled:opacity-40 ${
                        mine === -1
                          ? 'text-[var(--status-err)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  {thumbnail ? (
                    <img
                      src={thumbnail}
                      alt=""
                      className="h-14 w-20 shrink-0 rounded border border-[var(--border-subtle)] object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]">
                      <Package
                        className="h-4 w-4 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-[var(--text-heading)]">
                      {entry.name}
                      {entry.version ? (
                        <span className="ml-1 font-normal text-[var(--text-muted)]">
                          v{entry.version}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {[
                        entry.author ? `@${entry.author}` : '',
                        entry.gameVersion,
                        t('sharedPacks.modCount', {
                          count: entry.mods,
                          defaultValue: '{{count}} mods',
                        }),
                        entry.updatedAt.slice(0, 10),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {description && (
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                        {description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void importPack(entry)}
                    disabled={importing !== null}
                    className="inline-flex shrink-0 items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--accent-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {importing === entry.file ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : null}
                    {t('sharedPacks.importAction', 'Import')}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-2.5">
          <p className="text-[11px] text-[var(--text-muted)]">
            {t(
              'sharedPacks.votesNote',
              'Votes are 👍 and 👎 reactions on each pack’s GitHub issue, added with your own GitHub account. A pack can be changed or removed only by its author.'
            )}
          </p>
          {!inline && (
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded bg-[var(--bg-inset)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              {t('sharedPacks.done', 'Done')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
