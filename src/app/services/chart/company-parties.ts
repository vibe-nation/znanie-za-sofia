import type { Source } from '../../models';

/* public/data/company-parties.json: the parties of people who ran the
   municipal companies, by the three names of companies.json. Only where a
   source ties the very person of the company to the party: a namesake on a
   candidates' list is not enough, nor is a party's „quota“. */

/** What ties a person to one party. */
export interface PartyTie {
  /** `PartyKey.id`. */
  id: string;
  party: string;
  /** The party on a bar, where its name is too long for one: „КОД“. */
  short?: string;
  /** „член от 2007 г.“, „общински съветник, 2011–2023 г.“ */
  roles: string[];
  /** Each with the words that bear it out (`quote`). */
  sources: Source[];
  /** The key's colour of it: not in the data, the chart puts it in. */
  color?: string;
}

/** A colour of the key over the chart: a party's, or all the small ones'. */
export interface PartyKey {
  id: string;
  name: string;
  color: string;
}

export interface CompanyParties {
  parties: PartyKey[];
  people: Record<string, PartyTie[]>;
}

/** The colours a person's bars are marked with, each once. */
export function partyMarks(parties: CompanyParties | null, fullName: string): PartyKey[] {
  const ids = new Set(parties?.people[fullName]?.map((tie) => tie.id));
  return [...ids].flatMap((id) => parties!.parties.find((key) => key.id === id) ?? []);
}

/** The key: the parties of whoever is on the chart, in the data's order, with how many people each has. */
export function partyLegend(parties: CompanyParties, posts: readonly { fullName: string }[]): (PartyKey & { people: number })[] {
  const names = [...new Set(posts.map((post) => post.fullName))];
  return parties.parties.flatMap((key) => {
    const people = names.filter((name) => parties.people[name]?.some((tie) => tie.id === key.id)).length;
    return people ? [{ ...key, people }] : [];
  });
}
