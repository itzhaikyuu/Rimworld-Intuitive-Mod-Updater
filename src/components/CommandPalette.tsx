import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from '../i18n';

export interface CommandItem {
  id: string;
  label: string;
  /** Shown right of the label, e.g. the group or a shortcut. */
  hint?: string;
  /** Extra words that should match, without being displayed. */
  keywords?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  items: CommandItem[];
}

/**
 * Ctrl+K switcher for the tabs and the handful of actions that otherwise live
 * in the toolbar or the nav. Every item is matched on its label and keywords.
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  items,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    // The overlay mounts after the keypress, so focus on the next frame.
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const matches = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return items;
    return items.filter((item) => {
      const haystack = `${item.label} ${item.hint ?? ''} ${item.keywords ?? ''}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [items, query]);

  useEffect(() => {
    setActive((prev) => (prev >= matches.length ? 0 : prev));
  }, [matches.length]);

  useEffect(() => {
    const node = listRef.current?.children[active] as HTMLElement | undefined;
    node?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const runItem = (item: CommandItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/45 px-4 pt-[12vh] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t('command.openAria', 'Command palette')}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActive((prev) => (prev + 1) % Math.max(matches.length, 1));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive(
                  (prev) => (prev - 1 + matches.length) % Math.max(matches.length, 1)
                );
              } else if (event.key === 'Enter') {
                event.preventDefault();
                runItem(matches[active]);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
              }
            }}
            placeholder={t('command.placeholder', 'Type a command…')}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-muted)]">
            Esc
          </kbd>
        </div>

        {matches.length === 0 ? (
          <p className="px-4 py-6 text-center text-[12px] text-[var(--text-muted)]">
            {t('command.empty', 'No matching command.')}
          </p>
        ) : (
          <div ref={listRef} className="max-h-[52vh] overflow-y-auto py-1">
            {matches.map((item, index) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActive(index)}
                onClick={() => runItem(item)}
                className={`flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-[12.5px] ${
                  index === active
                    ? 'bg-[var(--bg-selected)] text-[var(--text-heading)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <span className="truncate">{item.label}</span>
                {item.hint && (
                  <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                    {item.hint}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default CommandPalette;
