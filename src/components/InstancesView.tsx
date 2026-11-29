import React, { useState } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  Layers,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  GameInstance,
  RimSortDetectionStatus,
  RimSortRegistrationStatus,
} from '../types/mods';
import { desktopApi } from '../utils/desktopApi';
import { useTranslation } from '../i18n';
import { pickDirectory, pickModsConfigFile } from '../utils/folderPicker';

interface InstancesViewProps {
  instancesFolder: string;
  instances: GameInstance[];
  activeInstanceId: string;
  rimSortStatus?: RimSortDetectionStatus | null;
  onRefreshRimSort?: () => Promise<RimSortDetectionStatus | null>;
  onSyncInstanceToRimSort?: (id: string) => Promise<RimSortRegistrationStatus>;
  onChangeInstancesFolder: (folder: string) => Promise<void>;
  onCreateInstance: (input: {
    name: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
    setActive?: boolean;
  }) => Promise<void>;
  onUpdateInstance: (input: {
    id: string;
    name?: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
  }) => Promise<void>;
  onDeleteInstance: (id: string) => Promise<void>;
  onSelectActiveInstance: (id: string) => Promise<void>;
}

interface InstanceFormState {
  name: string;
  description: string;
  modsFolderPath: string;
  modsConfigPath: string;
}

const EMPTY_FORM: InstanceFormState = {
  name: '',
  description: '',
  modsFolderPath: '',
  modsConfigPath: '',
};

export const InstancesView: React.FC<InstancesViewProps> = ({
  instancesFolder,
  instances,
  activeInstanceId,
  rimSortStatus,
  onRefreshRimSort,
  onSyncInstanceToRimSort,
  onChangeInstancesFolder,
  onCreateInstance,
  onUpdateInstance,
  onDeleteInstance,
  onSelectActiveInstance,
}) => {
  const { t } = useTranslation();
  const [folderDraft, setFolderDraft] = useState(instancesFolder);
  const [savingFolder, setSavingFolder] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<InstanceFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    });
    setErrorMsg(null);
    setFormOpen(true);
  };

  const handleBrowseInstancesFolder = async () => {
    const picked = await pickDirectory();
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
      setErrorMsg('Instance name is required.');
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
              Game Instances ({instances.length})
            </h1>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              Select an active instance to link its Mods folder and ModsConfig.xml
              across Updater, Downloader, Downloaded Mods, FCP, and ESCP.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12.5px] font-semibold text-[var(--accent-fg)] transition-colors"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          {t('instances.newInstance', 'New Instance')}
        </button>
      </div>

      {/* RimSort Detection Banner */}
      {rimSortStatus && (
        <div className="px-4 lg:px-6 py-2.5 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded font-medium ${
                rimSortStatus.present
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : 'bg-[var(--bg-inset)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
              }`}
            >
              {rimSortStatus.present
                ? 'RimSort Detected'
                : 'RimSort Not Found (Standalone Mode)'}
            </span>
            {rimSortStatus.present && (
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {rimSortStatus.dataDir}
              </span>
            )}
            {rimSortStatus.isRunning && (
              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-medium">
                RimSort is running — settings.json writes deferred until closed
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {rimSortStatus.isRunning && (
              <button
                type="button"
                onClick={async () => {
                  await desktopApi.closeRimSort();
                  if (onRefreshRimSort) await onRefreshRimSort();
                }}
                className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[11.5px] font-medium text-amber-300"
              >
                {t('instances.closeRimSort', 'Close RimSort')}
              </button>
            )}
            {onRefreshRimSort && (
              <button
                type="button"
                onClick={() => void onRefreshRimSort()}
                className="px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11.5px] text-[var(--text-primary)]"
              >
                {t('instances.refreshRimSort', 'Refresh RimSort Status')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Instances Save Folder Bar */}
      <div className="px-4 lg:px-6 py-3 bg-[var(--bg-inset)] border-b border-[var(--border-subtle)] flex flex-wrap items-center gap-2.5">
        <span className="text-[12px] font-medium text-[var(--text-muted)] shrink-0">
          Instances Folder:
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
          Browse...
        </button>
        {folderDraft.trim() !== instancesFolder && (
          <button
            type="button"
            onClick={handleSaveInstancesFolder}
            disabled={savingFolder}
            className="px-3 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12px] font-semibold text-[var(--accent-fg)] disabled:opacity-50"
          >
            Save Folder
          </button>
        )}
        <button
          type="button"
          onClick={() => desktopApi.openFolder(instancesFolder)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
        >
          <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
          Open
        </button>
      </div>

      {errorMsg && (
        <div className="mx-4 lg:mx-6 mt-3 px-3.5 py-2 rounded border border-[var(--danger)]/40 bg-[var(--danger-muted)] text-[12.5px] text-[var(--danger)]">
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
              {editingId ? 'Edit Instance' : 'Create New Instance'}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-primary)] mb-1">
                Instance Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Fallout Mojave 1.5, Medieval Run"
                className="w-full px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-primary)] mb-1">
                Description (optional)
              </label>
              <input
                type="text"
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                placeholder="Modpack notes or RimWorld version"
                className="w-full px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-primary)] mb-1">
                Mods Folder Path (leave blank for default inside Instances folder)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={form.modsFolderPath}
                  onChange={(e) =>
                    setForm({ ...form, modsFolderPath: e.target.value })
                  }
                  placeholder="Auto: <Instances Folder>/<Name>/Mods"
                  className="flex-1 px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-strong)] font-mono text-[12px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const picked = await pickDirectory();
                    if (picked) {
                      setForm((prev) => ({ ...prev, modsFolderPath: picked }));
                    }
                  }}
                  className="px-3 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
                >
                  Browse
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-primary)] mb-1">
                ModsConfig.xml Path (optional)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={form.modsConfigPath}
                  onChange={(e) =>
                    setForm({ ...form, modsConfigPath: e.target.value })
                  }
                  placeholder="Auto-detect default ModsConfig.xml"
                  className="flex-1 px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-strong)] font-mono text-[12px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const picked = await pickModsConfigFile();
                    if (picked) {
                      setForm((prev) => ({ ...prev, modsConfigPath: picked }));
                    }
                  }}
                  className="px-3 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
                >
                  Browse
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-3.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12.5px] text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12.5px] font-semibold text-[var(--accent-fg)] disabled:opacity-50"
            >
              {submitting
                ? 'Saving...'
                : editingId
                  ? 'Save Changes'
                  : 'Create Instance'}
            </button>
          </div>
        </form>
      )}

      {/* Instances List */}
      <div className="flex-1 overflow-y-auto px-4 lg:px-6 py-4">
        {instances.length === 0 ? (
          <div className="py-16 text-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6">
            <p className="text-[14px] font-medium text-[var(--text-heading)]">
              No instances created yet
            </p>
            <p className="text-[12.5px] text-[var(--text-muted)] mt-1">
              Create your first RimWorld instance to manage separate mod lists
              and Mods folders.
            </p>
            <button
              type="button"
              onClick={openCreateForm}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12.5px] font-semibold text-[var(--accent-fg)]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Create First Instance
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {instances.map((inst) => {
              const isActive = inst.id === activeInstanceId;
              return (
                <div
                  key={inst.id}
                  className={`p-4 rounded-lg border flex flex-col justify-between gap-3 transition-colors ${
                    isActive
                      ? 'border-[var(--accent)] bg-[var(--bg-surface-elevated)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display text-[14.5px] font-semibold text-[var(--text-heading)]">
                          {inst.name}
                        </span>
                        {isActive && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--accent)]/15 text-[var(--accent)] text-[11px] font-semibold">
                            <CheckCircle2
                              className="w-3 h-3"
                              aria-hidden="true"
                            />
                            Active Instance
                          </span>
                        )}
                      </div>
                    </div>

                    {inst.description && (
                      <p className="text-[12.5px] text-[var(--text-primary)]">
                        {inst.description}
                      </p>
                    )}

                    <div className="pt-1 space-y-1 text-[11.5px] text-[var(--text-muted)]">
                      <div className="font-mono truncate" title={inst.modsFolderPath}>
                        Mods: {inst.modsFolderPath}
                      </div>
                      <div
                        className="font-mono truncate"
                        title={inst.modsConfigPath || 'Auto-detect'}
                      >
                        ModsConfig: {inst.modsConfigPath || 'Auto-detect'}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                    <div className="flex items-center gap-1.5">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => onSelectActiveInstance(inst.id)}
                          className="px-3 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12px] font-semibold text-[var(--accent-fg)]"
                        >
                          Use Instance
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
                        Open Mods
                      </button>
                      {rimSortStatus?.present && onSyncInstanceToRimSort && (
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

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditForm(inst)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteInstance(inst.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--danger-muted)] hover:bg-[var(--danger)]/20 border border-[var(--danger)]/30 text-[12px] text-[var(--danger)]"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
