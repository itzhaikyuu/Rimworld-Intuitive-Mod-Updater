import React, { useMemo } from 'react';
import { ExternalLink, FileText, X } from 'lucide-react';
import { useTranslation } from '../i18n';

interface PatchNotesPanelProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  version: string | null;
  publishedAt: string;
  notes: string;
  releaseUrl: string;
  /** Only set when the user is behind and a matching asset exists. */
  updateAvailable: boolean;
  currentVersion: string | null;
  installing: boolean;
  onInstallUpdate: () => void;
  onClose: () => void;
}

function cleanInline(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[(.+?)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)');
}

function formatDate(value: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Release notes drawn as plain lines: headings, bullets and inline markers
 * turned into text. Settings' About section shows the same notes, so the
 * formatting lives here rather than in two places.
 */
export const ReleaseNotes: React.FC<{ notes: string }> = ({ notes }) => {
  const body = useMemo(() => {
    if (!notes.trim()) return null;
    const lines = notes.split(/\r?\n/);
    return lines.map((line, index) => {
      const trimmed = line.trim();
      if (!trimmed) return <div key={index} className="h-1.5" />;
      if (trimmed.startsWith('#')) {
        return (
          <p
            key={index}
            className="mt-1.5 text-[12.5px] font-semibold text-[var(--text-heading)]"
          >
            {cleanInline(trimmed.replace(/^#+\s*/, ''))}
          </p>
        );
      }
      const bullet = /^[-*]\s+/.test(trimmed);
      return (
        <p
          key={index}
          className={`text-[12px] leading-relaxed text-[var(--text-secondary)] ${
            bullet ? 'relative pl-3' : ''
          }`}
        >
          {bullet && (
            <span className="absolute left-0 text-[var(--text-muted)]">•</span>
          )}
          {cleanInline(bullet ? trimmed.replace(/^[-*]\s+/, '') : trimmed)}
        </p>
      );
    });
  }, [notes]);

  return <>{body}</>;
};

/**
 * Compact "what changed" panel. Deliberately small and dismissable: it opens
 * from the version label rather than interrupting the user.
 */
export const PatchNotesPanel: React.FC<PatchNotesPanelProps> = ({
  open,
  loading,
  error,
  version,
  publishedAt,
  notes,
  releaseUrl,
  updateAvailable,
  currentVersion,
  installing,
  onInstallUpdate,
  onClose,
}) => {
  const { t } = useTranslation();

  const hasNotes = notes.trim().length > 0;

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label={t('patchNotes.title', 'Patch notes')}
      className="fixed right-4 top-14 z-50 w-[min(420px,calc(100vw-2rem))] overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] shadow-2xl"
    >
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <FileText
          className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-semibold text-[var(--text-heading)]">
            {version
              ? t('patchNotes.titleWithVersion', {
                  version: version.replace(/^v/i, ''),
                })
              : t('patchNotes.title', 'Patch notes')}
            {updateAvailable && (
              <span className="ml-1.5 text-[10.5px] font-medium text-[var(--accent)]">
                {t('patchNotes.updateAvailable', 'update available')}
              </span>
            )}
          </div>
          {formatDate(publishedAt) && (
            <div className="text-[11px] text-[var(--text-muted)]">
              {formatDate(publishedAt)}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('patchNotes.closeAria', 'Close patch notes')}
          className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="max-h-[45vh] overflow-y-auto px-3.5 py-2.5">
        {loading && (
          <p className="text-[12px] text-[var(--text-muted)]">
            {t('patchNotes.loading', 'Loading notes…')}
          </p>
        )}
        {!loading && error && (
          <p className="text-[12px] text-[var(--status-warn)]">{error}</p>
        )}
        {!loading && !error && <ReleaseNotes notes={notes} />}
        {!loading && !error && !hasNotes && (
          <p className="text-[12px] text-[var(--text-muted)]">
            {t(
              'patchNotes.empty',
              'No release notes were published for this version.'
            )}
          </p>
        )}
      </div>

      {updateAvailable && (
        <div className="border-t border-[var(--border-subtle)] px-3.5 py-2">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11.5px] font-medium text-[var(--text-heading)]">
                {t('patchNotes.versionAvailable', {
                  version: (version || '').replace(/^v/i, ''),
                })}
              </div>
              <div className="text-[10.5px] leading-snug text-[var(--text-muted)]">
                {currentVersion
                  ? t('patchNotes.updateHintCurrent', {
                      current: currentVersion.replace(/^v/i, ''),
                    })
                  : t(
                      'patchNotes.updateHint',
                      'RIMU downloads it, closes and reopens on the new version.'
                    )}
              </div>
            </div>
            <button
              type="button"
              onClick={onInstallUpdate}
              disabled={installing}
              className="shrink-0 rounded bg-[var(--accent)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {installing
                ? t('patchNotes.installing', 'Installing…')
                : t('patchNotes.updateAndRestart', 'Update & restart')}
            </button>
          </div>
        </div>
      )}

      {releaseUrl && (
        <a
          href={releaseUrl}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1.5 border-t border-[var(--border-subtle)] px-3.5 py-2 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--accent)]"
        >
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
          {t('patchNotes.openRelease', 'Open release on GitHub')}
        </a>
      )}
    </div>
  );
};
