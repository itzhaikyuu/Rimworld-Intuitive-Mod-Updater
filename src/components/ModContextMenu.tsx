import React, { useEffect } from 'react';
import { Compass, Download, FolderOpen, ListPlus, RotateCcw } from 'lucide-react';
import { useTranslation } from '../i18n';

/**
 * Small right-click menu for a mod row.
 *
 * Opened from Installed Mods and Updater so a mod can be downloaded or queued
 * without leaving the list, and so its folder or its own Steam Workshop page
 * inside RIMU can be reached without hunting through the Mods directory.
 */

export interface ModContextTarget {
  x: number;
  y: number;
  /** Mod name, shown as the menu heading. */
  label: string;
  /** Folder name inside the active Mods folder. */
  folder: string;
  /** Steam Workshop ID, when the mod came from the Workshop. */
  workshopId?: string;
}

interface ModContextMenuProps {
  target: ModContextTarget | null;
  onOpenFolder: (folder: string) => void;
  /** Opens the mod's Workshop page in RIMU's own browser. */
  onOpenWorkshop?: (workshopId: string) => void;
  /** Adds the mod to the download queue and leaves the queue as it is. */
  onQueueDownload?: (workshopId: string) => void;
  /** Starts the mod's download immediately, ignoring a paused or queue-only. */
  onDownloadNow?: (workshopId: string) => void;
  /** Opens the backups RIMU kept for this mod, so an update can be undone. */
  onRestoreBackup?: (folder: string) => void;
  onClose: () => void;
}

const ITEM_HEIGHT = 36;
const HEADING_HEIGHT = 40;

export const ModContextMenu: React.FC<ModContextMenuProps> = ({
  target,
  onOpenFolder,
  onOpenWorkshop,
  onQueueDownload,
  onDownloadNow,
  onRestoreBackup,
  onClose,
}) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (!target) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!target) return null;

  const workshopId = target.workshopId;
  const showWorkshop = Boolean(workshopId && onOpenWorkshop);
  const showDownload = Boolean(workshopId && onDownloadNow);
  const showQueue = Boolean(workshopId && onQueueDownload);

  // Keep the menu inside the window when the row is near the right/bottom edge.
  const width = 232;
  const rows =
    1 +
    (showDownload ? 1 : 0) +
    (showQueue ? 1 : 0) +
    (showWorkshop ? 1 : 0) +
    (onRestoreBackup ? 1 : 0);
  const height = HEADING_HEIGHT + rows * ITEM_HEIGHT;
  const left = Math.min(target.x, window.innerWidth - width - 8);
  const top = Math.min(target.y, window.innerHeight - height - 8);

  return (
    <>
      <div
        className="fixed inset-0 z-[75]"
        onClick={onClose}
        onContextMenu={(event) => {
          event.preventDefault();
          onClose();
        }}
        aria-hidden="true"
      />
      <div
        role="menu"
        className="fixed z-[76] overflow-hidden rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] shadow-2xl"
        style={{ left, top, width }}
      >
        <div className="truncate border-b border-[var(--border-subtle)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-muted)]">
          {target.label}
        </div>
        {showDownload && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDownloadNow?.(workshopId!);
              onClose();
            }}
            className="flex w-full items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2 text-left text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <Download className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            {t('contextMenu.downloadNow', 'Download now')}
          </button>
        )}
        {showQueue && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onQueueDownload?.(workshopId!);
              onClose();
            }}
            className="flex w-full items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2 text-left text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <ListPlus className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            {t('contextMenu.queueDownload', 'Queue download')}
          </button>
        )}
        {showWorkshop && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenWorkshop?.(workshopId!);
              onClose();
            }}
            className="flex w-full items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2 text-left text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <Compass className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            {t('contextMenu.openWorkshop', 'Open in RIMU Workshop')}
          </button>
        )}
        {onRestoreBackup && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRestoreBackup(target.folder);
              onClose();
            }}
            className="flex w-full items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2 text-left text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            {t('contextMenu.restoreBackup', 'Restore previous version…')}
          </button>
        )}
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onOpenFolder(target.folder);
            onClose();
          }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
        >
          <FolderOpen className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          {t('contextMenu.openFolder', 'Open mod folder')}
        </button>
      </div>
    </>
  );
};
