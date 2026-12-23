import React, { useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  CheckCircle2,
  Copy,
  FileClock,
  FolderOpen,
  Layers,
  Loader2,
  Pencil,
  Plus,
  PackageOpen,
  PackagePlus,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  GameInstance,
  InstanceBackendMode,
  RimSortDetectionStatus,
  RimSortRegistrationStatus,
} from '../types/mods';
import type {
  InstanceBackupEntry,
  InstanceTransferProgress,
  ModpackSummary,
} from '../types/electron';
import { desktopApi } from '../utils/desktopApi';
import { useTranslation } from '../i18n';
import { pickDirectory, pickModsConfigFile } from '../utils/folderPicker';
import { UnusedModsModal } from './UnusedModsModal';
import { SaveCompareModal } from './SaveCompareModal';
import { ModpackLinkModal } from './ModpackLinkModal';
import { ModpackCompareModal } from './ModpackCompareModal';

interface InstancesViewProps {
  instancesFolder: string;
  instances: GameInstance[];
  activeInstanceId: string;
  /** packageId -> mod name, used by the save comparison labels. */
  modNames?: Record<string, string>;
  rimSortStatus?: RimSortDetectionStatus | null;
  /** Which app owns instances; RimSort tools only apply when it is selected. */
  instanceBackend?: InstanceBackendMode;
  onRefreshRimSort?: () => Promise<RimSortDetectionStatus | null>;
  onSyncInstanceToRimSort?: (id: string) => Promise<RimSortRegistrationStatus>;
  onChangeInstancesFolder: (folder: string) => Promise<void>;
  onCreateInstance: (input: {
    name: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
    setActive?: boolean;
    modsMode?: 'isolated' | 'shared';
    /** Installed library a shared instance points at; blank = Settings folder. */
    sharedModsFolder?: string;
  }) => Promise<void>;
  onUpdateInstance: (input: {
    id: string;
    name?: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
  }) => Promise<void>;
  onDeleteInstance: (
    id: string,
    options?: { deleteFolder?: boolean }
  ) => Promise<void>;
  onSelectActiveInstance: (id: string) => Promise<void>;
  onBackupInstance: (id: string) => Promise<void>;
  onCloneInstance: (id: string) => Promise<void>;
  onRestoreInstanceBackup: (payload?: {
    archivePath?: string;
    instanceId?: string;
  }) => Promise<void>;
  onOpenBackupsFolder: () => Promise<void>;
  onCopyMods: (instance: GameInstance) => void;
  /** Writes this instance as a shareable .rimu-modpack file. */
  onExportModpack?: (instance: GameInstance) => void;
  /** Asks for a .rimu-modpack file and installs it as a new instance. */
  onImportModpack?: () => void;
  /** A list opened from a shared link, ready for the modpack dialog. */
  onSharedModpackPreview?: (preview: {
    path: string;
    pack: ModpackSummary;
  }) => void;
  /** GitHub `owner/repo` of the shared list, empty when it is not set up. */
  registryRepo?: string;
}

interface InstanceFormState {
  name: string;
  description: string;
  modsFolderPath: string;
  modsConfigPath: string;
  /** False keeps its own copy of the mods; true shares an installed library. */
  sharedMods: boolean;
  /** Library folder for a shared instance. Blank uses the Settings folder. */
  sharedModsFolder: string;
}

/**
 * The ModsConfig.xml an isolated instance is expected to use, derived from its
 * mods folder. Gives the file picker a useful starting folder before any
 * config path is saved.
 */
function suggestedModsConfigPath(modsFolderPath: string): string {
  const trimmed = modsFolderPath.trim().replace(/[\\/]+$/, '');
  if (!/[\\/]mods$/i.test(trimmed)) return '';
  const root = trimmed.replace(/[\\/]mods$/i, '');
  const sep = root.includes('\\') ? '\\' : '/';
  return [root, 'SaveData', 'Config', 'ModsConfig.xml'].join(sep);
}

const EMPTY_FORM: InstanceFormState = {
  name: '',
  description: '',
  modsFolderPath: '',
  modsConfigPath: '',
  sharedMods: false,
  sharedModsFolder: '',
};

export const InstancesView: React.FC<InstancesViewProps> = ({
  instancesFolder,
  instances,
  activeInstanceId,
  modNames,
  rimSortStatus,
  instanceBackend,
  onRefreshRimSort,
  onSyncInstanceToRimSort,
  onChangeInstancesFolder,
  onCreateInstance,
  onUpdateInstance,
  onDeleteInstance,
  onSelectActiveInstance,
  onBackupInstance,
  onCloneInstance,
  onRestoreInstanceBackup,
  onOpenBackupsFolder,
  onCopyMods,
  onExportModpack,
  onImportModpack,
  onSharedModpackPreview,
  registryRepo = '',
}) => {
  // Which instance the Saves comparison runs against, so the dialog can say so
  // instead of leaving the user to guess from a path.
  const activeInstanceName =
    instances.find((instance) => instance.id === activeInstanceId)?.name ?? '';
  const { t } = useTranslation();
  /** Resolves a key with an English fallback, then fills `{{placeholders}}`. */
  const withParams = (
    key: string,
    fallback: string,
    params: Record<string, string | number>
  ): string =>
    t(key, fallback).replace(/\{\{(\w+)\}\}/g, (whole, name: string) =>
      params[name] === undefined ? whole : String(params[name])
    );
  const [folderDraft, setFolderDraft] = useState(instancesFolder);
  const [savingFolder, setSavingFolder] = useState(false);
  /** Which half of this page is showing: instances, or the shared list. */

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<InstanceFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteFolderToo, setDeleteFolderToo] = useState(false);
  // "backup:<id>" / "clone:<id>" / "restore" while a long file operation runs.
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const loadBackups = async () => {
    setBackupsLoading(true);
    try {
      setBackups(await desktopApi.listInstanceBackups());
    } finally {
      setBackupsLoading(false);
    }
  };

  const openBackups = () => {
    setBackupsOpen(true);
    void loadBackups();
  };

  const restoreBackup = async (
    entry: InstanceBackupEntry,
    targetInstance?: GameInstance
  ) => {
    const name = targetInstance?.name ?? entry.instanceName;
    const replaces = name
      ? withParams(
          'instances.restoreReplacesMods',
          `This replaces the current mods and saves of "${name}".`,
          { name }
        )
      : t(
          'instances.restoreNewInstance',
          'That instance no longer exists, so a new instance is created from this backup.'
        );
    if (
      name &&
      !window.confirm(
        withParams(
          'instances.restoreConfirm',
          `Restore "${entry.backupName}"?\n\n${replaces}`,
          { name: entry.backupName, warning: replaces }
        )
      )
    ) {
      return;
    }
    setRestoringPath(entry.path);
    try {
      await onRestoreInstanceBackup({
        archivePath: entry.path,
        instanceId:
          targetInstance?.id ?? entry.instanceId ?? undefined,
      });
      await loadBackups();
    } finally {
      setRestoringPath(null);
    }
  };

  /** Backups taken from this instance: by id, or by name for older archives. */
  const backupsForInstance = (instance: GameInstance) =>
    backups.filter((entry) =>
      entry.instanceId
        ? entry.instanceId === instance.id
        : entry.instanceName?.toLowerCase() === instance.name.toLowerCase()
    );
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [savesOpen, setSavesOpen] = useState(false);
  /** Instance whose list is being uploaded, and the link dialog's mode. */
  const [shareTarget, setShareTarget] = useState<GameInstance | null>(null);
  const [importLinkOpen, setImportLinkOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  // Backups are listed in the app: picking one from a file dialog meant you
  // could not see what you had or which instance it belonged to.
  const [backupsOpen, setBackupsOpen] = useState(false);
  const [backups, setBackups] = useState<InstanceBackupEntry[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [restoringPath, setRestoringPath] = useState<string | null>(null);
  /** Instance row whose restore menu is open. */
  const [restoreFor, setRestoreFor] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Live progress for backups/clones/restores (percent, or -1 while unknown).
  const [transfer, setTransfer] = useState<InstanceTransferProgress | null>(null);
  React.useEffect(() => {
    let dispose: (() => void) | undefined;
    let cancelled = false;
    void desktopApi
      .onInstanceTransferProgress((progress) => {
        setTransfer(progress.phase === 'done' ? null : progress);
      })
      .then((off) => {
        if (cancelled) off();
        else dispose = off;
      });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, []);

  const runBusy = async (key: string, action: () => Promise<void>) => {
    if (busyAction) return;
    setBusyAction(key);
    setTransfer(null);
    try {
      await action();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusyAction(null);
      setTransfer(null);
    }
  };

  /** "Backup 42%" style label while a transfer reports progress. */
  const busyLabel = (key: string, idle: string): string => {
    if (busyAction !== key || !transfer) return idle;
    return transfer.percent >= 0
      ? `${idle} ${transfer.percent}%`
      : `${idle}…`;
  };

  // Mirrors the main-process check: only a folder under .../Instances/<name>/Mods
  // belongs solely to this instance. A shared mods folder is never deleted.
  const instanceRootOf = (modsFolderPath: string): string =>
    modsFolderPath.replace(/[\\/]Mods[\\/]?$/i, '') || modsFolderPath;
  const isIsolatedInstance = (modsFolderPath: string): boolean => {
    const segments = modsFolderPath.split(/[\\/]/).filter(Boolean);
    const last = segments[segments.length - 1] ?? '';
    const parentOfRoot = segments[segments.length - 3] ?? '';
    return last.toLowerCase() === 'mods' && parentOfRoot.toLowerCase() === 'instances';
  };

  React.useEffect(() => {
    setFolderDraft(instancesFolder);
  }, [instancesFolder]);

  const openCreateForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setErrorMsg(null);
    setFormOpen(true);
  };

  const openEditForm = (inst: GameInstance) => {
    setEditingId(inst.id);
    setForm({
      name: inst.name,
      description: inst.description,
      modsFolderPath: inst.modsFolderPath,
      modsConfigPath: inst.modsConfigPath,
      sharedMods: Boolean(inst.sharedMods),
      // Editing never changes where the mods live, so the library field is not
      // offered there; the instance already knows its folder.
      sharedModsFolder: '',
    });
    setErrorMsg(null);
    setFormOpen(true);
  };

  const handleBrowseInstancesFolder = async () => {
    const picked = await pickDirectory(
      folderDraft.trim() || instancesFolder || undefined
    );
    if (!picked) return;
    setFolderDraft(picked);
    setSavingFolder(true);
    setErrorMsg(null);
    try {
      await onChangeInstancesFolder(picked);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSavingFolder(false);
    }
  };

  const handleSaveInstancesFolder = async () => {
    const trimmed = folderDraft.trim();
    if (!trimmed) return;
    setSavingFolder(true);
    setErrorMsg(null);
    try {
      await onChangeInstancesFolder(trimmed);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSavingFolder(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setErrorMsg(
        t('instances.nameRequired', 'Instance name is required.')
      );
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (editingId) {
        await onUpdateInstance({
          id: editingId,
          name: form.name.trim(),
          description: form.description.trim(),
          modsFolderPath: form.modsFolderPath.trim() || undefined,
          modsConfigPath: form.modsConfigPath.trim(),
        });
      } else {
        await onCreateInstance({
          name: form.name.trim(),
          description: form.description.trim(),
          modsFolderPath: form.modsFolderPath.trim() || undefined,
          modsConfigPath: form.modsConfigPath.trim() || undefined,
          setActive: true,
          modsMode: form.sharedMods ? 'shared' : 'isolated',
          sharedModsFolder: form.sharedMods
            ? form.sharedModsFolder.trim() || undefined
            : undefined,
        });
      }
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--bg-canvas)]">
      {/* Header */}
      <div className="px-4 lg:px-6 py-3.5 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Layers
            className="w-4 h-4 text-[var(--accent)] shrink-0"
            aria-hidden="true"
          />
          <div>
            <h1 className="font-display text-[14.5px] font-semibold text-[var(--text-heading)]">
              {withParams(
                'instances.title',
                `Game Instances (${instances.length})`,
                { count: instances.length }
              )}
            </h1>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              {t(
                'instances.subtitle',
                'Select an active instance to link its Mods folder and ModsConfig.xml across Updater, Downloader, Installed Mods, FCP, and ESCP.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCleanupOpen(true)}
            title={t(
              'instances.unusedModsHint',
              "Move mods in the game folder that no instance loads into RIMU's removed-mods folder"
            )}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('instances.unusedMods', 'Unused mods…')}
          </button>
          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            title={t(
              'instances.compareModpacksHint',
              'Compare two modpack files and save a merged list'
            )}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            {t('instances.compareModpacks', 'Compare modpacks…')}
          </button>
          {onSharedModpackPreview && (
            <button
              type="button"
              onClick={() => setImportLinkOpen(true)}
              title={t(
                'instances.importModpackHint',
                'Install a modpack from a .rimu-modpack file or a shared link'
              )}
              className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
            >
              <PackageOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {t('instances.importModpack', 'Import modpack…')}
            </button>
          )}
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={openBackups}
            title={t(
              'instances.restoreBackupHint',
              'Create a new instance from a .zip backup of an instance'
            )}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors disabled:opacity-50"
          >
            {busyAction === 'restore' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {busyLabel('restore', t('instances.restoreBackup', 'Restore backup…'))}
          </button>
          <button
            type="button"
            onClick={() => setSavesOpen(true)}
            title={t(
              'instances.savesHint',
              'See which mods a colony save was played with and compare it to the active list'
            )}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
          >
            <FileClock className="h-3.5 w-3.5" aria-hidden="true" />
            {t('instances.saves', 'Saves…')}
          </button>
          <button
            type="button"
            onClick={() => void runBusy('openBackups', onOpenBackupsFolder)}
            title={t(
              'instances.openBackupsFolderHint',
              'Open the folder where instance backups are stored'
            )}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          >
            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
            {t('instances.backups', 'Backups')}
          </button>
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            {t('instances.newInstance', 'New Instance')}
          </button>
        </div>
      </div>

      {/* Instances Save Folder Bar */}
      <div className="px-4 lg:px-6 py-3 bg-[var(--bg-inset)] border-b border-[var(--border-subtle)] flex flex-wrap items-center gap-2.5">
        <span className="text-[12px] font-medium text-[var(--text-muted)] shrink-0">
          {t('instances.folderLabel', 'Instances Folder:')}
        </span>
        <input
          type="text"
          value={folderDraft}
          onChange={(e) => setFolderDraft(e.target.value)}
          className="flex-1 min-w-[240px] px-2.5 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-strong)] font-mono text-[12px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
        />
        <button
          type="button"
          onClick={handleBrowseInstancesFolder}
          disabled={savingFolder}
          className="px-3 py-1 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)] disabled:opacity-50"
        >
          {t('instances.browseDots', 'Browse...')}
        </button>
        {folderDraft.trim() !== instancesFolder && (
          <button
            type="button"
            onClick={handleSaveInstancesFolder}
            disabled={savingFolder}
            className="px-3 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12px] font-semibold text-[var(--accent-fg)] disabled:opacity-50"
          >
            {t('instances.saveFolder', 'Save Folder')}
          </button>
        )}
        <button
          type="button"
          onClick={() => desktopApi.openFolder(instancesFolder)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
        >
          <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
          {t('instances.open', 'Open')}
        </button>
      </div>

      {backupsOpen && (
        <div className="mx-4 lg:mx-6 mt-4 p-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-[13.5px] font-semibold text-[var(--text-heading)]">
              {t('instances.backupsTitle', 'Instance backups')}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadBackups()}
                disabled={backupsLoading}
                className="px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11.5px] text-[var(--text-primary)] disabled:opacity-50"
              >
                {backupsLoading
                  ? t('instances.loading', 'Loading…')
                  : t('instances.refresh', 'Refresh')}
              </button>
              <button
                type="button"
                onClick={() => void onOpenBackupsFolder()}
                className="px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11.5px] text-[var(--text-primary)]"
              >
                {t('instances.openFolder', 'Open folder')}
              </button>
              <button
                type="button"
                onClick={() => setBackupsOpen(false)}
                aria-label={t('instances.closeBackups', 'Close backups')}
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {backups.length === 0 && !backupsLoading ? (
            <p className="text-[12px] text-[var(--text-muted)]">
              {t(
                'instances.noBackups',
                'No backups yet. Use “Back up” on an instance to create one, or restore an archive from somewhere else.'
              )}
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {backups.map((entry) => (
                <div
                  key={entry.path}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div className="min-w-0">
                    <div className="break-all text-[12.5px] font-medium text-[var(--text-primary)]">
                      {entry.backupName}
                    </div>
                    <div className="break-words text-[11px] text-[var(--text-muted)]">
                      {new Date(entry.createdAt).toLocaleString()} ·{' '}
                      {entry.sizeMb} MB ·{' '}
                      {entry.instanceName
                        ? t('instances.restoresInstance', {
                            name: entry.instanceName,
                          })
                        : t(
                            'instances.instanceGone',
                            'its instance is gone, so this creates a new one'
                          )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={restoringPath !== null}
                    onClick={() => void restoreBackup(entry)}
                    className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1 text-[11.5px] font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    {restoringPath === entry.path ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {entry.instanceName
                      ? t('instances.restore', 'Restore')
                      : t('instances.restoreAsNew', 'Restore as new')}
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
            <p className="break-words text-[11px] text-[var(--text-muted)]">
              {t(
                'instances.restoreWarning',
                'Restoring into an instance replaces its current mods and saves.'
              )}
            </p>
            <button
              type="button"
              onClick={() => void onRestoreInstanceBackup()}
              className="text-[11.5px] underline text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              {t('instances.restoreFromZip', 'Restore from a .zip file…')}
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="mx-4 lg:mx-6 mt-3 px-3.5 py-2 rounded border border-[var(--danger)]/40 bg-[var(--danger-muted)] break-words text-[12.5px] text-[var(--danger)]">
          {errorMsg}
        </div>
      )}

      {/* Add / Edit Modal-style inline card */}
      {formOpen && (
        <form
          onSubmit={handleSubmitForm}
          className="mx-4 lg:mx-6 mt-4 p-4 rounded-lg border border-[var(--accent)]/40 bg-[var(--bg-surface)] space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[13.5px] font-semibold text-[var(--text-heading)]">
              {editingId
                ? t('instances.editTitle', 'Edit Instance')
                : t('instances.createTitle', 'Create New Instance')}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label={t('instances.closeForm', 'Close form')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-primary)] mb-1">
                {t('instances.nameLabel', 'Instance Name *')}
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={t(
                  'instances.namePlaceholder',
                  'e.g. Fallout Mojave 1.5, Medieval Run'
                )}
                className="w-full px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-primary)] mb-1">
                {t('instances.descriptionLabel', 'Description (optional)')}
              </label>
              <input
                type="text"
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                placeholder={t(
                  'instances.descriptionPlaceholder',
                  'Modpack notes or RimWorld version'
                )}
                className="w-full px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-primary)] mb-1">
                {t(
                  'instances.modsFolderLabel',
                  'Mods Folder Path (leave blank for default inside Instances folder)'
                )}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={form.modsFolderPath}
                  onChange={(e) =>
                    setForm({ ...form, modsFolderPath: e.target.value })
                  }
                  placeholder={t(
                    'instances.modsFolderPlaceholder',
                    'Auto: <Instances Folder>/<Name>/Mods'
                  )}
                  className="flex-1 px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-strong)] font-mono text-[12px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const picked = await pickDirectory(
                      form.modsFolderPath.trim() || instancesFolder || undefined
                    );
                    if (picked) {
                      setForm((prev) => ({ ...prev, modsFolderPath: picked }));
                    }
                  }}
                  className="px-3 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
                >
                  {t('instances.browse', 'Browse')}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-primary)] mb-1">
                {t('instances.modsConfigLabel', 'ModsConfig.xml Path (optional)')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={form.modsConfigPath}
                  onChange={(e) =>
                    setForm({ ...form, modsConfigPath: e.target.value })
                  }
                  placeholder={t(
                    'instances.modsConfigPlaceholder',
                    'Auto-detect default ModsConfig.xml'
                  )}
                  className="flex-1 px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-strong)] font-mono text-[12px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const picked = await pickModsConfigFile(
                      form.modsConfigPath.trim() ||
                        suggestedModsConfigPath(form.modsFolderPath) ||
                        undefined
                    );
                    if (picked) {
                      setForm((prev) => ({ ...prev, modsConfigPath: picked }));
                    }
                  }}
                  className="px-3 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
                >
                  {t('instances.browse', 'Browse')}
                </button>
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-[12px] font-medium text-[var(--text-primary)] mb-1">
                {t('instances.modsStorage', 'How should this instance store mods?')}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={Boolean(editingId) || Boolean(form.modsFolderPath.trim())}
                  aria-pressed={!form.sharedMods}
                  onClick={() => setForm((prev) => ({ ...prev, sharedMods: false }))}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors disabled:opacity-50 ${
                    !form.sharedMods
                      ? 'border-[var(--accent)] bg-[var(--bg-selected)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="block text-[12.5px] font-semibold text-[var(--text-heading)]">
                    {t('instances.ownCopy', 'Own copy of the mods')}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-[var(--text-muted)]">
                    {t(
                      'instances.ownCopyHint',
                      'Mods are copied into this instance, so every instance is fully independent. Uses more disk space.'
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(editingId) || Boolean(form.modsFolderPath.trim())}
                  aria-pressed={form.sharedMods}
                  onClick={() => setForm((prev) => ({ ...prev, sharedMods: true }))}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors disabled:opacity-50 ${
                    form.sharedMods
                      ? 'border-[var(--accent)] bg-[var(--bg-selected)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="block text-[12.5px] font-semibold text-[var(--text-heading)]">
                    {t('instances.sharedMods', 'Use the game\u2019s Mods folder')}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-[var(--text-muted)]">
                    {t(
                      'instances.sharedModsHint',
                      'Nothing is copied. Instances share one installed library and differ in load order, saves and mod settings.'
                    )}
                  </span>
                </button>
              </div>
              {form.sharedMods && !editingId && (
                <div className="mt-2">
                  <label className="block text-[12px] font-medium text-[var(--text-primary)] mb-1">
                    {t('instances.libraryFolder', 'Library folder (optional)')}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={form.sharedModsFolder}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          sharedModsFolder: e.target.value,
                        }))
                      }
                      placeholder={t(
                        'instances.libraryFolderPlaceholder',
                        'Blank: the Mods folder from Settings'
                      )}
                      className="flex-1 px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-strong)] font-mono text-[12px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const picked = await pickDirectory(
                          form.sharedModsFolder.trim() || undefined
                        );
                        if (picked) {
                          setForm((prev) => ({
                            ...prev,
                            sharedModsFolder: picked,
                          }));
                        }
                      }}
                      className="px-3 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
                    >
                      {t('instances.browse', 'Browse')}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-[var(--text-muted)]">
                    {t(
                      'instances.libraryFolderHint',
                      'Instances that point at the same folder share one installed library. A mod installed, updated or removed there changes for all of them; only the load order, saves and mod settings stay separate.'
                    )}
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-3.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12.5px] text-[var(--text-primary)]"
            >
              {t('instances.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12.5px] font-semibold text-[var(--accent-fg)] disabled:opacity-50"
            >
              {submitting
                ? t('instances.saving', 'Saving...')
                : editingId
                  ? t('instances.saveChanges', 'Save Changes')
                  : t('instances.create', 'Create Instance')}
            </button>
          </div>
        </form>
      )}

      <div className="flex-1 overflow-y-auto px-4 lg:px-6 py-4">
        {instances.length === 0 ? (
          <div className="py-16 text-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6">
            <p className="text-[14px] font-medium text-[var(--text-heading)]">
              {t('instances.emptyTitle', 'No instances created yet')}
            </p>
            <p className="text-[12.5px] text-[var(--text-muted)] mt-1">
              {t(
                'instances.emptyBody',
                'Create your first RimWorld instance to manage separate mod lists and Mods folders.'
              )}
            </p>
            <button
              type="button"
              onClick={openCreateForm}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12.5px] font-semibold text-[var(--accent-fg)]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              {t('instances.createFirst', 'Create First Instance')}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {instances.map((inst) => {
              const isActive = inst.id === activeInstanceId;
              const isolated = isIsolatedInstance(inst.modsFolderPath);
              return (
                <div
                  key={inst.id}
                  className={`p-4 min-w-0 rounded-lg border flex flex-col justify-between gap-3 transition-colors ${
                    isActive
                      ? 'border-[var(--accent)] bg-[var(--bg-surface-elevated)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="min-w-0 break-words font-display text-[14.5px] font-semibold text-[var(--text-heading)]">
                          {inst.name}
                        </span>
                        {isActive && (
                          <span className="inline-flex shrink-0 items-center gap-1 px-2 py-0.5 rounded bg-[var(--accent)]/15 text-[var(--accent)] text-[11px] font-semibold">
                            <CheckCircle2
                              className="w-3 h-3"
                              aria-hidden="true"
                            />
                            {t('instances.activeInstance', 'Active Instance')}
                          </span>
                        )}
                        {inst.sharedMods && (
                          <span
                            title={t(
                              'instances.badgeSharedHint',
                              'Uses the game\u2019s Mods folder instead of its own copy'
                            )}
                            className="inline-flex shrink-0 items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-strong)] text-[var(--text-muted)] text-[11px] font-semibold"
                          >
                            <Share2 className="w-3 h-3" aria-hidden="true" />
                            {t('instances.badgeShared', 'Shared mods')}
                          </span>
                        )}
                      </div>
                    </div>

                    {inst.description && (
                      <p className="break-words text-[12.5px] text-[var(--text-primary)]">
                        {inst.description}
                      </p>
                    )}

                    <div className="pt-1 space-y-1 text-[11.5px] text-[var(--text-muted)]">
                      <div className="font-mono truncate" title={inst.modsFolderPath}>
                        {withParams(
                          'instances.modsPath',
                          `Mods: ${inst.modsFolderPath}`,
                          { path: inst.modsFolderPath }
                        )}
                      </div>
                      <div
                        className="font-mono truncate"
                        title={
                          inst.modsConfigPath ||
                          t('instances.autoDetect', 'Auto-detect')
                        }
                      >
                        {withParams(
                          'instances.modsConfigPath',
                          `ModsConfig: ${inst.modsConfigPath || 'Auto-detect'}`,
                          {
                            path:
                              inst.modsConfigPath ||
                              t('instances.autoDetect', 'Auto-detect'),
                          }
                        )}
                      </div>
                    </div>
                  </div>

                                    {confirmDeleteId === inst.id && (
                    <div className="space-y-2 rounded-md border border-[var(--status-err)]/40 bg-[var(--status-err)]/5 px-3 py-2.5">
                      <p className="break-words text-[12px] font-semibold text-[var(--text-heading)]">
                        {withParams(
                          'instances.removeConfirm',
                          `Remove “${inst.name}” from RIMU?`,
                          { name: inst.name }
                        )}
                      </p>
                      <p className="text-[11.5px] leading-snug text-[var(--text-secondary)]">
                        {isolated
                          ? t(
                              'instances.removeIsolated',
                              'This unregisters the instance. Its folder stays on disk unless you tick the box below.'
                            )
                          : t(
                              'instances.removeShared',
                              'This unregisters the instance. Its mods folder is shared, so nothing on disk changes.'
                            )}
                      </p>
                      {isolated && (
                        <label className="flex items-start gap-2 text-[11.5px] leading-snug text-[var(--text-primary)]">
                          <input
                            type="checkbox"
                            checked={deleteFolderToo}
                            onChange={(e) => setDeleteFolderToo(e.target.checked)}
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--status-err)]"
                          />
                          <span>
                            {t(
                              'instances.deleteFolderWarning',
                              'Also delete this folder and everything in it (mods, ModsConfig, saves). This cannot be undone.'
                            )}
                            <code className="mt-0.5 block break-all font-mono text-[10.5px] text-[var(--status-err)]">
                              {instanceRootOf(inst.modsFolderPath)}
                            </code>
                          </span>
                        </label>
                      )}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const deleteFolder = isolated && deleteFolderToo;
                            setConfirmDeleteId(null);
                            setDeleteFolderToo(false);
                            await onDeleteInstance(inst.id, { deleteFolder });
                          }}
                          className="rounded bg-[var(--status-err)] px-2.5 py-1 text-[11.5px] font-semibold text-white hover:opacity-90"
                        >
                          {t('instances.removeInstance', 'Remove instance')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            setDeleteFolderToo(false);
                          }}
                          className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                        >
                          {t('instances.cancel', 'Cancel')}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => onSelectActiveInstance(inst.id)}
                          className="px-3 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12px] font-semibold text-[var(--accent-fg)]"
                        >
                          {t('instances.useInstance', 'Use Instance')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          desktopApi.openFolder(inst.modsFolderPath)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
                      >
                        <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        {t('instances.openMods', 'Open Mods')}
                      </button>
                      {instanceBackend === 'rimsort' &&
                        rimSortStatus?.present &&
                        onSyncInstanceToRimSort && (
                        <button
                          type="button"
                          onClick={async () => {
                            const wasRunning = Boolean(rimSortStatus.isRunning);
                            if (wasRunning) {
                              await desktopApi.closeRimSort();
                            }
                            await onSyncInstanceToRimSort(inst.id);
                            if (wasRunning) {
                              await desktopApi.launchRimSort(
                                rimSortStatus.executablePath
                              );
                            }
                            if (onRefreshRimSort) {
                              await onRefreshRimSort();
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
                        >
                          {rimSortStatus.isRunning
                            ? t('instances.closeSyncReopen', 'Close, Sync & Reopen RimSort')
                            : t('instances.syncRimSort', 'Sync to RimSort')}
                        </button>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onCopyMods(inst)}
                        title={t(
                          'instances.copyModsHint',
                          'Copy selected mods from another instance into this one'
                        )}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
                      >
                        <PackagePlus className="w-3 h-3" aria-hidden="true" />
                        {t('instances.copyMods', 'Copy mods')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShareTarget(inst)}
                        title={t(
                          'instances.shareModpackHint',
                          "Share this instance's mod list as a link, a .rimu-modpack file, or a pack on the shared list"
                        )}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
                      >
                        <Share2 className="w-3 h-3" aria-hidden="true" />
                        {t('instances.shareModpack', 'Share modpack')}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void runBusy(`clone:${inst.id}`, () =>
                            onCloneInstance(inst.id)
                          )
                        }
                        title={t(
                          'instances.cloneHint',
                          'Copy this instance (mods and config) into a new instance'
                        )}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)] disabled:opacity-50"
                      >
                        {busyAction === `clone:${inst.id}` ? (
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        )}
                        {busyLabel(
                          `clone:${inst.id}`,
                          t('instances.clone', 'Clone')
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void runBusy(`backup:${inst.id}`, () =>
                            onBackupInstance(inst.id)
                          )
                        }
                        title={t(
                          'instances.backupHint',
                          'Save this instance as a .zip in the backups folder'
                        )}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)] disabled:opacity-50"
                      >
                        {busyAction === `backup:${inst.id}` ? (
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Archive className="w-3 h-3" aria-hidden="true" />
                        )}
                        {busyLabel(
                          `backup:${inst.id}`,
                          t('instances.backup', 'Backup')
                        )}
                      </button>
                      <div className="relative">
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => {
                            const next =
                              restoreFor === inst.id ? null : inst.id;
                            setRestoreFor(next);
                            if (next) void loadBackups();
                          }}
                          title={t(
                            'instances.restoreInstanceHint',
                            'Restore this instance from one of its backups'
                          )}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)] disabled:opacity-50"
                        >
                          {restoringPath ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          )}
                          {t('instances.restore', 'Restore')}
                        </button>
                        {restoreFor === inst.id && (
                          <div className="absolute right-0 z-20 mt-1 w-72 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-1 shadow-xl">
                            {backupsLoading ? (
                              <p className="px-2 py-1.5 text-[11.5px] text-[var(--text-muted)]">
                                {t('instances.readingBackups', 'Reading backups…')}
                              </p>
                            ) : backupsForInstance(inst).length === 0 ? (
                              <p className="px-2 py-1.5 text-[11.5px] text-[var(--text-muted)]">
                                {t(
                                  'instances.noInstanceBackups',
                                  'No backups of this instance yet.'
                                )}
                              </p>
                            ) : (
                              backupsForInstance(inst).map((entry) => (
                                <button
                                  key={entry.path}
                                  type="button"
                                  onClick={() => {
                                    setRestoreFor(null);
                                    void restoreBackup(entry, inst);
                                  }}
                                  className="block w-full rounded px-2 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
                                >
                                  <span className="block text-[11.5px] font-medium text-[var(--text-primary)]">
                                    {new Date(entry.createdAt).toLocaleString()}
                                  </span>
                                  <span className="block break-all text-[10.5px] text-[var(--text-muted)]">
                                    {entry.sizeMb} MB · {entry.fileName}
                                  </span>
                                </button>
                              ))
                            )}
                            <div className="mt-1 border-t border-[var(--border-subtle)] pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setRestoreFor(null);
                                  openBackups();
                                }}
                                className="block w-full rounded px-2 py-1 text-left text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                              >
                                {t('instances.allBackups', 'All backups…')}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditForm(inst)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        {t('instances.edit', 'Edit')}
                      </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteFolderToo(false);
                          setConfirmDeleteId(inst.id);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[var(--danger)]/30 bg-[var(--danger-muted)] px-2.5 py-1 text-[12px] text-[var(--danger)] hover:bg-[var(--danger)]/20"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        {t('instances.remove', 'Remove')}
                      </button>
                    </div>

                    {transfer &&
                      (busyAction === `backup:${inst.id}` ||
                        busyAction === `clone:${inst.id}`) && (
                        <div className="mt-2">
                          <div className="h-1 overflow-hidden rounded bg-[var(--bg-inset)]">
                            <div
                              className={`h-full bg-[var(--accent)] transition-[width] duration-200 ${
                                transfer.percent < 0 ? 'w-1/3 animate-pulse' : ''
                              }`}
                              style={
                                transfer.percent >= 0
                                  ? { width: `${transfer.percent}%` }
                                  : undefined
                              }
                            />
                          </div>
                          <p className="mt-0.5 text-[10.5px] text-[var(--text-muted)] tabular-nums">
                            {transfer.detail}
                          </p>
                        </div>
                      )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {notice && (
        <div className="px-4 lg:px-6 pb-3 lg:pb-4">
          <p className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-[11.5px] text-[var(--text-secondary)]">
            {notice}
          </p>
        </div>
      )}

      {cleanupOpen && (
        <UnusedModsModal
          isOpen
          onClose={() => setCleanupOpen(false)}
          onRemoved={setNotice}
        />
      )}

      <SaveCompareModal
        isOpen={savesOpen}
        onClose={() => setSavesOpen(false)}
        onApplied={setNotice}
        instanceLabel={activeInstanceName}
        modNames={modNames}
      />

      <ModpackLinkModal
        isOpen={shareTarget !== null}
        mode="share"
        instance={shareTarget}
        registryRepo={registryRepo}
        onExportFile={
          shareTarget && onExportModpack
            ? () => onExportModpack(shareTarget)
            : undefined
        }
        onClose={() => setShareTarget(null)}
      />

      <ModpackCompareModal
        isOpen={compareOpen}
        onClose={() => setCompareOpen(false)}
      />

      <ModpackLinkModal
        isOpen={importLinkOpen}
        mode="import"
        onImportFile={
          onImportModpack
            ? () => {
                setImportLinkOpen(false);
                onImportModpack();
              }
            : undefined
        }
        onClose={() => setImportLinkOpen(false)}
        onImported={(preview) => onSharedModpackPreview?.(preview)}
      />
    </div>
  );
};
