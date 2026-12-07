import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileDown,
  FolderOpen,
  ImagePlus,
  Link2,
  Loader2,
  RefreshCw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { desktopApi } from '../utils/desktopApi';
import {
  GITHUB_TOKEN_URL,
  normalizeRepoSlug,
} from '../utils/registryLinks';
import type { ModpackSummary } from '../types/electron';

/**
 * Sharing a mod list as a link, and opening one that someone else shared.
 *
 * The list is the same document the file export writes, so a link and a
 * `.rimu-modpack` file are interchangeable: an import from either ends in the
 * normal modpack confirmation dialog, before anything is downloaded.
 *
 * Listing a pack on the shared list goes through the repository's issue form:
 * the submitter's own GitHub account owns the submission, and the repository's
 * workflow files it. There is no server in the middle.
 */

export type ModpackLinkMode = 'share' | 'import';

interface ModpackLinkModalProps {
  isOpen: boolean;
  mode: ModpackLinkMode;
  /** Instance whose list is uploaded; share mode only. */
  instance?: { id: string; name: string } | null;
  /** Shared list repository, when one is configured. */
  registryRepo?: string;
  /** Writes the same list as a .rimu-modpack file; share mode only. */
  onExportFile?: () => void;
  /** Asks for a .rimu-modpack file instead of a link; import mode only. */
  onImportFile?: () => void;
  onClose: () => void;
  /** A parsed list, handed to the same dialog a picked file would open. */
  onImported?: (preview: { path: string; pack: ModpackSummary }) => void;
}

export const ModpackLinkModal: React.FC<ModpackLinkModalProps> = ({
  isOpen,
  mode,
  instance,
  registryRepo = '',
  onExportFile,
  onImportFile,
  onClose,
  onImported,
}) => {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState('');
  /** The link came from an earlier upload rather than a new one. */
  const [reused, setReused] = useState(false);
  /** The instance gained or lost mods since that link was made. */
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitNeedsToken, setSubmitNeedsToken] = useState(false);
  const [submittedIssue, setSubmittedIssue] = useState('');
  /** Set when this instance is already on the shared list. */
  const [posted, setPosted] = useState<{ repo: string; gistUrl: string } | null>(
    null
  );
  const [managing, setManaging] = useState<'update' | 'remove' | null>(null);
  /** What the pack's entry in the shared list says about it. */
  const [description, setDescription] = useState('');
  const [thumbnail, setThumbnail] = useState('');
  const [detailsSaved, setDetailsSaved] = useState(false);
  const [manageNote, setManageNote] = useState<{
    text: string;
    ok: boolean;
  } | null>(null);

  const instanceId = instance?.id ?? '';

  const runShare = useCallback(async (force = false) => {
    if (!instanceId) return;
    setBusy(true);
    setError(null);
    setLink('');
    setReused(false);
    setChanged(false);
    try {
      const result = await desktopApi.shareModpack(instanceId, force);
      if (!result.ok || !result.url) {
        setError(
          result.error ??
            t('modpackShare.failed', 'The list could not be shared.')
        );
        return;
      }
      setLink(result.url);
      setReused(Boolean(result.reused));
      setChanged(Boolean(result.changed));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, [instanceId, t]);

  // Opening the share dialog starts the upload: the user asked for a link, not
  // for a button that asks again.
  useEffect(() => {
    if (!isOpen) return;
    setInput('');
    setError(null);
    setCopied(false);
    setSubmitError(null);
    setSubmitNeedsToken(false);
    setSubmittedIssue('');
    setManageNote(null);
    setManaging(null);
    if (mode === 'share' && instanceId) {
      void desktopApi
        .readModpackExtra(instanceId)
        .then((extra) => {
          setDescription(extra.description);
          setThumbnail(extra.thumbnail);
        })
        .catch(() => {
          setDescription('');
          setThumbnail('');
        });
      void runShare();
      // Whether this instance has a pack on the list decides if the update and
      // remove buttons are there at all.
      void desktopApi
        .sharedSubmission(instanceId)
        .then((found) => setPosted(found ?? null))
        .catch(() => setPosted(null));
    }
  }, [isOpen, mode, instanceId, runShare]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const copyLink = async () => {
    if (!link) return;
    await window.electronAPI?.copyText?.(link);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  // Posting is an upload of its own: the pack goes up as a gist under the
  // user's token, then the issue opens with the gist's address in it.
  const runSubmit = async () => {
    const repo = normalizeRepoSlug(registryRepo);
    if (!repo || !instanceId) return;
    setSubmitting(true);
    setSubmitError(null);
    setSubmitNeedsToken(false);
    setSubmittedIssue('');
    try {
      const result = await desktopApi.submitModpackToRegistry(instanceId, repo);
      if (!result.ok) {
        setSubmitNeedsToken(
          result.code === 'no-token' || result.code === 'no-gist-scope'
        );
        setSubmitError(
          result.error ??
            t('modpackShare.submitFailed', 'The list could not be posted.')
        );
        return;
      }
      setSubmittedIssue(result.issueUrl ?? '');
      const saved = await desktopApi.sharedSubmission(instanceId);
      setPosted(saved ?? null);
    } catch (err) {
      setSubmitError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  // Updating re-uploads whatever the instance holds now, so mods added or
  // removed since the submission are what the list picks up.
  const runUpdate = async () => {
    if (!instanceId || managing) return;
    setManaging('update');
    setManageNote(null);
    try {
      const result = await desktopApi.updateSharedSubmission(instanceId);
      setManageNote(
        result.ok
          ? {
              text: t(
                'modpackShare.updateStarted',
                'Updated. The shared list rebuilds within a minute.'
              ),
              ok: true,
            }
          : {
              text:
                result.error ??
                t('modpackShare.manageFailed', 'That did not work.'),
              ok: false,
            }
      );
    } catch (err) {
      setManageNote({ text: (err as Error).message, ok: false });
    } finally {
      setManaging(null);
    }
  };

  const runRemove = async () => {
    if (!instanceId || managing) return;
    setManaging('remove');
    setManageNote(null);
    try {
      const result = await desktopApi.removeSharedSubmission(instanceId);
      if (result.ok) setPosted(null);
      setManageNote(
        result.ok
          ? {
              text: t(
                'modpackShare.removeStarted',
                'Removed. GitHub is taking the pack down now.'
              ),
              ok: true,
            }
          : {
              text:
                result.error ??
                t('modpackShare.manageFailed', 'That did not work.'),
              ok: false,
            }
      );
    } catch (err) {
      setManageNote({ text: (err as Error).message, ok: false });
    } finally {
      setManaging(null);
    }
  };

  // Description and picture are kept with the list, so the next upload (a link,
  // the shared list, or a file) carries them without asking again.
  const saveDetails = async (change?: {
    description?: string;
    thumbnail?: string;
  }) => {
    if (!instanceId) return;
    const next = {
      description: change?.description ?? description,
      thumbnail: change?.thumbnail ?? thumbnail,
    };
    const saved = await desktopApi.saveModpackExtra(instanceId, next);
    setDescription(saved.description);
    setThumbnail(saved.thumbnail);
    setDetailsSaved(true);
    window.setTimeout(() => setDetailsSaved(false), 1500);
  };

  /** Shrinks a picked picture to a small JPEG, so it fits inside the list. */
  const applyThumbnailFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, 256 / Math.max(1, image.width));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (!context) return;
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL('image/jpeg', 0.72);
        setThumbnail(url);
        void saveDetails({ thumbnail: url });
      };
      image.src = String(reader.result ?? '');
    };
    reader.readAsDataURL(file);
  };

  const runImport = async () => {
    const url = input.trim();
    if (!url) {
      setError(t('modpackShare.pasteFirst', 'Paste a link first.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await desktopApi.fetchModpackLink(url);
      if (!result.ok || !result.path || !result.pack) {
        setError(
          result.error ??
            t('modpackShare.notAList', 'That link is not a RIMU mod list.')
        );
        return;
      }
      onImported?.({ path: result.path, pack: result.pack });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sharing = mode === 'share';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modpack-link-title"
    >
      <div className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="min-w-0">
            <h2
              id="modpack-link-title"
              className="truncate text-[14.5px] font-semibold text-[var(--text-heading)]"
            >
              {sharing
                ? t('modpackShare.shareTitle', {
                    name: instance?.name ?? '',
                    defaultValue: 'Share “{{name}}”',
                  })
                : t('modpackShare.importTitle', 'Open a shared mod list')}
            </h2>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              {sharing
                ? t(
                    'modpackShare.shareBody',
                    'The mod list and load order go to dpaste.com. The link holds no mod files, and anyone with RIMU can open it.'
                  )
                : t(
                    'modpackShare.importBody',
                    'Paste a link shared from RIMU. The list is read first, so you can check it before anything downloads.'
                  )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('settings.close', 'Close')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
          {sharing ? (
            <div className="space-y-2">
              {onExportFile && (
                <div className="space-y-1 border-b border-[var(--border-subtle)] pb-2">
                  <button
                    type="button"
                    onClick={onExportFile}
                    className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('modpackShare.saveFile', 'Save as file…')}
                  </button>
                  <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                    {t(
                      'modpackShare.saveFileHint',
                      'Writes the same list and load order as a .rimu-modpack file you can send directly.'
                    )}
                  </p>
                </div>
              )}
              <div className="space-y-1.5 border-b border-[var(--border-subtle)] pb-2">
                <label
                  htmlFor="modpack-share-description"
                  className="block text-[11.5px] font-medium text-[var(--text-secondary)]"
                >
                  {t('modpackShare.descriptionLabel', 'Description (optional)')}
                </label>
                <textarea
                  id="modpack-share-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={2}
                  maxLength={200}
                  placeholder={t(
                    'modpackShare.descriptionPlaceholder',
                    'What this list is for, in a sentence or two.'
                  )}
                  className="w-full resize-y rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]">
                    <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('modpackShare.thumbnail', 'Thumbnail…')}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) applyThumbnailFile(file);
                        event.target.value = '';
                      }}
                    />
                  </label>
                  {thumbnail && (
                    <>
                      <img
                        src={thumbnail}
                        alt=""
                        className="h-8 w-12 rounded border border-[var(--border-subtle)] object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setThumbnail('');
                          void saveDetails({ thumbnail: '' });
                        }}
                        className="text-[11.5px] underline text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        {t('modpackShare.removeThumbnail', 'Remove')}
                      </button>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void saveDetails()}
                    className="rounded bg-[var(--bg-inset)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    {t('modpackShare.saveDetails', 'Save details')}
                  </button>
                  <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                    {detailsSaved
                      ? t(
                          'modpackShare.savedDetails',
                          'Saved. The next upload uses this.'
                        )
                      : t(
                          'modpackShare.detailsHint',
                          'Shown wherever this list is shared. Saved with the list, not uploaded on its own.'
                        )}
                  </p>
                </div>
              </div>
              {busy && (
                <p className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  {t('modpackShare.creating', 'Creating the link…')}
                </p>
              )}
              {link && (
                <>
                  <label
                    htmlFor="modpack-share-link"
                    className="block text-[11.5px] font-medium text-[var(--text-secondary)]"
                  >
                    {t('modpackShare.linkLabel', 'Link')}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="modpack-share-link"
                      readOnly
                      value={link}
                      onFocus={(event) => event.currentTarget.select()}
                      className="min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void copyLink()}
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                    >
                      {copied ? (
                        <Check
                          className="h-3.5 w-3.5 text-[var(--status-ok)]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {copied
                        ? t('modpackShare.copied', 'Copied')
                        : t('modpackShare.copyLink', 'Copy link')}
                    </button>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {t(
                      'modpackShare.linkNote',
                      'Anyone can open this link in Instances → Import from link.'
                    )}
                  </p>
                  {reused && !changed && (
                    <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                      {t(
                        'modpackShare.linkReused',
                        'This list is unchanged, so the earlier link is still the current one. Nothing was uploaded again.'
                      )}
                    </p>
                  )}
                  {changed && (
                    <button
                      type="button"
                      onClick={() => void runShare(true)}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-2.5 py-1.5 text-[11.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <RefreshCw
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      )}
                      {t(
                        'modpackShare.newLink',
                        'New mods detected — generate a new link'
                      )}
                    </button>
                  )}
                  {normalizeRepoSlug(registryRepo) && (
                    <div className="space-y-1 pt-1">
                      <button
                        type="button"
                        onClick={() => void runSubmit()}
                        disabled={submitting}
                        className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
                      >
                        {submitting ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {submitting
                          ? t('modpackShare.posting', 'Uploading the list…')
                          : t('modpackShare.postToShared', 'Post to the shared list')}
                      </button>
                      <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                        {t(
                          'modpackShare.postToSharedHint',
                          'Uploads the list as a private gist on your GitHub account, then opens the submission form. Needs a token with the gist permission in Settings → General.'
                        )}
                      </p>
                      {submitError && (
                        <div className="space-y-1">
                          <p className="break-words rounded border border-[var(--status-err)]/40 bg-[var(--status-err)]/10 px-2.5 py-1.5 text-[11.5px] text-[var(--status-err)]">
                            {submitError}
                          </p>
                          {submitNeedsToken && (
                            <button
                              type="button"
                              onClick={() =>
                                window.open(
                                  GITHUB_TOKEN_URL,
                                  '_blank',
                                  'noopener'
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--accent)] hover:underline"
                            >
                              <ExternalLink
                                className="w-3 h-3"
                                aria-hidden="true"
                              />
                              {t(
                                'modpackShare.createToken',
                                'Create a token with the right permissions'
                              )}
                            </button>
                          )}
                        </div>
                      )}
                      {submittedIssue && (
                        <p className="break-words text-[11px] leading-snug text-[var(--text-muted)]">
                          {t(
                            'modpackShare.submitOpened',
                            'Uploaded. GitHub opened in your browser: submit the form there to finish.'
                          )}
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}

              {posted && (
                <div className="space-y-1 border-t border-[var(--border-subtle)] pt-2">
                  <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                    {t(
                      'modpackShare.postedToList',
                      'This instance is on the shared list.'
                    )}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => void runUpdate()}
                      disabled={managing !== null}
                      className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
                    >
                      {managing === 'update' ? (
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {t('modpackShare.updatePack', 'Update shared pack')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void runRemove()}
                      disabled={managing !== null}
                      className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
                    >
                      {managing === 'remove' ? (
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {t('modpackShare.removePack', 'Remove from list')}
                    </button>
                  </div>
                  <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                    {t(
                      'modpackShare.updateHint',
                      'Updating re-reads this instance\u2019s mod list: mods you added or removed since the submission are what the list gets.'
                    )}
                  </p>
                </div>
              )}
              {manageNote && (
                <p
                  className={`break-words rounded border px-2.5 py-1.5 text-[11.5px] ${
                    manageNote.ok
                      ? 'border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-muted)]'
                      : 'border-[var(--status-err)]/40 bg-[var(--status-err)]/10 text-[var(--status-err)]'
                  }`}
                >
                  {manageNote.text}
                </p>
              )}
            </div>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void runImport();
              }}
              className="space-y-2"
            >
              {onImportFile && (
                <div className="space-y-1 border-b border-[var(--border-subtle)] pb-2">
                  <button
                    type="button"
                    onClick={onImportFile}
                    className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('modpackShare.chooseFile', 'Choose a file…')}
                  </button>
                  <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                    {t(
                      'modpackShare.chooseFileHint',
                      'Pick a .rimu-modpack file someone sent you, or paste a link below.'
                    )}
                  </p>
                </div>
              )}
              <label
                htmlFor="modpack-import-link"
                className="block text-[11.5px] font-medium text-[var(--text-secondary)]"
              >
                {t('modpackShare.linkLabel', 'Link')}
              </label>
              <div className="flex items-center gap-1.5">
                <div className="relative min-w-0 flex-1">
                  <Link2
                    className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    id="modpack-import-link"
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder={t(
                      'modpackShare.urlPlaceholder',
                      'https://dpaste.com/…'
                    )}
                    autoFocus
                    spellCheck={false}
                    className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] py-1.5 pl-7 pr-2.5 font-mono text-[11.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex shrink-0 items-center gap-1 rounded bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : null}
                  {busy
                    ? t('modpackShare.importing', 'Reading…')
                    : t('modpackShare.importAction', 'Open list')}
                </button>
              </div>
            </form>
          )}

          {error && (
            <p className="mt-2 break-words rounded border border-[var(--status-err)]/40 bg-[var(--status-err)]/10 px-2.5 py-1.5 text-[11.5px] text-[var(--status-err)]">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-5 py-2.5">
          {sharing && !busy && (
            <button
              type="button"
              onClick={() => void runShare(true)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
            >
              {link
                ? t('modpackShare.replaceLink', 'Upload again')
                : t('modpackShare.retry', 'Try again')}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-[var(--bg-inset)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            {t('modpackShare.done', 'Done')}
          </button>
        </div>
      </div>
    </div>
  );
};
