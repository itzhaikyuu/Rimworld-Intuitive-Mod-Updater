import React from 'react';

export interface SubTabItem<T extends string> {
  id: T;
  label: string;
}

interface SubTabBarProps<T extends string> {
  items: SubTabItem<T>[];
  active: T;
  onChange: (id: T) => void;
}

/**
 * The small tab strip under a main tab's header. Two tabs use it (Textures and
 * Troubleshooting); keeping it in one place means their hover, selected and
 * focus styling cannot drift apart.
 */
export function SubTabBar<T extends string>({
  items,
  active,
  onChange,
}: SubTabBarProps<T>) {
  return (
    <div
      role="tablist"
      className="flex items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-2"
    >
      {items.map((item) => {
        const isActive = item.id === active;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.id)}
            className={`px-3 py-1.5 rounded-md text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              isActive
                ? 'bg-[var(--bg-selected)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
