/* The words and the tints of the page's tables of the groups and of the
   committees, as pure functions over what `stats.ts` gives (`groupTables`,
   `committeeRows`) or what the build prerendered (`VotesSummary`): the
   components only draw them.

   Every share stands beside the count it is of („61%“ over „от 120“), and a
   share of too few is not given at all: a pair of groups with fewer than ten
   votes in common is „–“ (`agreement` leaves such pairs out), a group's
   support on fewer than five reports of a committee is the count alone. */

import { percent } from './councillor';
import type { CommitteeRow, GroupTables } from './stats';

/** Under this many reports on which two of the group voted, a committee's cell gives the count, not the share. */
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
  /** The group with itself: an empty cell. */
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

type Groups = readonly { name: string; color: string }[];

function heads(groups: Groups, shown: readonly number[]): GroupHead[] {
  return shown.map((group) => ({ group, name: groups[group].name, color: groups[group].color }));
}

/**
 * „Кои групи гласуват заедно“: a row and a column for each shown group, in
 * the order of `shown`; a cell the share of the votes with a divided council
 * in which the two groups' majorities voted alike.
 */
export function agreementTable(
  groups: Groups,
  tables: Pick<GroupTables, 'shown' | 'agreement'>
): { heads: GroupHead[]; rows: AgreementRow[]; dashes: boolean } {
  const pairs = new Map<string, { share: number; votes: number }>();
  for (const p of tables.agreement) {
    pairs.set(`${p.a}|${p.b}`, p);
    pairs.set(`${p.b}|${p.a}`, p);
  }
  const cols = heads(groups, tables.shown);
  const rows = cols.map((row) => ({
    ...row,
    cells: cols.map((col): AgreementCell => {
      if (col.group === row.group) return { group: col.group, diagonal: true, label: '', of: null, title: null, tint: null };
      const pair = pairs.get(`${row.group}|${col.group}`);
      if (!pair) return { group: col.group, diagonal: false, label: '–', of: null, title: 'под 10 общи гласувания', tint: null };
      return { group: col.group, diagonal: false, label: `${Math.round(100 * pair.share)}%`, of: `от ${pair.votes}`, title: null, tint: tint(pair.share) };
    }),
  }));
  /* Whether some pair is „–“: the table then says why in a line of its own. */
  const dashes = rows.some((r) => r.cells.some((c) => !c.diagonal && c.of === null));
  return { heads: cols, rows, dashes };
}

export interface UnityRow extends GroupHead {
  /** 0 to 1: the length of the bar. */
  share: number;
  label: string;
  /** „от 1834 гласа“. */
  of: string;
}

/** „Колко единна е всяка група“, in the order given (`groupTables` puts the most united first). */
export function unityRows(groups: Groups, cohesion: GroupTables['cohesion']): UnityRow[] {
  return cohesion.map(({ group, share, ballots }) => ({
    group,
    name: groups[group].name,
    color: groups[group].color,
    share,
    label: `${Math.round(100 * share)}%`,
    of: `от ${ballots} ${ballots === 1 ? 'глас' : 'гласа'}`,
  }));
}

export interface CommitteeCell {
  group: number;
  /** Under five reports on which two of the group voted: the count alone, pale. */
  pale: boolean;
  /** „88%“, or „3 доклада“ for a pale cell. */
  main: string;
  /** „от 120“: the reports on which at least two of the group voted (a tie among them is not support). */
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
         report with two members voting. */
      cells: shown.map((group): CommitteeCell => {
        const { supported, of } = row.groups.find((g) => g.group === group) ?? { supported: 0, of: 0 };
        if (of < MIN_REPORTS) {
          return {
            group,
            pale: true,
            main: reportsOf(of),
            of: null,
            title: `под ${MIN_REPORTS} доклада, по които са гласували поне двама членове на групата`,
            tint: null,
          };
        }
        return { group, pale: false, main: percent(supported, of) as string, of: `от ${of}`, title: null, tint: tint(supported / of) };
      }),
    })),
  };
}
