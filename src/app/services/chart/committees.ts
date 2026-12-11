import * as echarts from 'echarts/core';
import type { Source } from '../../models';
import { councillorPhoto, indexPeople, type PersonPhoto } from '../person-photo';
import { humanDate } from '../utils';
import { GROUP_FOCUS_PREFIX, INDEPENDENT_FOCUS, INDEPENDENT_STRIPE, fade, stripes } from './councillors';
import type { CouncilMandate, CouncillorsData, ZoomWindow } from './councillors';
import { SIDE_PX } from './councillors-layout';
import type { GanttContent } from './content';
import { timeRangeLabel } from './series';
import { needsDarkText } from './utils';

/* public/data/committees.json: who chaired the standing committees of the
   Sofia municipal council (Столичен общински съвет), and who were their
   vice-chairs. The party of a post is not in the file: it is the councillor's
   group in the council that day, which councillors.json knows. */

/** A committee's post. The file may hold members too; the chart draws none. */
export type PostRole = 'chair' | 'vice' | 'member';

/** One committee, under all the names it went by. */
export interface Committee {
  id: string;
  /** The short name at the left of its row. */
  label: string;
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
  sources?: Source[];
}

/** A stretch in which nobody found who held the post: „няма данни“. A post
    that is known to have stood empty is no gap: nothing is drawn there. */
export interface CommitteeGap {
  committee: string;
  role: 'chair' | 'vice';
  value: [string, string | null];
}

export interface CommitteesData {
  committees: Committee[];
  posts: CommitteePost[];
  gaps?: CommitteeGap[];
  /** Whose candidate each mayor was, `CouncilParty.id` by the three names:
      all that roles.json, where the mayors are, does not say. */
  mayorParties?: Record<string, string>;
}

/** A row of roles.json, as far as the mayors' row is read from it. */
export interface MayorRole {
  name: string;
  items: { name: string; fullName?: string; value: [string, string | null]; comment?: string; description?: string; sources?: Source[] }[];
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
  mandate: Pick<CouncilMandate, 'name' | 'fullName' | 'party' | 'list' | 'term'>;
  from: number;
  to: number;
  ongoing: boolean;
  /** The committee's row, counted among the committees; the mayor's is
      `MAYOR_ROW`, over them. */
  row: number;
  /** In the row: 0 the chair's bar, 1 and 2 the vice-chairs'. */
  lane: 0 | 1 | 2;
  /** The part of it the sources bear out. Empty (start at the end) where none is. */
  confirmed: [number, number];
}

/** The row of roles.json the mayors are read from, and its name here. */
const MAYOR = 'Кмет на София';
export const MAYOR_ROW = -1;

export const POSTS_SERIES_ID = 'committee-posts';
const GAPS_SERIES_ID = 'committee-gaps';
const NAMES_SERIES_ID = 'committee-names';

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
/* On a phone the committee's name goes over its bars: at their left it would
   leave them a third of the screen. */
const NAME_LINE_PX = 19;

const GRID_TOP_PX = 26;
const SLIDER_HEIGHT_PX = 22;
const SLIDER_BOTTOM_PX = 4;
const GRID_BOTTOM_PX = 24 + 10 + SLIDER_HEIGHT_PX + SLIDER_BOTTOM_PX;
/* The column of the committees' names. */
const NAMES_PX = 222;
const NAMES_GAP_PX = 12;

const LABEL_FONT = '13px "Sofia Sans"';
const LABEL_PAD_PX = 6;
const DAY_MS = 24 * 3600 * 1000;

const ROLE_NAMES: Record<PostRole, string> = { chair: 'Председател', vice: 'Зам.-председател', member: 'Член' };

const ms = (iso: string | null) => (iso === null ? Date.now() : Date.parse(iso));
const surname = (fullName: string) => fullName.trim().split(/\s+/).at(-1)!;

function mandateOn(council: CouncillorsData, fullName: string, day: string): CouncilMandate | undefined {
  return council.councillors.find((m) => m.fullName === fullName && m.value[0] <= day && (m.value[1] === null || day < m.value[1]));
}

function bodyOf(council: CouncillorsData, m: CouncilMandate, day: string): CouncilBody | null {
  if (m.independent && (m.independent.from ?? '') <= day) return INDEPENDENT_BODY;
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

/**
 * The chairs' and vice-chairs' posts as the chart draws them: a post is one
 * stretch, or two where its holder moved to another group meanwhile, meeting
 * on the day of the move. A post of someone who sat on no council when it
 * began is left out: there is no telling whose it was.
 */
export function postStretches(data: CommitteesData, council: CouncillorsData): PostStretch[] {
  const rows = new Map(data.committees.map((c, i) => [c.id, i]));
  const lanes = lanesOf([...data.posts, ...(data.gaps ?? [])]);
  return data.posts.flatMap((post, i) => {
    const row = rows.get(post.committee);
    const mandate = mandateOn(council, post.fullName, post.value[0]);
    if (post.role === 'member' || row === undefined || !mandate) return [];
    const [start, end] = post.value;
    const moves = [mandate.independent?.from, mandate.group?.from].filter((d): d is string => !!d && d > start && (end === null || d < end));
    const days = [start, ...moves.sort(), end];
    const sure = post.confirmed ?? post.value;
    return days.slice(0, -1).flatMap((day, part) => {
      const body = bodyOf(council, mandate, day!);
      if (!body) return [];
      const from = ms(day);
      const to = ms(days[part + 1]);
      const ongoing = days[part + 1] === null;
      const confirmed: [number, number] = [Math.max(from, ms(sure[0])), Math.min(to, ms(sure[1]))];
      return [{ post, body, mandate, from, to, ongoing, row, lane: lanes[i], confirmed }];
    });
  });
}

/**
 * The mayors, as bars like a chair's: who and when is the row „Кмет на София“
 * of roles.json, the one the timeline draws; the party is this file's. A mayor
 * whose party it does not know is left out.
 */
export function mayorStretches(data: CommitteesData, council: CouncillorsData, roles: readonly MayorRole[] | null): PostStretch[] {
  const items = roles?.find((r) => r.name === MAYOR)?.items ?? [];
  return items.flatMap(({ name, fullName = name, value, comment, sources }) => {
    const party = data.mayorParties?.[fullName];
    const body = party ? partyBody(council, party) : null;
    if (!body || !party) return [];
    const [from, to] = [ms(value[0]), ms(value[1])];
    return [
      {
        post: { committee: '', role: 'chair' as const, fullName, value, comment, sources },
        body,
        mandate: { name, fullName, party, list: '', term: '' },
        from,
        to,
        ongoing: value[1] === null,
        row: MAYOR_ROW,
        lane: 0 as const,
        confirmed: [from, to] as [number, number],
      },
    ];
  });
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

/** What a chair's bar with that much room prints: the surname and the party,
    else the surname alone, else nothing. */
export function barLabel(stretch: PostStretch, room: number, measure: (text: string) => number): string {
  const { fullName } = stretch.post;
  const name = surname(fullName);
  const independent = fullName.endsWith('а') ? 'независима' : 'независим';
  const full = `${name} · ${stretch.body.id === INDEPENDENT_FOCUS ? independent : stretch.body.name}`;
  return [full, name].find((text) => measure(text) <= room) ?? '';
}

/* The rows from the top of the grid down, in px: the mayor's, where there is
   one, with a bar and no vice-chairs under it, then the committees'. */
function rowsOf(data: CommitteesData, narrow: boolean, withMayor: boolean) {
  const nameLine = narrow ? NAME_LINE_PX : 0;
  const rows = [
    ...(withMayor ? [{ row: MAYOR_ROW, label: MAYOR, bars: CHAIR_PX }] : []),
    ...data.committees.map((c, row) => ({ row, label: c.label, bars: BARS_PX })),
  ];
  let top = 0;
  return rows.map(({ row, label, bars }) => {
    const at = { row, label, top, height: bars + 2 * ROW_PAD_PX + nameLine, barsTop: top + ROW_PAD_PX + nameLine };
    top += at.height;
    return at;
  });
}

const heightOf = (rows: ReturnType<typeof rowsOf>) => rows.reduce((sum, r) => sum + r.height, 0);

/** The chart's height: the rows, the councils' names over them and the years
    under them. The mayor's row comes with `roles` (roles.json). */
export function committeesChartHeight(data: CommitteesData, narrow = false, roles: readonly MayorRole[] | null = null): number {
  const withMayor = !!data.mayorParties && !!roles?.some((r) => r.name === MAYOR);
  return GRID_TOP_PX + heightOf(rowsOf(data, narrow, withMayor)) + GRID_BOTTOM_PX;
}

/* Whose the post is, as the card and the tooltip say it; of a part of a post,
   until when or since when it is so. */
function whose({ post, body, mandate, from, to, ongoing }: PostStretch, council: CouncillorsData): string {
  const since = from > ms(post.value[0]) ? ` от ${humanDate(from)}` : '';
  const until = !ongoing && (post.value[1] === null || to < ms(post.value[1])) ? ` до ${humanDate(to)}` : '';
  if (body.id !== INDEPENDENT_FOCUS) return body.name + since + until;
  const a = post.fullName.endsWith('а') ? 'а' : '';
  const list = council.parties.find((p) => p.id === mandate.party)?.name ?? mandate.list;
  return `Независим${a}${since}${until}, избран${a} от листата на ${list}`;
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
function textWidth(text: string): number {
  let width = widths.get(text);
  if (width === undefined) {
    width = echarts.format.getTextRect(text, LABEL_FONT).width;
    widths.set(text, width);
  }
  return width;
}

/* A lane of a row, from the top of the row's bars. */
function laneBox(top: number, lane: number): { y: number; height: number } {
  return lane === 0 ? { y: top, height: CHAIR_PX } : { y: top + CHAIR_PX + LANE_GAP_PX + (lane - 1) * (VICE_PX + LANE_GAP_PX), height: VICE_PX };
}

/**
 * The committees' chart: a row a committee, in it the chair's bar and the two
 * vice-chairs' thinner ones under it, in the colours of the groups they sat
 * for. `focus` is a legend chip's id: its bars stay, the rest fade. On a
 * `narrow` screen the committees' names stand over their bars.
 */
export function committeesChart(
  data: CommitteesData,
  council: CouncillorsData,
  people: readonly PersonPhoto[] = [],
  focus: string | null = null,
  window: ZoomWindow | null = null,
  narrow = false,
  roles: readonly MayorRole[] | null = null
): any {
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
  const stretches = [...mayors, ...posts];
  const rows = rowsOf(data, narrow, mayors.length > 0);
  const rowAt = new Map(rows.map((r) => [r.row, r]));
  const index = new Map(rows.map((r, i) => [r.row, i]));
  const lit = (s: PostStretch) => focus === null || s.body.id === focus;

  const bars = stretches.map((s) => {
    const { post, body, mandate, from, to } = s;
    const names = data.committees[s.row]?.names ?? [];
    const committee = (names.find((n) => ms(n.from) <= from && from < ms(n.to)) ?? names.at(-1))?.name ?? '';
    /* Both parts of a post split by a move show the post's whole time: the
       move changed whose it was, not when it was taken up. */
    const period: [number, number] = [ms(post.value[0]), ms(post.value[1])];
    const content: GanttContent = {
      id: `committee|${post.committee}|${post.role}|${post.fullName}|${from}`,
      chart: 'gantt',
      name: mandate.name,
      title: post.fullName,
      group: s.row === MAYOR_ROW ? MAYOR : `${ROLE_NAMES[post.role]} · ${committee}`,
      description: whose(s, council),
      comment: [post.comment, confirmedNote(s)].filter(Boolean).join(' ') || undefined,
      sources: post.sources,
      period,
      from: period[0],
      to: period[1],
      info: '',
      photo: councillorPhoto(photos, mandate),
    };
    return { content, name: mandate.name, value: [index.get(s.row)!, from, to], itemStyle: { color: lit(s) ? body.color : fade(body.color) } };
  });

  const min = new Date(firstSitting - DAY_MS);
  const max = new Date(Math.max(Date.now(), ...terms.map((t) => ms(t.value[1]))));
  const span = max.getTime() - min.getTime();
  const lastTwo = ms(terms.at(-2)?.value[0] ?? null) - DAY_MS;
  const zoom = window ?? { start: narrow && terms.length > 2 ? ((lastTwo - min.getTime()) / span) * 100 : 0, end: 100 };

  const left = narrow ? SIDE_PX / 2 : SIDE_PX + NAMES_PX + NAMES_GAP_PX;
  const right = narrow ? SIDE_PX / 2 : SIDE_PX;
  const clip = (params: any, api: any, row: number, lane: number, from: number, to: number) => {
    const start = api.coord([from, 0]);
    const end = api.coord([to, 0]);
    const { x, y, width, height } = params.coordSys;
    const shape = { x: start[0], width: Math.max(1, end[0] - start[0]), ...laneBox(y + rowAt.get(row)!.barsTop, lane) };
    return echarts.graphic.clipRectByRect(shape, { x, y, width, height });
  };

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
    dataZoom: [
      {
        type: 'slider',
        xAxisIndex: 0,
        ...zoom,
        filterMode: 'weakFilter',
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
      /* A drag moves the years. The wheel is left to the page, which this
         chart stands in the middle of: `zoomLock`, since ECharts stops the
         wheel's event even when told to zoom on Ctrl alone. On a phone the
         finger is left to it too. */
      ...(narrow ? [] : [{ type: 'inside', xAxisIndex: 0, filterMode: 'weakFilter', zoomLock: true, ...zoom }]),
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
       counted in px (`rowsOf`), and their names and the lines between them
       are a series of their own, below. Inverted, so that the councils' names
       (`markLine`) start at the top. */
    yAxis: { type: 'value', min: 0, max: 1, inverse: true, show: false },
    series: [
      {
        type: 'custom',
        id: GAPS_SERIES_ID,
        z: 1,
        /* The strip of a vice-chair is too thin to say what it is, so the
           tooltip does. */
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
          if (api.value(3) !== 0 || textWidth(GAP_TEXT) + 2 * LABEL_PAD_PX > box.width) return rect;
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
        data: bars,
        encode: { x: [1, 2], y: 0 },
        renderItem: (params: any, api: any) => {
          const s = stretches[params.dataIndex];
          const color = api.visual('color');
          const whole = clip(params, api, s.row, s.lane, s.from, s.to);
          if (!whole) return null;
          const radius = s.lane === 0 ? 3 : 2;
          const sure = s.confirmed[0] < s.confirmed[1] ? clip(params, api, s.row, s.lane, s.confirmed[0], s.confirmed[1]) : null;
          const pale = fade(color);
          const allSure = sure && sure.x === whole.x && sure.width === whole.width;
          const children: any[] = [];
          /* The part nobody bears out: pale, in a dashed outline. */
          if (!allSure) {
            children.push({ type: 'rect', shape: { ...whole, r: radius }, style: { fill: pale, stroke: color, lineWidth: 1, lineDash: [4, 3] } });
          }
          if (sure) {
            /* Square where the post still runs. */
            const r = s.ongoing ? [radius, 0, 0, radius] : radius;
            const shape = { ...sure, r };
            children.push({
              type: 'rect',
              shape,
              style: { fill: color, stroke: 'rgba(0,0,0,0.22)', lineWidth: 1 },
              emphasis: { style: { stroke: 'rgba(0,0,0,0.55)', lineWidth: 1.5 } },
            });
            if (s.body.id === INDEPENDENT_FOCUS)
              children.push({ type: 'rect', silent: true, z2: 2, shape, style: { fill: stripes(INDEPENDENT_STRIPE) }, emphasisDisabled: true });
          }
          if (s.lane === 0) {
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
          return { type: 'group', children };
        },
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
      },
      {
        type: 'custom',
        id: NAMES_SERIES_ID,
        silent: true,
        z: 3,
        /* At the left of its row, or over its bars on a narrow screen. Its
           dates are the axis' own, so that no window of the years filters a
           name out. */
        data: rows.map((_, i) => [i, min.getTime(), max.getTime()]),
        encode: { x: [1, 2], y: 0 },
        renderItem: (params: any, api: any) => {
          const { label: text, top, height } = rows[api.value(0)];
          const { x, y, width } = params.coordSys;
          const fill = '#1f2937';
          const bottom = y + top + height;
          return {
            type: 'group',
            children: [
              { type: 'line', shape: { x1: x, y1: bottom, x2: x + width, y2: bottom }, style: { stroke: '#e5e7eb', lineWidth: 1 } },
              {
                type: 'text',
                style: narrow
                  ? { text, fill, x: left, y: y + top + ROW_PAD_PX - 3, font: '600 14px "Sofia Sans"' }
                  : { text, fill, x: SIDE_PX, y: y + top + height / 2, font: '14px "Sofia Sans"', verticalAlign: 'middle' },
              },
            ],
          };
        },
      },
    ],
  };
}
