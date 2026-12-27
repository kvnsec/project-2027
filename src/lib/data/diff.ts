export type Row = { id: string };

/** What this tab changed since it last read or wrote: records to store and ids to remove. */
export function changes<T extends Row>(before: T[], after: T[]) {
  const old = new Map(before.map((row) => [row.id, row]));
  const next = new Set(after.map((row) => row.id));
  return {
    put: after.filter((row) => JSON.stringify(old.get(row.id)) !== JSON.stringify(row)),
    remove: before.filter((row) => !next.has(row.id)).map((row) => row.id),
    existed: (id: string) => old.has(id),
  };
}

/** Apply those changes to a stored array, leaving every other entry (readable or not) as it was. */
export function mergeList<T extends Row>(stored: unknown[], before: T[], after: T[]): unknown[] {
  const diff = changes(before, after);
  const idOf = (item: unknown) => (item as Row | null)?.id as string;
  const put = new Map<string, T>(diff.put.map((row) => [row.id, row]));
  const kept = stored
    .filter((item) => !diff.remove.includes(idOf(item)))
    .map((item) => {
      const row = put.get(idOf(item));
      if (!row) return item;
      put.delete(row.id);
      return { ...(item as object), ...row };
    });
  // A record edited here but deleted in another tab stays deleted.
  return [...[...put.values()].filter((row) => !diff.existed(row.id)), ...kept];
}
