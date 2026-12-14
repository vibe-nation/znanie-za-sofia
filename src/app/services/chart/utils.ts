import { buildCurrentDateLine, buildGanttChart, buildMarkLine, buildMarkLineHalo } from './series';
import { GanttContent, GanttItem, GanttValue, SEL_DIMMED, SEL_NONE, SEL_RELATED, SEL_SELECTED, SelState, V } from './content';
import { selectedEventColor } from './event-styles';
import { sectionKeyOf } from '../role-order';

const LANE_OVERLAP_TOLERANCE_MS = 10 * 24 * 3600 * 1000;

export function assignLanes(items: any[]): number[] {
  const lanes: number[] = new Array(items.length).fill(0);
  const laneEnds: number[] = [];

  const sorted = items.map((item, idx) => ({ idx, from: +new Date(item.value[0]) })).sort((a, b) => a.from - b.from);

  sorted.forEach(({ idx }) => {
    const range = items[idx].value;
    const from = +new Date(range[0]);
    let assignedLane = -1;
    for (let l = 0; l < laneEnds.length; l++) {
      if (from >= laneEnds[l] - LANE_OVERLAP_TOLERANCE_MS) {
        assignedLane = l;
        break;
      }
    }
    const to = range[1] === null ? +new Date() : +new Date(range[1]);
    if (assignedLane === -1) {
      assignedLane = laneEnds.length;
      laneEnds.push(to);
    } else {
      laneEnds[assignedLane] = to;
    }
    lanes[idx] = assignedLane;
  });

  return lanes;
}

export const TAG_HEADER_PREFIX = '\x01';

/* Bucket order is the order each tag first appears in `groups`, so the caller's
   array is the complete description of row order — that is what lets the reader
   drag institutions around (services/role-order.ts). The untagged bucket is
   just another bucket, keyed ''; it emits no header. Every tag stays contiguous,
   which `tagAt` and the row separators (`buildRowSeparators`) both rely on. */
export function groupsByTag(groups: any[]): { groups: any[]; tagAt: Map<number, string> } {
  const byTag = new Map<string, any[]>();
  groups.forEach((g: any) => {
    const tag = sectionKeyOf(g);
    if (!byTag.has(tag)) byTag.set(tag, []);
    byTag.get(tag)!.push(g);
  });
  const sorted: any[] = [];
  const tagAt = new Map<number, string>();
  byTag.forEach((bucket, tag) => {
    if (tag) tagAt.set(sorted.length, tag);
    sorted.push(...bucket);
  });
  return { groups: sorted, tagAt };
}

/* Taxonomy headers come back wrapped in the `tag` rich-text style declared on
   the axis in chart.ts; an extra lane of the row above renders blank. The
   rows named in `strong` — the boards of „Топлофикация София“ whose card is
   pressed in the band above the chart — are wrapped in its `strong` style. */
export function ganttAxisLabelFormatter(strong: ReadonlySet<string> = new Set()) {
  return (value: string) => {
    if (typeof value !== 'string') return value ?? '';
    if (value.startsWith('\0')) return '';
    if (value.startsWith(TAG_HEADER_PREFIX)) return `{tag|${value.slice(1)}}`;
    if (strong.has(value)) return `{strong|${value}}`;
    return value;
  };
}

/** Whether two sets hold the same members, whatever their order. */
export function sameMembers<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
  return a.size === b.size && [...a].every((member) => b.has(member));
}

/* The patch that re-bolds the roles' row labels in place, without the full
   rebuild: the roles axis is the first y axis, and an option merged by index
   reaches it with `[rolesAxisLabels(strong)]`. */
export function rolesAxisLabels(strong: ReadonlySet<string>) {
  return { axisLabel: { formatter: ganttAxisLabelFormatter(strong) } };
}

export function buildGanttCategories(groups: any[]): { labels: string[]; isGroupStart: boolean[] } {
  const { groups: sorted, tagAt } = groupsByTag(groups);
  const labels: string[] = [];
  const isGroupStart: boolean[] = [];
  sorted.forEach((group: any, groupIdx: number) => {
    const header = tagAt.get(groupIdx);
    if (header !== undefined) {
      labels.push(TAG_HEADER_PREFIX + header);
      isGroupStart.push(true);
    }
    const items = group.items ?? [];
    const lanes = items.length ? assignLanes(items) : [];
    const totalLanes = items.length ? Math.max(...lanes) + 1 : 1;
    for (let l = 0; l < totalLanes; l++) {
      labels.push(l === 0 ? group.name : '\0' + group.name);
      isGroupStart.push(l === 0);
    }
  });
  return { labels, isGroupStart };
}

export function needsDarkText(hex: string, opacity: number): boolean {
  if (!hex || hex[0] !== '#' || hex.length < 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const br = r * opacity + 255 * (1 - opacity);
  const bg = g * opacity + 255 * (1 - opacity);
  const bb = b * opacity + 255 * (1 - opacity);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin(br) + 0.7152 * lin(bg) + 0.0722 * lin(bb);
  return 1.05 / (L + 0.05) < 3.0;
}

export function buildSeries(gantt: any, verticalLine: any) {
  const series: any = [];
  const axisIndices = Array.from(new Set<number>(gantt.map((g: any) => g.index ?? 0)));

  axisIndices.forEach((idx) => {
    series.push(buildCurrentDateLine(idx));
  });

  verticalLine.forEach((item: any) => {
    const idx = item.axisIndex ?? 0;
    series.push(buildMarkLineHalo(idx, idx, markLineHaloId(`line-${idx}`)));
    series.push(buildMarkLine(item.items, false, idx, idx, item.id, `line-${idx}`, item.meta?.style, item.name));
  });

  gantt.forEach((item: any, idx: number) => {
    series.push(buildGanttChart(item.data, item.index ?? 0, item.z ?? 0, item.id ?? `gantt-${idx}`, item.people ?? [], item.colors));
  });

  return [...series];
}

const NO_PERSONS: ReadonlySet<string> = new Set();

/** One gantt series as the page holds it: its id and its data items. The
    helpers below read these and hand back the same shape, which is what one
    `setOption` sends — the page never reads the option back out of ECharts. */
export interface GanttSeriesData {
  id: string;
  data: GanttItem[];
}

function isGanttSeries(id: string | undefined): boolean {
  return !!id?.startsWith('gantt-');
}

/* A copy of a bar's tuple with its two selection slots rewritten — the only
   slots anything outside `buildGanttChart` ever changes. */
function withSelection(value: GanttValue, sel: SelState, dim: number): GanttValue {
  const next: GanttValue = [...value];
  next[V.sel] = sel;
  next[V.dim] = dim;
  return next;
}

/* The bar in state `sel` at `dim` — the same object when it already is. That
   is what lets a series none of whose bars changed come back as the same
   array, and the caller skip sending it. */
function withState(item: GanttItem, sel: SelState, dim: number): GanttItem {
  if (item.value[V.sel] === sel && item.value[V.dim] === dim) return item;
  return { ...item, value: withSelection(item.value, sel, dim) };
}

/* `series` with every gantt entry's bars passed through `state`. An entry
   none of whose bars changed keeps its data array, so `===` on it tells the
   caller there is nothing to send. */
function mapGanttSeries(series: readonly GanttSeriesData[], state: (item: GanttItem, seriesId: string, index: number) => GanttItem): GanttSeriesData[] {
  return series.map((s) => {
    if (!isGanttSeries(s.id)) return s;
    let changed = false;
    const data = s.data.map((item, index) => {
      const next = state(item, s.id, index);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? { id: s.id, data } : s;
  });
}

/**
 * Whose bar this is: its `name` (the group is the office). Bars that belong
 * to no one return '': an institutional mandate, whose `name` is empty, and a
 * bar of a row of bodies (`people: false`), whose name is the body's — the
 * owner of „Топлофикация София“, the council's largest group. Two of those
 * with one name are two stretches of time, not one person's offices, so a
 * click on one neither lights the other nor lists it under „Длъжности“.
 */
export function personOf(item: GanttItem | undefined): string {
  if (item?.content?.people === false) return '';
  return item?.content?.name ?? item?.name ?? '';
}

/**
 * Whether a pick keeps this bar lit: its person is picked. The one rule behind
 * both `dimGanttSeries` and the click highlight, so a pick survives a click on
 * someone else's bar. The person is in `name` or `group` depending on the
 * grid, and a picked name is never an office, so both are tested.
 */
function litByPick(item: GanttItem, selectedPersons: ReadonlySet<string>): boolean {
  const name = item.content?.name ?? item.name ?? '';
  const group = item.content?.group ?? '';
  return selectedPersons.has(name) || selectedPersons.has(group);
}

/**
 * The picks' dimming (`litByPick`): the picked people's bars at `SEL_NONE`,
 * everyone else's at `SEL_DIMMED` and `dimOpacity`.
 *
 * An empty filter is not a special case: nobody is lit, so every bar dims to
 * `dimOpacity` exactly as the unmatched ones do under a filter. That is what
 * gives the slider something to move when the reader has selected nothing —
 * and at 100% it is invisible, since `renderItem` reads `value[V.dim]` only
 * for `SEL_DIMMED` and multiplying by 1 changes no pixel.
 */
export function dimGanttSeries(series: readonly GanttSeriesData[], selectedPersons: ReadonlySet<string>, dimOpacity = 1): GanttSeriesData[] {
  return mapGanttSeries(series, (item) => {
    const sel = litByPick(item, selectedPersons) ? SEL_NONE : SEL_DIMMED;
    return withState(item, sel, sel === SEL_DIMMED ? dimOpacity : 1);
  });
}

/**
 * Lights the clicked bar and every other bar of the same person — the other
 * offices they held — while the rest of the grids dims. The clicked bar keeps `SEL_SELECTED` and the rest of the
 * career gets `SEL_RELATED`, which `renderItem` draws just as brightly but
 * without the ring: a whole career can be a dozen bars, and the reader still
 * has to see which one they clicked.
 *
 * The people picked from a search stay as they were, `SEL_NONE`: a click
 * elsewhere adds a selection, it does not take the picks away.
 *
 * The companions are found by an **exact** name match, never a fuzzy one: the
 * dataset holds Илко and Росен Желязков, Александър and Георги Николов, and a
 * looser match would light one person's career under another's name.
 */
export function highlightGanttSeries(
  series: readonly GanttSeriesData[],
  targetSeriesId: string,
  targetDataIndex: number,
  dimOpacity = 1,
  selectedPersons: ReadonlySet<string> = NO_PERSONS
): GanttSeriesData[] {
  const target = series.find((s) => s.id === targetSeriesId)?.data[targetDataIndex];
  const person = personOf(target);
  return mapGanttSeries(series, (item, seriesId, index) => {
    const isTarget = seriesId === targetSeriesId && index === targetDataIndex;
    const isCompanion = person !== '' && personOf(item) === person;
    const sel = isTarget ? SEL_SELECTED : isCompanion ? SEL_RELATED : litByPick(item, selectedPersons) ? SEL_NONE : SEL_DIMMED;
    return withState(item, sel, sel === SEL_DIMMED ? dimOpacity : 1);
  });
}

/**
 * Lights the bars a statement over the chart names (`Highlight`), as its
 * `lit` test picks them out, each raised and ringed as a clicked bar is: the
 * statement is about every one of them alike, and none is the one the reader
 * clicked. The rest dims; the people picked from a search stay as they were,
 * `SEL_NONE`, as under a click.
 */
export function lightGanttSeries(
  series: readonly GanttSeriesData[],
  lit: (content: GanttContent) => boolean,
  dimOpacity = 1,
  selectedPersons: ReadonlySet<string> = NO_PERSONS
): GanttSeriesData[] {
  return mapGanttSeries(series, (item) => {
    const sel = item.content && lit(item.content) ? SEL_SELECTED : litByPick(item, selectedPersons) ? SEL_NONE : SEL_DIMMED;
    return withState(item, sel, sel === SEL_DIMMED ? dimOpacity : 1);
  });
}

/** One other bar belonging to the same person as the selected one — a role/tenure
 *  the detail panel can list and jump back to. */
export interface RelatedTenureRow {
  seriesId: string;
  dataIndex: number;
  /** The office: the bar's group. */
  role: string;
  from: number;
  to: number;
  /** Matches the bar's own fill so the row reads as the same career thread. */
  color: string;
  isCurrent: boolean;
  /** The bar's content id, by which the councillors' page finds its card:
      its two charts rebuild their series as the reader opens committees, so
      a series and an index would not hold. */
  id?: string;
  /** The part of the list the row stands in, printed over the first of its
      rows: the council's mandates, the committees' posts. None on the
      timeline, whose list is one. */
  heading?: string;
  /** Left out of the total in the heading: a post in a committee runs inside
      a mandate in the council, which the total already counts. */
  uncounted?: true;
}

/**
 * Every office across both grids held by the same person as
 * `(targetSeriesId, targetDataIndex)`, chronologically — the data the detail
 * panel's "Длъжности" list renders. Same exact-name matching as
 * `highlightGanttSeries`, so the two never disagree about who "the same person" is.
 *
 * One office can reach the list twice — the same tenure on two grids — so the
 * list folds rows of one office and one span back into one, rather than print
 * and count the same tenure twice.
 */
export function relatedTenuresIn(series: readonly GanttSeriesData[], targetSeriesId: string, targetDataIndex: number): RelatedTenureRow[] {
  const target = series.find((s) => s.id === targetSeriesId)?.data[targetDataIndex];
  const person = personOf(target);
  if (!person) return [];

  /* Keyed by office and exact span, so the two copies of one tenure collapse
     while genuinely concurrent offices (a minister who is also deputy PM) stay
     two rows. The clicked bar wins the slot, so the row the reader came from is
     the one marked current. */
  const byTenure = new Map<string, RelatedTenureRow>();
  for (const s of series) {
    if (!isGanttSeries(s.id)) continue;
    s.data.forEach((item, idx) => {
      if (personOf(item) !== person) return;
      const role = item.content.group;

      const row: RelatedTenureRow = {
        seriesId: s.id,
        dataIndex: idx,
        role,
        from: item.content.from,
        to: item.content.to,
        color: item.itemStyle?.color ?? '#64748b',
        isCurrent: s.id === targetSeriesId && idx === targetDataIndex,
      };

      const key = `${role}|${row.from}|${row.to}`;
      if (!byTenure.has(key) || row.isCurrent) byTenure.set(key, row);
    });
  }

  return [...byTenure.values()].sort((a, b) => a.from - b.from);
}

/** A bar found by its person, addressed the way the chart's selection is. */
export interface TenureRef {
  seriesId: string;
  dataIndex: number;
  content: GanttContent;
}

/**
 * The bar where `person`'s latest tenure starts, on either grid — the one the
 * divider's person token opens when clicked. Exact name, like `relatedTenuresIn`:
 * the person is who the reader picked from the roster, and a looser match would
 * open a namesake's card. `null` when the chart holds no bar of theirs, which
 * with the roles filter on is not unusual.
 */
export function latestTenureIn(series: readonly GanttSeriesData[], person: string): TenureRef | null {
  if (!person) return null;
  let latest: TenureRef | null = null;
  for (const s of series) {
    if (!isGanttSeries(s.id)) continue;
    s.data.forEach((item, idx) => {
      if (personOf(item) !== person) return;
      if (!latest || (item.content?.from ?? -Infinity) > (latest.content?.from ?? -Infinity)) {
        latest = { seriesId: s.id, dataIndex: idx, content: item.content };
      }
    });
  }
  return latest;
}

/**
 * The names of the roles.json groups holding a tenure of `person` — the rows
 * the roles filter has to have on before their bars can be shown. Input order,
 * each group once; exact match on `items[].name`.
 */
export function groupsOfPerson(groups: readonly any[], person: string): string[] {
  if (!person) return [];
  return groups.filter((group) => Array.isArray(group?.items) && group.items.some((item: any) => item?.name === person)).map((group) => group.name);
}

/* The width of a lit event line: a search hit, a lit person's, and — through
   the markLine's emphasis state, see `buildMarkLine` — a hovered one. */
export const MARK_LINE_EMPHASIS_WIDTH = 3;

/* The selected line is a pixel wider than the lines lit around it, hovered or
   not. */
export const MARK_LINE_SELECTED_WIDTH = 4;

export function markLineHaloId(lineSeriesId: string) {
  return `${lineSeriesId}-halo`;
}

/* A canvas line has no stroke, so the 1px white rim around an emphasised event
   line is a second, wider white line drawn beneath it — in the halo series, out
   of the way of the interactive one. The rim is always solid: zrender scales a
   `dashed` pattern with the line width, so a dashed rim 2px wider than its
   line dashes out of step with it and leaves white flecks across the gaps. */
function haloFor(item: any) {
  return rimFor(item, '#fff', MARK_LINE_EMPHASIS_WIDTH + 2);
}

/* The clicked line alone gets a 2px black stroke in place of the white rim, so
   that among several lit lines (a person's events, say, lit by the search) the one the card is open for is told apart. */
function strokeFor(item: any) {
  return rimFor(item, '#000', MARK_LINE_SELECTED_WIDTH + 4);
}

function rimFor(item: any, color: string, width: number) {
  const base = item.content?.lineStyle ?? item.lineStyle ?? {};
  return {
    xAxis: item.xAxis,
    label: { show: false },
    lineStyle: {
      ...base,
      type: 'solid',
      color,
      width,
    },
  };
}

const NO_NAMES: ReadonlySet<string> = new Set();

/** The lines drawn lit: the selected one and `alsoLit` — the search hits and
    the picked people's. The lines slider's live paint leaves exactly these
    alone, as `paintEventLineData` thickens exactly these. */
export function emphasisedLineNames(selectedName: string | null, alsoLit: ReadonlySet<string> = NO_NAMES): Set<string> {
  return new Set([...alsoLit, ...(selectedName === null ? [] : [selectedName])]);
}

/** The line the reader just closed, given the selection the previous repaint
    drew and the one this repaint draws: the old line when the selection went
    from a line to none, else none. Moving from one line to another names
    nothing — the reader's eye is on the new one. */
export function closedLine(paintedSelection: string | null, selection: string | null): string | null {
  return selection === null ? paintedSelection : null;
}

/** What one repaint of the event lines sends: the lines themselves, and the
    rims the halo series draws under the emphasised ones. */
export interface EventLinePaint {
  lines: any[];
  rims: any[];
}

/* The selected line and the search hits get the same treatment — thickened
   line plus a rim, white for a hit and black for the selected line, no glow: a
   coloured shadow painted over the halo would only smear it. `alsoLit` carries the lines the header search
   lists while the reader types, emphasised the same way: a search hit is a
   line to look at, exactly like a selected one, and the chart has one way of
   saying so. A hover is not painted here at all: ECharts thickens the line
   under the cursor through the markLine's emphasis state (`buildMarkLine`),
   which costs no setOption — this repaint re-renders every series on the
   chart, 25 ms per call, and a hover in and out used to send two.
   Every other line is drawn at `restOpacity` — the toolbar's lines track,
   which the page resolves by whether anything is lit, so a search, a pick or
   an open card fade the rest of the lines the way they fade the bars. Every
   line is restyled from its base (`content.lineStyle`) on every call, so a
   line never keeps a width or opacity it was given earlier. */
export function paintEventLineData(
  lineData: readonly any[],
  selectedName: string | null,
  alsoLit: ReadonlySet<string> = NO_NAMES,
  restOpacity = 1
): EventLinePaint {
  const emphasised = emphasisedLineNames(selectedName, alsoLit);

  const lines = lineData.map((d: any) => {
    const base = { ...(d.content?.lineStyle ?? d.lineStyle ?? {}) };
    if (!emphasised.has(d.name)) return { ...d, lineStyle: { ...base, opacity: restOpacity } };
    if (d.name === selectedName) {
      const color = selectedEventColor(base.color);
      /* Its own emphasis: the markLine-wide one would thin it under the cursor,
         and with no colour there ECharts would lift this one further still. */
      return {
        ...d,
        lineStyle: { ...base, color, width: MARK_LINE_SELECTED_WIDTH, opacity: 1 },
        emphasis: { lineStyle: { color, width: MARK_LINE_SELECTED_WIDTH } },
      };
    }
    return { ...d, lineStyle: { ...base, width: MARK_LINE_EMPHASIS_WIDTH, opacity: 1 } };
  });

  const rims = lines.filter((d: any) => emphasised.has(d.name)).map((d: any) => (d.name === selectedName ? strokeFor(d) : haloFor(d)));

  return { lines, rims };
}

/** The event lines as their copy under the lines draws them
    (`buildEventLineEcho`): without a word over any, as the word „Избори“ of
    the expected elections stands over the roles' grid alone, and would fall
    on the years under the lines. */
export function echoLineData(lines: readonly any[]): any[] {
  return lines.map((d) => (d?.label?.show ? { ...d, label: { show: false } } : d));
}

/* The vacant-office grey of series.ts, as r, g, b: what a colour this cannot
   read falls back to. */
const FALLBACK_RGB: readonly [number, number, number] = [100, 116, 139];

/* `#rgb` or `#rrggbb` to `rgba(r, g, b, alpha)`. Anything else — an `rgb()`
   string, a named colour, an empty one — gets the neutral grey rather than a
   throw: this runs inside `renderItem`, where one odd colour in the data would
   otherwise blank the whole series. */
export function hexToRgba(hex: string, alpha = 1) {
  const digits = (hex ?? '').trim().replace(/^#/, '');
  const full = digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits;
  const [r, g, b] = /^[0-9a-f]{6}$/i.test(full) ? [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) : FALLBACK_RGB;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
