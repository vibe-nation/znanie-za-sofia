import type { Catalog } from './catalog';
import type { CasesData } from './chart/cases';

/* What the cases' page prints under its chart. The chart is drawn on a canvas,
   in the browser only, so without this list the HTML the build writes holds a
   heading and no names: nothing for a search engine, a screen reader or a
   reader without scripts. */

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
