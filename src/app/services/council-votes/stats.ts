/* Every number of the page of the council's votes, as pure functions over the
   decoded votes (`model.ts`).

   The rule of the whole page holds here: a ballot enters a number only if it
   is a recorded „за“, „против“ or „въздържал се“, of a seat whose group rests
   on a dated source (not `unsure`), in a verified vote. A ballot declared
   after the roll call (`declared`) or declared wrong (`corrected`) enters no
   number but the councillor's own tally (`Profile.counts`).

   The definitions are those of `stats.py` of the `sos-votes` skill, which
   writes the same numbers into the file's `check`; `stats.real.spec.ts` holds
   the two together. The page recomputes on every change of period or
   councillor, so each vote's ballots are tallied by group once and kept. */

import type { Ballot, Vote, Votes, VotesFile } from './model';

/** All the term, or a year (`'2025'`). */
export type Period = 'all' | string;

/** A position a ballot can take in a number. */
export type Position = 'for' | 'against' | 'abstain';

const POSITIONS: readonly Position[] = ['for', 'against', 'abstain'];
const POSITION_INDEX: Readonly<Partial<Record<Ballot, number>>> = { for: 0, against: 1, abstain: 2 };

/** Not a group: its members share nothing but having left one, so it has no
    common position to be compared with, but in the table of the groups
    (`tableGroups`). */
export const INDEPENDENT = 'Независими';

/* Unity (`cohesion`) is counted only over the votes in which at least two of
   a group's members voted: one ballot is always united with itself. Unity
   alone keeps this floor, as `UNITY_MIN_BALLOTS` of `stats.py` does. */
const UNITY_MIN_BALLOTS = 2;
/** Two groups, or a councillor and a group, are compared over at least ten votes, as in `stats.py`. */
export const MIN_SHARED_VOTES = 10;

/* What the functions need of a file, built once a `Votes`: the member's seat
   in each session, the groups that ever had a sure seat, and each vote's
   counting ballots by group. */
interface Index {
  groups: number;
  /** Not to be listed: „Независими“, and the groups whose every seat is unsure (the substitute's label). */
  hidden: ReadonlySet<number>;
  /** Per session: the member's position in its `seats`. */
  seatOf: readonly ReadonlyMap<number, number>[];
  /** Per vote: for, against, abstain of each group, `3 * group + position`; zeros for an unverified vote. */
  tallies: WeakMap<Vote, Uint16Array>;
  periods: Map<string, readonly Vote[]>;
  /** `shownGroups` of a period's votes, kept: `profile` asks for it on every change of councillor. */
  shown: WeakMap<readonly Vote[], readonly number[]>;
}

const indexes = new WeakMap<Votes, Index>();

function indexOf(votes: Votes): Index {
  let index = indexes.get(votes);
  if (index) return index;
  const { file } = votes;
  const sure = new Set<number>();
  for (const session of file.sessions) {
    for (const [, group, unsure] of session.seats) if (unsure !== 1) sure.add(group);
  }
  const hidden = new Set<number>();
  file.groups.forEach((g, i) => {
    if (g.name === INDEPENDENT || !sure.has(i)) hidden.add(i);
  });
  index = {
    groups: file.groups.length,
    hidden,
    seatOf: file.sessions.map((s) => new Map(s.seats.map(([member], i) => [member, i]))),
    tallies: new WeakMap(),
    periods: new Map(),
    shown: new WeakMap(),
  };
  indexes.set(votes, index);
  return index;
}

/** The position of a seat's ballot if it counts in a number, else -1. */
function counting(vote: Vote, seat: number): number {
  if (!vote.verified || vote.seats[seat].unsure) return -1;
  return POSITION_INDEX[vote.ballots[seat]] ?? -1;
}

function tallyOf(index: Index, vote: Vote): Uint16Array {
  let tally = index.tallies.get(vote);
  if (tally) return tally;
  tally = new Uint16Array(index.groups * 3);
  for (let seat = 0; seat < vote.seats.length; seat++) {
    const position = counting(vote, seat);
    if (position >= 0) tally[vote.seats[seat].group * 3 + position]++;
  }
  index.tallies.set(vote, tally);
  return tally;
}

function castOf(tally: Uint16Array, group: number): number {
  return tally[group * 3] + tally[group * 3 + 1] + tally[group * 3 + 2];
}

/**
 * A group's position in a vote, from a tally (for, against, abstain at
 * `3 * group`), as a position index or -1 for none: the single most frequent
 * of its members' counting ballots, also when only one of them voted. The
 * owner decided so (December 2026): one vote can be decisive, and the parties
 * with one councillor (ВМРО) are to be compared as the others; the page had
 * required two members voting. A tie for first is no position, as is a vote
 * in which none of them voted.
 *
 * The one rule of the page, used by every number that compares with a group
 * (`agreement`, `committeeRows`, `profile`, `independentsWithGroups`), and by
 * `list.ts` through `positionBeside`; `majority` is this on a single group, so
 * the specs of `majority` hold it too. `majority` of `stats.py` says the same,
 * and the file's `check` holds the two together.
 */
function positionAt(tally: ArrayLike<number>, group: number): number {
  const at = group * 3;
  const top = Math.max(tally[at], tally[at + 1], tally[at + 2]);
  if (top === 0) return -1;
  let winner = -1;
  for (let p = 0; p < 3; p++) {
    if (tally[at + p] !== top) continue;
    if (winner >= 0) return -1;
    winner = p;
  }
  return winner;
}

/**
 * A group's position (`positionAt`) as a seat's ballot is compared with it:
 * none when that ballot is the only counting one of the group in the vote. A
 * councillor is not compared with their own ballot: else ВМРО's one
 * councillor would vote „заедно“ with ВМРО in every vote, and so would any
 * member of a larger group in a vote in which no other member voted.
 */
function positionBesideAt(tally: Uint16Array, vote: Vote, seat: number, group: number): number {
  if (vote.seats[seat].group === group && castOf(tally, group) === 1 && counting(vote, seat) >= 0) return -1;
  return positionAt(tally, group);
}

/**
 * A group's position in one vote (`positionAt`), as a position: none on an
 * unverified vote, whose tally is all zeros, when none of its members on sure
 * seats cast a counting ballot, or on a tie.
 */
export function positionIn(votes: Votes, vote: Vote, group: number): Position | null {
  const at = positionAt(tallyOf(indexOf(votes), vote), group);
  return at < 0 ? null : POSITIONS[at];
}

/**
 * The position of the group a seat sat in, as the seat's ballot is compared
 * with it (`positionBesideAt`): for the list's rows and its filter
 * „различно от своята група“, so that a row and every number of the page take
 * a group's position from one rule.
 */
export function positionBeside(votes: Votes, vote: Vote, seat: number): Position | null {
  const at = positionBesideAt(tallyOf(indexOf(votes), vote), vote, seat, vote.seats[seat].group);
  return at < 0 ? null : POSITIONS[at];
}

/** The votes of a period: of the whole term, or of a calendar year. Kept, so that a period is always the same array. */
export function inPeriod(votes: Votes, period: Period): readonly Vote[] {
  const index = indexOf(votes);
  let of = index.periods.get(period);
  if (!of) {
    of = period === 'all' ? votes.votes : votes.votes.filter((v) => v.year === period);
    index.periods.set(period, of);
  }
  return of;
}

/**
 * A group's position in a vote: the one of „за“, „против“, „въздържал се“
 * that most of its voting members chose. A tie for first is no position, as is
 * a vote in which none of them voted: letting the order of the roll call
 * decide would make the position depend on whose name comes first.
 */
export function majority(counts: Record<Position, number>): Position | null {
  const winner = positionAt([counts.for, counts.against, counts.abstain], 0);
  return winner < 0 ? null : POSITIONS[winner];
}

export interface Tiles {
  /** Every vote of the period, verified or not. */
  votes: number;
  /** The votes whose roll call gives exactly the announced count and whose outcome was read: the only ones counted. */
  verified: number;
  /** Of the verified: the minority was at least a fifth of the votes cast, or the motion failed. */
  contested: number;
  /** Of the verified: the motion was not adopted. */
  failed: number;
  /** The sittings the votes were taken at. */
  sessions: number;
}

/** The tiles over the page's chart: how many votes, how many of them verified, contested and failed. */
export function tiles(votes: readonly Vote[]): Tiles {
  let verified = 0;
  let contested = 0;
  let failed = 0;
  const sessions = new Set<number>();
  for (const v of votes) {
    sessions.add(v.session);
    if (!v.verified) continue;
    verified++;
    if (v.contested) contested++;
    if (v.result === 'failed') failed++;
  }
  return { votes: votes.length, verified, contested, failed, sessions: sessions.size };
}

/**
 * The groups the page shows in the period (indexes into `file.groups`, in its
 * order): those of which a member cast a counting ballot in a verified vote of
 * it, a group of one councillor (ВМРО) as any other. „Независими“ is no
 * group, and the label of a substitute whose group is not known (every seat
 * unsure) is not one either. The groups a councillor is compared with; the
 * table of the groups and „По комисии“ add „Независими“ as a whole
 * (`tableGroups`).
 */
export function shownGroups(votes: Votes, of: readonly Vote[]): number[] {
  const index = indexOf(votes);
  const kept = index.shown.get(of);
  if (kept) return [...kept];
  const shown = new Set<number>();
  for (const v of of) {
    if (!v.verified) continue;
    const tally = tallyOf(index, v);
    for (let g = 0; g < index.groups; g++) {
      if (!shown.has(g) && !index.hidden.has(g) && castOf(tally, g) > 0) shown.add(g);
    }
  }
  const out = [...shown].sort((a, b) => a - b);
  index.shown.set(of, out);
  return [...out];
}

/**
 * The groups of „Кои групи гласуват заедно“ and of „По комисии“: the shown
 * ones, then „Независими“ as a whole, last, when one of them cast a counting
 * ballot in a verified vote of the period. The owner asked for the
 * independents' majority in these two tables (the committees' in December
 * 2026): they are no group, so `shownGroups`, and with it a councillor's
 * comparisons, still leave them out.
 */
export function tableGroups(votes: Votes, of: readonly Vote[]): number[] {
  const index = indexOf(votes);
  const out = shownGroups(votes, of);
  const independent = votes.file.groups.findIndex((g) => g.name === INDEPENDENT);
  if (independent >= 0 && of.some((v) => v.verified && castOf(tallyOf(index, v), independent) > 0)) out.push(independent);
  return out;
}

/** The verified contested votes of a period: the only ones cohesion and agreement are counted over. */
function contestedOf(of: readonly Vote[]): Vote[] {
  return of.filter((v) => v.verified && v.contested);
}

/**
 * How united a group votes: in the contested votes in which at least two of
 * its members voted, the share of their ballots that went with the group's
 * most frequent position (a tie counts its larger half, the most any one
 * position got). `ballots` is how many ballots that share is of.
 *
 * Every group of the file that has one, „Независими“ included, as `stats.py`
 * gives it. The page no longer shows it: the owner took the chart of the
 * groups' unity off the page (December 2026). It stays because the file's
 * `check` still carries it, computed by `stats.py`, and `stats.real.spec.ts`
 * holds the two together: a drift between this rule and the Python one would
 * show there first.
 */
export function cohesion(votes: Votes, of: readonly Vote[]): { group: number; share: number; ballots: number }[] {
  const index = indexOf(votes);
  const num = new Array<number>(index.groups).fill(0);
  const den = new Array<number>(index.groups).fill(0);
  for (const v of contestedOf(of)) {
    const tally = tallyOf(index, v);
    for (let g = 0; g < index.groups; g++) {
      const cast = castOf(tally, g);
      if (cast < UNITY_MIN_BALLOTS) continue;
      num[g] += Math.max(tally[g * 3], tally[g * 3 + 1], tally[g * 3 + 2]);
      den[g] += cast;
    }
  }
  const out: { group: number; share: number; ballots: number }[] = [];
  for (let g = 0; g < index.groups; g++) {
    if (den[g] > 0) out.push({ group: g, share: num[g] / den[g], ballots: den[g] });
  }
  return out.sort((a, b) => b.share - a.share || a.group - b.group);
}

/**
 * How often two groups vote alike: among the contested votes in which both
 * have a position (`positionAt`: one ballot is enough, a tie is none), the
 * share in which the two positions are the same; `votes` is how many such
 * votes. Pairs of the groups that have a position in some contested vote of
 * the period, a one-member group included, with at least ten such votes, `a`
 * before `b` in the file's order.
 *
 * Every such pair of the file, „Независими“ and a substitute's label included,
 * as `stats.py` gives it: this is what `stats.real.spec.ts` holds to the
 * file's `check`. The page takes `groupTables`, which keeps to the table's
 * groups.
 */
export function agreement(votes: Votes, of: readonly Vote[]): { a: number; b: number; share: number; votes: number }[] {
  const index = indexOf(votes);
  const contested = contestedOf(of).map((v) => tallyOf(index, v));
  const groups: number[] = [];
  for (let g = 0; g < index.groups; g++) if (contested.some((tally) => positionAt(tally, g) >= 0)) groups.push(g);
  const majorities = contested.map((tally) => groups.map((g) => positionAt(tally, g)));
  const out: { a: number; b: number; share: number; votes: number }[] = [];
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      let both = 0;
      let same = 0;
      for (const m of majorities) {
        if (m[i] < 0 || m[j] < 0) continue;
        both++;
        if (m[i] === m[j]) same++;
      }
      if (both >= MIN_SHARED_VOTES) out.push({ a: groups[i], b: groups[j], share: same / both, votes: both });
    }
  }
  return out;
}

export interface GroupTables {
  /** `shownGroups` of the period. */
  shown: number[];
  /** `tableGroups` of the period: the shown groups, then „Независими“ as a whole. */
  table: number[];
  /** Agreement between two groups of `table`. */
  agreement: { a: number; b: number; share: number; votes: number }[];
}

/**
 * The table of the groups of a period as the page shows it: agreement of the
 * table's groups only (`tableGroups`). A substitute's label has no position
 * of its own, and so no agreement on the page; keeping that here, and not in
 * each caller, means no caller can forget it. (The independents are compared
 * one by one too: `independentsWithGroups`.)
 */
export function groupTables(votes: Votes, of: readonly Vote[]): GroupTables {
  const shown = shownGroups(votes, of);
  const table = tableGroups(votes, of);
  const inTable = new Set(table);
  return {
    shown,
    table,
    agreement: agreement(votes, of).filter((p) => inTable.has(p.a) && inTable.has(p.b)),
  };
}

export interface IndependentRow {
  /** Index into `file.members`. */
  member: number;
  /** The councillor's name and the slug of their view (`?savetnik=`): the prerendered summary has no `file.members` to look them up in. */
  name: string;
  slug: string;
  /** ISO days of the first and the last sitting of the period at which the councillor sat as an independent on a sure seat. */
  from: string;
  to: string;
  /** One for each group of `shownGroups` of the period, in that order: none for „Независими“ as a whole, a majority the councillor is part of. */
  groups: { group: number; together: number; apart: number }[];
}

/**
 * The independents one by one beside each shown group, for the table of the
 * groups („Кои групи гласуват заедно“). „Независими“ has no position of its
 * own to compare (see `INDEPENDENT`), but each of its members has a ballot,
 * and the reader asks whom they vote with since they left their group.
 *
 * A councillor has a row when they sat as an independent, on a sure seat, at
 * some sitting of the period. Counted, as `profile` counts a councillor beside
 * a group: the verified votes with a divided council in which they sat as an
 * independent on a sure seat and cast a counting ballot (`counting`), and in
 * which the group has a position (`positionAt`); „заедно“ when the ballot is
 * that position, else „различно“. The votes they cast while in a group do not
 * enter at all: those are the group's, and the row is of the time they are on
 * their own. Their ballot sits in the tally of „Независими“, a hidden group,
 * and so never makes a shown group's position.
 *
 * Every row is kept, even one under ten votes with every group: the table
 * puts the minimum (`MIN_SHARED_VOTES`), so that the reader still sees who
 * the independents are. By name, as the picker lists them.
 */
export function independentsWithGroups(votes: Votes, of: readonly Vote[]): IndependentRow[] {
  const { file } = votes;
  const independent = new Set<number>();
  file.groups.forEach((g, i) => {
    if (g.name === INDEPENDENT) independent.add(i);
  });
  if (independent.size === 0) return [];
  const index = indexOf(votes);
  const shown = shownGroups(votes, of);
  const rows = new Map<number, IndependentRow>();
  /* Who sat as an independent, and when: from the seats of each sitting of
     the period, whether its votes are verified or not (a seat is a seat). */
  const seen = new Set<number>();
  for (const v of of) {
    if (seen.has(v.session)) continue;
    seen.add(v.session);
    for (const seat of v.seats) {
      if (seat.unsure || !independent.has(seat.group)) continue;
      const row = rows.get(seat.member);
      if (!row) {
        const { name, slug } = file.members[seat.member];
        rows.set(seat.member, {
          member: seat.member,
          name,
          slug,
          from: v.date,
          to: v.date,
          groups: shown.map((group) => ({ group, together: 0, apart: 0 })),
        });
      } else {
        if (v.date < row.from) row.from = v.date;
        if (v.date > row.to) row.to = v.date;
      }
    }
  }
  if (rows.size === 0) return [];
  for (const v of contestedOf(of)) {
    const tally = tallyOf(index, v);
    v.seats.forEach((seat, at) => {
      if (!independent.has(seat.group)) return;
      const position = counting(v, at);
      if (position < 0) return;
      const row = rows.get(seat.member);
      if (!row) return;
      for (const g of row.groups) {
        const m = positionBesideAt(tally, v, at, g.group);
        if (m < 0) continue;
        if (m === position) g.together++;
        else g.apart++;
      }
    });
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, 'bg'));
}

/** The day of the last sitting of a period's votes: a stretch that runs to it is still held. `''` for no votes. */
export function lastDay(of: readonly Vote[]): string {
  let last = '';
  for (const v of of) if (v.date > last) last = v.date;
  return last;
}

export interface CommitteeRow {
  /** Id of `file.committees`. */
  id: string;
  label: string;
  /** The agenda points this committee led whose decisive vote is verified. */
  reports: number;
  /** Of those, the ones whose decisive vote adopted the motion. */
  passed: number;
  /** For each group of `tableGroups` („Независими“ as a whole last): the reports it supported, and on how many at least one of its members voted (`of`); the page gives the share of all the `reports`. */
  groups: { group: number; supported: number; of: number }[];
}

/**
 * The vote that decided an agenda point: its last „main“ vote, or the
 * revote that follows it, if any (the last such). The data already leaves out
 * a vote that a revote replaced, so a revote after a main vote revotes a later
 * vote on the same point, not that main one. Typically: on a report its
 * committee opposed, the council first votes on the committee's opinion (the
 * main vote that stays), then on the report itself, and when that vote is
 * taken again, the revote is the decision. When this was written (December
 * 2026, with the protocols up to that of 19 November 2026), 19 points with a
 * leading committee had a revote after their last main vote; the vote before
 * each revote, left out of the file, was mostly the vote on the report itself
 * (Решение № 340 of 11 July 2024 among them, adopted by its revote), and
 * taking the main vote would have turned ten adopted reports into rejected
 * ones. A point with no main vote at all
 * takes its last vote, if that is a revote; otherwise it has no decisive vote
 * and is no report.
 */
function decisiveVote(point: readonly Vote[]): Vote | undefined {
  let main = -1;
  for (let i = point.length - 1; i >= 0 && main < 0; i--) if (point[i].kind === 'main') main = i;
  if (main < 0) {
    const last = point[point.length - 1];
    return last?.kind === 'revote' ? last : undefined;
  }
  for (let i = point.length - 1; i > main; i--) if (point[i].kind === 'revote') return point[i];
  return point[main];
}

/**
 * The table by committee: for each committee that led a report of the period,
 * how many reports, how many adopted, and for each shown group how many of
 * the reports on which at least one of its members voted it supported („за“
 * more than half of its ballots; one member's „за“ is support). A report is an agenda point with a leading committee and a
 * verified decisive vote; with `contestedOnly`, only those whose decisive
 * vote was contested. The committee with the most reports first.
 */
export function committeeRows(votes: Votes, of: readonly Vote[], contestedOnly: boolean): CommitteeRow[] {
  const index = indexOf(votes);
  const shown = tableGroups(votes, of);
  const points = new Map<number, Vote[]>();
  for (const v of of) {
    if (!v.committee) continue;
    let list = points.get(v.point);
    if (!list) points.set(v.point, (list = []));
    list.push(v);
  }
  const rows = new Map<string, CommitteeRow>();
  for (const list of points.values()) {
    const decisive = decisiveVote(list);
    if (!decisive?.verified || (contestedOnly && !decisive.contested)) continue;
    const id = decisive.committee as string;
    let row = rows.get(id);
    if (!row) {
      const label = votes.file.committees.find((c) => c.id === id)?.label ?? id;
      row = { id, label, reports: 0, passed: 0, groups: shown.map((group) => ({ group, supported: 0, of: 0 })) };
      rows.set(id, row);
    }
    row.reports++;
    if (decisive.result === 'passed') row.passed++;
    const tally = tallyOf(index, decisive);
    for (const g of row.groups) {
      /* A report on which none of the group voted is not one it supported or
         opposed; one member's ballot is the group's, as in `positionAt`. */
      const cast = castOf(tally, g.group);
      if (cast === 0) continue;
      g.of++;
      if (2 * tally[g.group * 3] > cast) g.supported++;
    }
  }
  return committeeOrder(votes.file, [...rows.values()], (r) => r.reports);
}

/** By `size`, the largest first, and in the file's order of committees among equals. */
function committeeOrder<T extends { id: string }>(file: VotesFile, rows: T[], size: (row: T) => number): T[] {
  const order = new Map(file.committees.map((c, i) => [c.id, i]));
  return rows.sort((a, b) => size(b) - size(a) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

export interface Profile {
  member: number;
  /** The member's groups over the whole term, in time; a change of group, of certainty or a time without a seat starts a new stretch. */
  groups: { group: number; from: string; to: string; unsure: boolean }[];
  /** The verified votes of the period taken at a sitting at which the member held a seat. */
  seatVotes: number;
  /** The days of the first and the last of those votes; left out when there is none. */
  seats?: { from: string; to: string };
  /** The member's ballots in those votes, each kind apart: a declared one is not a „за“. */
  counts: Record<Ballot, number>;
  /**
   * For each group: the votes on which the member voted with its position,
   * and those on which they did not. `own`: the votes cast while the member
   * sat in that group; the votes cast while not in it make a second entry of
   * the same group (`own: false`), so that a group left, or joined, is not
   * compared on votes of the time outside it as if it had been theirs.
   */
  withGroups: { group: number; own: boolean; together: Vote[]; apart: Vote[] }[];
  /** The member's counting ballots in the votes on reports of each committee, the committee with the most first. */
  byCommittee: { id: string; label: string; counts: Record<Position, number> }[];
}

function stretches(votes: Votes, member: number): Profile['groups'] {
  const index = indexOf(votes);
  const out: Profile['groups'] = [];
  let open = false;
  votes.file.sessions.forEach((session, s) => {
    const at = index.seatOf[s].get(member);
    if (at === undefined) {
      open = false;
      return;
    }
    const [, group, flag] = session.seats[at];
    const unsure = flag === 1;
    const last = out[out.length - 1];
    if (open && last.group === group && last.unsure === unsure) last.to = session.date;
    else out.push({ group, from: session.date, to: session.date, unsure });
    open = true;
  });
  return out;
}

/**
 * A councillor in the period: their groups, their ballots, and how they vote
 * beside each group. With a group: in the verified votes (with
 * `contestedOnly`, the contested ones) in which the councillor voted and the
 * group has a position, „заедно“ when their ballot is that position, else
 * „различно“; their own group's position is counted with their own ballot,
 * as in cohesion, but a vote in which that ballot is the group's only one is
 * no comparison (`positionBesideAt`: a councillor is not compared with their
 * own ballot). Only the groups the page shows in the period are compared
 * (`shownGroups`), a group of one councillor among them: its position is
 * that councillor's ballot, which the others are compared with, and which
 * that councillor never is.
 *
 * A group is two entries when the councillor sat in it for only part of the
 * period: the votes cast while in it (`own`), and those cast while not in it.
 * Each entry is listed with at least ten such votes: the own ones first, the
 * group sat in last first, then the rest, the one they voted with most often
 * first.
 *
 * `seatVotes` and `counts` take every seat the councillor held, an unsure one
 * included: what is in doubt there is the group the seat belonged to, not the
 * ballot, which is the councillor's own record either way. Unsure seats stay
 * out of everything a group is compared on (`withGroups`) and, as counting
 * ballots only enter it, out of `byCommittee`.
 */
export function profile(votes: Votes, of: readonly Vote[], member: number, contestedOnly: boolean): Profile {
  const index = indexOf(votes);
  const shown = new Set(shownGroups(votes, of));
  const counts: Record<Ballot, number> = { for: 0, against: 0, abstain: 0, none: 0, declared: 0, corrected: 0 };
  const committees = new Map<string, Record<Position, number>>();
  /* By group, apart for the votes in it (`2 * group + 1`) and outside it (`2 * group`). */
  const together: Vote[][] = Array.from({ length: 2 * index.groups }, () => []);
  const apart: Vote[][] = Array.from({ length: 2 * index.groups }, () => []);
  /* The day of the last vote in each group: the group sat in last comes first. */
  const lastIn = new Array<string>(index.groups).fill('');
  let seatVotes = 0;
  let seats: Profile['seats'];
  for (const v of of) {
    if (!v.verified) continue;
    const seat = index.seatOf[v.session].get(member);
    if (seat === undefined) continue;
    seatVotes++;
    if (!seats) seats = { from: v.date, to: v.date };
    else {
      if (v.date < seats.from) seats.from = v.date;
      if (v.date > seats.to) seats.to = v.date;
    }
    counts[v.ballots[seat]]++;
    const position = counting(v, seat);
    if (position < 0) continue;
    if (v.committee) {
      let c = committees.get(v.committee);
      if (!c) committees.set(v.committee, (c = { for: 0, against: 0, abstain: 0 }));
      c[POSITIONS[position]]++;
    }
    if (contestedOnly && !v.contested) continue;
    const tally = tallyOf(index, v);
    const sat = v.seats[seat].group;
    for (let g = 0; g < index.groups; g++) {
      if (!shown.has(g)) continue;
      const m = positionBesideAt(tally, v, seat, g);
      if (m < 0) continue;
      const key = 2 * g + (g === sat ? 1 : 0);
      (m === position ? together : apart)[key].push(v);
      if (g === sat && v.date > lastIn[g]) lastIn[g] = v.date;
    }
  }
  const withGroups: Profile['withGroups'] = [];
  for (let key = 0; key < 2 * index.groups; key++) {
    if (together[key].length + apart[key].length >= MIN_SHARED_VOTES) {
      withGroups.push({ group: key >> 1, own: (key & 1) === 1, together: together[key], apart: apart[key] });
    }
  }
  withGroups.sort((a, b) => {
    if (a.own !== b.own) return Number(b.own) - Number(a.own);
    if (a.own) return lastIn[b.group].localeCompare(lastIn[a.group]) || a.group - b.group;
    return b.together.length - a.together.length || a.group - b.group;
  });
  const label = new Map(votes.file.committees.map((c) => [c.id, c.label]));
  const byCommittee = committeeOrder(
    votes.file,
    [...committees].map(([id, c]) => ({ id, label: label.get(id) ?? id, counts: c })),
    (r) => r.counts.for + r.counts.against + r.counts.abstain
  );
  return { member, groups: stretches(votes, member), seatVotes, ...(seats ? { seats } : {}), counts, withGroups, byCommittee };
}

export interface RosterMember {
  name: string;
  slug: string;
  fullName?: string;
}

export interface RosterSection {
  kind: 'group' | 'left' | 'substitute';
  heading: string;
  /** Index into `groups`, for a section of a group. */
  group?: number;
  members: RosterMember[];
}

/**
 * What the build prerenders into the page for the whole term: plain JSON,
 * small enough to sit in the HTML, from which the page shows its first view
 * before the votes file arrives.
 */
export interface VotesSummary {
  from: { no: number; date: string };
  asOf: { no: number; date: string };
  protocols: number;
  groups: { name: string; color: string }[];
  audit: VotesFile['audit'];
  /** The term's counts: the method's text names `sessions` of them. */
  tiles: Tiles;
  roster: RosterSection[];
  shown: number[];
  /** `tableGroups`: the groups of the table of agreement, „Независими“ as a whole last. */
  table: number[];
  /** Pairs of the table's groups only. */
  agreement: { a: number; b: number; share: number; votes: number }[];
  /** All reports, contested or not. */
  committees: CommitteeRow[];
  /** The independents one by one beside the shown groups, of the whole term. */
  independents: IndependentRow[];
}

/**
 * The councillors to pick from: by their group at the last sitting, the
 * largest group first; then those who no longer sit; then the substitute
 * whose group is known from no source (every seat unsure), in no other
 * section.
 */
function roster(votes: Votes): RosterSection[] {
  const { file } = votes;
  const index = indexOf(votes);
  const lastSession = file.sessions.length - 1;
  const lastSeats = lastSession >= 0 ? file.sessions[lastSession].seats : [];
  const substitute = new Set<number>();
  file.members.forEach((_, m) => {
    const seats = file.sessions.flatMap((s, i) => {
      const at = index.seatOf[i].get(m);
      return at === undefined ? [] : [s.seats[at]];
    });
    if (seats.length > 0 && seats.every((seat) => seat[2] === 1)) substitute.add(m);
  });
  const byGroup = new Map<number, number[]>();
  const seated = new Set<number>();
  for (const [m, group] of lastSeats) {
    seated.add(m);
    if (substitute.has(m)) continue;
    let list = byGroup.get(group);
    if (!list) byGroup.set(group, (list = []));
    list.push(m);
  }
  const named = (members: number[]): RosterMember[] =>
    members
      .map((m) => {
        const { name, slug, fullName } = file.members[m];
        return fullName ? { name, slug, fullName } : { name, slug };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'bg'));
  const sections: RosterSection[] = [...byGroup]
    .sort(([ga, a], [gb, b]) => b.length - a.length || ga - gb)
    .map(([group, members]) => ({ kind: 'group', heading: file.groups[group].name, group, members: named(members) }));
  const left = file.members.map((_, m) => m).filter((m) => !seated.has(m) && !substitute.has(m));
  if (left.length > 0) sections.push({ kind: 'left', heading: 'Вече не са в съвета', members: named(left) });
  if (substitute.size > 0) {
    sections.push({ kind: 'substitute', heading: 'Временно заместващ', members: named([...substitute]) });
  }
  return sections.filter((s) => s.members.length > 0);
}

/** The numbers of the whole term, for the build to prerender. */
export function summary(votes: Votes): VotesSummary {
  const { file } = votes;
  const of = inPeriod(votes, 'all');
  const { shown, table, agreement } = groupTables(votes, of);
  return {
    from: file.from,
    asOf: file.asOf,
    protocols: file.protocols,
    groups: file.groups.map(({ name, color }) => ({ name, color })),
    audit: file.audit,
    tiles: tiles(of),
    roster: roster(votes),
    shown,
    table,
    agreement,
    committees: committeeRows(votes, of, false),
    independents: independentsWithGroups(votes, of),
  };
}
