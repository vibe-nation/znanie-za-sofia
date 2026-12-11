import * as echarts from 'echarts/core';
import { voteSides } from '../council-vote';
import { councillorPhoto, exactNameKey, indexPeople, type PersonIndex, type PersonPhoto } from '../person-photo';
import { personOfBar } from './bar-person';
import { type CouncilBody, LABEL_FONT, MAYOR, type MayorRole, bodyOn, mayorStretches, textWidth } from './committees';
import { INDEPENDENT_FOCUS, INDEPENDENT_STRIPE, fade, runningCouncilTerm, stripes } from './councillors';
import type { CouncillorsData, Term, ZoomWindow } from './councillors';
import { SIDE_PX } from './councillors-layout';
import { WINDOW_FROM, ROLE_NAMES, type CompaniesData, type CompanyPost, type CompanyRole, calledBy, civilDate as date } from './companies-data';
import { type CompanyParties, partyMarks } from './company-parties';
import type { ElectionCard, GanttContent } from './content';
import { buildCurrentDateRule, electionHtml, mandateHatch, runningTerm, timeRangeLabel } from './series';
import { needsDarkText } from './utils';

/** Whose colour a person wears: the group and when they sat with it, against the day of their post. */
export interface CouncilPast {
  body: CouncilBody;
  when: 'on-day' | 'before' | 'after';
  /** ISO days of the mandate read. */
  from: string;
  to: string | null;
}

export interface CompanyStretch {
  post: CompanyPost;
  past: CouncilPast | null;
  from: number;
  to: number;
  ongoing: boolean;
  /** 0 whoever runs the company; from 1 the rest. */
  lane: number;
}

export const COMPANIES_SERIES_ID = 'company-posts';
const RULES_SERIES_ID = 'company-rules';
const NOW_SERIES_ID = 'company-now';
const MAJORITY = 'Най-голяма група в Столичния общински съвет';
export const NEUTRAL_COLOR = '#c3cad5';
const GAP_TEXT = 'няма данни';

const HEAD_PX = 28;
const THIN_PX = 9;
const NAMED_PX = 20;
const LANE_GAP_PX = 3;
const ROW_PAD_PX = 9;
const NAME_LINE_PX = 19;
const GRID_TOP_PX = 26;
const SLIDER_HEIGHT_PX = 22;
const SLIDER_BOTTOM_PX = 4;
const GRID_BOTTOM_PX = 24 + 10 + SLIDER_HEIGHT_PX + SLIDER_BOTTOM_PX;
const NAMES_PX = 222;
const NAMES_GAP_PX = 12;
const LABEL_PAD_PX = 6;
/* The strip of the groups that voted for, at a bar's foot. */
const HEAD_STRIP_PX = 6;
const NAMED_STRIP_PX = 4;
const STRIP_GAP_PX = 1;
/* The mark of whoever's parties are known, at a bar's start. */
const MARK_PX = 5;
const MARK_GAP_PX = 1;
/* How far right of today its line reaches. */
const PAST_TODAY_PX = 2;
const DIMMED = 0.5;
const DIMMED_BY_CARD = 0.4;
const DIM_MS = 180;
const PRESSED_GROWTH_PX = 2;
const DAY_MS = 24 * 3600 * 1000;

/* The rest share lanes with those of the same kind, so that one board does not
   mix with another. */
const LANE_BLOCKS: readonly (readonly CompanyRole[])[] = [['member', 'supervisory'], ['management'], ['controller']];

const ms = (iso: string | null) => (iso === null ? Date.now() : Date.parse(iso));
const dayBefore = (iso: string) => new Date(Date.parse(iso) - DAY_MS).toISOString().slice(0, 10);
const surname = (fullName: string) => fullName.trim().split(/\s+/).at(-1)!;

/* By the three names alone: the short ones are shared with people of the
   timeline. The people of „Топлофикация София“ are of the timeline, under the
   short ones; and a councillor is found as on the councillors' page. */
function portrait(photos: PersonIndex, post: CompanyPost, name: string, councillor?: string): string | undefined {
  if (councillor) return councillorPhoto(photos, { name, fullName: councillor });
  if (post.company === 'toplofikacia') return councillorPhoto(photos, { name, fullName: post.fullName });
  return photos.get(exactNameKey(post.fullName))?.photo;
}

/**
 * Whose colour a person wears on a post taken up that day: the group they sat
 * with in the council then; else the last before; else the first after.
 * `null` for whoever is not known to have been a councillor.
 */
export function councilPast(data: CompaniesData, council: CouncillorsData, fullName: string, day: string): CouncilPast | null {
  const as = data.councillors[fullName]?.as;
  if (!as) return null;
  const mandates = council.councillors.filter((m) => m.fullName === as).sort((a, b) => a.value[0].localeCompare(b.value[0]));
  const now = mandates.find((m) => m.value[0] <= day && (m.value[1] === null || day < m.value[1]));
  const last = mandates.filter((m) => m.value[1] !== null && m.value[1] <= day).at(-1);
  const next = mandates.find((m) => m.value[0] > day);
  const read = (m: typeof now, on: string, when: CouncilPast['when']): CouncilPast | null => {
    const body = m ? bodyOn(council, as, on) : null;
    return m && body ? { body, when, from: m.value[0], to: m.value[1] } : null;
  };
  return (now && read(now, day, 'on-day')) ?? (last && read(last, dayBefore(last.value[1]!), 'before')) ?? (next && read(next, next.value[0], 'after')) ?? null;
}

/* The lane of each post, by index. */
function lanesOf(posts: readonly CompanyPost[]): number[] {
  const lanes = posts.map(() => 0);
  const used = new Map<string, number>();
  for (const block of LANE_BLOCKS) {
    const busy = new Map<string, number[]>();
    const mine = posts.map((post, i) => ({ post, i })).filter(({ post }) => block.includes(post.role));
    mine.sort((a, b) => ms(a.post.value[0]) - ms(b.post.value[0]) || a.i - b.i);
    const base = new Map(used);
    for (const { post, i } of mine) {
      const until = busy.get(post.company) ?? [];
      busy.set(post.company, until);
      const free = until.findIndex((end) => end <= ms(post.value[0]));
      const lane = free < 0 ? until.length : free;
      until[lane] = ms(post.value[1]);
      lanes[i] = 1 + (base.get(post.company) ?? 0) + lane;
    }
    for (const [company, until] of busy) used.set(company, (base.get(company) ?? 0) + until.length);
  }
  return lanes;
}

/** The posts as the chart draws them, from `WINDOW_FROM` on. */
export function companyStretches(data: CompaniesData, council: CouncillorsData): CompanyStretch[] {
  const lanes = lanesOf(data.posts);
  const start = ms(WINDOW_FROM);
  return data.posts.flatMap((post, i) => {
    const to = ms(post.value[1]);
    if (to <= start) return [];
    const from = Math.max(start, ms(post.value[0]));
    return [{ post, past: councilPast(data, council, post.fullName, post.value[0]), from, to, ongoing: post.value[1] === null, lane: lanes[i] }];
  });
}

export interface CompaniesView {
  people?: readonly PersonPhoto[];
  window?: ZoomWindow | null;
  narrow?: boolean;
  roles?: readonly MayorRole[] | null;
  /** The companies, by id, whose people are named, a line each. */
  open?: ReadonlySet<string>;
  selected?: string | null;
  /** The parties of whoever ran a company: the mark at their bars' start, and their card. */
  parties?: CompanyParties | null;
  /** The one pressed in the key, by its id: everyone else's bars fade. */
  party?: string | null;
}

export interface CompaniesRow {
  kind: 'mayor' | 'majority' | 'company';
  /** `Company.id`; of the other rows, their own. */
  id: string;
  label: string;
  /** The lanes under the thick one. */
  lanes: number;
  top: number;
  height: number;
  barsTop: number;
  nameMiddle: number;
  nameLeft: number;
}

const hasRow = (roles: CompaniesView['roles'], name: string) => !!roles?.some((r) => r.name === name);
const laneHeight = (open: boolean) => (open ? NAMED_PX : THIN_PX);

/** The chart's rows and its height: the mayors and the council's largest group, then the companies. */
export function companiesLayout(data: CompaniesData, { narrow = false, roles = null, open }: CompaniesView = {}): { rows: CompaniesRow[]; height: number } {
  const lanes = new Map<string, number>();
  lanesOf(data.posts).forEach((lane, i) => {
    const { company } = data.posts[i];
    lanes.set(company, Math.max(lanes.get(company) ?? 0, lane));
  });
  const list: Pick<CompaniesRow, 'kind' | 'id' | 'label' | 'lanes'>[] = [
    ...(data.mayorParties && hasRow(roles, MAYOR) ? [{ kind: 'mayor' as const, id: 'mayor', label: MAYOR, lanes: 0 }] : []),
    ...(hasRow(roles, MAJORITY) ? [{ kind: 'majority' as const, id: 'majority', label: 'Най-голяма група в съвета', lanes: 0 }] : []),
    ...data.companies.map(({ id, label }) => ({ kind: 'company' as const, id, label, lanes: lanes.get(id) ?? 0 })),
  ];
  const nameLine = narrow ? NAME_LINE_PX : 0;
  let top = GRID_TOP_PX;
  const rows = list.map(({ kind, id, label, lanes }) => {
    const nameLeft = narrow ? SIDE_PX / 2 : SIDE_PX;
    const barsTop = top + ROW_PAD_PX + nameLine;
    const bars = HEAD_PX + lanes * (laneHeight(!!open?.has(id)) + LANE_GAP_PX);
    const height = bars + 2 * ROW_PAD_PX + nameLine;
    const nameMiddle = narrow ? top + ROW_PAD_PX + 4 : barsTop + HEAD_PX / 2;
    const row = { kind, id, label, lanes, top, height, barsTop, nameMiddle, nameLeft };
    top += height;
    return row;
  });
  return { rows, height: top + GRID_BOTTOM_PX };
}

/* „Общински съветник от ГЕРБ, 2015 – 2019“, and how that stands to the post. */
function pastLine(past: CouncilPast | null, fullName: string): string {
  if (!past) return '';
  const a = fullName.endsWith('а') ? 'а' : '';
  const years = `${past.from.slice(0, 4)} – ${past.to ? past.to.slice(0, 4) : 'днес'}`;
  const of =
    past.body.id === INDEPENDENT_FOCUS
      ? a
        ? 'Независима общинска съветничка'
        : 'Независим общински съветник'
      : `${a ? 'Общинска съветничка' : 'Общински съветник'} от ${past.body.name}`;
  const when = { 'on-day': '', before: ', преди да заеме поста', after: ', след като заема поста' }[past.when];
  return `${of} (${years})${when}.`;
}

/** Who put the person on the post, as the card says it. */
export function electionOf(data: CompaniesData, post: CompanyPost): ElectionCard {
  const decision = post.elected ? data.decisions[post.elected] : undefined;
  const vote = decision?.vote ? data.votes[decision.vote] : undefined;
  const notes: string[] = [];
  if (post.byBoard === 'management') {
    notes.push('Изпълнителния директор избира Управителният съвет на дружеството, него – Надзорният съвет, а Надзорния – Столичният общински съвет.');
  } else if (post.byBoard) {
    const own = 'Изпълнителния директор избира самият Съвет на директорите измежду членовете си.';
    notes.push(decision ? `${own} С това решение Столичният общински съвет е избрал Съвета.` : own);
  } else if (post.role === 'management') {
    notes.push('Управителния съвет избира Надзорният съвет на дружеството, а него – Столичният общински съвет.');
  } else if (!decision && !post.before) {
    notes.push('Решението на Столичния общински съвет не е намерено.');
  }
  if (decision?.note) notes.push(decision.note);
  if (vote?.joint) notes.push('С едно гласуване са избрани ръководствата на няколко дружества.');
  if (decision && !vote) notes.push('За това решение няма публикувано поименно гласуване.');
  const sides = vote ? voteSides({ votes: vote.ballots.map(([name, ballot, party]) => ({ name, vote: ballot, party })), colors: data.voteColors }) : [];
  return {
    ...(decision ? { decision: decision.label } : {}),
    ...(decision?.link ? { link: decision.link } : {}),
    ...(vote ? { voteLink: vote.link } : {}),
    ...(post.byBoard === true && decision ? { onBoard: true as const } : {}),
    notes,
    sides,
  };
}

/** The groups that voted for, each with its votes: the strip at the foot of a bar. */
export function voteStrip(election: ElectionCard | undefined): { party: string; color: string; votes: number }[] {
  const sideFor = election?.sides.find((side) => side.vote === 'За');
  return (sideFor?.parties ?? []).map(({ party, color, people }) => ({ party, color, votes: people.length }));
}

/** The strip's key: the groups that voted for in any of the votes, those with
    the most votes first. A group that shares another's colour, being its older
    or wider self („ПП–ДБ–Спаси София“), goes by the shorter name; a ballot of
    no group's has no colour and no place. */
export function voteKey(data: CompaniesData): { name: string; color: string }[] {
  const groups = new Map<string, { name: string; color: string; votes: number }>();
  for (const { ballots } of Object.values(data.votes)) {
    for (const [, ballot, party] of ballots) {
      const color = data.voteColors[party];
      if (ballot !== 'За' || !color) continue;
      const group = groups.get(color) ?? { name: party, color, votes: 0 };
      groups.set(color, { color, votes: group.votes + 1, name: party.length < group.name.length ? party : group.name });
    }
  }
  return [...groups.values()].sort((a, b) => b.votes - a.votes).map(({ name, color }) => ({ name, color }));
}

/* What the dates rest on, where that is not the council's decision. */
function datesNote(post: CompanyPost): string {
  const notes: string[] = [];
  if (post.before) notes.push(`На поста е още отпреди ${date(WINDOW_FROM)}, откъдето започва графиката.`);
  const from = !post.before && post.registered?.includes('from');
  const to = post.value[1] !== null && post.registered?.includes('to');
  if (from && to) notes.push('Датите са на вписването в Търговския регистър.');
  else if (from) notes.push(`Вписан${post.fullName.endsWith('а') ? 'а' : ''} в Търговския регистър на ${date(post.value[0])}.`);
  else if (to) notes.push(`Заличаването е вписано в Търговския регистър на ${date(post.value[1]!)}.`);
  return notes.join(' ');
}

/* One bar of any row, as the series draws it. */
interface Bar {
  row: CompaniesRow;
  from: number;
  to: number;
  y: number;
  height: number;
  color: string;
  ongoing: boolean;
  striped: boolean;
  pale: boolean;
  /** The rest of a term not yet served, striped as on the timeline. */
  rest?: true;
  /** What it may print, the longest first. */
  labels: string[];
  person: string | null;
  content?: GanttContent;
  /** The tooltip of a bar that opens no card. */
  tip?: string;
  /** Which groups voted for, over the bar and the rest of its term. */
  strip?: { from: number; to: number; parts: { color: string; votes: number }[] };
  /** The person's parties, marked where the bar starts; over the rest of its term too, if the bar is a sliver. */
  marks?: { from: number; to: number; today?: number; parties: { id: string; color: string }[] };
}

/* A bar that still runs carried on past today, to the day its term is expected
   to end, as the mayor's is on the timeline (series.ts). */
function restOfTerm(bar: Bar, term: Term | undefined, content: Pick<GanttContent, 'id' | 'group' | 'comment'> & Partial<GanttContent>): Bar[] {
  if (!bar.ongoing || !term) return [];
  const [from, to] = [ms(term.value[0]), ms(term.value[1])];
  return [
    {
      ...bar,
      from: bar.to,
      to,
      ongoing: false,
      rest: true,
      labels: [],
      content: { chart: 'gantt', name: 'Мандат', sources: term.sources, period: [from, to], from, to, type: 'mandate', info: '', ...content },
    },
  ];
}

/** The companies' chart. The rows' names are the page's to write, where `companiesLayout` says. */
export function companiesChart(data: CompaniesData, council: CouncillorsData, view: CompaniesView = {}): any {
  const { people = [], window = null, narrow = false, roles = null, open, selected = null, parties = null, party = null } = view;
  const photos = indexPeople(people);
  const { rows } = companiesLayout(data, view);
  const rowOf = new Map(rows.map((r) => [r.id, r]));
  const start = ms(WINDOW_FROM);
  const bars: Bar[] = [];

  const mayorRow = rowOf.get('mayor');
  if (mayorRow) {
    const term: Term | undefined = runningTerm(roles?.find((r) => r.name === MAYOR)?.mandate, Date.now());
    for (const s of mayorStretches(data, council, roles)) {
      if (s.to <= start) continue;
      const { name } = s.mandate;
      const bar: Bar = {
        row: mayorRow,
        from: Math.max(start, s.from),
        to: s.to,
        y: mayorRow.barsTop,
        height: HEAD_PX,
        color: s.body.color,
        ongoing: s.ongoing,
        striped: false,
        pale: false,
        labels: [`${name} · ${s.body.name}`, name, surname(name)],
        person: s.post.fullName,
        content: {
          id: `company|mayor|mayor|${s.post.fullName}|${s.from}`,
          chart: 'gantt',
          name,
          title: s.post.fullName,
          group: MAYOR,
          description: s.body.name,
          comment: s.post.comment,
          sources: s.sources,
          period: [s.from, s.to],
          from: s.from,
          to: s.to,
          info: '',
          photo: councillorPhoto(photos, s.mandate),
        },
      };
      /* By the mayor's name, so that a press lights their bars. */
      const id = `company|mayor|term|${s.post.fullName}|${s.from}`;
      bars.push(bar, ...restOfTerm(bar, term, { id, group: MAYOR, comment: term?.comment }));
    }
  }

  const majorityRow = rowOf.get('majority');
  if (majorityRow) {
    const term = runningCouncilTerm(council);
    for (const item of roles?.find((r) => r.name === MAJORITY)?.items ?? []) {
      const [from, to] = [ms(item.value[0]), ms(item.value[1])];
      if (to <= start) continue;
      const color = (item as { color?: string }).color ?? NEUTRAL_COLOR;
      const bar: Bar = {
        row: majorityRow,
        from: Math.max(start, from),
        to,
        y: majorityRow.barsTop,
        height: HEAD_PX,
        color,
        ongoing: item.value[1] === null,
        striped: false,
        pale: false,
        labels: [item.name, item.name.split(' · ')[0]],
        person: null,
        content: {
          id: `majority|${from}`,
          chart: 'gantt',
          name: item.name,
          group: MAJORITY,
          description: (item as { title?: string }).title,
          comment: item.comment,
          sources: item.sources,
          period: [from, to],
          from,
          to,
          info: '',
          people: false,
        },
      };
      bars.push(
        bar,
        ...restOfTerm(bar, term, {
          id: `majority|term|${from}`,
          group: MAJORITY,
          comment: `${term?.comment} Дотогава най-голямата група може да се смени.`,
          people: false,
        })
      );
    }
  }

  for (const gap of data.gaps ?? []) {
    const row = rowOf.get(gap.company);
    if (!row) continue;
    /* The board elected that day is whom the place waits on. */
    const board = data.posts.find((p) => p.company === gap.company && p.value[0] === gap.value[0] && p.elected);
    const election = board && electionOf(data, board);
    const parts = voteStrip(election);
    bars.push({
      row,
      ...(parts.length ? { strip: { from: ms(gap.value[0]), to: ms(gap.value[1]), parts } } : {}),
      ...(election
        ? { tip: `<div style="font-family:'Sofia Sans',sans-serif;max-width:420px;padding:4px 16px 14px;white-space:normal;">${electionHtml(election)}</div>` }
        : {}),
      from: Math.max(start, ms(gap.value[0])),
      to: ms(gap.value[1]),
      y: row.barsTop,
      height: HEAD_PX,
      color: '#eceef1',
      ongoing: false,
      striped: false,
      pale: true,
      labels: gap.label ? [gap.label, 'не е вписан'] : [GAP_TEXT],
      person: null,
    });
  }

  for (const s of companyStretches(data, council)) {
    const { post, past, lane } = s;
    const row = rowOf.get(post.company);
    if (!row) continue;
    const height = lane === 0 ? HEAD_PX : laneHeight(!!open?.has(post.company));
    const y = lane === 0 ? row.barsTop : row.barsTop + HEAD_PX + LANE_GAP_PX + (lane - 1) * (height + LANE_GAP_PX);
    const company = data.companies.find((c) => c.id === post.company)!;
    const named = (company.names.find((n) => ms(n.from) <= s.from && s.from < ms(n.to)) ?? company.names.at(-1))?.name ?? company.label;
    const body = past?.body;
    const color = body?.color ?? NEUTRAL_COLOR;
    const name = calledBy(data, post.fullName);
    const as = data.councillors[post.fullName]?.as;
    const election = electionOf(data, post);
    const ends = post.term ? Math.max(ms(post.term), s.to) : s.to;
    const parts = height > THIN_PX ? voteStrip(election) : [];
    const marks = partyMarks(parties, post.fullName);
    const ties = parties?.people[post.fullName]?.map((tie) => ({ ...tie, color: marks.find((key) => key.id === tie.id)?.color }));
    const names = [...new Set([body?.name ?? '', ...(ties ?? []).map((tie) => tie.short ?? tie.party)])].filter(Boolean).join(', ');
    const bar: Bar = {
      row,
      ...(parts.length ? { strip: { from: s.from, to: ends, parts } } : {}),
      ...(marks.length ? { marks: { from: s.from, to: ends, ...(s.ongoing && ends > s.to ? { today: s.to } : {}), parties: marks } } : {}),
      from: s.from,
      to: s.to,
      y,
      height,
      color,
      ongoing: s.ongoing,
      striped: body?.id === INDEPENDENT_FOCUS,
      pale: false,
      labels: height <= THIN_PX ? [] : [...(names ? [`${name} · ${names}`, `${surname(name)} · ${names}`] : []), name, surname(name)],
      person: post.fullName,
      content: {
        id: `company|${post.company}|${post.role}|${post.fullName}|${ms(post.value[0])}`,
        chart: 'gantt',
        name,
        title: post.fullName,
        group: `${ROLE_NAMES[post.role]} · ${named}`,
        description: pastLine(past, post.fullName) || undefined,
        comment: [post.comment, datesNote(post)].filter(Boolean).join(' ') || undefined,
        sources: [
          ...(post.ownSources ?? []),
          ...(post.sources ?? []).flatMap((key) => data.sources[key] ?? []),
          ...(data.councillors[post.fullName]?.source ? [data.sources[data.councillors[post.fullName].source!]].filter(Boolean) : []),
        ],
        period: [ms(post.value[0]), ms(post.value[1])],
        from: ms(post.value[0]),
        to: ms(post.value[1]),
        info: '',
        photo: portrait(photos, post, name, as),
        parties: ties,
        election,
      },
    };
    bars.push(bar);
    /* The rest of the term, pale: a board elected last month would be a sliver
       with no room for a name. */
    if (s.ongoing && ends > s.to) bars.push({ ...bar, from: s.to, to: ends, color: fade(bar.color), ongoing: false, striped: false });
  }

  const barsOf = new Map<string, number[]>();
  bars.forEach((bar, i) => {
    if (bar.person) barsOf.set(bar.person, [...(barsOf.get(bar.person) ?? []), i]);
  });
  const person = personOfBar(selected);

  const terms = council.terms.filter((t) => ms(t.value[0]) >= start);
  const min = new Date(start - DAY_MS);
  const max = new Date(Math.max(Date.now(), ...bars.map((bar) => bar.to)));
  const span = max.getTime() - min.getTime();
  const lastTwo = ms(terms.at(-2)?.value[0] ?? null) - DAY_MS;
  const zoom = window ?? { start: narrow && terms.length > 2 ? ((lastTwo - min.getTime()) / span) * 100 : 0, end: 100 };
  const left = narrow ? SIDE_PX / 2 : SIDE_PX + NAMES_PX + NAMES_GAP_PX;
  const right = narrow ? SIDE_PX / 2 : SIDE_PX;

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
    /* As in the committees' chart: a bar out of view keeps its number, and the
       wheel is left to the page. */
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
      ...(narrow ? [] : [{ type: 'inside', xAxisIndex: 0, filterMode: 'none', zoomLock: true, ...zoom }]),
    ],
    xAxis: {
      type: 'time',
      min,
      max,
      splitLine: { show: true, lineStyle: { color: '#eef0f3' } },
      axisLine: { onZero: false, lineStyle: { color: '#e5e7eb' } },
      axisTick: { lineStyle: { color: '#d1d5db' } },
      axisLabel: { hideOverlap: true, fontFamily: 'Sofia Sans', fontSize: 11.5, color: '#6b7280' },
    },
    yAxis: { type: 'value', min: 0, max: 1, inverse: true, show: false },
    series: [
      {
        type: 'custom',
        id: COMPANIES_SERIES_ID,
        z: 2,
        tooltip: { formatter: (p: any) => (p.data?.content ? timeRangeLabel(p) : (p.data?.tip ?? '')) },
        animation: true,
        animationDuration: 0,
        animationDurationUpdate: 0,
        stateAnimation: { duration: DIM_MS, easing: 'cubicOut' },
        /* After the bars, an item a row that draws nothing, for the page to
           highlight while the pointer is on the row's name. */
        data: [
          ...bars.map((bar) => ({
            ...(bar.content ? { content: bar.content } : {}),
            ...(bar.tip ? { tip: bar.tip } : {}),
            name: bar.labels[0] ?? '',
            value: [0, bar.from, bar.to],
            itemStyle: { color: bar.color },
          })),
          ...rows.map((row) => ({ rowId: row.id, value: [0, min.getTime(), max.getTime()] })),
        ],
        encode: { x: [1, 2], y: 0 },
        renderItem: (params: any, api: any) => {
          const bar = bars[params.dataIndex];
          if (!bar) {
            const row = rows[params.dataIndex - bars.length];
            return { type: 'group', focus: bars.flatMap((b, i) => (b.row.id === row.id ? [i] : [])), blurScope: 'series', children: [] };
          }
          const { x, y, width, height } = params.coordSys;
          const x0 = api.coord([bar.from, 0])[0];
          const x1 = api.coord([bar.to, 0])[0];
          const pressed = !!bar.content && bar.content.id === selected;
          const related = !pressed && bar.person !== null && bar.person === person;
          const dimmed = person !== null ? !pressed && !related : party !== null && !bar.marks?.parties.some(({ id }) => id === party);
          const grow = pressed ? PRESSED_GROWTH_PX : 0;
          const box = echarts.graphic.clipRectByRect(
            { x: x0, y: bar.y - grow, width: Math.max(1, x1 - x0), height: bar.height + 2 * grow },
            { x, y, width, height }
          );
          if (!box) return null;
          const radius = bar.height === HEAD_PX ? 3 : 2;
          const shape = { ...box, r: bar.ongoing ? [radius, 0, 0, radius] : bar.rest ? [0, radius, radius, 0] : radius };
          const edge =
            bar.pale || bar.rest
              ? {}
              : pressed
                ? { stroke: '#0f172a', lineWidth: 2, shadowBlur: 7, shadowColor: 'rgba(15,23,42,0.45)', shadowOffsetY: 1 }
                : { stroke: related ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.22)', lineWidth: 1 };
          const children: any[] = [
            {
              type: 'rect',
              shape,
              style: { fill: bar.rest ? mandateHatch(bar.color) : bar.color, ...edge },
              emphasis: {
                style: bar.rest ? { fill: mandateHatch(bar.color, true) } : pressed || bar.pale ? {} : { stroke: 'rgba(0,0,0,0.55)', lineWidth: 1.5 },
              },
            },
          ];
          if (bar.striped) children.push({ type: 'rect', silent: true, z2: 2, shape, style: { fill: stripes(INDEPENDENT_STRIPE) }, emphasisDisabled: true });
          /* Which groups voted for, side by side at the foot, as wide as their
             votes: cut to this bar of the two the strip may run over. */
          const foot = bar.strip ? (bar.height === HEAD_PX ? HEAD_STRIP_PX : NAMED_STRIP_PX) : 0;
          if (bar.strip) {
            const from = api.coord([bar.strip.from, 0])[0];
            const wide = api.coord([bar.strip.to, 0])[0] - from;
            const all = bar.strip.parts.reduce((sum, part) => sum + part.votes, 0);
            let done = 0;
            for (const part of bar.strip.parts) {
              const x0 = from + (wide * done) / all;
              done += part.votes;
              const cut = { x: x0, y: box.y + box.height - foot, width: Math.max(0, from + (wide * done) / all - x0 - STRIP_GAP_PX), height: foot };
              const segment = echarts.graphic.clipRectByRect(cut, box);
              if (segment && segment.width > 0) children.push({ type: 'rect', silent: true, z2: 3, shape: segment, style: { fill: part.color } });
            }
          }
          /* Whose party is known: a mark a party at the bar's start, or where it
             comes into view, one under another, with a hairline to tell them
             from a bar of the same colour. */
          let inset = LABEL_PAD_PX;
          if (bar.marks) {
            const from = api.coord([bar.marks.from, 0])[0];
            const today = api.coord([bar.marks.today ?? bar.marks.to, 0])[0];
            /* Today's line would hide the mark of a bar that has only just begun. */
            const at = Math.max(today - from < 2 * MARK_PX && bar.marks.today ? today + PAST_TODAY_PX : from, x);
            const wide = Math.min(MARK_PX, api.coord([bar.marks.to, 0])[0] - at);
            inset = Math.max(inset, at + wide + MARK_GAP_PX + LABEL_PAD_PX - box.x);
            if (at >= box.x && at < box.x + box.width) {
              const high = box.height / bar.marks.parties.length;
              if (wide === MARK_PX)
                children.push({
                  type: 'rect',
                  silent: true,
                  z2: 3,
                  shape: { x: at + wide, y: box.y, width: MARK_GAP_PX, height: box.height },
                  style: { fill: '#fff' },
                });
              bar.marks.parties.forEach(({ color }, i) =>
                children.push({
                  type: 'rect',
                  mark: true,
                  silent: true,
                  z2: 4,
                  shape: { x: at, y: box.y + i * high, width: wide, height: high },
                  style: { fill: color },
                })
              );
            }
          }
          const text = bar.labels.find((label) => textWidth(label) <= box.width - inset - LABEL_PAD_PX);
          if (text)
            children.push({
              type: 'text',
              silent: true,
              z2: 5,
              style: {
                text,
                x: box.x + inset,
                y: box.y + (box.height - foot) / 2,
                fill: bar.pale ? '#6b7280' : bar.striped || needsDarkText(bar.color, 1) ? '#1e293b' : '#fff',
                font: LABEL_FONT,
                textVerticalAlign: 'middle',
                ...(bar.striped ? { stroke: 'rgba(255,255,255,0.75)', lineWidth: 3 } : {}),
              },
            });
          return {
            type: 'group',
            focus: bar.person ? barsOf.get(bar.person) : [params.dataIndex],
            blurScope: 'series',
            children: children.map((child) => ({
              ...child,
              ...(dimmed ? { style: { ...child.style, opacity: DIMMED_BY_CARD }, emphasis: { style: { ...child.emphasis?.style, opacity: 1 } } } : {}),
              blur: { style: { opacity: dimmed ? DIMMED_BY_CARD : DIMMED } },
            })),
          };
        },
      },
      {
        type: 'custom',
        id: RULES_SERIES_ID,
        silent: true,
        z: 1,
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
          data: terms.map((t) => ({ name: t.name, xAxis: t.value[0] })),
        },
        data: rows.map((_, i) => [i, min.getTime(), max.getTime()]),
        encode: { x: [1, 2], y: 0 },
        renderItem: (params: any, api: any) => {
          const { top, height } = rows[api.value(0)];
          const { x, width } = params.coordSys;
          return { type: 'line', shape: { x1: x, y1: top + height, x2: x + width, y2: top + height }, style: { stroke: '#e5e7eb', lineWidth: 1 } };
        },
      },
      buildCurrentDateRule(NOW_SERIES_ID),
    ],
  };
}
