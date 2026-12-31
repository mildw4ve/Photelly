export function toggleSelection(current: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(current);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** Shift+click adds the inclusive range between the anchor and target to the selection. */
export function addRangeSelection(
  current: ReadonlySet<string>,
  orderedIds: readonly string[],
  anchorId: string | null,
  targetId: string,
): Set<string> {
  const targetIndex = orderedIds.indexOf(targetId);
  const anchorIndex = anchorId ? orderedIds.indexOf(anchorId) : -1;
  if (targetIndex < 0 || anchorIndex < 0) return toggleSelection(current, targetId);
  const next = new Set(current);
  const from = Math.min(anchorIndex, targetIndex);
  const to = Math.max(anchorIndex, targetIndex);
  for (let index = from; index <= to; index++) next.add(orderedIds[index]);
  return next;
}

/** Returns a pruned Set, or null when every selected id is still present. */
export function pruneSelection(current: ReadonlySet<string>, allowedIds: ReadonlySet<string>): Set<string> | null {
  let changed = false;
  const next = new Set<string>();
  for (const id of current) {
    if (allowedIds.has(id)) next.add(id);
    else changed = true;
  }
  return changed ? next : null;
}
