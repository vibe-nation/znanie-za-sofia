/* The words and the tints of the page's tables of the groups and of the
   committees, as pure functions over what `stats.ts` gives (`groupTables`, `independentsWithGroups`,
   `committeeRows`) or what the build prerendered (`VotesSummary`): the
   components only draw them.

   Every share stands beside the count it is of („61%“ over „от 120“), and a
   share of too few is not given at all: a pair of groups with fewer than ten
   votes in common is „–“ (`agreement` leaves such pairs out), and so is an
   independent with a group under ten (`independentsWithGroups`), and a
   committee with fewer than five reports gives the counts alone. */

import { percent } from './councillor';
import { dayLabel } from './list';
import { type CommitteeRow, type GroupTables, type IndependentRow, INDEPENDENT, MIN_SHARED_VOTES } from './stats';

/** Under this many reports of a committee, its cells give the counts, not the shares. */
const MIN_REPORTS = 5;

/**
 * The inks of a tinted cell: the share in `INK`, the count under it in
 * `INK_SOFT`. `tables.spec.ts` holds both readable on every step of
 * `SHARE_STEPS`; the components' styles use these very colours.
 */
export const INK = '#0f172a';
export const INK_SOFT = '#334155';

/* The tints of both tables, „Кои групи гласуват заедно“ and „По комисии“,
   one key for the two, as the owner asked (December 2026). The first is read
   for who votes with whom and who does not, the second for which group
   backs a committee's reports and which does not, so the scale runs both
   ways from half, in five steps rather than a
   smooth run: a reader tells a step at a glance, where 56% and 64% on a smooth
   scale look alike. Teal for together, a light orange-brown for apart, white
   between: hues of no party, where blue and red would read as ГЕРБ and БСП,
   and a pair told apart without red and green. Light enough at both ends for
   `INK` and `INK_SOFT` (held in the spec). The steps go by the rounded
   percent, the one the cell prints, so that „30%“ is never coloured as under
   30. */
export const SHARE_STEPS: readonly { from: number; label: string; color: string }[] = [
  { from: 0, label: 'под 30%', color: 'rgb(238, 168, 108)' },
  { from: 30, label: '30–44%', color: 'rgb(250, 214, 176)' },
  { from: 45, label: '45–55%', color: 'rgb(246, 246, 244)' },
  { from: 56, label: '56–69%', color: 'rgb(170, 222, 214)' },
  { from: 70, label: '70% и повече', color: 'rgb(95, 190, 178)' },
];

/** The background of a cell by its share (0 to 1): its step of `SHARE_STEPS`. */
export function shareTint(share: number): string {
  const percent = Math.round(100 * Math.min(1, Math.max(0, share)));
  return SHARE_STEPS.reduce((color, step) => (percent >= step.from ? step.color : color), SHARE_STEPS[0].color);
}

/**
 * The groups in an order that puts those who vote together side by side, so
 * that a bloc shows as a square of one colour along the diagonal: average
 * linkage, the two closest clusters joined first, each join turned so that
 * the two groups at the seam are the closest of the ways to put them end to
 * end. A pair with too few votes in common (no share) counts in no average,
 * and at a seam it is the worst. The first group given (the file's first,
 * ГЕРБ–СДС, the largest) comes first, as the owner asked: the cluster that
 * holds it is always put first in a join, turned so that it leads, which
 * leaves only the other cluster's way round to choose. Ties go to the order
 * given: the same data always comes out in the same order.
 */
export function affinityOrder(ids: readonly number[], share: (a: number, b: number) => number | undefined): number[] {
  const first = ids[0];
  const linkage = (a: readonly number[], b: readonly number[]): number => {
    const known = a.flatMap((x) => b.map((y) => share(x, y))).filter((v): v is number => v !== undefined);
    return known.length ? known.reduce((sum, v) => sum + v, 0) / known.length : -1;
  };
  const seam = (a: readonly number[], b: readonly number[]): number => share(a[a.length - 1], b[0]) ?? -1;
  const clusters: number[][] = ids.map((id) => [id]);
  while (clusters.length > 1) {
    let best = { i: 0, j: 1, value: -Infinity };
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const value = linkage(clusters[i], clusters[j]);
        if (value > best.value) best = { i, j, value };
      }
    }
    let [a, b] = [clusters[best.i], clusters[best.j]];
    /* The first group is always at an end of its cluster: alone at the
       start, and kept leading by every join below. */
    if (b.includes(first)) [a, b] = [b, a];
    const ways = a.includes(first)
      ? [
          [a[0] === first ? a : [...a].reverse(), b],
          [a[0] === first ? a : [...a].reverse(), [...b].reverse()],
        ]
      : [
          [a, b],
          [a, [...b].reverse()],
          [[...a].reverse(), b],
          [[...a].reverse(), [...b].reverse()],
        ];
    const [x, y] = ways.reduce((top, way) => (seam(way[0], way[1]) > seam(top[0], top[1]) ? way : top));
    clusters[best.i] = [...x, ...y];
    clusters.splice(best.j, 1);
  }
  return clusters[0] ?? [];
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
  return { group, diagonal: false, label: `${Math.round(100 * share)}%`, of: `от ${votes}`, title: null, tint: shareTint(share) };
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
 * groups (the shown groups, a group of one councillor as any other), those
 * who vote together side by side (`affinityOrder`), then „Независими“ as a
 * whole; a cell the share of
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
  /* By affinity, „Независими“ as a whole kept last: it is no group, and a
     bloc of the groups should not be split by it. */
  const isWhole = (g: number) => groups[g].name === INDEPENDENT;
  const ordered = affinityOrder(
    tables.table.filter((g) => !isWhole(g)),
    (a, b) => pairs.get(`${a}|${b}`)?.share
  );
  const cols = heads(groups, [...ordered, ...tables.table.filter(isWhole)]);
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
  /** A committee of under five reports: the counts alone, pale. */
  pale: boolean;
  /** „88%“, or „2 от 3“ for a pale cell. */
  main: string;
  /** „855 от 962“: the reports the group supported, of all the committee's. */
  of: string | null;
  /** On how many of the reports a member of the group voted at all. */
  title: string | null;
  tint: string | null;
}

export interface CommitteeTableRow {
  id: string;
  label: string;
  reports: number;
  cells: CommitteeCell[];
}

function reportsOf(n: number): string {
  return n === 1 ? '1 доклад' : `${n} доклада`;
}

/**
 * „По комисии“: a row a committee (in the order given, the busiest first), a
 * column a shown group; a cell the share of all the committee's reports that
 * the group supported. A report on which none of the group voted counts
 * against it as one it did not support: the share of those on which it had a
 * position put a group that voted on a third of the reports beside one that
 * voted on all of them, both near 95%, and the owner asked for the share of
 * all the reports instead (December 2026). How many it voted on is in the
 * cell's title.
 */
export function committeeTable(groups: Groups, shown: readonly number[], rows: readonly CommitteeRow[]): { heads: GroupHead[]; rows: CommitteeTableRow[] } {
  return {
    heads: heads(groups, shown),
    rows: rows.map((row) => ({
      id: row.id,
      label: row.label,
      reports: row.reports,
      /* By the columns, not by the row's own list: a cell can then never
         stand under another group's heading. A group the row lacks had no
         report on which a member voted. */
      cells: shown.map((group): CommitteeCell => {
        const { supported, of } = row.groups.find((g) => g.group === group) ?? { supported: 0, of: 0 };
        const title = `гласувал член на групата: по ${reportsOf(of)} от ${row.reports}`;
        if (row.reports < MIN_REPORTS) {
          return {
            group,
            pale: true,
            main: `${supported} от ${row.reports}`,
            of: null,
            title: `${title}; под ${MIN_REPORTS} доклада на комисията`,
            tint: null,
          };
        }
        return {
          group,
          pale: false,
          main: percent(supported, row.reports) as string,
          of: `${supported} от ${row.reports}`,
          title,
          tint: shareTint(supported / row.reports),
        };
      }),
    })),
  };
}
