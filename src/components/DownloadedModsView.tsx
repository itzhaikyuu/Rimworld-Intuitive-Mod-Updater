import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Folder,
  Power,
  Search,
  Trash2,
} from 'lucide-react';
import { DownloadedMod } from '../types/mods';
import { useTranslation } from '../i18n';

interface DownloadedModsViewProps {
  mods: DownloadedMod[];
  targetFolder: string;
  onToggleEnabled: (id: string) => void;
  onRequeueMod: (mod: DownloadedMod) => void;
  onRemoveMod: (id: string) => void;
}

export const DownloadedModsView: React.FC<DownloadedModsViewProps> = ({
  mods,
  targetFolder,
  onToggleEnabled,
  onRequeueMod,
  onRemoveMod,
}) => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [selectedModId, setSelectedModId] = useState<string>(mods[0]?.id ?? '');
  const [filterMode, setFilterMode] = useState<'all' | 'enabled' | 'disabled'>(
    'all'
  );

  const filteredMods = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mods.filter((mod) => {
      if (filterMode === 'enabled' && !mod.enabled) return false;
      if (filterMode === 'disabled' && mod.enabled) return false;
      if (!q) return true;
      return (
        mod.name.toLowerCase().includes(q) ||
        mod.packageId.toLowerCase().includes(q) ||
        mod.folder.toLowerCase().includes(q) ||
        mod.author.toLowerCase().includes(q)
      );
    });
  }, [mods, search, filterMode]);

  const activeMod =
    mods.find((m) => m.id === selectedModId) ?? filteredMods[0] ?? null;

  const enabledCount = mods.filter((m) => m.enabled).length;

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--bg-canvas)]">
      {/* Toolbar */}
      <div className="px-4 lg:px-6 py-3.5 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm min-w-[220px]">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('downloaded.filterPlaceholder', 'Filter downloaded mods or PackageId...')}
              className="w-full pl-9 pr-3 py-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)]">
            {(
              [
                { id: 'all', label: `All (${mods.length})` },
                { id: 'enabled', label: `Active (${enabledCount})` },
                {
                  id: 'disabled',
                  label: `Disabled (${mods.length - enabledCount})`,
                },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilterMode(btn.id)}
                className={`px-2.5 py-1 rounded text-[12px] font-medium whitespace-nowrap tabular-nums transition-colors ${
                  filterMode === btn.id
                    ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-heading)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[12px] font-mono text-[var(--text-muted)] truncate max-w-md">
          <Folder
            className="w-3.5 h-3.5 text-[var(--accent)] shrink-0"
            aria-hidden="true"
          />
          <span className="truncate">{targetFolder}</span>
        </div>
      </div>

      {/* Main Split View */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3">
        <div className="lg:col-span-2 overflow-y-auto border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)]">
          {filteredMods.length === 0 ? (
            <div className="px-6 py-16 text-center text-[var(--text-muted)]">
              No downloaded mods found in {targetFolder}.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {filteredMods.map((mod) => {
                const isSelected = activeMod?.id === mod.id;
                return (
                  <div
                    key={mod.id}
                    onClick={() => setSelectedModId(mod.id)}
                    className={`px-5 py-3 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[var(--bg-selected)]'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[13.5px] font-semibold text-[var(--text-heading)] truncate">
                          {mod.name}
                        </span>
                        <span className="text-[12px] text-[var(--text-muted)] font-mono tabular-nums">
                          v{mod.version}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] font-mono mt-0.5">
                        <span>{mod.packageId}</span>
                        <span aria-hidden="true">·</span>
                        <span>/{mod.folder}</span>
                        <span aria-hidden="true">·</span>
                        <span>{mod.sizeLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{mod.source}</span>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleEnabled(mod.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[12px] font-medium transition-colors ${
                          mod.enabled
                            ? 'bg-[var(--bg-selected)] border-[var(--status-ok)]/50 text-[var(--status-ok)]'
                            : 'bg-[var(--bg-surface-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        <Power className="w-3 h-3" aria-hidden="true" />
                        {mod.enabled ? 'Enabled' : 'Disabled'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onRequeueMod(mod)}
                        title="Re-download / Verify"
                        className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemoveMod(mod.id)}
                        title="Remove from list"
                        className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--status-err)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Inspector Panel */}
        <div className="p-5 bg-[var(--bg-topbar)] overflow-y-auto">
          {activeMod ? (
            <div className="space-y-4">
              <div>
                <div className="text-[11.5px] font-mono text-[var(--accent)]">
                  About/About.xml
                </div>
                <h3 className="font-display text-[17px] font-semibold text-[var(--text-heading)] mt-1">
                  {activeMod.name}
                </h3>
                <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
                  Author: {activeMod.author} · Installed {activeMod.installedAt}
                </p>
              </div>

              <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                {activeMod.description}
              </p>

              <dl className="p-3.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-2 text-[12px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">PackageId</dt>
                  <dd className="font-mono text-[var(--text-primary)] truncate">
                    {activeMod.packageId}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">Folder</dt>
                  <dd className="font-mono text-[var(--text-primary)]">
                    {activeMod.folder}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">Supported</dt>
                  <dd className="font-mono text-[var(--text-primary)]">
                    {activeMod.supportedVersions.join(', ')}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">Load State</dt>
                  <dd
                    className={`inline-flex items-center gap-1 ${
                      activeMod.enabled
                        ? 'text-[var(--status-ok)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {activeMod.enabled ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Power className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {activeMod.enabled
                      ? 'Active in ModsConfig.xml'
                      : 'Disabled in ModsConfig.xml'}
                  </dd>
                </div>
              </dl>

              <div>
                <div className="text-[12px] font-medium text-[var(--text-muted)] mb-1.5">
                  Dependencies
                </div>
                {activeMod.dependencies.length === 0 ? (
                  <p className="text-[12px] text-[var(--text-muted)]">
                    No external mod dependencies declared.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {activeMod.dependencies.map((dep) => (
                      <div
                        key={dep}
                        className="px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-[11.5px] text-[var(--text-secondary)]"
                      >
                        {dep}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-[13px] text-[var(--text-muted)]">
              Select a mod to inspect its About.xml manifest.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
