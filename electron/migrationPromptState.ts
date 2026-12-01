import fs from 'node:fs';
import path from 'node:path';

/**
 * Remembers how many launches the settings-folder question went unanswered, so
 * RIMU asks again next time instead of silently picking a folder forever, and
 * stops asking once that has happened twice.
 *
 * The file lives outside both settings folders, so moving either one cannot
 * lose the count.
 */
export const MAX_PROMPT_ATTEMPTS = 2;

export interface MigrationPromptState {
  attempts: number;
}

function attemptsFrom(raw: unknown): number {
  if (typeof raw !== 'object' || raw === null) return 0;
  const value = (raw as { attempts?: unknown }).attempts;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

export function readPromptAttempts(file: string): number {
  try {
    return attemptsFrom(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return 0;
  }
}

/**
 * Counts one unanswered launch. Pass the value already read to avoid a second
 * read-then-write in the same launch. Never throws: failing to record the
 * attempt just means RIMU asks again next time.
 */
export function recordPromptAttempt(file: string, attempts?: number): number {
  const previous = typeof attempts === 'number' ? attempts : readPromptAttempts(file);
  const next = Math.max(0, Math.floor(previous)) + 1;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ attempts: next }, null, 2) + '\n');
  } catch {
    // The count is advisory; a missing file only means one extra question.
  }
  return next;
}

/** Called once the user actually answers, so the question never returns. */
export function clearPromptState(file: string): void {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // Nothing depends on the file being gone.
  }
}
