import type { Source } from '../../models';

/* public/data/company-parties.json: the parties of people who ran the
   municipal companies, by the three names of companies.json. Only where a
   source ties the very person of the company to the party: a namesake on a
   candidates' list is not enough, nor is a party's „quota“. */

/** What ties a person to one party. */
export interface PartyTie {
  party: string;
  /** The party on a bar, where its name is too long for one: „КОД“. */
  short?: string;
  /** „член от 2007 г.“, „общински съветник, 2011–2023 г.“ */
  roles: string[];
  /** Each with the words that bear it out (`quote`). */
  sources: Source[];
}

export interface CompanyParties {
  people: Record<string, PartyTie[]>;
}
