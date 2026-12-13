/* Which kinds of company the reader hid on /obshtinski-druzhestva, kept in
   the browser across visits. The hidden ones are stored, not the shown, so a
   kind the data gains later is shown until the reader hides it; whatever the
   browser refuses (storage switched off, a value something else wrote) reads
   as nothing hidden. */

export const COMPANY_GROUPS_STORAGE_KEY = 'znanie-za-sofia.companies-groups';

/** The hidden kinds that `known` still lists. */
export function readHiddenGroups(known: readonly string[]): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(COMPANY_GROUPS_STORAGE_KEY) ?? '[]');
    return Array.isArray(stored) ? new Set(stored.filter((id): id is string => typeof id === 'string' && known.includes(id))) : new Set();
  } catch {
    return new Set();
  }
}

export function writeHiddenGroups(hidden: ReadonlySet<string>): void {
  try {
    localStorage.setItem(COMPANY_GROUPS_STORAGE_KEY, JSON.stringify([...hidden]));
  } catch {
    /* Not kept: the choice still holds until the page is left. */
  }
}
