import React, { useMemo, useState } from 'react';
import {
  ArrowUpCircle,
  Download,
  GitBranch,
  Images,
  Layers,
  ListOrdered,
  Network,
  Package,
  Play,
  Settings,
  Share2,
  Users,
  Wrench,
} from 'lucide-react';
import { MainTab } from '../types/mods';
import { useTranslation } from '../i18n';
import { useNavItems } from './TopNav';
import { readUiPrefs, writeUiPrefs } from '../utils/uiPrefs';
import {
  moveNavItem,
  orderNavItems,
  sanitizeNavOrder,
} from '../utils/navOrder';

interface SideNavProps {
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
  instanceMode: boolean;
  showCollabProjects?: boolean;
  queueCount: number;
  activeDownloadCount: number;
  onToggleQueue: () => void;
  onOpenSettings: () => void;
  onQuickLaunch: () => void;
  /** Icons only, for the rail layout. */
  compact?: boolean;
}

/** Box for a nav control: a full-width row, or a square in the rail. */
function boxClass(compact: boolean, extra = ''): string {
  return `inline-flex items-center rounded-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
    compact ? 'justify-center w-11 h-10' : `w-full px-3 py-2 ${extra}`
  }`;
}

const TAB_ICONS: Record<MainTab, React.ComponentType<{ className?: string }>> = {
  updater: ArrowUpCircle,
  downloader: Download,
  downloaded: Package,
  textures: Images,
  troubleshooting: Wrench,
  fcp: Users,
  escp: Network,
  instances: Layers,
  shared: Share2,
  git: GitBranch,
};

/**
 * Vertical main navigation, the alternative to TopNav. Same props and same
 * callbacks, so switching layouts changes where the tabs live and nothing else.
 */
export const SideNav: React.FC<SideNavProps> = ({
  activeTab,
  onSelectTab,
  instanceMode,
  showCollabProjects = false,
  queueCount,
  activeDownloadCount,
  onToggleQueue,
  onOpenSettings,
  onQuickLaunch,
  compact = false,
}) => {
  const { t } = useTranslation();
  const navItems = useNavItems(instanceMode, showCollabProjects);
  // Tabs are reorderable in every layout, not just the top bar, so the same
  // drag logic lives here and writes the same preference.
  const [dragId, setDragId] = useState<MainTab | null>(null);
  const [order, setOrder] = useState<MainTab[]>(() =>
    sanitizeNavOrder(readUiPrefs().navOrder)
  );
  const orderedItems = useMemo(
    () => orderNavItems(navItems, order),
    [navItems, order]
  );

  const moveTo = (id: MainTab, targetIndex: number) => {
    const visibleIds = orderedItems.map((entry) => entry.id);
    const next = moveNavItem(visibleIds, order, id, targetIndex);
    setOrder(next);
    writeUiPrefs({ navOrder: next });
  };

  return (
    <nav
      aria-label={t('nav.mainNavigation', 'Main navigation')}
      className={`flex flex-col shrink-0 h-full bg-[var(--bg-topbar)] border-r border-[var(--border-subtle)] py-3 gap-1 ${
        compact ? 'w-16 items-center' : 'w-52 px-2'
      }`}
    >
      <button
        type="button"
        onClick={onQuickLaunch}
        title={t('nav.play', 'Play RimWorld')}
        aria-label={t('nav.play', 'Play RimWorld')}
        className={`${boxClass(compact, 'gap-2')} bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)]`}
      >
        <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
        {!compact && (
          <span className="font-display text-[13px] font-semibold tracking-tight">
            {t('nav.play', 'Play')}
          </span>
        )}
      </button>

      <div
        className={`flex flex-col gap-0.5 mt-2 ${compact ? 'items-center' : ''}`}
      >
        {orderedItems.map((item, index) => {
          const isActive = activeTab === item.id;
          const Icon = TAB_ICONS[item.id];
          return (
            <button
              key={item.id}
              type="button"
              draggable
              onClick={() => onSelectTab(item.id)}
              onDragStart={(event) => {
                setDragId(item.id);
                event.dataTransfer.effectAllowed = 'move';
                // Firefox only starts a drag with data set.
                event.dataTransfer.setData('text/plain', item.id);
              }}
              onDragOver={(event) => {
                if (!dragId || dragId === item.id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                moveTo(dragId, index);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragId(null);
              }}
              onDragEnd={() => setDragId(null)}
              onKeyDown={(event) => {
                if (!event.altKey) return;
                if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  moveTo(item.id, index - 1);
                  onSelectTab(item.id);
                } else if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  moveTo(item.id, index + 1);
                  onSelectTab(item.id);
                }
              }}
              title={compact ? item.label : t(
                'nav.reorderHint',
                'Drag to reorder. Alt with the arrow keys moves a focused tab.'
              )}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`${boxClass(compact, 'gap-2.5')} relative text-[13px] font-medium ${
                isActive
                  ? 'bg-[var(--bg-selected)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!compact && <span className="truncate">{item.label}</span>}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-[2px] bg-[var(--accent)]"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-auto flex flex-col gap-0.5">
        <button
          type="button"
          onClick={onToggleQueue}
          title={t('nav.viewQueueCount', { count: queueCount })}
          aria-label={t('nav.viewQueueCount', { count: queueCount })}
          className={`${boxClass(compact, 'gap-2 text-[12.5px]')} border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)]`}
        >
          <ListOrdered
            className="w-4 h-4 shrink-0 text-[var(--accent)]"
            aria-hidden="true"
          />
          {!compact && (
            <span className="tabular-nums truncate">
              {t('nav.viewQueue', 'View Queue')} ({queueCount})
              {activeDownloadCount > 0 && (
                <span className="ml-1 font-mono text-[11px] text-[var(--status-info)]">
                  · {activeDownloadCount}
                </span>
              )}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label={t('nav.openSettings', 'Open settings')}
          title={t('settings.title', 'Settings')}
          className={`${boxClass(compact, 'gap-2 text-[12.5px]')} border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)]`}
        >
          <Settings className="w-4 h-4 shrink-0 text-[var(--accent)]" />
          {!compact && <span>{t('settings.title', 'Settings')}</span>}
        </button>
      </div>
    </nav>
  );
};
