import React, { useEffect } from 'react';
import { Compass, FolderOpen } from 'lucide-react';

/**
 * Small right-click menu for a mod row.
 *
 * Opened from Installed Mods and Updater so a mod's folder, or its own Steam
 * Workshop page inside RIMU, can be reached without hunting through the Mods
 * directory.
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
  onClose: () => void;
}

export const ModContextMenu: React.FC<ModContextMenuProps> = ({
  target,
  onOpenFolder,
  onOpenWorkshop,
  onClose,
}) => {
  useEffect(() => {
    if (!target) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!target) return null;

  // Keep the menu inside the window when the row is near the right/bottom edge.
  const width = 224;
  const showWorkshop = Boolean(target.workshopId && onOpenWorkshop);
  const height = showWorkshop ? 112 : 76;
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
        {showWorkshop && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenWorkshop?.(target.workshopId!);
              onClose();
            }}
            className="flex w-full items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2 text-left text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <Compass className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            Open in RIMU Workshop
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
          Open mod folder
        </button>
      </div>
    </>
  );
};
