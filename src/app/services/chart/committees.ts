import * as echarts from 'echarts/core';
import { isWoman } from '../gender';
import type { Source, TimelineEvent } from '../../models';
import { type Ballot, voteSides } from '../council-vote';
import { partyLogo } from '../party-logos';
import { councillorPhoto, indexPeople, type PersonPhoto } from '../person-photo';
import { type DurationParts, humanDate, sumDurations } from '../utils';
import { personOfBar } from './bar-person';
import {
  GROUP_FOCUS_PREFIX,
  INDEPENDENT_FOCUS,
  INDEPENDENT_STRIPE,
  fade,
  mayorPartyText,
  mayorTenures,
  openingWindow,
  runningCouncilTerm,
  stripes,
  windowHolding,
} from './councillors';
import type { CouncilMandate, CouncillorsData, Term, ZoomWindow } from './councillors';
import { type DayWindow, percentWindow } from './zoom-window';
import { SIDE_PX } from './councillors-layout';
import type { ElectionCard, GanttContent } from './content';
import type { PostMatcher } from './question-lights';
import { EXPECTED_COUNCIL_LABEL, electionLineSeries, expectedCouncils } from './expected-election';
import { buildCurrentDateRule, mandateHatch, runningTerm, timeRangeLabel } from './series';
import { type RelatedTenureRow, needsDarkText } from './utils';

/* public/data/committees.json: who chaired the standing committees of the
   Sofia municipal council (Столичен общински съвет), who were their
   vice-chairs and who their members. The party of a post is not in the file: it is the councillor's
   group in the council that day, which councillors.json knows. */

/** A committee's post. `member` is a member who is neither of the others. */
export type PostRole = 'chair' | 'vice' | 'member';

/** One committee, under all the names it went by. */
export interface Committee {
  id: string;
  /** The short name at the left of its row. */
  label: string;
  /** What it does, in a sentence or two, and what bears that out: its card
      over the chart, with the numbered chips after the text. */
  about?: { text: string; sources: Source[] };
  /** Its full names, one after the other; the last one's end is `null` while
      the committee exists. */
  names: { name: string; from: string; to: string | null }[];
}

/** One person's time on one post. */
export interface CommitteePost {
  /** `Committee.id`. */
  committee: string;
  role: PostRole;
  /** The three names, as in councillors.json. */
  fullName: string;
  /** The end is `null` while the person holds the post. */
  value: [string, string | null];
  /** The part of `value` the sources bear out, where that is not all of it:
      the rest, up to the term's start or end, is drawn pale. */
  confirmed?: [string, string | null];
  comment?: string;
  /** Keys of `CommitteesData.sources`: one decision elects many. */
  sources?: string[];
  /** What a source says of this very post, in its own words, by its key. */
  quotes?: Record<string, string>;
}

/** A stretch in which nobody found who held the post: „няма данни“. A post
    that is known to have stood empty is no gap: nothing is drawn there. */
export interface CommitteeGap {
  committee: string;
  role: 'chair' | 'vice';
  value: [string, string | null];
}

/** How the council voted on a decision that elects people to posts. */
export interface CommitteeElection {
  /** „Решение № 4 от 08.02.2024 г.“ */
  decision: string;
  link: string;
  /** The protocol, at the page of the vote. */
  voteLink?: string;
  notes: string[];
  /** The day (ISO) the posts it elected run from, where that is not the
      decision's own: one the regional governor returned came into force when
      the council adopted it again. */
  inForce?: string;
  /** The roll call, where the protocol has one: name, vote, group on the day. */
  ballots?: [string, Ballot, string][];
}

export interface CommitteesData {
  committees: Committee[];
  posts: CommitteePost[];
  gaps?: CommitteeGap[];
  sources?: Record<string, Source>;
  /** The votes on the decisions of `sources`, by the same keys: those the
      council publishes the protocols of, since 2024. */
  elections?: Record<string, CommitteeElection>;
  /** The colour of each group of the ballots. */
  voteColors?: Record<string, string>;
  /** Whose candidate each mayor was, `CouncilParty.id` by the three names:
      all that roles.json, where the mayors are, does not say. */
  mayorParties?: Record<string, string>;
}

/** A row of roles.json, as far as the mayors' row is read from it. */
export interface MayorRole {
  name: string;
  items: {
    name: string;
    fullName?: string;
    /** Of the mayors: whose candidate (`CouncilParty.id`), or with `partyMember` whose member. */
    party?: string;
    partyMember?: boolean;
    value: [string, string | null];
    comment?: string;
    description?: string;
    sources?: Source[];
  }[];
  /** The office's terms, where their ends are set: the one that runs now is carried on to its end. */
  mandate?: Term[];
}

/** Whom a councillor sits for on a day: the list they were elected on, the
    council group they moved to, or the independents. */
export interface CouncilBody {
  /** As in the councillors' legend: a party's id, a group's with
      `GROUP_FOCUS_PREFIX`, or `INDEPENDENT_FOCUS`. */
  id: string;
  name: string;
  color: string;
}

/** A post, or the part of one its holder spent in one group. */
export interface PostStretch {
  post: CommitteePost;
  body: CouncilBody;
  /** Whose post it is, as a councillor; a mayor is none. */
  mandate: Pick<CouncilMandate, 'name' | 'fullName' | 'party' | 'list' | 'term' | 'independent'>;
  from: number;
  to: number;
  ongoing: boolean;
  /** The committee's row, counted among the committees; the mayor's is
      `MAYOR_ROW`, over them. */
  row: number;
  /** In the row: 0 the chair's bar, 1 and 2 the vice-chairs', from
      `FIRST_MEMBER_LANE` on the members'. */
  lane: number;
  sources: Source[];
  /** The part of it the sources bear out. Empty (start at the end) where none is. */
  confirmed: [number, number];
  /** Of a mayor: what the card says of the party (`mayorPartyText`). */
  partyText?: string;
}

/** The row of roles.json the mayors are read from, and its name here. */
export const MAYOR = 'Кмет на София';
export const MAYOR_ROW = -1;

export const POSTS_SERIES_ID = 'committee-posts';
const GAPS_SERIES_ID = 'committee-gaps';
const RULES_SERIES_ID = 'committee-rules';
const NOW_SERIES_ID = 'committee-now';
const ELECTION_SERIES_ID = 'committee-election';
const FIRST_MEMBER_LANE = 3;

/* The independents are no party's; the same grey as in the roles' row of the
   council's largest group. */
const INDEPENDENT_BODY: CouncilBody = { id: INDEPENDENT_FOCUS, name: 'Независими', color: '#8a919b' };
const GAP_COLOR = '#eceef1';
const GAP_TEXT = 'няма данни';

/* A row, from its top: the room over the bars, the chair's bar, and the two
   vice-chairs' under it. A bar's height, not a share of the row's, so the
   chair's is as tall as its name needs. */
const ROW_PAD_PX = 9;
const CHAIR_PX = 26;
const VICE_PX = 9;
const LANE_GAP_PX = 3;
const BARS_PX = CHAIR_PX + 2 * (VICE_PX + LANE_GAP_PX);
/* Once a committee is open its vice-chairs' bars grow to take their names,
   and under them come the members, a bar each, tall enough for a name too. */
const OPEN_VICE_PX = 20;
const OPEN_BARS_PX = CHAIR_PX + 2 * (OPEN_VICE_PX + LANE_GAP_PX);
const MEMBERS_GAP_PX = 8;
const MEMBER_PX = 18;
const MEMBER_GAP_PX = 2;
/* On a phone the committee's name goes over its bars: at their left it would
   leave them a third of the screen. */
const NAME_LINE_PX = 19;

const GRID_TOP_PX = 26;
const SLIDER_HEIGHT_PX = 22;
const SLIDER_BOTTOM_PX = 4;
const GRID_BOTTOM_PX = 24 + 10 + SLIDER_HEIGHT_PX + SLIDER_BOTTOM_PX;
/* The column of the committees' names. */
const NAMES_PX = 238;
const NAMES_GAP_PX = 12;

/* How strong a bar stays when the hover is on another. */
const DIMMED = 0.5;
/* And when the card of another's is open, as on the timeline. */
const DIMMED_BY_CARD = 0.4;
/* How much the pressed bar grows out of its lane, up and down. */
const PRESSED_GROWTH_PX = 2;

export const LABEL_FONT = '13px "Sofia Sans"';
const LABEL_PAD_PX = 6;
const DAY_MS = 24 * 3600 * 1000;

const ROLE_NAMES: Record<PostRole, string> = { chair: 'Председател', vice: 'Зам.-председател', member: 'Член' };

const ms = (iso: string | null) => (iso === null ? Date.now() : Date.parse(iso));
const surname = (fullName: string) => fullName.trim().split(/\s+/).at(-1)!;

function mandateOn(council: CouncillorsData, fullName: string, day: string): CouncilMandate | undefined {
  return council.councillors.find((m) => m.fullName === fullName && m.value[0] <= day && (m.value[1] === null || day < m.value[1]));
}

function bodyOf(council: CouncillorsData, m: CouncilMandate, day: string): CouncilBody | null {
  /* With no day given, the council never said when they left the list: they
     stay on it, as in the row of the council's largest group. */
  if (m.independent?.from && m.independent.from <= day) return INDEPENDENT_BODY;
  if (m.group && m.group.from <= day) {
    const group = council.groups?.find((g) => g.id === m.group!.id);
    if (group) return { id: GROUP_FOCUS_PREFIX + group.id, name: group.name, color: group.color };
  }
  return partyBody(council, m.party);
}

function partyBody(council: CouncillorsData, id: string): CouncilBody | null {
  const party = council.parties.find((p) => p.id === id);
  /* What stands in brackets after a list („ПП–ДБ (Спаси София)“) is for the
     legend of the councillors; a bar has no room for it, and the group of
     that name is another here. */
  return party ? { id: party.id, name: party.name.replace(/\s*\(.*\)\s*$/, ''), color: party.color } : null;
}

/** Whom the councillor sat for that day (ISO); `null` off the council. */
export function bodyOn(council: CouncillorsData, fullName: string, day: string): CouncilBody | null {
  const m = mandateOn(council, fullName, day);
  return m ? bodyOf(council, m, day) : null;
}

/* The lane of each post of the file, by index: 0 a chair; a vice-chair the
   first of the two lanes that is free. The posts of a committee in the order
   they began, so that a successor takes the lane of whoever left. Gaps stand
   in line with the posts. */
function lanesOf(posts: readonly Pick<CommitteePost, 'committee' | 'role' | 'value'>[]): (0 | 1 | 2)[] {
  const lanes = posts.map<0 | 1 | 2>(() => 0);
  const busyUntil = new Map<string, number>();
  const vices = posts.map((post, i) => ({ post, i })).filter(({ post }) => post.role === 'vice');
  vices.sort((a, b) => ms(a.post.value[0]) - ms(b.post.value[0]) || a.i - b.i);
  for (const { post, i } of vices) {
    const free = (lane: number) => (busyUntil.get(`${post.committee}|${lane}`) ?? -Infinity) <= ms(post.value[0]);
    const lane = free(1) || !free(2) ? 1 : 2;
    lanes[i] = lane;
    busyUntil.set(`${post.committee}|${lane}`, ms(post.value[1]));
  }
  return lanes;
}

/* The lane of each member's post of the file, by index. Those elected on one
   day stand by their groups, the largest first; who comes later takes the
   lane of whoever left. */
function memberLanesOf(posts: readonly CommitteePost[], council: CouncillorsData): Map<number, number> {
  const all = posts.flatMap((post, i) => (post.role === 'member' ? [{ post, i, body: bodyOn(council, post.fullName, post.value[0]) }] : []));
  const together = ({ post, body }: (typeof all)[number]) => `${post.committee}|${post.value[0]}|${body?.id}`;
  const sizes = new Map<string, number>();
  for (const member of all) sizes.set(together(member), (sizes.get(together(member)) ?? 0) + 1);
  all.sort(
    (a, b) =>
      ms(a.post.value[0]) - ms(b.post.value[0]) ||
      sizes.get(together(b))! - sizes.get(together(a))! ||
      (a.body?.name ?? '').localeCompare(b.body?.name ?? '', 'bg') ||
      a.post.fullName.localeCompare(b.post.fullName, 'bg')
  );
  const lanes = new Map<number, number>();
  const busyUntil = new Map<string, number[]>();
  for (const { post, i } of all) {
    const busy = busyUntil.get(post.committee) ?? [];
    busyUntil.set(post.committee, busy);
    const free = busy.findIndex((until) => until <= ms(post.value[0]));
    const lane = free < 0 ? busy.length : free;
    busy[lane] = ms(post.value[1]);
    lanes.set(i, FIRST_MEMBER_LANE + lane);
  }
  return lanes;
}

/* The posts with a lane as the chart draws them: a post is one stretch, or two
   where its holder moved to another group meanwhile, meeting on the day of the
   move. A post of someone who sat on no council when it began is left out:
   there is no telling whose it was. */
function stretchesOf(data: CommitteesData, council: CouncillorsData, laneOf: (index: number) => number | undefined): PostStretch[] {
  const rows = new Map(data.committees.map((c, i) => [c.id, i]));
  return data.posts.flatMap((post, i) => {
    const row = rows.get(post.committee);
    const lane = laneOf(i);
    const mandate = mandateOn(council, post.fullName, post.value[0]);
    if (lane === undefined || row === undefined || !mandate) return [];
    const [start, end] = post.value;
    const moves = [mandate.independent?.from, mandate.group?.from].filter((d): d is string => !!d && d > start && (end === null || d < end));
    const days = [start, ...moves.sort(), end];
    const sure = post.confirmed ?? post.value;
    const sources = (post.sources ?? []).flatMap((key) => {
      const source = data.sources?.[key];
      const quote = post.quotes?.[key];
      return source ? [quote ? { ...source, quote } : source] : [];
    });
    return days.slice(0, -1).flatMap((day, part) => {
      const body = bodyOf(council, mandate, day!);
      if (!body) return [];
      const from = ms(day);
      const to = ms(days[part + 1]);
      const ongoing = days[part + 1] === null;
      const confirmed: [number, number] = [Math.max(from, ms(sure[0])), Math.min(to, ms(sure[1]))];
      return [{ post, body, mandate, from, to, ongoing, row, lane, confirmed, sources }];
    });
  });
}

/** The chairs' and vice-chairs' posts. */
export function postStretches(data: CommitteesData, council: CouncillorsData): PostStretch[] {
  const lanes = lanesOf([...data.posts, ...(data.gaps ?? [])]);
  return stretchesOf(data, council, (i) => (data.posts[i].role === 'member' ? undefined : lanes[i]));
}

/* The id of a post's bar, of the part of it in one group. */
function postBarId({ post, from }: Pick<PostStretch, 'post' | 'from'>): string {
  return `committee|${post.committee}|${post.role}|${post.fullName}|${from}`;
}

/* The name a committee went by on a day, else its last. */
function committeeNameOn(committee: Pick<Committee, 'names'> | undefined, at: number): string {
  const names = committee?.names ?? [];
  return (names.find((n) => ms(n.from) <= at && at < ms(n.to)) ?? names.at(-1))?.name ?? '';
}

/** The heading of a councillor's committee posts in the card's list of offices. */
export const COMMITTEE_POSTS_HEADING = 'Постоянни комисии';

const ROLE_ORDER: Record<PostRole, number> = { chair: 0, vice: 1, member: 2 };

/**
 * A councillor's posts in the committees, the members' too, earliest first,
 * for the card's list of offices: a row a post, though the chart draws one in
 * two parts where its holder moved to another group meanwhile, with the
 * post's whole time, as the card of either part does, and the colour of the
 * group they sat for at its end. The row is found by the id of the last part,
 * the one a press on the chart's chair hands out (`cardOf`); the open card's
 * post, `selected` by the id of any part or of the rest of the term, is
 * marked. Left out of the heading's total: a post runs inside a mandate.
 */
export function committeePostRows(data: CommitteesData, council: CouncillorsData, fullName: string, selected: string | null): RelatedTenureRow[] {
  const parts = new Map<CommitteePost, PostStretch[]>();
  for (const s of [...postStretches(data, council), ...memberStretches(data, council)]) {
    if (s.post.fullName === fullName) parts.set(s.post, [...(parts.get(s.post) ?? []), s]);
  }
  const committees = new Map(data.committees.map((c) => [c.id, c]));
  return (
    [...parts]
      .map(([post, stretches]) => {
        const ids = stretches.map(postBarId);
        const rest = `committee|${post.committee}|term|${post.fullName}|${post.value[0]}`;
        return {
          seriesId: POSTS_SERIES_ID,
          dataIndex: -1,
          id: ids.at(-1)!,
          role: `${ROLE_NAMES[post.role]} на ${committeeNameOn(committees.get(post.committee), ms(post.value[0]))}`,
          from: ms(post.value[0]),
          to: ms(post.value[1]),
          color: stretches.at(-1)!.body.color,
          isCurrent: selected !== null && (ids.includes(selected) || (post.value[1] === null && selected === rest)),
          heading: COMMITTEE_POSTS_HEADING,
          uncounted: true as const,
          order: ROLE_ORDER[post.role],
        };
      })
      /* Posts of one day the other way round, members first: the card lists
       latest first, and so puts the chair over the member. */
      .sort((a, b) => a.from - b.from || b.order - a.order)
      .map(({ order: _, ...row }) => row)
  );
}

/** Who chairs a committee today, and for whom: the group they sit for or, of
    an independent, „Независим“ and then the list they were elected on. */
export interface CurrentChair {
  name: string;
  /** The three names, which the portraits are kept by. */
  fullName: string;
  bodies: CouncilBody[];
}

/** The chairs of today, by `Committee.id`; a committee without one is not there. */
export function currentChairs(data: CommitteesData, council: CouncillorsData): Map<string, CurrentChair> {
  const chairs = new Map<string, CurrentChair>();
  for (const { post, body, mandate, ongoing } of postStretches(data, council)) {
    if (post.role !== 'chair' || !ongoing) continue;
    const list = body.id === INDEPENDENT_FOCUS ? partyBody(council, mandate.party) : null;
    const now = body.id === INDEPENDENT_FOCUS ? { ...body, name: isWoman(post.fullName) ? 'Независима' : 'Независим' } : body;
    chairs.set(post.committee, { name: mandate.name, fullName: post.fullName, bodies: list ? [now, list] : [now] });
  }
  return chairs;
}

/* The order of the parties in the cards and in the rows of the chart, set by hand. */
const PARTY_ORDER = ['gerb', 'bsp', 'itn', INDEPENDENT_FOCUS, 'ppdb'];

/**
 * The committees by the party of who chairs them today: in `PARTY_ORDER`, then
 * the parties it does not name, and last those without a chair. Those of one
 * party stay in the order they came in.
 */
export function orderByParty<T extends { chair?: CurrentChair }>(cards: readonly T[]): T[] {
  const partyOf = ({ chair }: T) => chair?.bodies[0].id;
  const others = [...new Set(cards.map(partyOf))].filter((id) => id !== undefined && !PARTY_ORDER.includes(id));
  const order = [...PARTY_ORDER, ...others, undefined];
  return [...cards].sort((a, b) => order.indexOf(partyOf(a)) - order.indexOf(partyOf(b)));
}

/** The file with its committees in the order of `orderByParty`, which the cards
    and the rows of the chart then share. */
export function withPartyOrder(data: CommitteesData, council: CouncillorsData): CommitteesData {
  const chairs = currentChairs(data, council);
  const ordered = orderByParty(data.committees.map((committee) => ({ committee, chair: chairs.get(committee.id) })));
  return { ...data, committees: ordered.map(({ committee }) => committee) };
}

/** The members' posts, of those who neither chair nor are vice-chairs. */
export function memberStretches(data: CommitteesData, council: CouncillorsData): PostStretch[] {
  const lanes = memberLanesOf(data.posts, council);
  return stretchesOf(data, council, (i) => lanes.get(i));
}

/**
 * The mayors, as bars like a chair's: who and when is the row „Кмет на София“
 * of roles.json, the one the timeline draws; the party is the tenure's own,
 * else this file's, by the rule the councillors' chart keeps (`mayorTenures`),
 * so that the two rows of mayors agree. A mayor whose party is not known is
 * left out.
 */
export function mayorStretches(data: Pick<CommitteesData, 'mayorParties'>, council: CouncillorsData, roles: readonly MayorRole[] | null): PostStretch[] {
  const role = roles?.find((r) => r.name === MAYOR);
  if (!role || !data.mayorParties) return [];
  return mayorTenures(council, { items: role.items, mandate: role.mandate, parties: data.mayorParties }).flatMap((tenure) => {
    const { item, fullName, party } = tenure;
    const body = party ? partyBody(council, party.id) : null;
    if (!body || !party) return [];
    const { name, value, comment, sources } = item;
    const [from, to] = [ms(value[0]), ms(value[1])];
    return [
      {
        post: { committee: '', role: 'chair' as const, fullName, value, comment },
        sources: sources ?? [],
        body,
        mandate: { name, fullName, party: party.id, list: '', term: '' },
        from,
        to,
        ongoing: value[1] === null,
        row: MAYOR_ROW,
        lane: 0,
        confirmed: [from, to] as [number, number],
        partyText: mayorPartyText(tenure),
      },
    ];
  });
}

/** The rest of the term a post is of, from today to the day that is to end. */
interface RestOfTerm extends PostStretch {
  term: Term;
  /** The stretch it carries on: its period lies past today, where no question's can. */
  of: PostStretch;
}

/* The posts that still run carried on past today, to the end of the mayor's or
   the council's term, as the mayor's bar is on the timeline (series.ts). */
function restsOfTerm(stretches: readonly PostStretch[], council: CouncillorsData, roles: CommitteesView['roles']): RestOfTerm[] {
  const mayor: Term | undefined = runningTerm(roles?.find((r) => r.name === MAYOR)?.mandate, Date.now());
  const sitting = runningCouncilTerm(council);
  return stretches.flatMap((s) => {
    const term = s.row === MAYOR_ROW ? mayor : sitting;
    return s.ongoing && term ? [{ ...s, from: s.to, to: ms(term.value[1]), ongoing: false, term, of: s }] : [];
  });
}

/* One vote elected a hundred people, so its sides are counted once. */
const cards = new WeakMap<CommitteeElection, ElectionCard>();

/** Who voted how for someone's election to a post, as the card says it. None of
    a post that did not begin with the decision it rests on (a chair's time as
    a member after), or whose vote is not known. A decision that came into
    force later than it was voted is the one of the posts that began that day. */
export function electionOf(data: CommitteesData, post: CommitteePost): ElectionCard | undefined {
  const key = post.sources?.[0];
  const election = key ? data.elections?.[key] : undefined;
  if (!key || !election || (election.inForce ?? data.sources?.[key]?.date) !== post.value[0]) return undefined;
  let card = cards.get(election);
  if (!card) {
    const { ballots = [], inForce: _, ...rest } = election;
    card = { ...rest, key, sides: voteSides({ votes: ballots.map(([name, vote, party]) => ({ name, vote, party })), colors: data.voteColors }) };
    cards.set(election, card);
  }
  return card;
}

/** One chip of the legend: a group and the posts it held. */
export interface CommitteeChip extends CouncilBody {
  chairs: number;
  vices: number;
}

/** The groups that held a post, those with the most chairs first. Someone who
    comes back to the same post in the same term counts once. */
export function committeeChips(data: CommitteesData, council: CouncillorsData): CommitteeChip[] {
  const chips = new Map<string, CommitteeChip>();
  const counted = new Set<string>();
  for (const { post, body, mandate } of postStretches(data, council)) {
    const chip = chips.get(body.id) ?? { ...body, chairs: 0, vices: 0 };
    chips.set(body.id, chip);
    const key = [body.id, post.committee, post.role, post.fullName, mandate.term].join('|');
    if (counted.has(key)) continue;
    counted.add(key);
    if (post.role === 'chair') chip.chairs++;
    else chip.vices++;
  }
  return [...chips.values()].sort((a, b) => b.chairs - a.chairs || b.vices - a.vices || a.name.localeCompare(b.name, 'bg'));
}

/** One chair's time in a group, as the tooltip of the group's share names it. */
export interface ChairSpell {
  name: string;
  from: number;
  to: number;
  ongoing: boolean;
}

/** A group's part of the time a committee had a chair. */
export interface ChairShare extends CouncilBody {
  days: number;
  /** Of the row's time with a chair anyone knows of, 0 to 1. */
  share: number;
  /** The same time through the calendar, as the reader would add the bars up. */
  duration: DurationParts;
  /** Whose time it is, the earliest first. */
  spells: ChairSpell[];
}

/** How long each group chaired a committee; `id` is `null` for all of them together. */
export interface ChairTenure {
  id: string | null;
  label: string;
  days: number;
  shares: ChairShare[];
}

/* Whose time a group's is, the earliest first: a chair elected again at once
   is one spell, the two terms end to end. */
function spellsOf(stretches: readonly PostStretch[]): ChairSpell[] {
  const spells: ChairSpell[] = [];
  for (const s of [...stretches].sort((a, b) => a.from - b.from)) {
    const last = spells.at(-1);
    if (last && last.name === s.mandate.name && last.to === s.from) Object.assign(last, { to: s.to, ongoing: s.ongoing });
    else spells.push({ name: s.mandate.name, from: s.from, to: s.to, ongoing: s.ongoing });
  }
  return spells;
}

export const ALL_COMMITTEES = 'Всички комисии';

/**
 * How long each group held the chair of each committee, to today: first all
 * the committees together, then each in the file's order. The chair alone: a
 * vice-chair does not run a committee. The group is the chair's on the day, so
 * a chair who moved counts for both, each with its part (`postStretches`). The
 * groups stand in one order in every row, the longest in the chair overall
 * first, so that the rows can be read against each other. A committee nobody
 * is known to have chaired is left out.
 */
export function chairTenures(data: CommitteesData, council: CouncillorsData): ChairTenure[] {
  const chairs = postStretches(data, council).filter(({ post, to, from }) => post.role === 'chair' && to > from);
  const tenureOf = (id: string | null, label: string, stretches: readonly PostStretch[]): ChairTenure => {
    const byBody = new Map<string, PostStretch[]>();
    for (const s of stretches) byBody.set(s.body.id, [...(byBody.get(s.body.id) ?? []), s]);
    const daysOf = (of: readonly PostStretch[]) => of.reduce((sum, s) => sum + (s.to - s.from) / DAY_MS, 0);
    const days = daysOf(stretches);
    const shares = [...byBody.values()].map<ChairShare>((of) => ({
      ...of[0].body,
      days: Math.round(daysOf(of)),
      share: daysOf(of) / days,
      duration: sumDurations(of.map((s) => [s.from, s.to] as const)),
      spells: spellsOf(of),
    }));
    return { id, label, days: Math.round(days), shares };
  };
  const all = tenureOf(null, ALL_COMMITTEES, chairs);
  all.shares.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, 'bg'));
  const order = new Map(all.shares.map((share, i) => [share.id, i]));
  const rows = data.committees.map((committee, row) =>
    tenureOf(
      committee.id,
      committee.label,
      chairs.filter((s) => s.row === row)
    )
  );
  for (const row of rows) row.shares.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  return [all, ...rows].filter((row) => row.shares.length);
}

/** A share's time in short: „12 г. 1 м.“; under a month, the days. */
export function shortDuration({ years, months, days }: DurationParts): string {
  const parts = [years ? `${years} г.` : '', months ? `${months} м.` : ''].filter(Boolean);
  return parts.length ? parts.join(' ') : `${days} ${days === 1 ? 'ден' : 'дни'}`;
}

/** What a chair's, a mayor's or a member's bar with that much room prints: the
    given and family name and the party, else the two names, else the surname
    alone, else nothing. */
export function barLabel(stretch: PostStretch, room: number, measure: (text: string) => number): string {
  const { fullName } = stretch.post;
  const name = surname(fullName);
  const independent = isWoman(fullName) ? 'независима' : 'независим';
  const party = stretch.body.id === INDEPENDENT_FOCUS ? independent : stretch.body.name;
  const both = stretch.mandate.name;
  return [`${both} · ${party}`, both, name].find((text) => measure(text) <= room) ?? '';
}

/** How the chart is seen. */
export interface CommitteesView {
  /** Portraits. */
  people?: readonly PersonPhoto[];
  /** A legend chip's id: its bars stay, the rest fade. */
  focus?: string | null;
  /** The years in view: in per cent, read off the chart, or the days a link
      or the reader's last visit kept. */
  window?: ZoomWindow | DayWindow | null;
  /** Too narrow for the committees' names beside their bars: they go over them. */
  narrow?: boolean;
  /** roles.json, for the mayors' row; none without it. */
  roles?: readonly MayorRole[] | null;
  /** The committees, by id, whose members are shown. */
  open?: ReadonlySet<string>;
  /** The id of the bar whose card is open, this chart's or the councillors':
      its person's bars stay, the rest are dimmed. */
  selected?: string | null;
  /** The id of the committee whose card is pressed: its bars stay, the rest
      are dimmed, while no person's card is open. */
  committee?: string | null;
  /** Whether the hover dims the rest, as it does unless told not to. */
  hoverDim?: boolean;
  /** What a question of „Познаваш ли СОС“ lights; nothing without it. */
  question?: PostMatcher | null;
  /** The local elections events.json expects (`upcomingElections`), drawn
      as dashed lines as on the timeline, with the council the next of them
      elects; none without them. */
  elections?: readonly TimelineEvent[];
}

/** A row of the chart: where it stands, in px from the canvas' top, and where
    its name goes — the page writes it, as a button that opens the members. */
export interface CommitteesRow {
  /** `Committee.id`; `null` the mayors' row. */
  id: string | null;
  row: number;
  label: string;
  /** How many lanes the members take, open or not. */
  members: number;
  /** Its members are shown, and the names of its vice-chairs. */
  open: boolean;
  top: number;
  height: number;
  barsTop: number;
  /** The line its name is centred on. */
  nameMiddle: number;
  /** Where its name starts, from the canvas' left. */
  nameLeft: number;
}

const hasMayors = (data: CommitteesData, roles: CommitteesView['roles']) => !!data.mayorParties && !!roles?.some((r) => r.name === MAYOR);

/** The chart's rows and its height: the mayors', where roles.json gives them,
    with a bar and no vice-chairs under it, then the committees'. */
export function committeesLayout(
  data: CommitteesData,
  council: CouncillorsData,
  { narrow = false, roles = null, open }: CommitteesView = {}
): {
  rows: CommitteesRow[];
  height: number;
} {
  const lanes = new Map<number, number>();
  for (const s of memberStretches(data, council)) lanes.set(s.row, Math.max(lanes.get(s.row) ?? 0, s.lane - FIRST_MEMBER_LANE + 1));
  const membersHeight = (n: number) => (n ? MEMBERS_GAP_PX + n * (MEMBER_PX + MEMBER_GAP_PX) - MEMBER_GAP_PX : 0);

  const list = [
    ...(hasMayors(data, roles) ? [{ id: null, row: MAYOR_ROW, label: MAYOR, members: 0, open: false, bars: CHAIR_PX, below: 0 }] : []),
    ...data.committees.map(({ id, label }, row) => {
      const members = lanes.get(row) ?? 0;
      return open?.has(id)
        ? { id, row, label, members, open: true, bars: OPEN_BARS_PX, below: membersHeight(members) }
        : { id, row, label, members, open: false, bars: BARS_PX, below: 0 };
    }),
  ];
  const nameLine = narrow ? NAME_LINE_PX : 0;
  let top = GRID_TOP_PX;
  const rows = list.map(({ id, row, label, members, open, bars, below }) => {
    const barsTop = top + ROW_PAD_PX + nameLine;
    const at = {
      id,
      row,
      label,
      members,
      open,
      top,
      height: bars + below + 2 * ROW_PAD_PX + nameLine,
      barsTop,
      /* Of an open row as of a shut one: the name stays under the pointer that pressed it. */
      nameMiddle: narrow ? top + ROW_PAD_PX + 4 : barsTop + Math.min(bars, BARS_PX) / 2,
      nameLeft: narrow ? SIDE_PX / 2 : SIDE_PX,
    };
    top += at.height;
    return at;
  });
  return { rows, height: top + GRID_BOTTOM_PX };
}

/* Whose the post is, as the card and the tooltip say it; of a part of a post,
   until when or since when it is so. Of an independent, `list` is the list
   they were elected on and `elected` the words that end with it, which the
   tooltip sets in a row of their own. An independent's day is the one they
   left the list on, always there: said only where it falls within the post,
   it was missing for who took the post up already independent. */
function whose({ post, body, mandate, from, to, ongoing }: PostStretch, council: CouncillorsData): { text: string; elected?: string; list?: string } {
  const since = from > ms(post.value[0]) ? ` от ${humanDate(from)}` : '';
  const until = !ongoing && (post.value[1] === null || to < ms(post.value[1])) ? ` до ${humanDate(to)}` : '';
  if (body.id !== INDEPENDENT_FOCUS) return { text: body.name + since + until };
  const a = isWoman(post.fullName) ? 'а' : '';
  const left = mandate.independent?.from ? ` от ${humanDate(mandate.independent.from)}` : since;
  const list = council.parties.find((p) => p.id === mandate.party)?.name ?? mandate.list;
  return { text: `Независим${a}${left}${until}`, elected: `Избран${a} от листата на ${list}`, list };
}

/* What the card and the tooltip say of a post the sources do not bear out
   from end to end. */
function confirmedNote({ from, to, ongoing, confirmed, post }: PostStretch): string {
  if (!post.confirmed) return '';
  const notes: string[] = [];
  if (confirmed[0] > from) notes.push(`Потвърдено от ${humanDate(confirmed[0])}; точното начало не е известно.`);
  if (!ongoing && confirmed[1] < to) notes.push(`Потвърдено до ${humanDate(confirmed[1])}; точният край не е известен.`);
  return notes.join(' ');
}

const widths = new Map<string, number>();
export function textWidth(text: string): number {
  let width = widths.get(text);
  if (width === undefined) {
    width = echarts.format.getTextRect(text, LABEL_FONT).width;
    widths.set(text, width);
  }
  return width;
}

/* A lane of a row, from the top of the row's bars. The members have one in an open row alone. */
function laneBox({ barsTop: top, open }: CommitteesRow, lane: number): { y: number; height: number } {
  if (lane >= FIRST_MEMBER_LANE) {
    return { y: top + OPEN_BARS_PX + MEMBERS_GAP_PX + (lane - FIRST_MEMBER_LANE) * (MEMBER_PX + MEMBER_GAP_PX), height: MEMBER_PX };
  }
  if (lane === 0) return { y: top, height: CHAIR_PX };
  const height = open ? OPEN_VICE_PX : VICE_PX;
  return { y: top + CHAIR_PX + LANE_GAP_PX + (lane - 1) * (height + LANE_GAP_PX), height };
}

/**
 * The committees' chart: a row a committee, in it the chair's bar and the two
 * vice-chairs' thinner ones under it, in the colours of the groups they sat
 * for; in an open row the vice-chairs' are tall enough for their names, and
 * under them are the members. The rows' names are the
 * page's to write, where `committeesLayout` says.
 */
export function committeesChart(data: CommitteesData, council: CouncillorsData, view: CommitteesView = {}): any {
  const {
    people = [],
    focus = null,
    window = null,
    narrow = false,
    roles = null,
    open,
    selected = null,
    hoverDim = true,
    question = null,
    elections = [],
  } = view;
  const posts = postStretches(data, council);
  const gaps = data.gaps ?? [];
  const gapLanes = lanesOf([...data.posts, ...gaps]).slice(data.posts.length);
  const photos = indexPeople(people);
  const rowOf = new Map(data.committees.map((c, i) => [c.id, i]));

  /* The axis runs from the first sitting of the first council there is a post
     in. A day before it: ECharts leaves out a mark line on the axis' very
     edge, and with it the council's name. */
  const firstPost = Math.min(...posts.map((s) => s.from), ...gaps.map((g) => ms(g.value[0])));
  const inView = council.terms.filter((t) => ms(t.value[1]) > firstPost);
  const terms = inView.length ? inView : council.terms;
  const firstSitting = ms(terms[0]?.value[0] ?? null);

  /* The mayors of those years, over the committees. */
  const mayors = mayorStretches(data, council, roles).filter((s) => s.to > firstSitting);
  const members = open?.size ? memberStretches(data, council).filter((s) => open.has(s.post.committee)) : [];
  const held = [...mayors, ...posts, ...members];
  const stretches: (PostStretch | RestOfTerm)[] = [...held, ...restsOfTerm(held, council, roles)];
  const { rows } = committeesLayout(data, council, view);
  const rowAt = new Map(rows.map((r) => [r.row, r]));
  const index = new Map(rows.map((r, i) => [r.row, i]));
  /* Each person's bars, by number: the ones a hover on any of them keeps lit. */
  const barsOf = new Map<string, number[]>();
  stretches.forEach((s, i) => barsOf.set(s.post.fullName, [...(barsOf.get(s.post.fullName) ?? []), i]));
  /* A question that lights any post drawn here takes over from the pressed
     group, the open card's person and the pressed committee, and lights its
     posts alone; the reader's choices are not touched, and are back as they
     were once it is let go. The mayors fade, as the question speaks of the
     committees, even where a matcher with no committee would hold their bars.
     A question that holds no bar of this chart is no question to it: the
     chart stays as it is. */
  const asked = question && [...posts, ...members].some(question) ? question : null;
  /* The rest of a term lies past today, where no question's period reaches:
     it is lit with the post it carries on. */
  const asks = (s: PostStretch | RestOfTerm) => !!asked && s.row !== MAYOR_ROW && asked('term' in s ? s.of : s);
  /* While a question lights the chart, the open card's bar keeps its ring,
     which says whose card it is, but its person and a pressed committee dim
     nothing. */
  const person = asked ? null : personOfBar(selected);
  const chosen = asked ? null : (view.committee ?? null);
  const lit = (s: PostStretch | RestOfTerm) => (asked ? asks(s) : focus === null || s.body.id === focus);

  const bars = stretches.map((s) => {
    const { post, body, mandate, from, to } = s;
    const value = [index.get(s.row)!, from, to];
    const itemStyle = { color: lit(s) ? body.color : fade(body.color) };
    const committee = committeeNameOn(data.committees[s.row], from);
    const office = {
      group: s.row === MAYOR_ROW ? MAYOR : `${ROLE_NAMES[post.role]} на ${committee}`,
      ...(s.row === MAYOR_ROW ? {} : { groupRows: [ROLE_NAMES[post.role], committee] as [string, string] }),
    };
    if ('term' in s) {
      const period: [number, number] = [ms(s.term.value[0]), to];
      const content: GanttContent = {
        /* Of the person's, so that a press lights their bars. */
        id: `committee|${post.committee}|term|${post.fullName}|${post.value[0]}`,
        chart: 'gantt',
        name: 'Мандат',
        ...office,
        comment: s.row === MAYOR_ROW ? s.term.comment : `${s.term.comment} Дотогава съставът на комисиите може да се промени.`,
        sources: s.term.sources,
        period,
        from: period[0],
        to: period[1],
        type: 'mandate',
        info: '',
      };
      return { content, name: '', value, itemStyle };
    }
    /* Both parts of a post split by a move show the post's whole time: the
       move changed whose it was, not when it was taken up. */
    const period: [number, number] = [ms(post.value[0]), ms(post.value[1])];
    const { text, elected, list } = s.partyText ? { text: s.partyText } : whose(s, council);
    /* The group's logo or, of an independent, that of the list they were elected on. */
    const logo = partyLogo(elected ? mandate.party : body.id);
    const content: GanttContent = {
      id: postBarId(s),
      chart: 'gantt',
      name: mandate.name,
      title: post.fullName,
      ...office,
      description: elected ? `${text}, ${elected[0].toLowerCase()}${elected.slice(1)}` : text,
      byline: text,
      ...(elected ? { bylineBelow: true as const, bylineElected: elected } : {}),
      ...(logo ? { bylineLogo: { ...logo, name: list ?? body.name } } : {}),
      comment: [post.comment, confirmedNote(s)].filter(Boolean).join(' ') || undefined,
      sources: s.sources,
      period,
      from: period[0],
      to: period[1],
      info: '',
      photo: councillorPhoto(photos, mandate),
      election: electionOf(data, post),
    };
    return { content, name: mandate.name, value, itemStyle };
  });

  /* The councils the elections will elect, by name over the empty years. */
  const sitting = runningCouncilTerm(council);
  const expected = expectedCouncils(sitting, elections);
  const min = new Date(firstSitting - DAY_MS);
  const max = new Date(
    Math.max(
      Date.now(),
      ...terms.map((t) => ms(t.value[1])),
      ...stretches.map((s) => s.to),
      ...expected.map((c) => ms(c.value[1])),
      ...elections.map((e) => ms(e.date))
    )
  );
  const lastTwo = ms(terms.at(-2)?.value[0] ?? null) - DAY_MS;
  /* The chart opens from its start, the last two councils alone on a phone,
     to a day past the end of the council that sits today: the councils
     still to be elected are there to scroll to. */
  const opening =
    (window && percentWindow(window, min.getTime(), max.getTime())) ??
    openingWindow(min.getTime(), max.getTime(), sitting, narrow && terms.length > 2 ? lastTwo : min.getTime());
  /* A question's posts out of view widen it, from the earliest start to the
     latest end, a post that still runs ending today. */
  const shown = held.filter(asks);
  const zoom = shown.length
    ? windowHolding(opening, min.getTime(), max.getTime(), Math.min(...shown.map((s) => s.from)), Math.max(...shown.map((s) => s.to)))
    : opening;

  const left = narrow ? SIDE_PX / 2 : SIDE_PX + NAMES_PX + NAMES_GAP_PX;
  const right = narrow ? SIDE_PX / 2 : SIDE_PX;
  const clip = (params: any, api: any, row: number, lane: number, from: number, to: number) => {
    const start = api.coord([from, 0]);
    const end = api.coord([to, 0]);
    const { x, y, width, height } = params.coordSys;
    const shape = { x: start[0], width: Math.max(1, end[0] - start[0]), ...laneBox(rowAt.get(row)!, lane) };
    return echarts.graphic.clipRectByRect(shape, { x, y, width, height });
  };
  /* Tall enough to write in: all but the vice-chairs' of a shut row. */
  const hasRoom = (row: number, lane: number) => lane === 0 || lane >= FIRST_MEMBER_LANE || rowAt.get(row)!.open;

  return {
    animation: false,
    tooltip: {
      className: 'chart-tooltip',
      confine: true,
      transitionDuration: 0,
      backgroundColor: '#ffffff',
      borderColor: 'rgba(15,17,21,0.08)',
      borderWidth: 1,
      padding: 0,
      extraCssText: 'box-shadow:0 2px 8px rgba(15,17,21,0.06),0 12px 32px rgba(15,17,21,0.1);border-radius:8px;overflow:hidden;',
    },
    grid: { top: GRID_TOP_PX, bottom: GRID_BOTTOM_PX, left, right, outerBoundsMode: 'none' },
    /* `filterMode: 'none'`: a bar out of view is drawn as nothing but keeps its
       number, which the hover's list of a person's bars goes by. */
    dataZoom: [
      {
        type: 'slider',
        xAxisIndex: 0,
        ...zoom,
        filterMode: 'none',
        left,
        right,
        bottom: SLIDER_BOTTOM_PX,
        height: SLIDER_HEIGHT_PX,
        showDataShadow: false,
        brushSelect: false,
        backgroundColor: 'rgba(15, 17, 21, 0.08)',
        borderColor: 'transparent',
        fillerColor: 'rgba(15, 17, 21, 0.22)',
        handleStyle: { color: '#0f1115', borderColor: '#0f1115' },
        moveHandleSize: 0,
        showDetail: false,
      },
      /* The wheel zooms the years and a drag moves them: the wheel with Ctrl
         alone, which is all the page lets through to the chart
         (`ctrl-wheel.ts`). On a phone the finger is left to the page. */
      ...(narrow ? [] : [{ type: 'inside', xAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseWheel: false, ...zoom }]),
    ],
    xAxis: {
      type: 'time',
      min,
      max,
      splitLine: { show: true, lineStyle: { color: '#eef0f3' } },
      /* Under the rows: the scale's zero is at their top. */
      axisLine: { onZero: false, lineStyle: { color: '#e5e7eb' } },
      axisTick: { lineStyle: { color: '#d1d5db' } },
      axisLabel: { hideOverlap: true, fontFamily: 'Sofia Sans', fontSize: 11.5, color: '#6b7280' },
    },
    /* A bare scale: the rows are not of one height, so where each stands is
       counted in px (`committeesLayout`), and the lines between them are a
       series of their own, below. Inverted, so that the councils' names
       (`markLine`) start at the top. */
    yAxis: { type: 'value', min: 0, max: 1, inverse: true, show: false },
    series: [
      {
        type: 'custom',
        id: GAPS_SERIES_ID,
        z: 1,
        /* The strip of a vice-chair in a shut row is too thin to say what it
           is, so the tooltip does. */
        tooltip: {
          formatter: ({ value: [, from, to, lane] }: { value: number[] }) =>
            `<div style="font-family:'Sofia Sans',sans-serif;padding:12px 16px;color:#1f2937;font-size:14px;">Няма данни кой е бил ${lane === 0 ? 'председател' : 'зам.-председател'}<br><span style="color:#4b5563;font-size:13px;">${humanDate(from)} — ${humanDate(to)}</span></div>`,
        },
        data: gaps.map((g, i) => [rowOf.get(g.committee), ms(g.value[0]), ms(g.value[1]), gapLanes[i]]).filter(([row]) => row !== undefined),
        encode: { x: [1, 2], y: 0 },
        renderItem: (params: any, api: any) => {
          const box = clip(params, api, api.value(0), api.value(3), api.value(1), api.value(2));
          if (!box) return null;
          const rect = { type: 'rect', shape: { ...box, r: 3 }, style: { fill: GAP_COLOR } };
          if (!hasRoom(api.value(0), api.value(3)) || textWidth(GAP_TEXT) + 2 * LABEL_PAD_PX > box.width) return rect;
          const text = {
            type: 'text',
            style: {
              text: GAP_TEXT,
              x: box.x + LABEL_PAD_PX,
              y: box.y + box.height / 2,
              fill: '#6b7280',
              font: LABEL_FONT,
              textVerticalAlign: 'middle',
            },
          };
          return { type: 'group', children: [rect, text] };
        },
      },
      {
        type: 'custom',
        id: POSTS_SERIES_ID,
        z: 2,
        tooltip: { formatter: timeRangeLabel },
        /* No `stateAnimation`: the hover dims the rest at once. A fade is a
           repaint of the whole canvas on each of its frames, as every bar
           changes: with the members open some 1,800 elements, 15 ms a frame,
           and a quick pointer starts another at each bar it crosses, so the
           chart ran at half its frames with the pointer on it. At once, it
           is one repaint a bar. */
        /* After the bars, an item a row that draws nothing: the page
           highlights it while the pointer is on the row's name, and the row's
           bars stay lit as a person's do. */
        data: [...bars, ...rows.map(({ row }, i) => ({ row, value: [i, min.getTime(), max.getTime()] }))],
        encode: { x: [1, 2], y: 0 },
        renderItem: (params: any, api: any) => {
          const s = stretches[params.dataIndex];
          if (!s) {
            const { row } = rows[params.dataIndex - stretches.length];
            const focus = stretches.flatMap((other, i) => (other.row === row ? [i] : []));
            return { type: 'group', ...(hoverDim ? { focus, blurScope: 'series' } : {}), children: [] };
          }
          const color = api.visual('color');
          /* The bar whose card is open is raised out of its lane, ringed in ink
             and casts a shadow; its person's others take a darker line; the
             rest are dimmed: as a click does on the timeline (series.ts). */
          const pressed = bars[params.dataIndex].content.id === selected;
          const related = !pressed && s.post.fullName === person;
          const dimmed = person !== null ? !pressed && !related : chosen !== null && s.post.committee !== chosen;
          const grown = (box: any) => box && (pressed ? { ...box, y: box.y - PRESSED_GROWTH_PX, height: box.height + 2 * PRESSED_GROWTH_PX } : box);
          const whole = grown(clip(params, api, s.row, s.lane, s.from, s.to));
          if (!whole) return null;
          const radius = s.lane === 0 ? 3 : 2;
          const rest = 'term' in s;
          const sure = s.confirmed[0] < s.confirmed[1] ? grown(clip(params, api, s.row, s.lane, s.confirmed[0], s.confirmed[1])) : null;
          const pale = fade(color);
          const allSure = sure && sure.x === whole.x && sure.width === whole.width;
          const edge = pressed
            ? { stroke: '#0f172a', lineWidth: 2, shadowBlur: 7, shadowColor: 'rgba(15,23,42,0.45)', shadowOffsetY: 1 }
            : { stroke: related ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.22)', lineWidth: 1 };
          const children: any[] = [];
          /* Striped and unoutlined: a term not yet served. */
          if (rest) {
            children.push({
              type: 'rect',
              shape: { ...whole, r: [0, radius, radius, 0] },
              style: { fill: mandateHatch(color) },
              emphasis: { style: { fill: mandateHatch(color, true) } },
            });
          }
          /* The part nobody bears out: pale, in a dashed outline. */
          if (!rest && !allSure) {
            children.push({ type: 'rect', shape: { ...whole, r: radius }, style: { fill: pale, stroke: color, lineWidth: 1, lineDash: [4, 3] } });
          }
          if (!rest && sure) {
            /* Square where the post still runs. */
            const r = s.ongoing ? [radius, 0, 0, radius] : radius;
            const shape = { ...sure, r };
            children.push({
              type: 'rect',
              shape,
              style: { fill: color, ...edge },
              emphasis: { style: pressed ? {} : { stroke: 'rgba(0,0,0,0.55)', lineWidth: 1.5 } },
            });
            if (s.body.id === INDEPENDENT_FOCUS)
              children.push({ type: 'rect', silent: true, z2: 2, shape, style: { fill: stripes(INDEPENDENT_STRIPE) }, emphasisDisabled: true });
          }
          if (!rest && hasRoom(s.row, s.lane)) {
            /* The name stands on the part borne out where it fits there, else
               on the pale one, in the ink each of them takes. */
            const room = (box: any) => box.width - 2 * LABEL_PAD_PX;
            const onSure = sure ? barLabel(s, room(sure), textWidth) : '';
            const box = onSure ? sure! : whole;
            const text = onSure || (allSure ? '' : barLabel(s, room(whole), textWidth));
            const striped = onSure && s.body.id === INDEPENDENT_FOCUS;
            if (text) {
              children.push({
                type: 'text',
                silent: true,
                z2: 5,
                style: {
                  text,
                  x: box.x + LABEL_PAD_PX,
                  y: box.y + box.height / 2,
                  fill: striped || !onSure || needsDarkText(color, 1) ? '#1e293b' : '#fff',
                  font: striped ? `600 ${LABEL_FONT}` : LABEL_FONT,
                  textVerticalAlign: 'middle',
                  /* Keeps the letters off the stripes. */
                  ...(striped ? { stroke: 'rgba(255,255,255,0.75)', lineWidth: 3 } : {}),
                },
              });
            }
          }
          /* With the dimming turned off the bars have no `focus`, and so no
             others to blur: the hover outlines the bar under it and leaves
             the rest as they are. */
          return {
            type: 'group',
            ...(hoverDim ? { focus: barsOf.get(s.post.fullName), blurScope: 'series' } : {}),
            children: children.map((child) => ({
              ...child,
              ...(dimmed ? { style: { ...child.style, opacity: DIMMED_BY_CARD }, emphasis: { style: { ...child.emphasis?.style, opacity: 1 } } } : {}),
              ...(hoverDim ? { blur: { style: { opacity: dimmed ? DIMMED_BY_CARD : DIMMED } } } : {}),
            })),
          };
        },
      },
      {
        type: 'custom',
        id: RULES_SERIES_ID,
        silent: true,
        z: 1,
        /* The councils' first sittings, with their names. Here and not among
           the bars, which a hover dims. */
        markLine: {
          silent: true,
          symbol: 'none',
          animation: false,
          lineStyle: { color: '#cbd5e1', width: 1, type: 'solid' },
          label: {
            position: 'start',
            distance: 4,
            align: 'left',
            fontFamily: 'Sofia Sans',
            fontSize: 12,
            fontWeight: 700,
            color: '#334155',
            formatter: (p: any) => p.name,
          },
          /* And the councils still to be elected, paler. */
          data: [
            ...terms.map((t) => ({ name: t.name, xAxis: t.value[0] })),
            ...expected.map((c) => ({ name: c.name, xAxis: c.value[0], label: EXPECTED_COUNCIL_LABEL })),
          ],
        },
        /* A line under each row. Its dates are the axis' own, so that no
           window of the years filters one out. */
        data: rows.map((_, i) => [i, min.getTime(), max.getTime()]),
        encode: { x: [1, 2], y: 0 },
        renderItem: (params: any, api: any) => {
          const { top, height } = rows[api.value(0)];
          const { x, width } = params.coordSys;
          return { type: 'line', shape: { x1: x, y1: top + height, x2: x + width, y2: top + height }, style: { stroke: '#e5e7eb', lineWidth: 1 } };
        },
      },
      buildCurrentDateRule(NOW_SERIES_ID),
      electionLineSeries(ELECTION_SERIES_ID, elections),
    ],
  };
}
