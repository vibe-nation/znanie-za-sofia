import { buildGanttChart, buildRowSeparators } from './series';
import { TAG_HEADER_PREFIX, buildGanttCategories } from './utils';
import { GanttItem, V } from './content';
import { PersonPhoto, exactNameKey, indexPeople } from '../person-photo';
import type { Source } from '../../models';

/* public/data/toplofikacia-cases.json: the criminal cases around the 2006
   affair of „Топлофикация София“, for the office-holders who were accused —
   when each held the post, was held in custody or in prison, and how each
   case moved from the investigation through the courts. */

/** What a bar is a stretch of — an office, an investigation, a trial, time
    in custody or in prison — under one colour on the chart. */
export interface CasePhase {
  id: string;
  name: string;
  color: string;
}

/** One stretch of a row. */
export interface CaseItem {
  /** `CasePhase.id`. */
  phase: string;
  /** Painted inside the bar: the post, the court („СГС“), „арест“. */
  name: string;
  /** The end is `null` while the stretch still runs. */
  value: [string, string | null];
  /** The end is not the stretch's real end but the last day a source
      confirms it: nobody found how it closed. Drawn with a „?“ after it,
      never as a bar that runs to today. */
  openEnd?: true;
  description?: string;
  comment?: string;
  sources?: Source[];
}

/** A row under a person: the offices, the time deprived of liberty, or one case. */
export interface CaseRow {
  label: string;
  /** A case's charge in a sentence; the card of a bar without a description
      of its own shows it. */
  description?: string;
  /** How a case ended („оправдан“, „3 г. затвор“), written after its last
      bar. Absent while the case runs: an accused is not yet a convict. */
  outcome?: string;
  items: CaseItem[];
}

export interface CasePerson {
  /** As in persons.json, for the portrait. */
  name: string;
  rows: CaseRow[];
}

export interface CasesData {
  phases: CasePhase[];
  people: CasePerson[];
}

export const CASES_SERIES_ID = 'gantt-cases';
export const OUTCOMES_SERIES_ID = 'case-outcomes';
/** After a row whose last bar is `openEnd`. */
export const UNKNOWN_END_TEXT = '?';
export const CASE_ROW_PX = 26;
const GRID_TOP_PX = 26;
const GRID_BOTTOM_PX = 24;
const GRID_LEFT_MIN_PX = 120;
export const GRID_RIGHT_PX = 12;
const AXIS_LABEL_MARGIN_PX = 8;
const AXIS_FONT_PX = 14;
const UNKNOWN_PHASE_COLOR = '#9ca3af';
/* Splits a row's key into its label and its person: two people both have a
   row „Длъжност“, and `buildGanttChart` tells rows apart by name alone. */
const ROW_KEY_SEPARATOR = '\x02';
const DAY_MS = 24 * 3600 * 1000;

const rowKey = (person: CasePerson, row: CaseRow) => `${row.label}${ROW_KEY_SEPARATOR}${person.name}`;
const barId = (person: string, label: string, start: string) => `case|${person}|${label}|${start}`;

/**
 * The file as groups for `buildGanttChart`: a group a row, under its person
 * as the header (`tag`, see `groupsByTag`), each bar in its phase's colour.
 */
export function caseGroups(data: CasesData): any[] {
  const colors = new Map(data.phases.map((p) => [p.id, p.color]));
  return data.people.flatMap((person) =>
    person.rows.map((row) => ({
      name: rowKey(person, row),
      tag: [person.name],
      items: row.items.map((item) => ({
        name: item.name,
        value: item.value,
        color: colors.get(item.phase) ?? UNKNOWN_PHASE_COLOR,
        description: item.description ?? row.description,
        comment: item.comment,
        sources: item.sources,
      })),
    }))
  );
}

/** A category of the y axis as its label: a person's header in the `tag`
    style, nothing for a row's extra lane, else the row's label without the
    person that keys it. */
export function caseAxisLabel(value: string): string {
  if (typeof value !== 'string' || value.startsWith('\0')) return '';
  if (value.startsWith(TAG_HEADER_PREFIX)) return `{tag|${value.slice(1)}}`;
  return value.split(ROW_KEY_SEPARATOR)[0];
}

/**
 * What is written after each row's last bar, as `[lane, at, text]`: the
 * case's outcome, or „?“ when nobody found how its last stretch closed.
 * Nothing after a row that still runs — its bar already reaches today — nor
 * after a closed row with no outcome to tell (an office).
 */
export function rowOutcomes(data: CasesData, items: readonly GanttItem[]): [lane: number, at: number, text: string][] {
  const laneOf = new Map(items.map((item) => [item.content.id, item.value[V.lane]]));
  const out: [number, number, string][] = [];
  for (const person of data.people) {
    for (const row of person.rows) {
      if (!row.items.length || row.items.some((item) => item.value[1] === null)) continue;
      const last = row.items.reduce((a, b) => (b.value[1]! > a.value[1]! ? b : a));
      const text = row.outcome ?? (last.openEnd ? UNKNOWN_END_TEXT : '');
      const lane = laneOf.get(barId(person.name, row.label, last.value[0]));
      if (text && lane !== undefined) out.push([lane, Date.parse(last.value[1]!), text]);
    }
  }
  return out;
}

/** The chart's height for the data: a lane a row (two where bars overlap),
    one a person's header, plus the axis. */
export function casesChartHeight(data: CasesData): number {
  return GRID_TOP_PX + buildGanttCategories(caseGroups(data)).labels.length * CASE_ROW_PX + GRID_BOTTOM_PX;
}

/* The room the row labels need at the left, measured in the bold the
   headers are drawn in. Without a document (the build's prerender) there is
   nothing to measure with, and nothing drawn either. */
function gridLeft(labels: readonly string[]): number {
  if (typeof document === 'undefined') return GRID_LEFT_MIN_PX;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return GRID_LEFT_MIN_PX;
  ctx.font = `700 ${AXIS_FONT_PX}px "Sofia Sans"`;
  const widest = Math.max(0, ...labels.map((label) => ctx.measureText(caseAxisLabel(label).replace(/^\{tag\||\}$/g, '')).width));
  return Math.max(GRID_LEFT_MIN_PX, Math.ceil(widest) + 2 * AXIS_LABEL_MARGIN_PX);
}

/**
 * The cases' chart: under each person a row for the offices, one for the
 * time in custody and in prison, and one a case, whose bars are its
 * investigation and its courts and whose outcome is written after them.
 */
export function casesChart(data: CasesData, people: readonly PersonPhoto[] = []): any {
  const groups = caseGroups(data);
  const { labels, isGroupStart } = buildGanttCategories(groups);
  const byName = indexPeople(people);

  /* The bars as `buildGanttChart` names them, back to their person and row. */
  const owner = new Map<string, { person: CasePerson; row: CaseRow; item: CaseItem }>();
  for (const person of data.people)
    for (const row of person.rows) for (const item of row.items) owner.set(`${rowKey(person, row)}|${item.name}|${item.value[0]}`, { person, row, item });

  const series = buildGanttChart(groups, 0, 10, CASES_SERIES_ID, people);
  /* The row key out; the person, the row and the person's portrait in: the
     tooltip and the card print `group` over the bar's name. */
  series.data.forEach((bar: GanttItem) => {
    const o = owner.get(bar.content.id);
    if (!o) return;
    bar.content.id = barId(o.person.name, o.row.label, o.item.value[0]);
    bar.content.group = `${o.person.name} · ${o.row.label}`;
    bar.content.photo = byName.get(exactNameKey(o.person.name))?.photo;
  });

  const starts = data.people.flatMap((p) => p.rows.flatMap((r) => r.items.map((i) => Date.parse(i.value[0]))));
  const min = starts.length ? new Date(Math.min(...starts) - 180 * DAY_MS) : undefined;
  const max = new Date(Date.now() + 365 * DAY_MS);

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
    grid: { top: GRID_TOP_PX, bottom: GRID_BOTTOM_PX, left: gridLeft(labels), right: GRID_RIGHT_PX, outerBoundsMode: 'none' },
    /* On any turn of the wheel the page lets through to the chart, the ones with Ctrl (`ctrl-wheel.ts`). */
    dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'weakFilter', zoomOnMouseWheel: true, moveOnMouseWheel: false }],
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
      data: labels,
      axisTick: { show: false },
      axisLine: { show: false },
      splitLine: { show: false },
      axisPointer: { show: false },
      axisLabel: {
        fontFamily: 'Sofia Sans',
        fontSize: AXIS_FONT_PX,
        color: '#1f2937',
        margin: AXIS_LABEL_MARGIN_PX,
        interval: 0,
        rich: { tag: { fontFamily: 'Sofia Sans', fontWeight: 700, fontSize: AXIS_FONT_PX, color: '#0f1115' } },
        formatter: caseAxisLabel,
      },
    },
    series: [
      buildRowSeparators(isGroupStart, 0),
      { ...series, z: 2 },
      {
        type: 'custom',
        id: OUTCOMES_SERIES_ID,
        /* Text only, out of the pointer's way: the bars answer hover and click. */
        silent: true,
        z: 2,
        data: rowOutcomes(data, series.data),
        encode: { x: 1, y: 0 },
        renderItem: (params: any, api: any) => {
          const [x, y] = api.coord([api.value(1), api.value(0)]);
          const { x: left, width } = params.coordSys;
          /* A row scrolled out at either side takes its outcome with it. */
          if (x < left || x > left + width) return null;
          return {
            type: 'text',
            x: x + 6,
            y,
            style: { text: api.value(2), fill: '#334155', font: '700 12px "Sofia Sans"', verticalAlign: 'middle' },
          };
        },
      },
    ],
  };
}
