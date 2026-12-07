/**
 * How a stored load order differs from the active one, expressed the way the
 * history list shows it: what the snapshot gained, what it lost, and whether
 * the shared mods are in a different order.
 *
 * "added" counts ids the snapshot has and the current list does not; "removed"
 * counts the other way round. Both are plain counts because the list rows have
 * to stay one line.
 */
export interface OrderDiff {
  added: number;
  removed: number;
  orderChanged: boolean;
  /** True when nothing differs at all. */
  identical: boolean;
}

export function summarizeOrderDiff(
  snapshotIds: string[],
  currentIds: string[]
): OrderDiff {
  const snapshot = new Set(snapshotIds);
  const current = new Set(currentIds);
  let added = 0;
  let removed = 0;
  for (const id of snapshot) if (!current.has(id)) added += 1;
  for (const id of current) if (!snapshot.has(id)) removed += 1;

  const sharedSnapshot = snapshotIds.filter((id) => current.has(id));
  const sharedCurrent = currentIds.filter((id) => snapshot.has(id));
  const orderChanged =
    sharedSnapshot.length > 0 &&
    sharedSnapshot.join('\n') !== sharedCurrent.join('\n');

  return {
    added,
    removed,
    orderChanged,
    identical: added === 0 && removed === 0 && !orderChanged,
  };
}
