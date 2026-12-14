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

/**
 * Gives each tenure of the roles grid the parties of its person, for the
 * tooltip and the card of its bar (`GanttContent.parties`).
 *
 * By the three names (`fullName`) alone, as the file is keyed: a tenure
 * without them takes none, so a namesake's party never lands on it. The
 * people of „Топлофикация София“ are in the file under the same three names,
 * its posts in companies.json being copied from roles.json.
 */
export function tieRoleParties(groups: readonly { items?: unknown }[], parties: CompanyParties | null): void {
  if (!parties) return;
  for (const group of groups) {
    if (!Array.isArray(group.items)) continue;
    for (const item of group.items as { fullName?: unknown; parties?: PartyTie[] }[]) {
      const ties = typeof item.fullName === 'string' ? parties.people[item.fullName] : undefined;
      if (ties?.length) item.parties = ties;
    }
  }
}
