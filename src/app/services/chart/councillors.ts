import * as echarts from 'echarts/core';
import { isWoman } from '../gender';
import { durationParts, fullDuration, humanDate, monthsDuration, sumDurations } from '../utils';
import { partyLogo } from '../party-logos';
import { SIDE_PX } from './councillors-layout';
import { buildCurrentDateRule, buildGanttChart, runningTerm } from './series';
import { type RelatedTenureRow, buildGanttCategories } from './utils';
import { type GanttItem, type MandateStep, SEL_RELATED, SEL_SELECTED, V } from './content';
import { type PersonPhoto, councillorPhoto, indexPeople } from '../person-photo';
import type { Source, TimelineEvent } from '../../models';
import { EXPECTED_COUNCIL_LABEL, electionLineSeries, expectedCouncils } from './expected-election';
import { textMatchesQuery } from '../name-query';
import type { MandateMatcher } from './question-lights';
import { type DayWindow, percentWindow } from './zoom-window';

/* public/data/councillors.json: everyone who sat on the Sofia municipal
   council (Столичен общински съвет) — who took the oath, not everyone the
   ЦИК declared elected — one entry a mandate, with the list it was won on. */

/** A party or coalition, under one colour on the chart. */
export interface CouncilParty {
  id: string;
  name: string;
  color: string;
}

/** One four-year council, from its first sitting to the next council's. */
export interface CouncilTerm {
  id: string;
  name: string;
  /** Election day, ISO. */
  election: string;
  /** The first sitting's day, when the councillors took the oath, and the
      next council's; the end is `null` while the council sits. */
  value: [string, string | null];
  comment?: string;
  sources?: Source[];
}

/** A term of office, the last of them with the day it is expected to end on. */
export interface Term {
  value: [string, string | null];
  comment?: string;
  sources?: Source[];
}

/** One person's time on one council. */
export interface CouncilMandate {
  /** Given and family name, as the chart labels it. */
  name: string;
  /** The three names as the ЦИК prints them. */
  fullName: string;
  /** `CouncilParty.id` of the list the seat was won on. */
  party: string;
  /** The list's name as the ЦИК prints it. */
  list: string;
  /** `CouncilTerm.id`. */
  term: string;
  value: [string, string | null];
  /** `fullName` of the councillor whose seat this one took over mid-term. */
  replaces?: string;
  /** Moved to the council's independents (ISO `from` when the council gives
      a day); the seat still counts for the list it was won on. */
  independent?: { from?: string };
  /** Moved to another political group in the council (`CouncilGroup.id`),
      from that day; the seat still counts for the list it was won on. */
  group?: { id: string; from: string };
  comment?: string;
  sources?: Source[];
}

/** A political group formed in the council by councillors elected on another
    list — „Спаси София“, which left the ПП–ДБ group in 2025. */
export interface CouncilGroup {
  id: string;
  name: string;
  color: string;
}

export interface CouncillorsData {
  parties: CouncilParty[];
  groups?: CouncilGroup[];
  terms: CouncilTerm[];
  councillors: CouncilMandate[];
}

/** The mayors' row over the seats: who and when is the row „Кмет на София“ of
    roles.json, the one the timeline draws, with the term that runs now; the
    party of each, `CouncilParty.id`, is the tenure's own `party` where it has
    one, else committees.json's `mayorParties` by the three names. A tenure's
    own `party` is whose candidate the mayor was, as its sources say, unless
    `partyMember` makes it only the party the mayor was a member of. */
export interface CouncilMayors {
  items: {
    name: string;
    fullName?: string;
    party?: string;
    partyMember?: boolean;
    value: [string, string | null];
    comment?: string;
    sources?: Source[];
  }[];
  mandate?: Term[];
  parties: Record<string, string>;
}

/** The mayors' row's name, as the tooltip and the card print it over the name. */
export const MAYOR_GROUP = 'Кмет на София';

/** Every mayor of the row, each with their party: those before the first
    council of 1995 too, so that the row goes back to the first of 1990. A
    tenure's own `party` (roles.json, with the sources that bear it out) comes
    first: Стефан Софиянски's changed between his mandates. `mayorParties`
    names a person, not a tenure, so its party is taken only for a tenure that
    began once that party had sat on the council: Бойко Борисов, ГЕРБ's in
    2007, was elected in 2005 as an independent, before ГЕРБ was founded. A
    mayor without a party is drawn in the grey of an unknown one. */
export function mayorTenures(
  data: CouncillorsData,
  mayors: CouncilMayors | null
): { item: CouncilMayors['items'][number]; fullName: string; party?: CouncilParty }[] {
  if (!mayors || !data.terms.length) return [];
  const parties = new Map(data.parties.map((p) => [p.id, p]));
  const seated = new Map<string, number>();
  for (const m of data.councillors) seated.set(m.party, Math.min(seated.get(m.party) ?? Infinity, ms(m.value[0])));
  return mayors.items.map((item) => {
    const fullName = item.fullName ?? item.name;
    const id = mayors.parties[fullName];
    const party = item.party
      ? parties.get(item.party)
      : id && ms(item.value[0]) >= (seated.get(id) ?? Infinity) - SEAT_TOLERANCE_MS
        ? parties.get(id)
        : undefined;
    return { item, fullName, ...(party ? { party } : {}) };
  });
}

/** What the card of a mayor's tenure says of the party: „Кандидат на“ only
    where the tenure's own sources say whose candidate the mayor was; else the
    party's name, no more. Shared by every chart with a mayors' row. */
export function mayorPartyText({ item, party }: Pick<ReturnType<typeof mayorTenures>[number], 'item' | 'party'>): string | undefined {
  if (!party) return undefined;
  return item.party && !item.partyMember ? `Кандидат на ${party.name}` : party.name;
}

export const COUNCILLORS_SERIES_ID = 'gantt-councillors';
/* The room a row takes: the bar is 80% of it, which has to clear the 12px a
   name needs inside a bar and the 14px of the independents' „Н“ badge
   (`MIN_LANE_HEIGHT_FOR_LABEL` and `BADGE_SIZE` in series.ts). 22 rather than
   the 18 that would just clear them: the names read easier with air around
   them, and a bar is easier to hit. */
export const COUNCIL_ROW_PX = 22;
const GRID_TOP_PX = 26;
/* The slider under the time axis: its height, and the gap under it. */
const SLIDER_HEIGHT_PX = 22;
const SLIDER_BOTTOM_PX = 4;
/* Room for the axis' years, then the slider, under the bars. */
const GRID_BOTTOM_PX = 24 + 10 + SLIDER_HEIGHT_PX + SLIDER_BOTTOM_PX;
/* A successor's start may fall a few days before the predecessor's recorded
   end (the decision vs. the oath); within this they still share the seat. */
const SEAT_TOLERANCE_MS = 10 * 24 * 3600 * 1000;
const UNKNOWN_PARTY: CouncilParty = { id: '', name: '', color: '#9ca3af' };
/** The legend's key for the independents, beside the parties' ids; a
    council group's key is `GROUP_FOCUS_PREFIX` and its id. */
export const INDEPENDENT_FOCUS = 'independent';
export const GROUP_FOCUS_PREFIX = 'group:';
/** The councils' names over the grid. */
export const TERMS_SERIES_ID = 'council-terms';
const NOW_SERIES_ID = 'council-now';
const ELECTION_SERIES_ID = 'council-election';
export const INDEPENDENT_STRIPE = 'rgba(255,255,255,0.55)';
/* How strong a bar stays when the hover is on another person's, as in the
   committees' chart. */
const DIMMED = 0.5;

const ms = (iso: string | null) => (iso === null ? Date.now() : new Date(iso).getTime());

/* A council sits four years; councillors.json gives its end only once the next
   one has sat. */
const TERM_YEARS = 4;

/** The term of the council that sits today, with the day it is expected to end
    on; none once that day is past. */
export function runningCouncilTerm({ terms }: Pick<CouncillorsData, 'terms'>): Term | undefined {
  const last = terms.at(-1);
  if (!last) return undefined;
  const [start, end] = last.value;
  const term: Term = {
    value: [start, end ?? `${+start.slice(0, 4) + TERM_YEARS}${start.slice(4)}`],
    comment: `Мандатът на общинския съвет е четиригодишен. Краят е прогноза: четири години от първото заседание на ${humanDate(start)} На практика мандатът изтича, когато новоизбраните съветници положат клетва след следващите местни избори.`,
    /* Without their quotes, which are of who sat from when. */
    sources: last.sources?.map(({ quote: _, ...source }) => source),
  };
  return runningTerm([term], Date.now());
}

/**
 * One row a seat: each council fills its seats party by party, the largest
 * first and by name within a party (as the bar prints it, in the alphabet's
 * order); a councillor
 * who came in mid-term takes the row of the one they replaced, so a row reads
 * as one seat passed on. Returns the row of every mandate, by index.
 */
export function seatRows(data: CouncillorsData): number[] {
  const rows: number[] = new Array(data.councillors.length).fill(-1);
  const partyIndex = new Map(data.parties.map((p, i) => [p.id, i]));

  for (const term of data.terms) {
    const inTerm = data.councillors.map((m, i) => ({ m, i })).filter(({ m }) => m.term === term.id);
    const start = ms(term.value[0]);
    const isInitial = ({ m }: { m: CouncilMandate }) => Math.abs(ms(m.value[0]) - start) <= SEAT_TOLERANCE_MS;
    const initial = inTerm.filter(isInitial);
    const seats = new Map<string, number>();
    for (const { m } of initial) seats.set(m.party, (seats.get(m.party) ?? 0) + 1);
    const rank = (party: string) => [-(seats.get(party) ?? 0), partyIndex.get(party) ?? Infinity];
    initial.sort((a, b) => {
      const [sa, pa] = rank(a.m.party);
      const [sb, pb] = rank(b.m.party);
      return sa - sb || pa - pb || a.m.name.localeCompare(b.m.name, 'bg') || a.i - b.i;
    });

    /* Who sits in each row, and until when. */
    const occupant: { m: CouncilMandate; end: number }[] = [];
    initial.forEach(({ m, i }, row) => {
      rows[i] = row;
      occupant[row] = { m, end: ms(m.value[1]) };
    });

    const later = inTerm.filter((x) => !isInitial(x)).sort((a, b) => ms(a.m.value[0]) - ms(b.m.value[0]) || a.i - b.i);
    for (const { m, i } of later) {
      const from = ms(m.value[0]);
      const free = (row: number) => occupant[row].end - SEAT_TOLERANCE_MS <= from;
      let row = m.replaces ? occupant.findIndex((o, r) => o.m.fullName === m.replaces && free(r)) : -1;
      if (row < 0) row = occupant.findIndex((o, r) => o.m.party === m.party && free(r));
      if (row < 0) row = occupant.findIndex((_, r) => free(r));
      if (row < 0) row = occupant.length;
      rows[i] = row;
      occupant[row] = { m, end: ms(m.value[1]) };
    }
  }
  return rows;
}

/** How many people the file holds, counting each name once. */
export function peopleCount(data: CouncillorsData): number {
  return new Set(data.councillors.map((m) => m.fullName)).size;
}

/* How many mandates are among these, a person's four years on one council
   counting once: someone who gave the seat up and got it back in the same
   council has two bars and one mandate. */
function mandateCount(mandates: readonly CouncilMandate[]): number {
  return new Set(mandates.map((m) => `${m.fullName}|${m.term}`)).size;
}

/** The parties with a seat at any time, each with the mandates won on its
    lists: the most first, and in the file's order where they are equal. */
export function partyLegend(data: CouncillorsData): { party: CouncilParty; mandates: number }[] {
  return data.parties
    .map((party) => ({ party, mandates: mandateCount(data.councillors.filter((m) => m.party === party.id)) }))
    .filter((x) => x.mandates > 0)
    .sort((a, b) => b.mandates - a.mandates);
}

/** How many mandates moved to the independents. */
export function independentCount(data: CouncillorsData): number {
  return mandateCount(data.councillors.filter((m) => m.independent));
}

/** The status the tooltip and the card print beside the party, and whose
    first letter is the bar's badge: „Независим от 08.02.2024 г.“. */
export function independentStatus(m: CouncilMandate): string | undefined {
  if (!m.independent) return undefined;
  const from = m.independent.from;
  const word = isWoman(m.fullName) ? 'независима' : 'независим';
  return from ? `${word} от ${dayMonthYear(from)}` : word;
}

/** The council groups with any members, each with how many mandates moved to it. */
export function groupLegend(data: CouncillorsData): { group: CouncilGroup; mandates: number }[] {
  return (data.groups ?? [])
    .map((group) => ({ group, mandates: mandateCount(data.councillors.filter((m) => m.group?.id === group.id)) }))
    .filter((x) => x.mandates > 0);
}

/** One chip of the legend over the chart. `id` is what `focus` takes: a
    party's id, a council group's with `GROUP_FOCUS_PREFIX`, or
    `INDEPENDENT_FOCUS`. The independents have no colour of their own: their
    chip carries the chart's striped mark instead. */
export interface LegendChip {
  id: string;
  name: string;
  mandates: number;
  color?: string;
}

/** The whole legend in one list: the parties by their mandates, then the
    groups formed in the council, then the independents. */
export function legendChips(data: CouncillorsData): LegendChip[] {
  const independents = independentCount(data);
  return [
    ...partyLegend(data).map(({ party, mandates }) => ({ id: party.id, name: party.name, color: party.color, mandates })),
    ...groupLegend(data).map(({ group, mandates }) => ({
      id: GROUP_FOCUS_PREFIX + group.id,
      name: `Група „${group.name}“`,
      color: group.color,
      mandates,
    })),
    ...(independents ? [{ id: INDEPENDENT_FOCUS, name: 'Независими', mandates: independents }] : []),
  ];
}

/** Whether a chip of the legend (`LegendChip.id`) lights a mandate: the
    independents' every mandate that moved to them, a group's those that moved
    to it, a party's those won on its list, moved or not. */
export function chipHolds(chip: string, m: Pick<CouncilMandate, 'party' | 'group' | 'independent'>): boolean {
  if (chip === INDEPENDENT_FOCUS) return !!m.independent;
  if (chip.startsWith(GROUP_FOCUS_PREFIX)) return m.group?.id === chip.slice(GROUP_FOCUS_PREFIX.length);
  return m.party === chip;
}

/** The legend folded to one row shows its first `fit` chips. A chip pressed
    while the legend was open may lie past them: it is brought to the front,
    so what the chart is lit by is never out of sight. A chip already in the
    row stays where it is — it must not move from under the pointer that
    pressed it, which a second press lets go. */
export function pinChip(chips: readonly LegendChip[], fit: number, focus: string | null): readonly LegendChip[] {
  const at = focus === null ? -1 : chips.findIndex((c) => c.id === focus);
  return at < fit ? chips : [chips[at], ...chips.slice(0, at), ...chips.slice(at + 1)];
}

const dayMonthYear = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)} г.`;

/** The status of a mandate that moved — to the independents, else to another
    council group: „Спаси София от 24.04.2025 г.“, its first letter the badge. */
export function moveStatus(m: CouncilMandate, groups: readonly CouncilGroup[] = []): string | undefined {
  const independent = independentStatus(m);
  if (independent || !m.group) return independent;
  const group = groups.find((g) => g.id === m.group!.id);
  return group ? `${group.name} от ${dayMonthYear(m.group.from)}` : undefined;
}

/** A colour washed towards white, by default as much as the bars out of focus are. */
export function fade(hex: string, by = 0.78): string {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * by);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(mix);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/* The bar's name as series.ts sets it (13px Sofia Sans, 6px past the 4px
   accent), but in its dark ink and clipped to a move's solid part: a group's
   colour is light enough for the white name to fade where it runs over it, so
   that stretch of the name is painted again, dark, letter for letter over the
   white. Shown only where series.ts shows the name at all. */
const LABEL_FONT = '13px "Sofia Sans"';
const labelWidths = new Map<string, number>();
function darkLabel(bar: { label: string; from: number }, api: any, lane: number, box: any, part: any): any {
  const barStart = api.coord([bar.from, lane])[0];
  const visibleStart = Math.max(barStart, box.x);
  const visibleEnd = Math.min(part.x + part.width, box.x + box.width);
  const laneHeight = api.size([0, 1])[1] * 0.8;
  let width = labelWidths.get(bar.label);
  if (width === undefined) {
    width = echarts.format.getTextRect(bar.label, LABEL_FONT).width;
    labelWidths.set(bar.label, width);
  }
  const accent = 4;
  if (visibleEnd - visibleStart <= width + accent + 16 || visibleEnd - barStart < 60 || laneHeight < 12) return null;
  const x = visibleStart + accent + 6;
  if (x + width <= part.x) return null;
  return {
    type: 'text',
    z2: 6,
    clipPath: { type: 'rect', shape: { x: part.x, y: part.y, width: part.width, height: part.height } },
    style: {
      text: bar.label,
      x,
      y: api.coord([bar.from, lane])[1],
      fill: '#1e293b',
      fontFamily: 'Sofia Sans',
      fontSize: 13,
      textAlign: 'left',
      textVerticalAlign: 'middle',
    },
  };
}

/* Diagonal stripes over a bar: white for the time its councillor sat as an
   independent. Drawn at device resolution and scaled back, as the main
   chart's hatch is, and kept thin enough for the name to read through. */
const stripeCache = new Map<string, any>();
export function stripes(color: string): any {
  const dpr = typeof window === 'undefined' ? 1 : Math.max(1, Math.round(window.devicePixelRatio || 1));
  const key = `${color}|${dpr}`;
  const cached = stripeCache.get(key);
  if (cached) return cached;
  const size = 6;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.strokeStyle = color;
  ctx.lineWidth = color === INDEPENDENT_STRIPE ? 1.6 : 2;
  ctx.beginPath();
  ctx.moveTo(0, size);
  ctx.lineTo(size, 0);
  ctx.moveTo(-1, 1);
  ctx.lineTo(1, -1);
  ctx.moveTo(size - 1, size + 1);
  ctx.lineTo(size + 1, size - 1);
  ctx.stroke();
  const pattern = { image: canvas, repeat: 'repeat', scaleX: 1 / dpr, scaleY: 1 / dpr };
  stripeCache.set(key, pattern);
  return pattern;
}

/** The chart's height for the data: the mayors' row where there is one, a row
    a seat, plus the axis. */
export function councillorsChartHeight(data: CouncillorsData, mayors: CouncilMayors | null = null): number {
  const rows = Math.max(0, ...seatRows(data)) + 1 + mayorRows(data, mayors);
  return GRID_TOP_PX + rows * COUNCIL_ROW_PX + GRID_BOTTOM_PX;
}

/* The rows over the seats: the mayors' and an empty one under it, which keeps
   the mayors apart from the seats (the chart has no names of rows to tell
   them), or none. */
const mayorRows = (data: CouncillorsData, mayors: CouncilMayors | null) => (mayorTenures(data, mayors).length ? MAYOR_ROWS : 0);
const MAYOR_ROWS = 2;

/** One person in the name search over the councillors. */
export interface CouncillorHit {
  /** The key the picks are kept by: two people never share it. */
  fullName: string;
  /** Given and family name, as the bars carry it. */
  name: string;
  /** The years they sat, back-to-back councils joined: „2003 – 2019“,
      „1995 – 1999, 2011 – 2015“. */
  years: string;
  /** How many councils they sat on. */
  terms: number;
  /** The colour of the list of their latest mandate. */
  color: string;
}

/**
 * The councillors a name search answers: every word typed is in the three
 * names, in any order (`textMatchesQuery`, the timeline's own rule), so
 * „иванов петър“ finds Петър Атанасов Иванов. One hit a person, however many
 * councils they sat on, in the alphabet's order.
 */
export function councillorHits(data: CouncillorsData, query: string): CouncillorHit[] {
  const q = query.trim().toLocaleLowerCase('bg');
  if (!q) return [];
  const parties = new Map(data.parties.map((p) => [p.id, p]));
  const termOrder = [...data.terms].sort((a, b) => a.value[0].localeCompare(b.value[0]));
  const byName = new Map<string, CouncilMandate[]>();
  for (const m of data.councillors) {
    if (!textMatchesQuery(m.fullName, q)) continue;
    byName.set(m.fullName, [...(byName.get(m.fullName) ?? []), m]);
  }
  return [...byName]
    .map(([fullName, mandates]) => {
      const latest = mandates.reduce((a, b) => (b.value[0] > a.value[0] ? b : a));
      const terms = termOrder.filter((t) => mandates.some((m) => m.term === t.id));
      return {
        fullName,
        name: latest.name,
        years: termSpans(terms),
        terms: terms.length,
        color: (parties.get(latest.party) ?? UNKNOWN_PARTY).color,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'bg') || a.fullName.localeCompare(b.fullName, 'bg'));
}

/** The years of these councils, back-to-back ones joined: „2003 – 2023“,
    „1995 – 1999, 2011 – 2015“. A council that starts the year the one
    before it ended continues it. */
function termSpans(terms: readonly CouncilTerm[]): string {
  const spans: [string, string][] = [];
  for (const t of terms) {
    const [from, to] = t.name.split(/\s*–\s*/);
    const last = spans[spans.length - 1];
    if (last && last[1] === from) last[1] = to;
    else spans.push([from, to]);
  }
  return spans.map(([from, to]) => `${from} – ${to}`).join(', ');
}

/** What the card says of a councillor's whole time on the council, under the
    dates of the one mandate pressed: the time to the day, every mandate
    added up through the calendar as the total of the card's list of mandates
    is, the one still running up to today; and the councils, how many and
    which. The list itself prints years and months alone. */
export function councillorFacts(data: CouncillorsData, fullName: string): { label: string; value: string }[] {
  const own = data.councillors.filter((m) => m.fullName === fullName);
  const terms = [...data.terms].sort((a, b) => a.value[0].localeCompare(b.value[0])).filter((t) => own.some((m) => m.term === t.id));
  return [
    { label: 'Години в съвета', value: fullDuration(sumDurations(own.map((m) => [ms(m.value[0]), ms(m.value[1])] as const))) },
    { label: 'Мандати', value: `${terms.length} · ${termSpans(terms)}` },
  ];
}

/**
 * A mandate step by step, for its card: the list it was won on, then each
 * move, to the independents or to another council group, from its day. A
 * step's days run to the next move or the mandate's end (today while it
 * runs); a list left on the very first day has none of its own, and nor has
 * a move whose day the council does not give. Each step's share of the
 * mandate is the length of its part of the card's strip, drawn as the bar
 * is: none at all where a day is not known.
 */
export function mandateSteps(m: CouncilMandate, data: Pick<CouncillorsData, 'parties' | 'terms' | 'groups'>): MandateStep[] {
  const party = data.parties.find((p) => p.id === m.party) ?? UNKNOWN_PARTY;
  const term = data.terms.find((t) => t.id === m.term);
  const female = isWoman(m.fullName);
  const moves: { step: Omit<MandateStep, 'when' | 'duration' | 'share'>; from: string | undefined }[] = [];
  const group = m.group && (data.groups ?? []).find((g) => g.id === m.group!.id);
  if (group && m.group) {
    const logo = partyLogo(GROUP_FOCUS_PREFIX + group.id);
    moves.push({
      step: { kind: 'group', name: group.name, color: group.color, ...(logo ? { logo } : {}), note: 'Група в общинския съвет' },
      from: m.group.from,
    });
  }
  if (m.independent) {
    moves.push({
      step: { kind: 'independent', name: female ? 'Независима' : 'Независим', color: party.color, note: '' },
      from: m.independent.from,
    });
  }
  /* A move without a day last: it came after the others, if they have one. */
  moves.sort((a, b) => (a.from ?? '9999').localeCompare(b.from ?? '9999'));

  /* Today read once, so that the shares of a running mandate add up to it. */
  const now = Date.now();
  const at = (iso: string | null) => (iso === null ? now : ms(iso));
  const whole = at(m.value[1]) - at(m.value[0]);
  const span = (from: string | undefined, to: string | null | undefined) => {
    if (!from || to === undefined) return { when: '', duration: '', share: null };
    if (to !== null && to <= from) return { when: '', duration: '', share: 0 };
    return {
      when: `${humanDate(from)} — ${to === null ? 'до днес' : humanDate(to)}`,
      duration: monthsDuration(durationParts(from, to)),
      share: whole > 0 ? (at(to) - at(from)) / whole : 0,
    };
  };
  const logo = partyLogo(party.id);
  const elected = `Избран${female ? 'а' : ''} от листата „${m.list}“${term ? ` на изборите на ${humanDate(term.election)}` : ''}`;
  /* Where a move has no day, the list's step ends no one knows when. */
  const end = (i: number) => (i < moves.length ? moves[i].from : m.value[1]);
  return [
    { kind: 'list' as const, name: party.name, color: party.color, ...(logo ? { logo } : {}), note: elected, ...span(m.value[0], end(0)) },
    ...moves.map(({ step, from }, i) => ({ ...step, ...span(from, end(i + 1)) })),
  ];
}

/* What a mandate's card prints over the name: the list's party and the council's years,
   without „СОС“, which the page is all about. */
function mandateOffice(party: CouncilParty, term: CouncilTerm | undefined): string {
  return [party.name, term?.name ?? ''].filter(Boolean).join(' · ');
}

/** The heading of the councillor's mandates in the card's list of offices. */
export const COUNCIL_MANDATES_HEADING = 'Общински съвет';

/**
 * A councillor's mandates, earliest first, for the card's list of offices:
 * the party and the council as the bar's card prints them, its days, and the
 * colour of the list it was won on, never faded. The row is found by the id of
 * the bar (`council|<three names>|<start>`), the series and index being the
 * timeline's. The open card's mandate, `selected`, is marked; that of the
 * rest of the term past a running one marks the running one.
 */
export function councillorMandateRows(data: CouncillorsData, fullName: string, selected: string | null): RelatedTenureRow[] {
  const parties = new Map(data.parties.map((p) => [p.id, p]));
  const terms = new Map(data.terms.map((t) => [t.id, t]));
  return data.councillors
    .filter((m) => m.fullName === fullName)
    .sort((a, b) => a.value[0].localeCompare(b.value[0]))
    .map((m) => {
      const party = parties.get(m.party) ?? UNKNOWN_PARTY;
      const id = `council|${m.fullName}|${m.value[0]}`;
      return {
        seriesId: COUNCILLORS_SERIES_ID,
        dataIndex: -1,
        id,
        role: mandateOffice(party, terms.get(m.term)),
        from: ms(m.value[0]),
        to: ms(m.value[1]),
        color: party.color,
        isCurrent: id === selected || (m.value[1] === null && selected === `council|${m.fullName}|мандат`),
        heading: COUNCIL_MANDATES_HEADING,
      };
    });
}

/** How far down the chart, in px from its top, the highest row of any of
    these councillors starts; `null` if none of them is in the data. */
export function councillorRowTop(data: CouncillorsData, fullNames: readonly string[], mayors: CouncilMayors | null = null): number | null {
  const names = new Set(fullNames);
  const rows = seatRows(data).filter((_, i) => names.has(data.councillors[i].fullName));
  return rows.length ? GRID_TOP_PX + (Math.min(...rows) + mayorRows(data, mayors)) * COUNCIL_ROW_PX : null;
}

const YEAR_MS = 365.25 * 24 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

/**
 * How long each person sat on the council, in whole years: every mandate's
 * length summed, the one still running up to today, then rounded. Rounded
 * rather than cut, so a full term counts as four even where it is a few weeks
 * short (1995–1999 ends in mid-October). Keyed by `fullName`.
 */
export function yearsInCouncil(data: CouncillorsData): Map<string, number> {
  const total = new Map<string, number>();
  for (const m of data.councillors) total.set(m.fullName, (total.get(m.fullName) ?? 0) + (ms(m.value[1]) - ms(m.value[0])) / YEAR_MS);
  return new Map([...total].map(([name, years]) => [name, Math.round(years)]));
}

/* What covers a bar from the day of a move: white stripes for the independents
   (`color` null), a council group's own colour, solid. */
interface Move {
  from: number;
  to: number;
  color: string | null;
  /** The name the bar prints and where it starts. */
  label: string;
  barFrom: number;
  /** The bar still runs: its right end is square. */
  ongoing: boolean;
}

/* The part of a bar after a move, with the name dark over a solid one. */
function movedPart(move: Move, params: any, api: any): any[] {
  const lane = api.value(V.lane);
  const start = api.coord([move.from, lane]);
  const end = api.coord([move.to, lane]);
  const height = api.size([0, 1])[1] * 0.8;
  const box = { x: params.coordSys.x, y: params.coordSys.y, width: params.coordSys.width, height: params.coordSys.height };
  const shape = echarts.graphic.clipRectByRect({ x: start[0], y: start[1] - height / 2, width: end[0] - start[0], height }, box);
  if (!shape) return [];
  /* Square at its start, which lies inside the bar; at its end the bar's own
     corner, rounded where the mandate ended and square where it still runs
     (`pastR` in series.ts), so no corner of the bar beneath shows past it. */
  const endR = move.ongoing ? 0 : 3;
  const rect = { type: 'rect', silent: true, shape: { ...shape, r: [0, endR, endR, 0] }, z2: 3 };
  if (move.color === null) return [{ ...rect, style: { fill: stripes(INDEPENDENT_STRIPE) }, emphasisDisabled: true }];
  /* Dimmed by a paler colour and not by its opacity: the list's colour, on the
     bar beneath, would show through. */
  const solid = { ...rect, style: { fill: move.color }, blur: { style: { fill: fade(move.color, 1 - DIMMED), opacity: 1 } } };
  const text = darkLabel({ label: move.label, from: move.barFrom }, api, lane, box, shape);
  return text ? [solid, { ...text, silent: true }] : [solid];
}

/* A bar's parts, each told how it looks while the hover is on another's. */
function dimmable(el: any): any {
  if (el.children) return { ...el, children: el.children.map(dimmable) };
  return { ...el, blur: el.blur ?? { style: { opacity: (el.style?.opacity ?? 1) * DIMMED } } };
}

/** A range of whole years in the council, both ends included. */
export interface YearsRange {
  min: number;
  max: number;
}

/** The part of the time axis in view, in per cent of it, as ECharts' dataZoom gives it. */
export interface ZoomWindow {
  start: number;
  end: number;
}

export const FULL_WINDOW: ZoomWindow = { start: 0, end: 100 };

/** The window the council's charts open on, in per cent of an axis from
    `min` to `max` (ms): from `from` (the axis' start without it) to a day
    past the end of the council that sits today, `term`. The axis runs on
    to the end of the councils the elections still to come will elect, an
    empty stretch to scroll to rather than to open on; the day more keeps
    the mandate's last day in view. Without a sitting council, to the
    axis' end. */
export function openingWindow(min: number, max: number, term: Pick<Term, 'value'> | undefined, from = min): ZoomWindow {
  const span = max - min;
  if (span <= 0) return FULL_WINDOW;
  const percent = (t: number) => Math.min(100, Math.max(0, ((t - min) / span) * 100));
  const end = term?.value[1] ? percent(ms(term.value[1]) + DAY_MS) : 100;
  return { start: Math.min(percent(from), end), end };
}

/** The window, if it holds `from`–`to` (ms, on an axis from `min` to `max`);
    else the window widened just enough to hold it, and no further than the
    axis: a question that lights a bar out of view brings it into view
    without losing what the reader had in view. */
export function windowHolding(window: ZoomWindow, min: number, max: number, from: number, to: number): ZoomWindow {
  const span = max - min;
  if (span <= 0) return window;
  const percent = (t: number) => ((t - min) / span) * 100;
  const start = Math.max(0, Math.min(window.start, percent(from)));
  const end = Math.min(100, Math.max(window.end, percent(to)));
  return start === window.start && end === window.end ? window : { start, end };
}

/**
 * The councillors' chart: the mayors over the seats, a bar a mandate in its
 * party's colour, a row a seat, and a line at each council's first sitting.
 */
export function councillorsChart(
  data: CouncillorsData,
  people: readonly PersonPhoto[] = [],
  focus: string | null = null,
  /* The years in view: read off the chart in per cent, or the days a link or
     the reader's last visit kept; the opening window without it. */
  window: ZoomWindow | DayWindow | null = null,
  picked: readonly string[] = [],
  years: YearsRange | null = null,
  /* Whether the hover dims the rest, as it does unless told not to. */
  hoverDim = true,
  /* The mayors' row; none without it. */
  mayors: CouncilMayors | null = null,
  /* What a question of „Познаваш ли СОС“ lights; nothing without it. */
  question: MandateMatcher | null = null,
  /* The local elections events.json expects (`upcomingElections`), drawn
     as dashed lines as on the timeline, with the council the next of them
     elects; none without them. */
  elections: readonly TimelineEvent[] = [],
  /* The id of the bar whose card is open, here or in the committees' chart:
     drawn raised, ringed and shadowed as on the timeline, the person's other
     bars with the firmer outline of the rest of a career. */
  selected: string | null = null
): any {
  /* The mayors' row first, an empty one, and the seats under them. */
  const tenures = mayorTenures(data, mayors);
  const offset = tenures.length ? MAYOR_ROWS : 0;
  const rows = seatRows(data).map((row) => row + offset);
  const parties = new Map(data.parties.map((p) => [p.id, p]));
  const terms = new Map(data.terms.map((t) => [t.id, t]));
  const rowCount = Math.max(offset, ...rows) + 1;
  const term = runningCouncilTerm(data);
  /* The councils the elections will elect, by name over the empty years. */
  const expected = expectedCouncils(term, elections);

  /* buildGanttChart lays out groups of bars; a group a seat keeps each seat
     in its own row. The group's name only keys the row — the bars carry the
     party and the council as their group (see below). */
  const groups = Array.from({ length: rowCount }, (_, row) => ({
    name: `място ${row + 1}`,
    items: [] as any[],
    badgeStatuses: [] as string[],
    /* Carries the bar of whoever holds the seat on past today, to the end of the term. */
    mandate: term ? [term] : [],
  }));
  const mayorAt = new Map<string, (typeof tenures)[number]>();
  if (offset) {
    /* The mayor's own term, carried on past today as on the timeline. */
    groups[0] = { name: MAYOR_GROUP, items: [], badgeStatuses: [], mandate: mayors?.mandate ?? [] };
  }
  const byId = new Map<string, CouncilMandate>();
  const holders = new Map<string, CouncilMandate>();
  const councilGroups = data.groups ?? [];
  /* People picked in the name search light their own bars and fade the
     rest, as a party pressed in the legend does; the page keeps the two
     apart, so only one of them is ever set. */
  const pickedNames = new Set(picked);
  /* The years in the council narrow whatever else is lit: a filter over the
     party, the picks and the pressed bar alike. */
  const yearsOf = years ? yearsInCouncil(data) : null;
  const inYears = (m: CouncilMandate) => {
    const y = yearsOf?.get(m.fullName);
    return !years || (y !== undefined && y >= years.min && y <= years.max);
  };
  /* A question that lights any bar here takes over from all of these, the
     years too, and lights its bars alone; the reader's choices are not
     touched, and are back as they were once it is let go. One that holds no
     bar of this chart is no question to it: the chart stays as it is. */
  const asked = question && data.councillors.some(question) ? question : null;
  const inFocus = (m: CouncilMandate) => (asked ? asked(m) : inYears(m) && lit(m));
  const lit = (m: CouncilMandate) => (pickedNames.size ? pickedNames.has(m.fullName) : focus === null || chipHolds(focus, m));
  /* A mayor is lit as a councillor of their party would be: by the party's
     chip, or by a pick of their name; never by the years in the council,
     where they never sat, nor by a group's chip or the independents', nor by
     a question, which speaks of the councillors. */
  const mayorLit = (fullName: string, party: string | undefined) =>
    !asked && !years && (pickedNames.size ? pickedNames.has(fullName) : focus === null || (party !== undefined && party === focus));
  for (const tenure of offset ? tenures : []) {
    const { item, fullName, party } = tenure;
    const color = (party ?? UNKNOWN_PARTY).color;
    const description = mayorPartyText(tenure);
    groups[0].items.push({
      name: item.name,
      value: item.value,
      color: mayorLit(fullName, party?.id) ? color : fade(color),
      ...(description ? { description } : {}),
      comment: item.comment,
      sources: item.sources,
    });
    mayorAt.set(`${MAYOR_GROUP}|${item.name}|${item.value[0]}`, tenure);
  }
  /* What covers a mandate's bar from the day of a move. */
  const moves = new Map<CouncilMandate, Move>();
  data.councillors.forEach((m, i) => {
    const party = parties.get(m.party) ?? UNKNOWN_PARTY;
    const status = moveStatus(m, councilGroups);
    /* A move to the independents puts „Н“ in a disc at the bar's start
       (buildGanttChart's `badgeStatuses`) and, in focus, stripes the part from
       its day in white. A move to another council group has no badge: the
       part from its day is that group's colour, solid, which says enough;
       the tooltip and the card still name the group and the day. */
    if (status && m.independent) groups[rows[i]].badgeStatuses.push(status);
    const bar = { label: m.name, barFrom: ms(m.value[0]), to: ms(m.value[1]), ongoing: m.value[1] === null };
    if (inFocus(m) && m.independent?.from) {
      moves.set(m, { ...bar, from: ms(m.independent.from), color: null });
    } else if (inFocus(m) && m.group && !m.independent) {
      const group = councilGroups.find((g) => g.id === m.group!.id);
      if (group) moves.set(m, { ...bar, from: ms(m.group.from), color: group.color });
    }
    groups[rows[i]].items.push({
      name: m.name,
      value: m.value,
      color: inFocus(m) ? party.color : fade(party.color),
      ...(status ? { status } : {}),
      description: `Избран${isWoman(m.fullName) ? 'а' : ''} от листата на ${m.list}`,
      comment: m.comment,
      sources: m.sources,
    });
    byId.set(`${groups[rows[i]].name}|${m.name}|${m.value[0]}`, m);
    /* Who holds the seat today, by the id buildGanttChart gives the rest of their term. */
    if (term && m.value[1] === null) holders.set(`${groups[rows[i]].name}|мандат|${term.value[0]}`, m);
  });

  const series = buildGanttChart(groups, 0, 10, COUNCILLORS_SERIES_ID, people);
  const photos = indexPeople(people);
  /* The rest of the term past a bar that still runs: in the colour the bar
     ends in (the group's, after a move to one), and by its councillor's name,
     so that a press lights their bars. */
  const restOfTerm = (item: GanttItem) => {
    const { content } = item;
    const m = holders.get(content.id);
    if (!m) return undefined;
    const group = inFocus(m) && !m.independent ? councilGroups.find((g) => g.id === m.group?.id) : undefined;
    if (group) item.itemStyle = { color: group.color };
    content.id = `council|${m.fullName}|мандат`;
    content.name = 'Мандат';
    const council = terms.get(m.term);
    content.group = council ? `СОС ${council.name}` : '';
    return m;
  };
  /* By a bar's number: the person's other bars, which a hover on it keeps lit,
     and the move that covers the end of it. */
  const barsOf = new Map<string, number[]>();
  const personAt: string[] = [];
  const moveAt: (Move | undefined)[] = [];
  const own = (i: number, { fullName }: { fullName: string }) => {
    personAt[i] = fullName;
    barsOf.set(fullName, [...(barsOf.get(fullName) ?? []), i]);
  };
  /* The mayor who holds the office today, whose term the row carries on. */
  const mayorNow = tenures.find((t) => t.item.value[1] === null);
  /* The row keys out, the party and the council in: the tooltip and the card
     print `group` over the name. */
  series.data.forEach((item: GanttItem, i: number) => {
    /* The mayors' bars by the ids of the committees' chart, whose mayors' row
       they are (`committees.ts`): a press on one lights the same mayor there. */
    if (item.content.group === MAYOR_GROUP) {
      const { content } = item;
      if (content.type === 'mandate') {
        if (!mayorNow) return;
        own(i, mayorNow);
        content.id = `committee||term|${mayorNow.fullName}|${mayorNow.item.value[0]}`;
        content.name = 'Мандат';
        return;
      }
      const tenure = mayorAt.get(content.id);
      if (!tenure) return;
      own(i, tenure);
      content.id = `committee||chair|${tenure.fullName}|${ms(tenure.item.value[0])}`;
      content.title = tenure.fullName;
      content.photo = councillorPhoto(photos, { name: tenure.item.name, fullName: tenure.fullName });
      return;
    }
    if (item.content.type === 'mandate') {
      const holder = restOfTerm(item);
      if (holder) own(i, holder);
      return;
    }
    const m = byId.get(item.content.id);
    if (!m) return;
    own(i, m);
    moveAt[i] = moves.get(m);
    const party = parties.get(m.party) ?? UNKNOWN_PARTY;
    const term = terms.get(m.term);
    item.content.id = `council|${m.fullName}|${m.value[0]}`;
    item.content.group = mandateOffice(party, term);
    item.content.title = m.fullName;
    /* buildGanttChart looked the portrait up by the short name alone. */
    item.content.photo = councillorPhoto(photos, m);
    /* The status rides on every moved bar, badged or not: the series keeps
       only a badged one's, and a move to a group has no badge. */
    const moved = moveStatus(m, councilGroups);
    if (moved) item.content.status = moved;
    item.content.facts = councillorFacts(data, m.fullName);
    item.content.steps = mandateSteps(m, data);
  });

  /* The open card's bar, and the rest of the term past it where it still
     runs, which is the same mandate. */
  const person = selected === null ? null : (personAt[series.data.findIndex((item: GanttItem) => item.content.id === selected)] ?? null);
  const restOf = selected?.endsWith('|мандат') ? selected.slice(0, -'|мандат'.length) : null;
  if (person !== null) {
    series.data.forEach((item: GanttItem, i: number) => {
      if (personAt[i] !== person) return;
      const { id, type } = item.content;
      const pressed = id === selected || (restOf !== null && type !== 'mandate' && item.value[V.ongoing] === 1 && id.startsWith(`${restOf}|`));
      item.value[V.sel] = pressed ? SEL_SELECTED : SEL_RELATED;
    });
  }

  /* The axis runs from the first mayor's first day (Александър Каракачанов,
     1990), or, without a mayor before it, from the day before the first
     council's first sitting, to the end of the last council, sitting,
     expected to sit after the elections still to come, or past, or of the
     mayor's term, or to the last of the elections, or to today, whichever is
     the latest: no room on either side, so the bars take the page's whole
     width. A day before the sitting, not on it: ECharts leaves out a mark
     line that falls on the axis' very edge, and with it the first council's
     name. */
  const firstSitting = data.terms.map((t) => t.value[0]).sort()[0];
  const firstMayor = Math.min(...(offset ? tenures.map((t) => ms(t.item.value[0])) : []));
  const min = firstSitting ? new Date(Math.min(ms(firstSitting) - DAY_MS, firstMayor)) : undefined;
  const mayorTerm = offset ? runningTerm(mayors?.mandate, Date.now()) : undefined;
  const max = new Date(
    Math.max(
      Date.now(),
      ...[...data.terms, ...(term ? [term] : []), ...(mayorTerm ? [mayorTerm] : []), ...expected].map((t) => ms(t.value[1])),
      ...elections.map((e) => ms(e.date))
    )
  );
  /* The chart opens on the councils, from the day before the first sitting
     of 1995 to a day past the end of the council that sits today; the slider
     and the wheel reach the mayors before it, back to 1990, and the councils
     still to be elected. */
  const opensFrom = firstSitting ? ms(firstSitting) - DAY_MS : undefined;
  const kept = window && min ? percentWindow(window, min.getTime(), max.getTime()) : null;
  const view = kept ?? (min ? openingWindow(min.getTime(), max.getTime(), term, opensFrom) : FULL_WINDOW);
  /* A question's bars out of view widen it, from the earliest start to the
     latest end, a mandate that still runs ending today. */
  const asks = asked ? data.councillors.filter(asked) : [];
  const zoom =
    asks.length && min
      ? windowHolding(view, min.getTime(), max.getTime(), Math.min(...asks.map((m) => ms(m.value[0]))), Math.max(...asks.map((m) => ms(m.value[1]))))
      : view;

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
    /* A little room at both ends, so the first and the last bars do not
       touch the page's edge. */
    grid: { top: GRID_TOP_PX, bottom: GRID_BOTTOM_PX, left: SIDE_PX, right: SIDE_PX, outerBoundsMode: 'none' },
    /* `filterMode: 'none'`: a bar out of view is drawn as nothing but keeps its
       number, which the hover's list of a person's bars goes by. */
    dataZoom: [
      /* The wheel with Ctrl, all the page lets through to the chart
         (`ctrl-wheel.ts`), zooms the years; a drag moves them. */
      {
        type: 'inside',
        xAxisIndex: 0,
        filterMode: 'none',
        zoomOnMouseWheel: true,
        moveOnMouseWheel: false,
        ...zoom,
      },
      /* A scroll bar under the years, for those who do not know Ctrl and the
         wheel: its ends narrow the window, its middle moves it. Dark on grey,
         as the roles slider of the timeline (`chart.ts`). */
      {
        type: 'slider',
        xAxisIndex: 0,
        ...zoom,
        filterMode: 'none',
        left: SIDE_PX,
        right: SIDE_PX,
        bottom: SLIDER_BOTTOM_PX,
        height: SLIDER_HEIGHT_PX,
        showDataShadow: false,
        brushSelect: false,
        backgroundColor: 'rgba(15, 17, 21, 0.08)',
        borderColor: 'transparent',
        fillerColor: 'rgba(15, 17, 21, 0.22)',
        handleStyle: { color: '#0f1115', borderColor: '#0f1115' },
        moveHandleSize: 0,
        /* No dates beside the ends: at the page's edges they would be cut,
           and the years over the slider already say where the window is. */
        showDetail: false,
      },
    ],
    xAxis: {
      type: 'time',
      min,
      max,
      splitLine: { show: true, lineStyle: { color: '#eef0f3' } },
      axisLine: { lineStyle: { color: '#e5e7eb' } },
      axisTick: { lineStyle: { color: '#d1d5db' } },
      axisLabel: { hideOverlap: true, fontFamily: 'Sofia Sans', fontSize: 11.5, color: '#6b7280' },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: buildGanttCategories(groups).labels,
      show: false,
    },
    series: [
      {
        ...series,
        z: 2,
        renderItem: (params: any, api: any) => {
          const i = params.dataIndex;
          const bar: any = series.renderItem(params, api);
          if (!bar) return null;
          /* Over the bar's fill but under its name and badge (z2 5 and up in
             series.ts). */
          const move = moveAt[i];
          const el = move ? { ...bar, children: [...bar.children, ...movedPart(move, params, api)] } : bar;
          /* Without a `focus` a bar has no others to blur: the dimming turned off. */
          return hoverDim ? { ...dimmable(el), focus: barsOf.get(personAt[i]) ?? [i], blurScope: 'series' } : el;
        },
      },
      {
        type: 'custom',
        id: TERMS_SERIES_ID,
        silent: true,
        z: 2,
        renderItem: () => null,
        /* Each council's name over the grid, at its first sitting. No line
           down the chart: the bars of one council already end where the
           next one's begin. Here and not among the bars, which a hover dims. */
        markLine: {
          silent: true,
          symbol: 'none',
          animation: false,
          lineStyle: { color: 'transparent', width: 1 },
          label: {
            /* The y axis runs top-down, so a line starts at the top: the
               name sits over the grid, level, in the room left for it. */
            position: 'start',
            distance: 4,
            /* From the line rightwards rather than centred on it: the first
               line is the grid's left edge, and a centred name would be cut
               there. */
            align: 'left',
            fontFamily: 'Sofia Sans',
            fontSize: 12,
            fontWeight: 700,
            color: '#334155',
            formatter: (p: any) => p.name,
          },
          /* And the councils still to be elected, paler. */
          data: [
            ...data.terms.map((t) => ({ name: t.name, xAxis: t.value[0] })),
            ...expected.map((c) => ({ name: c.name, xAxis: c.value[0], label: EXPECTED_COUNCIL_LABEL })),
          ],
        },
      },
      buildCurrentDateRule(NOW_SERIES_ID),
      electionLineSeries(ELECTION_SERIES_ID, elections),
    ],
  };
}
