/**
 * Load-order math for texture conflicts.
 *
 * RimWorld uses the texture from the mod that loads last, so making a mod win
 * means moving it after the other mods that ship the same file and leaving
 * everything else alone.
 */
export function orderWithWinner(
  order: string[],
  winnerId: string,
  groupIds: string[]
): string[] {
  const others = groupIds.filter(
    (id) => id !== winnerId && order.includes(id)
  );
  if (others.length === 0) return order;
  const winnerIndex = order.indexOf(winnerId);
  const lastOtherIndex = Math.max(...others.map((id) => order.indexOf(id)));
  // Already after every other mod in the group: moving it would only shuffle
  // unrelated mods around it.
  if (winnerIndex > lastOtherIndex) return order;
  const without = order.filter((id) => id !== winnerId);
  const lastOther = Math.max(...others.map((id) => without.indexOf(id)));
  if (lastOther < 0) return order;
  const next = [...without];
  next.splice(lastOther + 1, 0, winnerId);
  return next;
}
