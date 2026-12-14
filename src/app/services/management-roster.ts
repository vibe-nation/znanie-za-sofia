import type { CompanyParties } from './chart/company-parties';
import { PartyLogo, logoAtHeight, partyLogoByName } from './party-logos';
import { PersonPhoto } from './person-photo';
import { PersonPill, toPersonPill } from './person-pill';
import { RoleGroup } from './role-order';
import { GOVERNANCE_GROUPS } from './toplofikacia-governance';

/* The section under the chart: who runs „Топлофикация София“ today, and who
   did before — the people of the chart's own rows, read from roles.json, so
   the list follows the data without an edit here. A press on one of them
   lights that person on the chart (the page's `pickManagementPerson`). */

/** A row of roles.json whose people the section lists. */
export interface ManagementBody {
  /** The row's name in roles.json. */
  group: string;
  /** What the list of its former holders is headed. */
  heading: string;
  /** What its people of today are headed: the director is one. */
  todayHeading: string;
}

/* In the order the section reads: the executive director first, as the one
   name most readers come for, then the board he sits on, the board that
   elects it, and last the single board of 2002–2018, which has nobody today.
   A body is the post, and nothing finer: roles.json does not say who chairs
   a board. */
export const MANAGEMENT_BODIES: readonly ManagementBody[] = [
  { group: GOVERNANCE_GROUPS.director, heading: 'Изпълнителни директори', todayHeading: 'Изпълнителен директор' },
  { group: GOVERNANCE_GROUPS.management, heading: 'Управителен съвет', todayHeading: 'Управителен съвет' },
  { group: GOVERNANCE_GROUPS.supervisory, heading: 'Надзорен съвет', todayHeading: 'Надзорен съвет' },
  { group: 'Съвет на директорите на Топлофикация София', heading: 'Съвет на директорите', todayHeading: 'Съвет на директорите' },
];

/** One unbroken stay of a person in a row: their tenures there that follow one another without a gap. */
export interface Stint {
  name: string;
  /** ISO day. */
  from: string;
  /** ISO day; null while it runs. */
  to: string | null;
  /** Held for the time being: for a running stay, its running tenure is „временно“; for a past one, every tenure of it was. */
  acting: boolean;
}

interface Tenure {
  name?: unknown;
  value?: unknown;
  status?: unknown;
}

/**
 * A row's tenures as stays, in the order their people first appear in the row.
 *
 * roles.json writes a re-election, or an acting term made regular, as a new
 * tenure that starts on the day the last one ends; the chart draws those as
 * bars end to end, and a list would otherwise name the person once a bar.
 * Tenures of one name that touch or overlap are one stay; a return after a
 * gap is a second one.
 */
export function stintsOf(group: RoleGroup | undefined): Stint[] {
  const items = Array.isArray(group?.['items']) ? (group['items'] as Tenure[]) : [];
  const byName = new Map<string, { from: string; to: string | null; acting: boolean }[]>();
  for (const item of items) {
    if (typeof item.name !== 'string' || !Array.isArray(item.value)) continue;
    const [from, to] = item.value as [unknown, unknown];
    if (typeof from !== 'string') continue;
    const tenures = byName.get(item.name) ?? [];
    tenures.push({ from, to: typeof to === 'string' ? to : null, acting: item.status === 'временно' });
    byName.set(item.name, tenures);
  }
  const stints: Stint[] = [];
  for (const [name, tenures] of byName) {
    tenures.sort((a, b) => a.from.localeCompare(b.from));
    /* The tenures of the stay being read, and the one that ends last. */
    let stay: { stint: Stint; parts: typeof tenures; last: (typeof tenures)[number] } | null = null;
    const close = () => {
      if (!stay) return;
      stay.stint.acting = stay.stint.to === null ? stay.last.acting : stay.parts.every((part) => part.acting);
    };
    for (const tenure of tenures) {
      if (stay && (stay.stint.to === null || tenure.from <= stay.stint.to)) {
        stay.parts.push(tenure);
        if (stay.stint.to !== null && (tenure.to === null || tenure.to > stay.stint.to)) {
          stay.stint.to = tenure.to;
          stay.last = tenure;
        }
        continue;
      }
      close();
      stay = { stint: { name, from: tenure.from, to: tenure.to, acting: tenure.acting }, parts: [tenure], last: tenure };
      stints.push(stay.stint);
    }
    close();
  }
  return stints;
}

/* A stay is held from its first day up to, not including, its last, as
   `currentHolders` reads a tenure: the day of a handover is the newcomer's. */
function runsOn(stint: Stint, today: string): boolean {
  return stint.from <= today && (stint.to === null || stint.to > today);
}

/** A party a person is tied to (company-parties.json), as a mark after their name. */
export interface PartyMark {
  party: string;
  /** What the mark says on hover: „ГЕРБ – общинска съветничка, 2015–2019 г.“ */
  tip: string;
  /** At the height of a line of the list; without one the party's name stands, short where it has a short one. */
  logo?: PartyLogo;
  label: string;
}

/** The height a party's logo is drawn at after a name, in px. */
const MARK_HEIGHT = 22;

/* The three names of each person of a row, where a tenure gives them: the
   parties are keyed by those alone, so a tenure without them ties nobody. */
function fullNamesOf(group: RoleGroup | undefined): Map<string, string> {
  const names = new Map<string, string>();
  const items = Array.isArray(group?.['items']) ? (group['items'] as { name?: unknown; fullName?: unknown }[]) : [];
  for (const item of items) {
    if (typeof item.name === 'string' && typeof item.fullName === 'string' && !names.has(item.name)) names.set(item.name, item.fullName);
  }
  return names;
}

/** The marks of a person's parties; none without their three names or without a tie. */
export function partyMarks(fullName: string | undefined, parties: CompanyParties | null): PartyMark[] {
  const ties = (fullName && parties?.people[fullName]) || [];
  return ties.map(({ party, short, roles }) => {
    const logo = partyLogoByName(party);
    return {
      party,
      tip: `${party} – ${roles.join('; ')}`,
      ...(logo ? { logo: logoAtHeight(logo, MARK_HEIGHT) } : {}),
      label: short ?? party,
    };
  });
}

/** A person who sits in a body today. The executive director also sits on
    the management board, and so is under both. */
export interface CurrentSeat {
  name: string;
  pill: PersonPill;
  /** ISO day the unbroken stay began. */
  from: string;
  acting: boolean;
  parties: PartyMark[];
}

export interface CurrentBody {
  heading: string;
  seats: CurrentSeat[];
}

/** A stay that has ended, as a line of a former-holders list. */
export interface FormerSeat {
  name: string;
  pill: PersonPill;
  /** `2019–2024`, or `2006` for a stay within one year. */
  years: string;
  from: string;
  acting: boolean;
  parties: PartyMark[];
}

export interface FormerBody {
  heading: string;
  seats: FormerSeat[];
}

export interface ManagementRoster {
  /** The rows that have someone today, in the order of {@link MANAGEMENT_BODIES}. */
  current: CurrentBody[];
  /** The rows that have former holders, each latest first. */
  former: FormerBody[];
}

export const EMPTY_MANAGEMENT: ManagementRoster = { current: [], former: [] };

/** The years of a past stay: both ends, or the one year it fell in. */
export function stintYears(from: string, to: string): string {
  const [start, end] = [from.slice(0, 4), to.slice(0, 4)];
  return start === end ? start : `${start}–${end}`;
}

/**
 * Today's people and the former ones, from the rows of {@link MANAGEMENT_BODIES}.
 *
 * @param today ISO day. A stay that has not begun by it is in neither list.
 * @param parties company-parties.json, for the marks after the names; null for none.
 */
export function managementRoster(
  groups: readonly RoleGroup[],
  people: readonly PersonPhoto[],
  today: string,
  parties: CompanyParties | null = null
): ManagementRoster {
  const current: CurrentBody[] = [];
  const former: FormerBody[] = [];
  for (const body of MANAGEMENT_BODIES) {
    const group = groups.find((candidate) => candidate.name === body.group);
    const stints = stintsOf(group);
    const fullNames = fullNamesOf(group);
    const marksOf = (name: string) => partyMarks(fullNames.get(name), parties);
    const seated = stints
      .filter((stint) => runsOn(stint, today))
      .map(({ name, from, acting }) => ({ name, pill: toPersonPill(name, people), from, acting, parties: marksOf(name) }));
    if (seated.length) current.push({ heading: body.todayHeading, seats: seated });
    const seats = stints
      .filter((stint): stint is Stint & { to: string } => stint.to !== null && stint.to <= today)
      /* Latest to leave first; of those who left together, latest to come. */
      .sort((a, b) => b.to.localeCompare(a.to) || b.from.localeCompare(a.from) || a.name.localeCompare(b.name, 'bg'))
      .map((stint) => ({
        name: stint.name,
        pill: toPersonPill(stint.name, people),
        years: stintYears(stint.from, stint.to),
        from: stint.from,
        acting: stint.acting,
        parties: marksOf(stint.name),
      }));
    if (seats.length) former.push({ heading: body.heading, seats });
  }
  return { current, former };
}
