/* The names last picked in a search, kept in the browser across visits: the
   latest first, each once. Whatever the browser refuses (storage switched off,
   a value something else wrote) reads as nothing searched for yet. */

export const MAX_RECENT_SEARCHES = 5;

export function readRecentSearches(key: string): readonly string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(stored) ? stored.filter((name): name is string => typeof name === 'string').slice(0, MAX_RECENT_SEARCHES) : [];
  } catch {
    return [];
  }
}

export function storeRecentSearches(key: string, names: readonly string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(names));
  } catch {
    /* Not kept: the list still holds until the page is left. */
  }
}

/** The list after a pick: the name at its head, moved there if it was already in it. */
export function withRecentSearch(names: readonly string[], name: string): readonly string[] {
  return [name, ...names.filter((other) => other !== name)].slice(0, MAX_RECENT_SEARCHES);
}
