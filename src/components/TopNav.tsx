import React from 'react';
import { ListOrdered, Settings } from 'lucide-react';
import { MainTab } from '../types/mods';
import { useTranslation } from '../i18n';

interface TopNavProps {
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
  instanceMode: boolean;
  showCollabProjects?: boolean;
  queueCount: number;
  activeDownloadCount: number;
  onToggleQueue: () => void;
  onOpenSettings: () => void;
}

const BASE_NAV_ITEMS: { id: MainTab; label: string }[] = [
  { id: 'updater', label: 'Updater' },
  { id: 'downloader', label: 'Downloader' },
  { id: 'downloaded', label: 'Downloaded Mods' },
  { id: 'fcp', label: 'FCP' },
  { id: 'escp', label: 'ESCP' },
];

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  onSelectTab,
  instanceMode,
  showCollabProjects = false,
  queueCount,
  activeDownloadCount,
  onToggleQueue,
  onOpenSettings,
}) => {
  const { t } = useTranslation();
  const labelMap: Record<MainTab, string> = {
    updater: t('nav.updater'),
    downloader: t('nav.downloader'),
    downloaded: t('nav.downloaded'),
    fcp: t('nav.fcp'),
    escp: t('nav.escp'),
    instances: t('nav.instances'),
  };
  const visibleBase = (showCollabProjects
    ? BASE_NAV_ITEMS
    : BASE_NAV_ITEMS.filter((item) => item.id !== 'fcp' && item.id !== 'escp')
  ).map((item) => ({ ...item, label: labelMap[item.id] }));
  const navItems = instanceMode
    ? [...visibleBase, { id: 'instances' as MainTab, label: labelMap.instances }]
    : visibleBase;
  return (
    <header className="flex items-center justify-between gap-4 lg:gap-8 px-4 lg:px-6 h-14 bg-[var(--bg-topbar)] border-b border-[var(--border-subtle)] shrink-0">
      {/* Zone 1: Single-line Brand Title */}
      <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="text-[var(--accent)] shrink-0"
        >
          <polygon
            points="12,2 21,7 21,17 12,22 3,17 3,7"
            stroke="currentColor"
            strokeWidth="1.75"
            fill="var(--bg-surface-elevated)"
          />
          <path
            d="M12 7v7m0 0l-3.5-3.5M12 14l3.5-3.5M7.5 17h9"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="font-display text-[15px] font-semibold tracking-tight text-[var(--text-heading)]">
          RimWorld Mod Updater
        </span>
      </div>

      {/* Zone 2: Main Navigation Tabs */}
      <nav
        aria-label="Main navigation"
        className="flex items-center gap-1 sm:gap-5 h-full overflow-x-auto no-scrollbar"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative h-full px-2.5 flex items-center text-[13.5px] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                isActive
                  ? 'text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-1 right-1 h-[2px] bg-[var(--accent)]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Queue & Settings Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleQueue}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[13px] font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <ListOrdered
            className="w-4 h-4 text-[var(--accent)]"
            aria-hidden="true"
          />
          <span className="tabular-nums">{t('nav.viewQueue', 'View Queue')} ({queueCount})</span>
          {activeDownloadCount > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-[var(--status-info)]">
              · {activeDownloadCount} active
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open Settings"
          title="Settings"
          className="p-2 rounded-md bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <Settings className="w-4 h-4 text-[var(--accent)]" />
        </button>
      </div>
    </header>
  );
};
