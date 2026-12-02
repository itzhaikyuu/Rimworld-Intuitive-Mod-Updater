import React from 'react';
import { X } from 'lucide-react';
import { LaunchView } from './LaunchView';
import { useTranslation } from '../i18n';

interface LaunchModalProps {
  isOpen: boolean;
  onClose: () => void;
  exePath: string;
  onOpenSettings: () => void;
  onLaunch: (args: string[]) => Promise<void>;
}

export const LaunchModal: React.FC<LaunchModalProps> = ({
  isOpen,
  onClose,
  exePath,
  onOpenSettings,
  onLaunch,
}) => {
  const { t } = useTranslation();

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('launch.ariaLabel', 'Launch RimWorld')}
    >
      <div className="w-full max-w-3xl rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-topbar)]">
          <h2 className="font-display text-[15px] font-semibold text-[var(--text-heading)]">
            {t('launch.title', 'Launch RimWorld')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('launch.closeOptions', 'Close launch options')}
            className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0 flex flex-col">
          <LaunchView
            exePath={exePath}
            onOpenSettings={onOpenSettings}
            onLaunch={onLaunch}
          />
        </div>
      </div>
    </div>
  );
};
