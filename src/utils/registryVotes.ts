/**
 * Vote rules for the shared list.
 *
 * Kept away from React so they can be tested with plain Node. Nothing here
 * remembers a vote: the counts and the account's own reaction are read from the
 * submission issues, so the button state is only ever as old as the last load.
 */

export type RegistryVote = 1 | -1 | 0;

export interface VotableEntry {
  file: string;
  updatedAt: string;
  up: number;
  down: number;
  issue: number;
}

/** Pressing the vote you already have takes it back; anything else replaces it. */
export function nextVote(current: RegistryVote, pressed: 1 | -1): RegistryVote {
  return current === pressed ? 0 : pressed;
}

/** Counts after a vote, before GitHub answers. */
export function applyVote(
  counts: { up: number; down: number },
  current: RegistryVote,
  next: RegistryVote
): { up: number; down: number } {
  let up = counts.up;
  let down = counts.down;
  if (current === 1) up -= 1;
  if (current === -1) down -= 1;
  if (next === 1) up += 1;
  if (next === -1) down += 1;
  return { up: Math.max(0, up), down: Math.max(0, down) };
}

export function scoreOf(entry: { up: number; down: number }): number {
  return entry.up - entry.down;
}

/** Highest score first, then newest; or simply newest. */
export function sortEntries<T extends VotableEntry>(
  entries: T[],
  sort: 'top' | 'new'
): T[] {
  const byDate = (a: VotableEntry, b: VotableEntry) =>
    String(b.updatedAt).localeCompare(String(a.updatedAt));
  return [...entries].sort((a, b) =>
    sort === 'new' ? byDate(a, b) : scoreOf(b) - scoreOf(a) || byDate(a, b)
  );
}
