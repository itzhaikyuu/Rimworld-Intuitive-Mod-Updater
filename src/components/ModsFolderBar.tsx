import React from 'react';
import { ExternalLink, Folder, FolderSearch, Layers } from 'lucide-react';
import { GameInstance } from '../types/mods';
import { useTranslation } from '../i18n';

interface ModsFolderBarProps {
  modsFolderPath: string;
  onChangeFolder: () => void;
  onOpenFolder: () => void;
  resolutionNote?: string | null;
  instanceMode?: boolean;
  instances?: GameInstance[];
  activeInstance?: GameInstance | null;
  onSelectInstance?: (id: string) => void;
  onManageInstances?: () => void;
}

export const ModsFolderBar: React.FC<ModsFolderBarProps> = ({
  modsFolderPath,
  onChangeFolder,
  onOpenFolder,
  resolutionNote,
  instanceMode = false,
  instances = [],
  activeInstance = null,
  onSelectInstance,
  onManageInstances,
}) => {
  const { t } = useTranslation();
  return (
    <div className="px-4 lg:px-6 py-2 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
      <div className="flex items-center gap-2.5 flex-1 min-w-[260px]">
        {instanceMode ? (
          <div className="flex min-w-0 shrink items-center gap-2">
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent)] whitespace-nowrap">
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('nav.instance', 'Instance')}</span>
            </div>
            {instances.length > 0 && onSelectInstance ? (
              <select
                aria-label={t('folderBar.activeInstanceAria', 'Active Game Instance')}
                value={activeInstance?.id ?? ''}
                onChange={(e) => onSelectInstance(e.target.value)}
                title={activeInstance?.name}
                className="max-w-[220px] truncate px-2 py-1 rounded bg-[var(--bg-inset)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-heading)] focus:outline-none focus:border-[var(--accent)]"
              >
                {instances.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={onManageInstances}
                className="px-2 py-1 rounded bg-[var(--accent)]/15 border border-[var(--accent)]/40 text-[11.5px] font-medium text-[var(--accent)]"
              >
                Create Instance...
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)] whitespace-nowrap shrink-0">
            <Folder className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>Mods Folder</span>
          </div>
        )}

        <input
          type="text"
          readOnly
          value={modsFolderPath}
          aria-label={t(
            'folderBar.activeModsFolderAria',
            'Active RimWorld Mods Folder'
          )}
          title={modsFolderPath}
          className="flex-1 min-w-0 px-2.5 py-1 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-[12px] text-[var(--text-primary)] focus:outline-none select-all"
        />

        {resolutionNote && (
          <span className="hidden xl:inline text-[11.5px] text-[var(--status-ok)] whitespace-nowrap">
            {resolutionNote}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onChangeFolder}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)] whitespace-nowrap transition-colors"
        >
          <FolderSearch className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
          {t('folderBar.changeFolder', 'Change Folder')}
        </button>
        <button
          type="button"
          onClick={onOpenFolder}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)] whitespace-nowrap transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-secondary)]" aria-hidden="true" />
          {t('folderBar.openFolder', 'Open Folder')}
        </button>
      </div>
    </div>
  );
};
