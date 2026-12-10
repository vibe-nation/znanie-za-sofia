import type { Catalog } from './catalog';
import type { CasesData } from './chart/cases';
import type { CouncillorsData } from './chart/councillors';

/* What the councillors' page and the cases' page print under their charts.
   The charts are drawn on a canvas, in the browser only, so without these
   lists the HTML the build writes holds a heading and no names: nothing for a
   search engine, a screen reader or a reader without scripts. */

/** One list in one council, with the councillors elected on it. */
export interface RosterList {
  name: string;
  color: string;
  /** Given and family name, alphabetical, each once. */
  members: string[];
}

export interface RosterTerm {
  id: string;
  /** „2023 – 2027“. */
  name: string;
  /** Everyone who sat on this council, successors included. */
  count: number;
  /** The largest list first. */
  lists: RosterList[];
}

/**
 * The councillors by council, the latest first, and in each by the list the
 * seat was won on — as the chart counts them: a later move to another group or
 * to the independents keeps the seat with its list.
 */
export function councilRoster(data: CouncillorsData): RosterTerm[] {
  const parties = new Map(data.parties.map((party) => [party.id, party]));
  return [...data.terms]
    .sort((a, b) => b.value[0].localeCompare(a.value[0]))
    .map((term) => {
      const byList = new Map<string, Set<string>>();
      for (const mandate of data.councillors) {
        if (mandate.term !== term.id) continue;
        const members = byList.get(mandate.party) ?? new Set<string>();
        members.add(mandate.name);
        byList.set(mandate.party, members);
      }
      const lists = [...byList]
        .map(([party, members]) => ({
          name: parties.get(party)?.name ?? party,
          color: parties.get(party)?.color ?? '#9ca3af',
          members: [...members].sort((a, b) => a.localeCompare(b, 'bg')),
        }))
        .sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name, 'bg'));
      return { id: term.id, name: term.name, count: lists.reduce((sum, list) => sum + list.members.length, 0), lists };
    });
}

/** One case against one accused: the charge, and how it ended once it has. */
export interface RosterCase {
  label: string;
  outcome?: string;
  /** The year it opens, the first investigation or trial. */
  from: string;
}

export interface RosterAccused {
  name: string;
  /** Their page, when the timeline has them (an office-holder of the company). */
  slug?: string;
  cases: RosterCase[];
}

/* A row is a case when it is investigated or tried; the others are the offices
   and the time deprived of liberty. */
const CASE_PHASES = new Set(['investigation', 'trial']);

/** The accused in the file's order, each with their cases. */
export function casesRoster(data: CasesData, catalog: Pick<Catalog, 'persons'>): RosterAccused[] {
  const slugs = new Map(catalog.persons.map((person) => [person.name, person.slug]));
  return data.people.map((person) => {
    const slug = slugs.get(person.name);
    return {
      name: person.name,
      ...(slug ? { slug } : {}),
      cases: person.rows
        .filter((row) => row.items.some((item) => CASE_PHASES.has(item.phase)))
        .map((row) => ({
          label: row.label,
          ...(row.outcome ? { outcome: row.outcome } : {}),
          from: row.items
            .map((item) => item.value[0])
            .sort()[0]
            .slice(0, 4),
        })),
    };
  });
}

/** One accused's cases on one line: „Присвояване (от 2006, оправдан), Пране на пари (от 2006)“. */
export function casesLine(cases: readonly RosterCase[]): string {
  return cases.map((c) => `${c.label} (от ${c.from}${c.outcome ? `, ${c.outcome}` : ''})`).join(', ');
}
