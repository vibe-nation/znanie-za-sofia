import { TimelineEvent } from '../models';
import { textMatchesQuery } from './name-query';
import { RoleGroup, listsPeople } from './role-order';

/** One searchable name: an office-holder of the roles grid, a person tagged
    on the events, or both, merged on the exact name. */
export interface PersonRosterEntry {
  name: string;
  /** How many tenures the chart holds for them. */
  tenures: number;
  /** The events that carry them under `persons`, oldest first. */
  events: readonly TimelineEvent[];
}

/** Which half of the roster a search reads: the people of the roles grid
    (bars), the institutions panel's search, or the people of the events
    (lines), the header's. */
export type SearchScope = 'roles' | 'events';

/* An entry belongs to the roles scope by holding a bar, to the events scope
   by being carried by an event; someone who does both belongs to both. */
function inSearchScope(entry: PersonRosterEntry, scope: SearchScope): boolean {
  return scope === 'roles' ? entry.tenures > 0 : entry.events.length > 0;
}

/* The searchable roster: office-holders keyed by `items[].name`, and the
   tagged people keyed by `events[].persons[]`, one entry per name. Deduplicated
   because roles.json repeats a person once per tenure — that repetition is
   exactly what `tenures` reports — and sorted so the list reads the same way
   twice. Groups marked `"people": false` are skipped (`listsPeople`): their
   items are bodies, not people, and a search that offers to light one is
   offering a row the filter cannot mean. */
export function collectPersonRoster(roles: readonly RoleGroup[], events: readonly TimelineEvent[]): readonly PersonRosterEntry[] {
  const entries = new Map<string, { tenures: number; events: TimelineEvent[] }>();
  const entryOf = (name: string) => {
    let entry = entries.get(name);
    if (!entry) entries.set(name, (entry = { tenures: 0, events: [] }));
    return entry;
  };
  for (const group of roles) {
    if (!listsPeople(group)) continue;
    /* RoleGroup carries `items` through its index signature, so it arrives as
       `unknown` — narrow rather than cast. */
    const items = group['items'];
    if (!Array.isArray(items)) continue;
    for (const item of items as { name?: string }[]) {
      if (item?.name) entryOf(item.name).tenures++;
    }
  }
  const dated = [...events].sort((a, b) => a.date.localeCompare(b.date));
  for (const event of dated) {
    for (const name of new Set(event.persons ?? [])) entryOf(name).events.push(event);
  }
  return Array.from(entries, ([name, { tenures, events }]) => ({ name, tenures, events })).sort((a, b) => a.name.localeCompare(b.name, 'bg'));
}

/* A name answers a query by its own text, or by any of its events' titles.
   Word by word, in any order (`textMatchesQuery`). */
function rosterEntryMatches(entry: PersonRosterEntry, query: string): boolean {
  return textMatchesQuery(entry.name, query) || entry.events.some((event) => textMatchesQuery(event.title, query));
}

/**
 * The entries of one scope that answer `query`. Prefix matches lead: typing
 * "Бор" should reach Борисов before everyone whose middle name contains it.
 *
 * @param query Already trimmed and lowercased with the Bulgarian locale, as
 *   `personQueryNorm` holds it; an empty query lists the whole scope, in the
 *   roster's own name order, so the field doubles as a way to see who is in
 *   the chart at all.
 */
export function searchRoster(roster: readonly PersonRosterEntry[], scope: SearchScope, query: string): PersonRosterEntry[] {
  const scoped = roster.filter((entry) => inSearchScope(entry, scope));
  if (!query) return scoped;
  const rank = (entry: PersonRosterEntry) => (entry.name.toLocaleLowerCase('bg').startsWith(query) ? 0 : 1);
  return scoped.filter((entry) => rosterEntryMatches(entry, query)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'bg'));
}
