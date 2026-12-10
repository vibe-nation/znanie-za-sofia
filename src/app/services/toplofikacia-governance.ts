import { PersonPhoto } from './person-photo';
import { PersonPill, toPersonPill } from './person-pill';
import { RoleGroup } from './role-order';
import { personSlug } from './slugs';

/* The rows of roles.json the band above the timeline reads its office-holders
   from: who sits today at each link of the chain that answers for
   „Топлофикация София“. By name, as the rows are written in the data; a row
   renamed there leaves its link of the chain without names rather than
   breaking the page. */
export const GOVERNANCE_GROUPS = {
  supervisory: 'Надзорен съвет на Топлофикация София',
  management: 'Управителен съвет на Топлофикация София',
  director: 'Директор на Топлофикация София',
} as const;

export type GoverningBody = keyof typeof GOVERNANCE_GROUPS;

/** One person holding a seat today, ready for a pill that links to their page. */
export interface GoverningSeat {
  name: string;
  slug: string;
  pill: PersonPill;
  /** Chosen for the time being — a tenure whose `status` is „временно“. */
  acting: boolean;
}

/** One link of the chain: who sits there today — what a press on its card lights on the chart. */
export interface GoverningLink {
  seats: GoverningSeat[];
}

/** The names of those who sit at a link today, in the row's order. */
export function seatedNames(link: GoverningLink): string[] {
  return link.seats.map((seat) => seat.name);
}

export type ToplofikaciaGovernance = Record<GoverningBody, GoverningLink>;

interface Tenure {
  name?: unknown;
  value?: unknown;
  status?: unknown;
}

/**
 * The names a row holds on `today` (ISO day), in the row's order, each once.
 *
 * A tenure is held from its first day up to, not including, its last: the
 * day a board is replaced is the new board's, which is how the data writes a
 * handover (the old tenure ends on the day the next one starts). A tenure
 * with no end is still running.
 */
export function currentHolders(group: RoleGroup | undefined, today: string): { name: string; acting: boolean }[] {
  const items = Array.isArray(group?.['items']) ? (group['items'] as Tenure[]) : [];
  const seen = new Map<string, { name: string; acting: boolean }>();
  for (const item of items) {
    if (typeof item.name !== 'string' || !Array.isArray(item.value)) continue;
    const [from, to] = item.value as [unknown, unknown];
    if (typeof from !== 'string' || from > today) continue;
    if (typeof to === 'string' && to <= today) continue;
    /* A person re-elected on the day keeps one seat; any tenure of theirs
       that is not acting makes the seat not acting. */
    const acting = item.status === 'временно';
    const held = seen.get(item.name);
    if (held) held.acting &&= acting;
    else seen.set(item.name, { name: item.name, acting });
  }
  return [...seen.values()];
}

/** Every link of the chain: today's holders as pills. */
export function toplofikaciaGovernance(groups: readonly RoleGroup[], people: readonly PersonPhoto[], today: string): ToplofikaciaGovernance {
  const link = (body: GoverningBody): GoverningLink => {
    const group = groups.find((candidate) => candidate.name === GOVERNANCE_GROUPS[body]);
    return {
      seats: currentHolders(group, today).map(({ name, acting }) => ({ name, slug: personSlug(name), pill: toPersonPill(name, people), acting })),
    };
  };
  return {
    supervisory: link('supervisory'),
    management: link('management'),
    director: link('director'),
  };
}
