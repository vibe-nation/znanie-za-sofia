/* The words and the tints of the page's tables of the groups and of the
   committees, as pure functions over what `stats.ts` gives (`groupTables`, `independentsWithGroups`,
   `committeeRows`) or what the build prerendered (`VotesSummary`): the
   components only draw them.

   Every share stands beside the count it is of („61%“ over „от 120“), and a
   share of too few is not given at all: a pair of groups with fewer than ten
   votes in common is „–“ (`agreement` leaves such pairs out), and so is an
   independent with a group under ten (`independentsWithGroups`), a group's
   support on fewer than five reports of a committee is the count alone. */

import { percent } from './councillor';
import { dayLabel } from './list';
import { type CommitteeRow, type GroupTables, type IndependentRow, INDEPENDENT, MIN_SHARED_VOTES } from './stats';

/** Under this many reports on which a member of the group voted, a committee's cell gives the count, not the share. */
const MIN_REPORTS = 5;

/**
 * The inks of a tinted cell: the share in `INK`, the count under it in
 * `INK_SOFT`. `tables.spec.ts` holds both readable on the lightest and the
 * darkest tint; the components' styles use these very colours.
 */
export const INK = '#0f172a';
export const INK_SOFT = '#334155';

/* The tint runs from almost white to a light blue, the site's accent watered
   down: never so dark that the ink on it stops reading. */
const TINT_FROM = 0.04;
const TINT_TO = 0.46;
const TINT_RGB: readonly [number, number, number] = [37, 99, 235];

/** The background of a cell by its share (0 to 1): the higher, the darker. */
export function tint(share: number): string {
  const alpha = TINT_FROM + (TINT_TO - TINT_FROM) * Math.min(1, Math.max(0, share));
  const [r, g, b] = TINT_RGB.map((c) => Math.round(255 - alpha * (255 - c)));
  return `rgb(${r}, ${g}, ${b})`;
}

export interface GroupHead {
  group: number;
  name: string;
  color: string;
}

export interface AgreementCell {
  group: number;
  /** An empty cell: a group with itself, or an independent under „Независими“ as a whole, a majority they are part of. */
  diagonal: boolean;
  /** „61%“, „–“ for a pair of too few votes in common, empty on the diagonal. */
  label: string;
  /** „от 120“: the votes in which both groups had a position. */
  of: string | null;
  /** Why a cell has no share. */
  title: string | null;
  tint: string | null;
}

export interface AgreementRow extends GroupHead {
  cells: AgreementCell[];
}

/** The independents of a period (`independentsWithGroups`) and the day of its last sitting, which says whether a stretch still runs. */
export interface Independents {
  rows: readonly IndependentRow[];
  last: string;
}

export interface IndependentTableRow {
  member: number;
  name: string;
  slug: string;
  /** The address of the councillor's view, as the picker's links have it. */
  params: { savetnik: string };
  /** „от 12.06.2025“ while the stretch runs to the period's last sitting, else „08.02.2024 – 12.09.2024“: the days only, no word that changes with gender. */
  when: string;
  /** Under the groups' columns, as a pair's cells: `diagonal` only under „Независими“ as a whole. */
  cells: AgreementCell[];
}

const DASH_TITLE = `под ${MIN_SHARED_VOTES} общи гласувания`;

function empty(group: number): AgreementCell {
  return { group, diagonal: true, label: '', of: null, title: null, tint: null };
}

function dash(group: number): AgreementCell {
  return { group, diagonal: false, label: '–', of: null, title: DASH_TITLE, tint: null };
}

function shareCell(group: number, share: number, votes: number): AgreementCell {
  return { group, diagonal: false, label: `${Math.round(100 * share)}%`, of: `от ${votes}`, title: null, tint: tint(share) };
}

function independentRows(cols: readonly GroupHead[], independents: Independents): IndependentTableRow[] {
  return independents.rows.map((row) => {
    const { from, to } = row;
    const when = to === independents.last ? `от ${dayLabel(from)}` : from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`;
    return {
      member: row.member,
      name: row.name,
      slug: row.slug,
      params: { savetnik: row.slug },
      when,
      /* By the columns, as `committeeTable`: a cell can never stand under
         another group's heading, and a group the row lacks is a „–“. Under
         „Независими“ as a whole the cell is empty, as the diagonal: a
         councillor is not compared with a majority they are part of. */
      cells: cols.map(({ group, name }) => {
        if (name === INDEPENDENT) return empty(group);
        const { together, apart } = row.groups.find((g) => g.group === group) ?? { together: 0, apart: 0 };
        const votes = together + apart;
        return votes < MIN_SHARED_VOTES ? dash(group) : shareCell(group, together / votes, votes);
      }),
    };
  });
}

type Groups = readonly { name: string; color: string }[];

function heads(groups: Groups, shown: readonly number[]): GroupHead[] {
  return shown.map((group) => ({ group, name: groups[group].name, color: groups[group].color }));
}

/**
 * „Кои групи гласуват заедно“: a row and a column for each of the table's
 * groups, in the order of `table` (the shown groups, a group of one
 * councillor as any other, then „Независими“ as a whole); a cell the share of
 * the votes with a divided council in which the two majorities voted alike.
 * Under them, a row for each independent (`independents`), with no column of
 * their own: a cell the share of the votes with a divided council, of the
 * time they were independent, in which their ballot was the group's
 * majority; empty under „Независими“.
 */
export function agreementTable(
  groups: Groups,
  tables: Pick<GroupTables, 'table' | 'agreement'>,
  independents: Independents | null = null
): { heads: GroupHead[]; rows: AgreementRow[]; independents: IndependentTableRow[]; dashes: boolean } {
  const pairs = new Map<string, { share: number; votes: number }>();
  for (const p of tables.agreement) {
    pairs.set(`${p.a}|${p.b}`, p);
    pairs.set(`${p.b}|${p.a}`, p);
  }
  const cols = heads(groups, tables.table);
  const rows = cols.map((row) => ({
    ...row,
    cells: cols.map((col): AgreementCell => {
      if (col.group === row.group) return empty(col.group);
      const pair = pairs.get(`${row.group}|${col.group}`);
      return pair ? shareCell(col.group, pair.share, pair.votes) : dash(col.group);
    }),
  }));
  const people = independents ? independentRows(cols, independents) : [];
  /* Whether some cell is „–“: the table then says why in a line of its own. */
  const dashes = [...rows, ...people].some((r) => r.cells.some((c) => !c.diagonal && c.of === null));
  return { heads: cols, rows, independents: people, dashes };
}

export interface CommitteeCell {
  group: number;
  /** Under five reports on which a member of the group voted: the count alone, pale. */
  pale: boolean;
  /** „88%“, or „3 доклада“ for a pale cell. */
  main: string;
  /** „от 120“: the reports on which at least one of the group voted (a tie among them is not support). */
  of: string | null;
  title: string | null;
  tint: string | null;
}

export interface CommitteeTableRow {
  id: string;
  label: string;
  reports: number;
  /** „904 · 94%“. */
  passed: string;
  cells: CommitteeCell[];
}

function reportsOf(n: number): string {
  return n === 1 ? '1 доклад' : `${n} доклада`;
}

/**
 * „По комисии“: a row a committee (in the order given, the busiest first), a
 * column a shown group; a cell the share of the reports the group supported,
 * of those on which it had a position.
 */
export function committeeTable(groups: Groups, shown: readonly number[], rows: readonly CommitteeRow[]): { heads: GroupHead[]; rows: CommitteeTableRow[] } {
  return {
    heads: heads(groups, shown),
    rows: rows.map((row) => ({
      id: row.id,
      label: row.label,
      reports: row.reports,
      passed: `${row.passed} · ${percent(row.passed, row.reports) ?? '–'}`,
      /* By the columns, not by the row's own list: a cell can then never
         stand under another group's heading. A group the row lacks had no
         report on which a member voted. */
      cells: shown.map((group): CommitteeCell => {
        const { supported, of } = row.groups.find((g) => g.group === group) ?? { supported: 0, of: 0 };
        if (of < MIN_REPORTS) {
          return {
            group,
            pale: true,
            main: reportsOf(of),
            of: null,
            title: `под ${MIN_REPORTS} доклада, по които е гласувал член на групата`,
            tint: null,
          };
        }
        return { group, pale: false, main: percent(supported, of) as string, of: `от ${of}`, title: null, tint: tint(supported / of) };
      }),
    })),
  };
}
