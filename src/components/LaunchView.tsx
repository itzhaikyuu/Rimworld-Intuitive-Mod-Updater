import React, { useEffect, useMemo, useState } from 'react';
import { Info, Play, Settings } from 'lucide-react';
import {
  LAUNCH_OPTIONS,
  buildLaunchArgs,
  toggleLaunchOption,
} from '../utils/launchOptions';
import { readLaunchPrefs, writeLaunchPrefs } from '../utils/launchPrefs';
import { rimWorldExeFileName } from '../utils/platformInfo';
import { desktopApi } from '../utils/desktopApi';
import { useTranslation } from '../i18n';

interface LaunchViewProps {
  exePath: string;
  onOpenSettings: () => void;
  onLaunch: (args: string[]) => Promise<void>;
}

export const LaunchView: React.FC<LaunchViewProps> = ({
  exePath,
  onOpenSettings,
  onLaunch,
}) => {
  const { t } = useTranslation();
  const initialPrefs = useMemo(() => readLaunchPrefs(), []);
  const [selected, setSelected] = useState<string[]>(initialPrefs.selected);
  const [width, setWidth] = useState(initialPrefs.width);
  const [height, setHeight] = useState(initialPrefs.height);
  const [launching, setLaunching] = useState(false);
  const [syncNote, setSyncNote] = useState('');

  useEffect(() => {
    writeLaunchPrefs({ selected, width, height });
  }, [selected, width, height]);

  // Main process copies instance mods into the game's Mods folder before
  // launching; show what it is doing instead of a frozen button.
  useEffect(
    () =>
      desktopApi.onGameModSync((event) => {
        if (event.phase === 'scanning') {
          setSyncNote(
            t(
              'launchView.syncScanning',
              'Checking which mods are missing from the game folder...'
            )
          );
        } else if (event.phase === 'copying') {
          setSyncNote(
            t('launchView.syncCopying', {
              copied: event.copied,
              total: event.total,
              current: event.current ? ` (${event.current})` : '',
            })
          );
        } else {
          setSyncNote(
            t('launchView.syncReady', 'Mods ready. Starting RimWorld...')
          );
        }
      }),
    [t]
  );

  const args = useMemo(
    () => buildLaunchArgs(selected, { width, height }),
    [selected, width, height]
  );

  const canLaunch = Boolean(exePath.trim());

  const handleLaunch = async () => {
    if (!canLaunch || launching) return;
    setLaunching(true);
    setSyncNote('');
    try {
      await onLaunch(args);
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[var(--bg-canvas)]">
      <div className="max-w-4xl mx-auto px-4 lg:px-8 py-6 space-y-5">
        {/* Launch card */}
        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-display text-[18px] font-semibold text-[var(--text-heading)]">
                {t('launchView.title', 'Launch RimWorld')}
              </h2>
              <p className="text-[12.5px] text-[var(--text-muted)] mt-1">
                {t(
                  'launchView.subtitle',
                  'Starts the game with the options selected below. Mods are loaded from your ModsConfig.xml exactly as RimWorld reads it.'
                )}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] font-mono">
                <span className="text-[var(--text-muted)]">
                  {t('launchView.executable', 'Executable')}
                </span>
                <span
                  className={`min-w-0 max-w-xl truncate ${
                    canLaunch
                      ? 'text-[var(--text-secondary)]'
                      : 'text-[var(--status-warn)]'
                  }`}
                >
                  {canLaunch
                    ? exePath
                    : t('launchView.notSet', 'Not set yet')}
                </span>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <Settings className="w-3 h-3" aria-hidden="true" />
                  {t('launchView.change', 'Change')}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleLaunch()}
              disabled={!canLaunch || launching}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 disabled:cursor-not-allowed text-[13.5px] font-semibold text-[var(--accent-fg)] shrink-0 transition-colors"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              {launching
                ? t('launchView.launching', 'Launching…')
                : t('launchView.launchGame', 'Launch Game')}
            </button>
          </div>
          {launching && syncNote && (
            <p className="mt-3 text-[12px] text-[var(--text-muted)]" role="status">
              {syncNote}
            </p>
          )}
          {!canLaunch && (
            <p className="mt-3 text-[12px] text-[var(--status-warn)]">
              {t(
                'launchView.needsExe',
                'Set the RimWorld executable path in Settings (Settings → RimWorld Executable) to enable launching.'
              )}
            </p>
          )}
        </section>

        {/* Launch options */}
        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13.5px] font-semibold text-[var(--text-heading)]">
              {t('launchView.optionsTitle', 'Launch options')}
            </h3>
            <span className="text-[11.5px] text-[var(--text-muted)]">
              {t(
                'launchView.optionsHint',
                'Hover an option for what it does'
              )}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
            {LAUNCH_OPTIONS.map((option) => {
              const active = selected.includes(option.id);
              return (
                <div key={option.id} className="relative group">
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setSelected((prev) => toggleLaunchOption(prev, option.id))
                    }
                    className={`w-full flex items-start gap-2.5 px-3 py-2.5 rounded-md border text-left transition-colors ${
                      active
                        ? 'bg-[var(--bg-selected)] border-[var(--accent)]/50'
                        : 'bg-[var(--bg-surface-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-[var(--accent)] border-[var(--accent)]'
                          : 'border-[var(--border-strong)]'
                      }`}
                    >
                      {active && (
                        <span className="w-1.5 h-1.5 rounded-sm bg-[var(--accent-fg)]" />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[12.5px] font-medium ${
                            active
                              ? 'text-[var(--text-heading)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {option.label}
                        </span>
                        {option.recommended && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-[var(--status-ok)]/15 text-[var(--status-ok)]">
                            {t('launchView.recommended', 'Recommended')}
                          </span>
                        )}
                      </span>
                      <span className="block font-mono text-[11px] text-[var(--text-muted)] mt-0.5">
                        {option.id === 'resolution'
                          ? `-screen-width ${width} -screen-height ${height}`
                          : option.args.join(' ')}
                      </span>
                    </span>
                    <Info
                      className="w-3.5 h-3.5 ml-auto text-[var(--text-muted)] shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                  <div
                    role="tooltip"
                    className="pointer-events-none absolute left-0 right-0 top-full z-20 mt-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-topbar)] px-3 py-2 text-[11.5px] leading-relaxed text-[var(--text-secondary)] shadow-xl opacity-0 group-hover:opacity-100 transition-opacity duration-100"
                  >
                    {option.summary}
                  </div>
                </div>
              );
            })}
          </div>

          {selected.includes('resolution') && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
              <label
                htmlFor="launch-width"
                className="text-[var(--text-muted)]"
              >
                {t('launchView.width', 'Width')}
              </label>
              <input
                id="launch-width"
                type="number"
                min={640}
                max={7680}
                step={1}
                value={width}
                onChange={(e) => setWidth(Number(e.target.value))}
                className="w-24 px-2 py-1 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px]"
              />
              <label
                htmlFor="launch-height"
                className="text-[var(--text-muted)]"
              >
                {t('launchView.height', 'Height')}
              </label>
              <input
                id="launch-height"
                type="number"
                min={640}
                max={7680}
                step={1}
                value={height}
                onChange={(e) => setHeight(Number(e.target.value))}
                className="w-24 px-2 py-1 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px]"
              />
            </div>
          )}
        </section>

        {/* Command preview */}
        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11.5px] font-mono text-[var(--accent)]">
            {t('launchView.commandPreview', 'Command preview')}
          </div>
          <code className="mt-1.5 block break-all font-mono text-[12px] text-[var(--text-secondary)]">
            {canLaunch ? exePath : rimWorldExeFileName()}
            {args.length > 0 ? ` ${args.join(' ')}` : ''}
          </code>
        </section>
      </div>
    </div>
  );
};
