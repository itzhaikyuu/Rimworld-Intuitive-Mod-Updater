import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FolderOpen,
  Languages,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { desktopApi } from '../utils/desktopApi';
import type { TranslationCoverage } from '../types/electron';

/**
 * Translation finder.
 *
 * Shows which installed mods include text in the chosen language, read from
 * each mod's own `Languages/<Language>/` folder. A summary shows how much of
 * the installed list is covered, and the list is split into missing and
 * translated mods so the gaps are easy to work through. Each missing mod can
 * be searched on the Steam Workshop or opened on disk, and the whole missing
 * list can be copied. Read-only: nothing here installs or enables anything.
 */

const LANGUAGE_CHOICES: { folder: string; label: string }[] = [
  { folder: 'English', label: 'English' },
  { folder: 'ChineseSimplified', label: 'Chinese (Simplified)' },
  { folder: 'ChineseTraditional', label: 'Chinese (Traditional)' },
  { folder: 'Czech', label: 'Czech' },
  { folder: 'Danish', label: 'Danish' },
  { folder: 'Dutch', label: 'Dutch' },
  { folder: 'Estonian', label: 'Estonian' },
  { folder: 'Finnish', label: 'Finnish' },
  { folder: 'French', label: 'French' },
  { folder: 'German', label: 'German' },
  { folder: 'Greek', label: 'Greek' },
  { folder: 'Hungarian', label: 'Hungarian' },
  { folder: 'Italian', label: 'Italian' },
  { folder: 'Japanese', label: 'Japanese' },
  { folder: 'Korean', label: 'Korean' },
  { folder: 'Norwegian', label: 'Norwegian' },
  { folder: 'Polish', label: 'Polish' },
  { folder: 'Portuguese', label: 'Portuguese' },
  { folder: 'PortugueseBrazilian', label: 'Portuguese (Brazil)' },
  { folder: 'Romanian', label: 'Romanian' },
  { folder: 'Russian', label: 'Russian' },
  { folder: 'Slovak', label: 'Slovak' },
  { folder: 'Spanish', label: 'Spanish' },
  { folder: 'SpanishLatin', label: 'Spanish (Latin America)' },
  { folder: 'Swedish', label: 'Swedish' },
  { folder: 'Thai', label: 'Thai' },
  { folder: 'Turkish', label: 'Turkish' },
  { folder: 'Ukrainian', label: 'Ukrainian' },
  { folder: 'Vietnamese', label: 'Vietnamese' },
];

const LANGUAGE_LABELS = new Map(LANGUAGE_CHOICES.map((item) => [item.folder, item.label]));

function labelFor(folder: string): string {
  return LANGUAGE_LABELS.get(folder) ?? folder;
}

type TranslationFilter = 'missing' | 'translated' | 'all';

interface TranslationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Game language folder to start on, from the app's own language. */
  initialLanguage?: string;
  /** Opens a Steam Workshop search page in a RIMU browser tab. */
  onOpenWorkshopSearch?: (url: string) => void;
}

export const TranslationsModal: React.FC<TranslationsModalProps> = ({
  isOpen,
  onClose,
  initialLanguage = 'English',
  onOpenWorkshopSearch,
}) => {
  const { t } = useTranslation();
  const [language, setLanguage] = useState(initialLanguage);
  const [coverage, setCoverage] = useState<TranslationCoverage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TranslationFilter>('missing');
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setLanguage(initialLanguage);
      setCopied(false);
    }
  }, [isOpen, initialLanguage]);

  const load = useCallback(
    async (targetLanguage: string) => {
      setLoading(true);
      setError(null);
      try {
        const result = await desktopApi.getTranslationCoverage(targetLanguage);
        if (!result || !Array.isArray(result.rows)) {
          setError(t('translations.failed', 'Could not read the installed mods.'));
          return;
        }
        setCoverage(result);
      } catch (err) {
        setError(
          (err as Error).message ||
            t('translations.failed', 'Could not read the installed mods.')
        );
      } finally {
        setLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    if (!isOpen) return;
    setCoverage(null);
    void load(language);
  }, [isOpen, language, load]);

  const allRows = coverage?.rows ?? [];
  const missingRows = useMemo(
    () => allRows.filter((row) => !row.hasLanguage),
    [allRows]
  );
  const translatedRows = useMemo(
    () => allRows.filter((row) => row.hasLanguage),
    [allRows]
  );
  const enabledMissingCount = useMemo(
    () => missingRows.filter((row) => row.enabled).length,
    [missingRows]
  );

  const rows = useMemo(() => {
    const base =
      filter === 'missing'
        ? missingRows
        : filter === 'translated'
          ? translatedRows
          : allRows;
    const query = search.trim().toLowerCase();
    if (!query) return base;
    return base.filter(
      (row) =>
        row.name.toLowerCase().includes(query) ||
        row.packageId.toLowerCase().includes(query) ||
        row.folder.toLowerCase().includes(query)
    );
  }, [allRows, missingRows, translatedRows, filter, search]);

  if (!isOpen) return null;

  const languageName = labelFor(coverage?.language || language);
  const languageChoices = LANGUAGE_CHOICES.some(
    (item) => item.folder === language
  )
    ? LANGUAGE_CHOICES
    : [...LANGUAGE_CHOICES, { folder: language, label: labelFor(language) }];

  const total = coverage?.total ?? 0;
  const translated = coverage?.translated ?? 0;
  const percent = total > 0 ? Math.round((translated / total) * 100) : 0;

  const searchWorkshop = (modName: string) => {
    if (!onOpenWorkshopSearch) return;
    const query = `${modName} ${languageName} translation`;
    const url = `https://steamcommunity.com/workshop/browse/?appid=294100&searchtext=${encodeURIComponent(
      query
    )}&browsesort=textsearch&section=readytouseitems`;
    onOpenWorkshopSearch(url);
  };

  const copyMissing = async () => {
    if (missingRows.length === 0) return;
    const text = missingRows
      .map((row) => `${row.name} (${row.packageId || row.folder})`)
      .join('\n');
    try {
      await window.electronAPI?.copyText?.(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The clipboard is a shortcut, not the result: a failure changes nothing.
    }
  };

  const filterTabs: { id: TranslationFilter; label: string; count: number }[] = [
    {
      id: 'missing',
      label: t('translations.tabMissing', { count: missingRows.length }),
      count: missingRows.length,
    },
    {
      id: 'translated',
      label: t('translations.tabTranslated', { count: translatedRows.length }),
      count: translatedRows.length,
    },
    {
      id: 'all',
      label: t('translations.tabAll', { count: allRows.length }),
      count: allRows.length,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="translations-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div>
            <h2
              id="translations-title"
              className="text-[14.5px] font-semibold text-[var(--text-heading)]"
            >
              {t('translations.title', 'Translation finder')}
            </h2>
            <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--text-muted)]">
              {t(
                'translations.subtitle',
                'See which installed mods include text in your language, and search the Steam Workshop for the ones that do not.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('translations.closeAria', 'Close translation finder')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5">
          <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
            <Languages
              className="h-3.5 w-3.5 text-[var(--accent)]"
              aria-hidden="true"
            />
            {t('translations.languageLabel', 'Language')}
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2 py-1 text-[12px] text-[var(--text-primary)]"
            >
              {languageChoices.map((item) => (
                <option key={item.folder} value={item.folder}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <div className="relative ml-auto">
            <Search
              className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('translations.searchPlaceholder', 'Filter mods…')}
              className="w-48 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 pl-7 pr-2 text-[12px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && !coverage && (
            <div className="flex items-center justify-center gap-2 px-5 py-12 text-[12px] text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
              {t('translations.checking', 'Reading the installed mods…')}
            </div>
          )}

          {error && (
            <p className="px-5 py-4 text-[12px] text-[var(--status-err)]">{error}</p>
          )}

          {coverage && !error && (
            <>
              {coverage.total === 0 ? (
                <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
                  <CheckCircle2
                    className="h-7 w-7 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <p className="text-[13px] font-medium text-[var(--text-heading)]">
                    {t('translations.noneTitle', 'No mods installed')}
                  </p>
                  <p className="max-w-md text-[12px] text-[var(--text-muted)]">
                    {t(
                      'translations.noneBody',
                      'Install a mod first. RIMU will then show which languages it ships.'
                    )}
                  </p>
                </div>
              ) : (
                <>
                  <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-inset)] px-5 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-[12px] text-[var(--text-secondary)]">
                        {t('translations.summary', {
                          translated: coverage.translated,
                          total: coverage.total,
                          language: languageName,
                        })}
                      </p>
                      <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                        {percent}%
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg-surface)]">
                      <div
                        className="h-full rounded-full bg-[var(--status-ok)] transition-all"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                      <span className="inline-flex items-center gap-1 text-[var(--status-ok)]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        {t('translations.translatedCount', {
                          count: coverage.translated,
                        })}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[var(--status-err)]">
                        <AlertCircle className="h-3 w-3" aria-hidden="true" />
                        {t('translations.missingCount', {
                          count: missingRows.length,
                        })}
                      </span>
                      {enabledMissingCount > 0 && (
                        <span className="text-[var(--text-muted)]">
                          {t('translations.enabledMissing', {
                            count: enabledMissingCount,
                            language: languageName,
                          })}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-2">
                    <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5">
                      {filterTabs.map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setFilter(tab.id)}
                          className={`rounded px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap tabular-nums transition-colors ${
                            filter === tab.id
                              ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-heading)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {rows.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
                      {filter === 'missing' && missingRows.length === 0 ? (
                        <>
                          <CheckCircle2
                            className="h-6 w-6 text-[var(--status-ok)]"
                            aria-hidden="true"
                          />
                          <p className="max-w-md text-[12px] text-[var(--text-muted)]">
                            {t('translations.noMissing', {
                              language: languageName,
                            })}
                          </p>
                        </>
                      ) : (
                        <p className="text-[12px] text-[var(--text-muted)]">
                          {t(
                            'translations.noMatches',
                            'No mods match this filter.'
                          )}
                        </p>
                      )}
                    </div>
                  ) : (
                    <ul className="divide-y divide-[var(--border-subtle)]">
                      {rows.map((row) => (
                        <li
                          key={row.folder}
                          className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:gap-4"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="truncate text-[13px] font-medium text-[var(--text-heading)]"
                                title={row.name}
                              >
                                {row.name}
                              </span>
                              {!row.enabled && (
                                <span className="shrink-0 text-[10.5px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                                  {t('translations.switchedOff', 'Switched off')}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[10.5px] text-[var(--text-muted)]">
                              {row.packageId || row.folder}
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              {row.languages.length === 0 ? (
                                <span className="text-[11px] text-[var(--text-muted)]">
                                  {t('translations.noFolders', 'No language files')}
                                </span>
                              ) : (
                                row.languages.map((entry) => {
                                  const isCurrent =
                                    entry.toLowerCase() ===
                                    (coverage.language || language).toLowerCase();
                                  return (
                                    <span
                                      key={entry}
                                      className={`rounded border px-1.5 py-0.5 text-[10.5px] font-medium ${
                                        isCurrent
                                          ? 'border-[var(--status-ok)]/40 bg-[var(--status-ok)]/10 text-[var(--status-ok)]'
                                          : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                                      }`}
                                    >
                                      {labelFor(entry)}
                                    </span>
                                  );
                                })
                              )}
                              {!row.hasLanguage && row.languages.length > 0 && (
                                <span className="rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--status-warn)]">
                                  {t('translations.missingLanguage', {
                                    language: languageName,
                                  })}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2 self-start sm:self-center">
                            <button
                              type="button"
                              onClick={() => void desktopApi.openModFolder(row.folder)}
                              title={t(
                                'translations.openFolderTitle',
                                "Open this mod's folder"
                              )}
                              className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                            >
                              <FolderOpen
                                className="h-3.5 w-3.5 text-[var(--text-muted)]"
                                aria-hidden="true"
                              />
                              {t('translations.openFolder', 'Open folder')}
                            </button>
                            {!row.hasLanguage && onOpenWorkshopSearch && (
                              <button
                                type="button"
                                onClick={() => searchWorkshop(row.name)}
                                title={t(
                                  'translations.findOnWorkshopTitle',
                                  'Open a Steam Workshop search for a translation mod for this mod'
                                )}
                                className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                              >
                                <Search
                                  className="h-3.5 w-3.5 text-[var(--accent)]"
                                  aria-hidden="true"
                                />
                                {t(
                                  'translations.findOnWorkshop',
                                  'Find on Workshop'
                                )}
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] px-5 py-2.5">
          <button
            type="button"
            onClick={() => void load(language)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {t('translations.refresh', 'Check again')}
          </button>
          <button
            type="button"
            onClick={() => void copyMissing()}
            disabled={missingRows.length === 0}
            title={t('translations.copyMissingTitle', {
              language: languageName,
            })}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            )}
            {copied
              ? t('translations.copied', 'Copied')
              : t('translations.copyMissing', 'Copy missing list')}
          </button>
          <p className="hidden min-w-0 flex-1 truncate text-[11px] text-[var(--text-muted)] lg:block">
            {t(
              'translations.hint',
              'A mod can ship its own translations. If it does not, a separate translation mod may cover it.'
            )}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            {t('settings.close', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default TranslationsModal;
