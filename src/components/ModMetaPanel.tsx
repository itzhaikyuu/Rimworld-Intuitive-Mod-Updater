import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import type { ModMetaEntry } from '../types/mods';

interface ModMetaPanelProps {
  /** Current tags and note, or undefined when this mod has neither yet. */
  entry?: ModMetaEntry;
  /** Tags and/or the note changed; the parent persists it. */
  onChange: (patch: { tags?: string[]; note?: string }) => void;
}

const MAX_TAGS = 12;

/**
 * Tags and a private note for one mod. The note is saved when the field loses
 * focus rather than on every keystroke, so typing does not write the file
 * dozens of times.
 */
export const ModMetaPanel: React.FC<ModMetaPanelProps> = ({ entry, onChange }) => {
  const { t } = useTranslation();
  const tags = entry?.tags ?? [];
  const savedNote = entry?.note ?? '';
  const [tagDraft, setTagDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState(savedNote);

  const addTags = () => {
    const parts = tagDraft
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const seen = new Set(tags.map((tag) => tag.toLowerCase()));
    const next = [...tags];
    for (const part of parts) {
      const key = part.toLowerCase();
      if (seen.has(key) || next.length >= MAX_TAGS) continue;
      seen.add(key);
      next.push(part);
    }
    setTagDraft('');
    if (next.length !== tags.length) onChange({ tags: next });
  };

  const removeTag = (tag: string) => {
    onChange({ tags: tags.filter((item) => item !== tag) });
  };

  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1.5 text-[12px] font-medium text-[var(--text-muted)]">
          {t('downloaded.tags', 'Tags')}
        </div>
        {tags.length === 0 ? (
          <p className="mb-1.5 text-[11.5px] text-[var(--text-muted)]">
            {t('downloaded.tagsEmpty', 'No tags yet.')}
          </p>
        ) : (
          <div className="mb-1.5 flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => removeTag(tag)}
                  aria-label={t('downloaded.removeTagAria', { tag })}
                  className="text-[var(--text-muted)] hover:text-[var(--status-err)]"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={tagDraft}
            onChange={(event) => setTagDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ',') {
                event.preventDefault();
                addTags();
              }
            }}
            onBlur={addTags}
            placeholder={t('downloaded.tagPlaceholder', 'Add a tag, comma separated')}
            className="min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="button"
            onClick={addTags}
            aria-label={t('downloaded.addTagAria', 'Add tag')}
            className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--accent)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div>
        <div className="mb-1.5 text-[12px] font-medium text-[var(--text-muted)]">
          {t('downloaded.note', 'Note')}
        </div>
        <textarea
          value={noteDraft}
          onChange={(event) => setNoteDraft(event.target.value)}
          onBlur={() => {
            if (noteDraft !== savedNote) onChange({ note: noteDraft });
          }}
          rows={3}
          placeholder={t(
            'downloaded.notePlaceholder',
            'Private note about this mod — patched, why it is disabled, what breaks…'
          )}
          className="w-full resize-y rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-[11.5px] leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
        />
        <p className="mt-1 text-[11px] text-[var(--text-muted)]">
          {t(
            'downloaded.metaHint',
            'Stored by RIMU, not in the mod folder, so updating the mod keeps it.'
          )}
        </p>
      </div>
    </div>
  );
};

export default ModMetaPanel;
