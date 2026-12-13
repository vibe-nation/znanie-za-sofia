/* The list of the council's votes and the card of one vote, as pure functions
   over the decoded votes (`model.ts`): which votes a reader's filters keep,
   and the words each vote is shown with.

   The page's one rule holds here as in `stats.ts`: nothing uncertain is shown
   as certain. A group's position is given only for a verified vote; an
   unverified vote says why, in the words of `reasonTexts`; a scanned protocol's
   quote carries `SCANNED_NOTE`. */

import type { ParamMap } from '@angular/router';
import type { Ballot, Reason, Result, Vote, Votes } from './model';
import { type Position, positionBeside, shownGroups } from './stats';

/** What the reader has narrowed the list to. Every filter set must hold: they add up. */
export interface ListFilter {
  /** Words to find in the point's subject or heading or in the motion, each of them, blind to case. */
  text: string;
  /** Id of `file.committees`: the committee that led the point. */
  committee: string | null;
  /** Index of `Votes.categories`: only the votes of the points in that node or under it. */
  category: number | null;
  /** Index into `file.members`: only the votes of the sittings at which they held a seat. */
  member: number | null;
  /**
   * With `member`: only the verified votes in which their ballot is this one,
   * so that a press on a councillor's count („Против 147“, `profile`, which
   * counts verified votes only) lists exactly that many votes.
   * `declared` keeps a ballot declared wrong (`corrected`) too: both are what
   * the councillor said after the roll call, which is what the reader asks for.
   */
  ballot: Ballot | null;
  /** With `member`: only the verified votes in which their ballot differs from their group's position. */
  againstOwnGroup: boolean;
  /** Only the verified votes with a divided council. */
  contestedOnly: boolean;
  /** Only the verified votes whose motion was not adopted. */
  failedOnly: boolean;
  /** Only these votes, by id (the votes behind a number the reader pressed). */
  ids: ReadonlySet<string> | null;
}

export const NO_FILTER: ListFilter = {
  text: '',
  committee: null,
  category: null,
  member: null,
  ballot: null,
  againstOwnGroup: false,
  contestedOnly: false,
  failedOnly: false,
  ids: null,
};

export const SCANNED_NOTE = 'Протоколът е сканиран: в PDF файла не може да се търси. Цитатът е от машинно разчитане и може да има грешки.';

const POSITION_OF: Readonly<Partial<Record<Ballot, Position>>> = { for: 'for', against: 'against', abstain: 'abstain' };

/* What the functions need of a file, built once a `Votes`: a member's seat in
   each session, the votes by id, the text a vote is searched by, and the
   groups that may have a position at all. */
interface ListIndex {
  seatOf: readonly ReadonlyMap<number, number>[];
  byId: ReadonlyMap<string, Vote>;
  /** A vote's place in the file, which is the order of the sittings and of the votes in each. */
  order: ReadonlyMap<Vote, number>;
  haystack: WeakMap<Vote, string>;
  positioned: ReadonlySet<number>;
}

const indexes = new WeakMap<Votes, ListIndex>();

function indexOf(votes: Votes): ListIndex {
  let index = indexes.get(votes);
  if (index) return index;
  const { file } = votes;
  /* The groups the page ever shows as groups over the whole term
     (`shownGroups`: a member with a counting ballot in a verified vote, a
     group of one councillor among them), „Независими“ never: the
     independents have no position in common, and a row compares a councillor
     with a group. */
  const positioned = new Set(shownGroups(votes, votes.votes));
  index = {
    seatOf: file.sessions.map((s) => new Map(s.seats.map(([member], i) => [member, i]))),
    byId: new Map(votes.votes.map((v) => [v.id, v])),
    order: new Map(votes.votes.map((v, i) => [v, i])),
    haystack: new WeakMap(),
    positioned,
  };
  indexes.set(votes, index);
  return index;
}

/** The member's seat in the vote (an index of `vote.seats` and `vote.ballots`), or -1 if they held none. */
export function seatOf(votes: Votes, vote: Vote, member: number): number {
  return indexOf(votes).seatOf[vote.session].get(member) ?? -1;
}

/* Lower case in Bulgarian, so that „Топлофикация“ and „ТОПЛОФИКАЦИЯ“ are one word. */
function fold(text: string): string {
  return text.toLocaleLowerCase('bg');
}

function haystackOf(votes: Votes, index: ListIndex, vote: Vote): string {
  let text = index.haystack.get(vote);
  if (text === undefined) {
    const point = votes.file.points[vote.point];
    text = fold([point.subject, point.heading, vote.motion].filter(Boolean).join('\n'));
    index.haystack.set(vote, text);
  }
  return text;
}

/**
 * The position of the group a seat sat in, beside that seat's ballot: the
 * most frequent of „за“, „против“, „въздържал се“ among its members' counting
 * ballots, one ballot being enough and a tie none, but none where the seat's
 * own ballot is the group's only one, as a councillor is not compared with
 * their own ballot (`positionBeside` of `stats.ts`, the rule of every number
 * of the page). None on an unverified vote, for „Независими“, or for a group
 * the page never shows as one. A seat whose group is unsure counts for no
 * group.
 */
export function groupPosition(votes: Votes, vote: Vote, seat: number): Position | null {
  if (!vote.verified || !indexOf(votes).positioned.has(vote.seats[seat].group)) return null;
  return positionBeside(votes, vote, seat);
}

/* The member's ballot counts, and their group (sure) has a position that is not it. */
function againstGroup(votes: Votes, vote: Vote, seat: number): boolean {
  const position = POSITION_OF[vote.ballots[seat]];
  if (!vote.verified || vote.seats[seat].unsure || !position) return false;
  const groups = groupPosition(votes, vote, seat);
  return groups !== null && groups !== position;
}

/* A seat's ballot is the one asked for; a corrected one is a declared one too (`ListFilter.ballot`). */
function ballotIs(ballot: Ballot, asked: Ballot): boolean {
  return ballot === asked || (asked === 'declared' && ballot === 'corrected');
}

/**
 * The votes of `of` the filter keeps, the newest first (by day, then the
 * later in the file first: the file lists a sitting's votes in their order).
 */
export function filterVotes(votes: Votes, of: readonly Vote[], filter: ListFilter): Vote[] {
  const index = indexOf(votes);
  const words = fold(filter.text).split(/\s+/).filter(Boolean);
  const kept = of.filter((vote) => {
    if (filter.ids && !filter.ids.has(vote.id)) return false;
    if (filter.committee !== null && vote.committee !== filter.committee) return false;
    if (filter.category !== null && !vote.tags.includes(filter.category)) return false;
    if ((filter.contestedOnly || filter.failedOnly) && !vote.verified) return false;
    if (filter.contestedOnly && !vote.contested) return false;
    if (filter.failedOnly && vote.result !== 'failed') return false;
    if (filter.member !== null) {
      const seat = index.seatOf[vote.session].get(filter.member);
      if (seat === undefined) return false;
      if (filter.ballot !== null && (!vote.verified || !ballotIs(vote.ballots[seat], filter.ballot))) return false;
      if (filter.againstOwnGroup && !againstGroup(votes, vote, seat)) return false;
    }
    if (words.length > 0) {
      const text = haystackOf(votes, index, vote);
      if (!words.every((w) => text.includes(w))) return false;
    }
    return true;
  });
  return kept.sort((a, b) => b.date.localeCompare(a.date) || (index.order.get(b) ?? 0) - (index.order.get(a) ?? 0));
}

const KIND_LABELS: Readonly<Record<Vote['kind'], string>> = {
  main: 'Гласуване по основния въпрос',
  revote: 'Прегласуване',
  disputed: 'Оспорено гласуване',
  other: 'Друго гласуване по точката',
};

/** The kind of vote as the protocol calls it. */
export function kindLabel(kind: Vote['kind']): string {
  return KIND_LABELS[kind];
}

const RESULT_LABELS: Readonly<Record<Result, string>> = {
  passed: 'ПРИЕТО',
  failed: 'НЕПРИЕТО',
  unread: 'ИЗХОДЪТ НЕ Е РАЗЧЕТЕН',
  'no-quorum': 'НЯМА РЕШЕНИЕ: няма кворум',
};

/** The outcome, as the chair gave it. */
export function resultLabel(result: Result): string {
  return RESULT_LABELS[result];
}

/**
 * The label a vote is shown with, in its row and its card. A vote on the
 * leading committee's opinion (`opinion-vote`) has the result `unread` in the
 * file, as „прието“ there does not say what became of the report; but its
 * chairman's words read plainly, so „ИЗХОДЪТ НЕ Е РАЗЧЕТЕН“ would say less
 * than the data: it is labelled by what was voted. Its other reasons, if
 * any, are listed as for every vote (`reasonTexts`).
 */
export function voteResultLabel(vote: Vote): string {
  return vote.reasons.includes('opinion-vote') ? 'ГЛАСУВАНО Е СТАНОВИЩЕ НА КОМИСИЯ' : resultLabel(vote.result);
}

/** Why a vote is not verified, a sentence a reason; none for a verified vote. */
export function reasonTexts(vote: Vote): string[] {
  return vote.reasons.map((reason: Reason) => {
    switch (reason) {
      case 'count-mismatch': {
        const [f, a, s] = vote.counted;
        const announced = vote.announced.map((n) => (n === null ? 'не се чете' : String(n))).join(', ');
        return `списъкът дава ${f} „за“, ${a} „против“, ${s} „въздържали се“, а са обявени ${announced}`;
      }
      case 'count-unread':
        return 'обявеният сбор не се чете в протокола';
      case 'outcome-unread':
        return 'изходът не е разчетен от протокола';
      case 'opinion-vote':
        return 'гласувано е становището на водещата комисия, а не самият доклад: „за“ тук е глас за становището, не за доклада';
      case 'no-quorum':
        return 'няма взето решение: няма кворум';
    }
  });
}

const POSITION_LABELS: Readonly<Record<Position, string>> = { for: 'За', against: 'Против', abstain: 'Въздържал се' };

/** A position in words, capitalised as a ballot: „За“, „Против“, „Въздържал се“. */
export function positionLabel(position: Position): string {
  return POSITION_LABELS[position];
}

function declaredOf(vote: Vote, member: number) {
  return vote.declared.find((d) => d.member === member);
}

/**
 * The side the roll call recorded for a corrected seat: `recorded`, which the
 * file takes from the roll call itself; where an older file lacks it, `was`,
 * what the councillor said the recorded ballot was. Neither: not known.
 */
function recordedSide(declared: Vote['declared'][number] | undefined): Position | undefined {
  const ballot = declared?.recorded ?? declared?.was;
  return ballot && POSITION_OF[ballot];
}

function declaredWord(ballot: Ballot | undefined): string {
  const position = ballot && POSITION_OF[ballot];
  return position ? POSITION_LABELS[position] : '?';
}

/**
 * A seat's ballot in words, in forms that do not change with the
 * councillor's gender („Не гласува“, „заявено“). A ballot declared after the
 * roll call is not one of the roll call's, and says so; a corrected one gives
 * both, the roll call's first. A corrected ballot whose recorded side the
 * file does not give says only that there was one.
 */
export function ballotLabel(vote: Vote, seat: number): string {
  const ballot = vote.ballots[seat];
  switch (ballot) {
    case 'for':
    case 'against':
    case 'abstain':
      return POSITION_LABELS[ballot];
    case 'none':
      return 'Не гласува';
    case 'declared':
      return `Заявено след гласуването: ${declaredWord(declaredOf(vote, vote.seats[seat].member)?.vote)}`;
    case 'corrected': {
      const declared = declaredOf(vote, vote.seats[seat].member);
      const side = recordedSide(declared);
      if (!side) return `Заявено след гласуването: ${declaredWord(declared?.vote)} (в списъка има записан глас)`;
      return `По списъка: ${POSITION_LABELS[side]}; заявено: ${declaredWord(declared?.vote)}`;
    }
  }
}

/**
 * What a vote was about: the subject of its point, read from the point's
 * heading („относно …“), or, where none was read, „Точка N“ and the heading
 * as the protocol has it. A point whose number did not read either is its
 * heading alone: never „Точка undefined“.
 */
export function pointTitle(votes: Votes, vote: Vote): { title: string; heading?: string } {
  const point = votes.file.points[vote.point];
  if (point.subject) return { title: point.subject };
  if (point.no === undefined) return { title: point.heading ?? 'Точка от дневния ред' };
  return point.heading ? { title: `Точка ${point.no}`, heading: point.heading } : { title: `Точка ${point.no}` };
}

/* The point in the words of a row („т. 16“) or of the card („точка 16“). The
   agenda and the procedure (point 0 of the file) in words: a reader knows no
   „точка 0“. A point whose number did not read gives nothing. */
function pointWords(votes: Votes, vote: Vote, short: boolean): string | null {
  const no = votes.file.points[vote.point].no;
  if (no === undefined) return null;
  if (no === 0) return 'дневен ред и процедура';
  return short ? `т. ${no}` : `точка ${no}`;
}

/** Where a vote stands in its sitting, as a row of the list says it: „11.07.2024 · Заседание № 15 · т. 16“, without „т. …“ for a point whose number did not read. */
export function whereLabel(votes: Votes, vote: Vote): string {
  const session = votes.file.sessions[vote.session];
  const point = pointWords(votes, vote, true);
  return `${dayLabel(vote.date)} · Заседание № ${session.no}${point === null ? '' : ` · ${point}`}`;
}

/** The same, as the card's first line says it: „Заседание № 15 от 11.07.2024 г., точка 16“. */
export function sittingLabel(votes: Votes, vote: Vote): string {
  const session = votes.file.sessions[vote.session];
  const point = pointWords(votes, vote, false);
  return `Заседание № ${session.no} от ${dayLabel(vote.date)} г.${point === null ? '' : `, ${point}`}`;
}

/** The roll call as recorded: „31 за · 29 против · 0 въздържали се“. */
export function countsLabel(vote: Vote): string {
  const [f, a, s] = vote.counted;
  return `${f} за · ${a} против · ${s} въздържали се`;
}

/** A day as the list writes it: „11.07.2024“. */
export function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

const MONTHS = ['януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];

function month(iso: string): string {
  return `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
}

/** The months the data spans, as the page's lead gives them: „февруари 2024 – ноември 2026 г.“. */
export function monthSpan(from: string, to: string): string {
  return `${month(from)} – ${month(to)} г.`;
}

export interface Reference {
  /** „Протокол № 15 от 11.07.2024 г., стр. 130“. */
  label: string;
  /** The protocol's PDF file, opened at the page of the result. */
  link: string;
  /** The line of the result as the protocol has it, for the reader to search for. */
  quote: string;
  /** The protocol is a scan: the quote is from character recognition (`SCANNED_NOTE`). */
  scanned: boolean;
}

/**
 * Where to check a vote: the protocol, opened at the PDF page of the line
 * with the result. Where the number printed on that page is another, the
 * label gives both, the printed first, as the financial lines' cards do.
 */
export function reference(votes: Votes, vote: Vote): Reference {
  const session = votes.file.sessions[vote.session];
  const pages =
    vote.printedPage !== undefined && vote.printedPage !== vote.page
      ? `стр. ${vote.printedPage} от протокола (стр. ${vote.page} от PDF файла)`
      : `стр. ${vote.page}`;
  return {
    label: `Протокол № ${session.no} от ${dayLabel(session.date)} г., ${pages}`,
    link: `${session.protocol}#page=${vote.page}`,
    quote: vote.quote,
    scanned: vote.scanned,
  };
}

/** The committees the list can be narrowed to: those that led a point with a vote, in the file's order. */
export function listedCommittees(votes: Votes): { id: string; label: string }[] {
  const used = new Set(votes.votes.map((v) => v.committee));
  return votes.file.committees.filter((c) => used.has(c.id));
}

/**
 * The address of a vote: its id and its page (`?glasuvane=<id>&str=<page>`).
 * An id is the sitting and the vote's place in it, which a change of the
 * reading renumbers; the page lets a kept link tell that it now names
 * another vote (`readParams`).
 */
export function voteParams(vote: Vote): { glasuvane: string; str: number } {
  return { glasuvane: vote.id, str: vote.page };
}

/**
 * The councillor (`?savetnik=` slug), the committee (`?komisiya=` id, one the
 * list can show), the category (`?kategoriya=` id of a node under one of the
 * five trees: a tree itself is no choice, as every point with a subject is in
 * „По предмет“) and the vote (`?glasuvane=` id) an address names. What names
 * nothing is `null`: an old or mistyped link opens the page with nothing
 * chosen. A vote's address carries its page (`str`): where the id names no
 * vote, or a vote on another page, the link was made from older data and
 * would open the wrong vote, so it opens none and is `stale`. An address
 * without the page opens the vote by its id alone.
 */
export function readParams(
  votes: Votes,
  params: ParamMap
): { member: number | null; committee: string | null; category: number | null; vote: Vote | null; stale: boolean } {
  const slug = params.get('savetnik');
  const committee = params.get('komisiya');
  const id = params.get('glasuvane');
  const page = params.get('str');
  const node = votes.categoryById.get(params.get('kategoriya') ?? '');
  const member = slug === null ? undefined : votes.memberBySlug.get(slug);
  const found = (id === null ? undefined : indexOf(votes).byId.get(id)) ?? null;
  const stale = id !== null && page !== null && (found === null || String(found.page) !== page);
  return {
    member: member ?? null,
    committee: committee !== null && listedCommittees(votes).some((c) => c.id === committee) ? committee : null,
    category: node !== undefined && votes.categories[node].parent !== undefined ? node : null,
    vote: stale ? null : found,
    stale,
  };
}

/** A councillor on a side of the card. */
export interface CardName {
  member: number;
  name: string;
  /** The group of the seat rests on no dated source. */
  unsure: boolean;
  /** For a corrected ballot: what the councillor declared afterwards, against the roll call's side they stand on. */
  declared?: string;
  quote?: string;
}

export interface CardGroup {
  group: number;
  name: string;
  color: string;
  members: CardName[];
}

export interface CardSide {
  ballot: 'for' | 'against' | 'abstain' | 'none';
  /** „За“, „Против“, „Въздържал се“, „Не гласува“. */
  label: string;
  count: number;
  /** In the file's order of groups. */
  groups: CardGroup[];
}

/** A ballot declared after the roll call, outside its sides. */
export interface CardDeclared {
  member: number;
  name: string;
  group: string;
  color: string;
  unsure: boolean;
  /** What was declared: „За“, „Против“, „Въздържал се“. */
  declared: string;
  quote: string;
  /** The roll call recorded a ballot for the seat, on a side the file does not give. */
  recorded: boolean;
}

export interface Card {
  sides: CardSide[];
  declared: CardDeclared[];
  /** Sentences of the protocol about the vote that name nobody the data could tell apart. */
  notes: readonly string[];
}

const SIDES: readonly CardSide['ballot'][] = ['for', 'against', 'abstain', 'none'];
const SIDE_LABELS: Readonly<Record<CardSide['ballot'], string>> = { ...POSITION_LABELS, none: 'Не гласува' };

/**
 * A vote as the card shows it: the sides of the roll call — за, против,
 * въздържал се, не гласува, only those someone took — and within a side the
 * groups in the file's order, the names in alphabetical order. A corrected
 * ballot stands on the side the roll call recorded, with what was declared;
 * a ballot declared after the roll call stands apart, as it is in no side.
 */
export function cardSides(votes: Votes, vote: Vote): Card {
  const { file } = votes;
  const bySide = new Map<CardSide['ballot'], Map<number, CardName[]>>(SIDES.map((s) => [s, new Map()]));
  const declared: CardDeclared[] = [];
  vote.seats.forEach((seat, i) => {
    const ballot = vote.ballots[i];
    const name = file.members[seat.member].name;
    const said = declaredOf(vote, seat.member);
    let side: CardSide['ballot'] | undefined;
    const entry: CardName = { member: seat.member, name, unsure: seat.unsure };
    const recorded = ballot === 'corrected' ? recordedSide(said) : undefined;
    if (ballot === 'declared' || (ballot === 'corrected' && !recorded)) {
      const group = file.groups[seat.group];
      declared.push({
        member: seat.member,
        name,
        group: group.name,
        color: group.color,
        unsure: seat.unsure,
        declared: declaredWord(said?.vote),
        quote: said?.quote ?? '',
        recorded: ballot === 'corrected',
      });
      return;
    }
    if (recorded) {
      side = recorded;
      entry.declared = declaredWord(said?.vote);
      entry.quote = said?.quote;
    } else {
      side = ballot as CardSide['ballot'];
    }
    if (!side) return;
    const groups = bySide.get(side)!;
    let list = groups.get(seat.group);
    if (!list) groups.set(seat.group, (list = []));
    list.push(entry);
  });
  const sides = SIDES.flatMap((ballot): CardSide[] => {
    const groups = [...bySide.get(ballot)!]
      .sort(([a], [b]) => a - b)
      .map(([group, members]) => ({
        group,
        name: file.groups[group].name,
        color: file.groups[group].color,
        members: members.sort((a, b) => a.name.localeCompare(b.name, 'bg')),
      }));
    const count = groups.reduce((n, g) => n + g.members.length, 0);
    return count > 0 ? [{ ballot, label: SIDE_LABELS[ballot], count, groups }] : [];
  });
  declared.sort((a, b) => a.name.localeCompare(b.name, 'bg'));
  return { sides, declared, notes: vote.notes };
}
