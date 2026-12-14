import moment from 'moment';
import { ganttAxisLabelFormatter, TAG_HEADER_PREFIX } from './utils';
import type { TimelinePeriod } from '../../models';
import { buildPeriodSeries } from './periods';
import { buildCurrentDateLine, buildEventLineEcho, buildRowSeparators, escapeHtml } from './series';
import { LEGEND_GAP_PX, splitLineName } from './lines-legend';
import { MoneyView, changeSuffix, displayValue, formatLabel, formatNumber, unitSuffix } from './money';
import { VALUE_AXIS_INDEX, timeWindow, valueAxes, valueAxesReach, valueAxisLayout, valueAxisOf } from './value-axes';

const BG_MONTHS = ['януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];

const AXIS_LABEL_FONT_PX = 14;
const AXIS_LABEL_FONT_FAMILY = 'Sofia Sans';
const AXIS_LABEL_BOLD_WEIGHT = 700;
const AXIS_LEFT_GUTTER = 16;
const AXIS_LEFT_MIN = 120;

function measureMaxLabelWidth(labels: string[]): number {
  if (!labels.length || typeof document === 'undefined') return 0;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return 0;
  /* Measured bold: the taxonomy headers render bold, and the gutter has to
     hold the widest label or it is cut off at the chart's left edge. */
  ctx.font = `${AXIS_LABEL_BOLD_WEIGHT} ${AXIS_LABEL_FONT_PX}px "${AXIS_LABEL_FONT_FAMILY}"`;
  let max = 0;
  for (const label of labels) {
    if (!label || label.startsWith('\0') || label.startsWith(TAG_HEADER_PREFIX)) continue;
    const w = ctx.measureText(label).width;
    if (w > max) max = w;
  }
  return Math.ceil(max);
}

export const ROLES_MAX_VISIBLE_ROWS = 40;
/* The room the x-axis labels take below the grid: the axis line, the 8px
   label margin and the 11.5px text. The scroll rail's `bottom` in
   styles.scss is the same number — change both together. */
export const XAXIS_LABELS_PX = 20;
/* The y-axis labels' inset from the axis line (ECharts' default). */
const AXIS_LABEL_MARGIN = 8;
/* Room above the grid for the word „Избори“ over the lines of the expected
   elections (`electionLabel`), as on the council's charts. The scroll rail's
   `top` matches it. */
const ROLES_GRID_TOP_PX = 20;
export const ROLES_SLIDER_RIGHT_PX = 12;
export const ROLES_SLIDER_WIDTH_PX = 16;
export const ROLES_SLIDER_ID = 'roles-slider';
export const XAXIS_ZOOM_ID = 'xaxis-zoom';
/* The series the page draws, by id: the roles grid, and the event lines —
   `buildSeries` names those `line-{axisIndex}`, and the page has one axis. */
export const ROLES_SERIES_ID = 'gantt-roles';

/* The lines' grid under the roles: the air above it, and the height it takes
   when the chart's box is not measured yet. */
const LINES_GRID_FALLBACK_PX = 200;
const LINES_GAP_PX = 16;

/** The room the lines take at the chart's bottom — their grid, the air above
 *  it and the dates under it — which the roles' grid and the scroll rail end
 *  at. The two grids split what a chart `height` px tall leaves them in half. */
export function linesBlockPx(height: number | null): number {
  const grid = height ? Math.max(0, Math.floor((height - ROLES_GRID_TOP_PX - LINES_GAP_PX - XAXIS_LABELS_PX) / 2)) : LINES_GRID_FALLBACK_PX;
  return grid + LINES_GAP_PX + XAXIS_LABELS_PX;
}

/** One line of `public/data/charts.json`: a value at a date, each from a source. */
export interface LineChart {
  id: string;
  name: string;
  unit: string;
  color?: string;
  comment?: string;
  /** For a line that crosses zero, the side where the company stands well: a
   *  profit is good above zero, while a gap of current liabilities over current
   *  assets is good below it. The area between the line and zero is then
   *  shaded green on that side and red on the other. */
  goodSide?: 'above' | 'below';
  /** `note` is what happened at that point, for a year whose change the
   *  figure alone does not explain: a debt that fell because it was moved to
   *  another creditor, not because it was paid. The card shows it under the
   *  reading; the line's `comment` stays for how the figures were taken. */
  /* A point's source is a report by default, and the card names the line's
     group as its publisher; a figure taken from an article names its own
     `media` and the article's `date`. `page` is the page of the PDF file, which
     the link opens on; `printedPage` is the number printed on that page, which
     the card names, set where the two differ: a report filed with the
     auditor's pages in front of it numbers its statements from 1 again. `quote`
     is the report's own words for the figure, which the card prints under it. */
  points: {
    date: string;
    value: number;
    note?: string;
    source?: { name: string; link: string[]; page?: number; printedPage?: number; quote?: string; media?: string; date?: string };
  }[];
}

/** The series id a charts.json line is drawn under. */
export const lineSeriesId = (lineId: string) => `chart-${lineId}`;

/** The series id of the stretch a statement over the chart draws out on a line (`LitStretch`). */
export const litLineSeriesId = (lineId: string) => `chart-${lineId}-lit`;

/** A stretch of a line a statement over the chart speaks of: its points from `from` to `to`, ISO days, both included. */
export interface LitStretch {
  lineId: string;
  from: string;
  to: string;
}

/* Pink, as a marker pen: no line of charts.json has it, so it reads as a mark
   over the line and not as another line. Not violet: here violet is ПП–ДБ's
   colour in the roles grid and the colour of the line of the working-capital
   gap, and a statement lit over either would read as part of it. */
const LIT_STRETCH_COLOR = '#ec4899';

/** The points of `line` that the stretches name, in the reader's money, for
    its lit series; empty when none is lit. ISO days compare as text. */
export function litLineData(line: LineChart, lit: readonly LitStretch[], money: MoneyView): any[] {
  const own = lit.filter((stretch) => stretch.lineId === line.id);
  return line.points
    .filter((p) => own.some((stretch) => p.date >= stretch.from && p.date <= stretch.to))
    .map((p) => [p.date, displayValue(line, p.value, money)]);
}

/** A clicked point, which the card shows and the line marks. */
export interface LinePick {
  lineId: string;
  index: number;
}

/* The line's points in the reader's money, the picked one filled and larger
   than the hollow points around it. */
export function lineSeriesData(line: LineChart, pick: LinePick | null, money: MoneyView): any[] {
  const color = line.color;
  return line.points.map((p, i) => {
    const value = [p.date, displayValue(line, p.value, money)];
    if (pick?.lineId === line.id && pick.index === i)
      return {
        value,
        symbol: 'circle',
        symbolSize: 12,
        itemStyle: { color, borderColor: '#ffffff', borderWidth: 2, shadowBlur: 6, shadowColor: 'rgba(15,17,21,0.25)' },
        z: 5,
      };
    /* The visual map that shades a line's sides of zero paints its points too,
       green and red; a point's own colour outranks it, and keeps the line one
       colour, which is what the legend and the tooltip name it by. */
    return line.goodSide ? { value, itemStyle: { color } } : value;
  });
}

/* The good and the bad side of zero. Light: the line's own colour runs over
   them, and the fills of two lines may overlap. */
const ZERO_SIDE_COLORS = { good: '#16a34a', bad: '#dc2626' } as const;
const ZERO_SIDE_FILL_OPACITY = 0.16;
const ZERO_LINE_COLOR = '#0f1115';
/* Far past any value the lines show, in any money. Each side gets a bounded
   piece out to it, besides the open one beyond: ECharts 6.1 builds the line's
   gradient from the bounded pieces only, and with none — just `lt: 0` and
   `gte: 0` — it reads a stop that is not there and stops drawing every line. */
const ZERO_SIDE_REACH = 1e12;

/** For each line with a good side of zero, a hidden visual map that colours
 *  the area between the line and zero by the side it lies on. ECharts turns
 *  the pieces into a gradient split at the zero level, wherever that stands. */
export function zeroSideVisualMaps(lines: readonly LineChart[]): any[] {
  return lines
    .filter((line) => line.goodSide)
    .map((line) => {
      const above = line.goodSide === 'above' ? ZERO_SIDE_COLORS.good : ZERO_SIDE_COLORS.bad;
      const below = line.goodSide === 'above' ? ZERO_SIDE_COLORS.bad : ZERO_SIDE_COLORS.good;
      return {
        id: `zero-side-${line.id}`,
        type: 'piecewise',
        show: false,
        seriesId: lineSeriesId(line.id),
        dimension: 1,
        pieces: [
          { lt: -ZERO_SIDE_REACH, color: below },
          { gte: -ZERO_SIDE_REACH, lt: 0, color: below },
          { gte: 0, lte: ZERO_SIDE_REACH, color: above },
          { gt: ZERO_SIDE_REACH, color: above },
        ],
      };
    });
}

/* Direction only, on every line: up is ochre and down is blue, since whether
   a rise is good differs by metric, and green or red would say that it is. */
const CHANGE_COLORS = {
  up: { text: '#b45309', band: '#fff4e5' },
  down: { text: '#1d4ed8', band: '#e8efff' },
} as const;

const signed = (value: number) => `${value > 0 ? '+' : ''}${formatNumber(value)}`;

/** The hover card of a line's point: the line's name
 *  and group, the amount large with its date, and its change on the point
 *  before in a band coloured by direction. */
export function pointTooltip(line: LineChart, index: number, money: MoneyView, marker = ''): string {
  const point = line.points[index];
  if (!point) return '';
  const { group, label } = splitLineName(line.name);
  const value = displayValue(line, point.value, money);
  const suffix = unitSuffix(line, money);
  const previous = line.points[index - 1];
  const change = previous ? value - displayValue(line, previous.value, money) : 0;
  const changePercent = previous && previous.value !== 0 ? ((point.value - previous.value) / Math.abs(previous.value)) * 100 : null;
  const direction = change > 0 ? 'up' : change < 0 ? 'down' : null;
  const band = direction
    ? `<div data-change="${direction}" style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-top:11px;padding:8px 14px 10px;background:${CHANGE_COLORS[direction].band};color:${CHANGE_COLORS[direction].text};font-variant-numeric:tabular-nums;">
          <div style="font-weight:700;"><span style="font-size:12px;">${direction === 'up' ? '▲' : '▼'}</span> ${signed(change)} ${escapeHtml(changeSuffix(line, money))}</div>
          ${changePercent === null ? '' : `<div style="font-weight:600;white-space:nowrap;">${signed(changePercent)}%</div>`}
        </div>`
    : '';
  const unit = suffix ? `<span style="font-size:16px;font-weight:600;color:#475569;margin-left:4px;">${escapeHtml(suffix)}</span>` : '';

  return `<div style="font-family:'Sofia Sans',sans-serif;max-width:420px;min-width:220px;padding:12px 0 ${direction ? 0 : 13}px;white-space:normal;word-wrap:break-word;line-height:1.3;">
      <div style="font-size:16px;font-weight:700;color:#0f1115;padding:0 14px;">${marker}${escapeHtml(label)}</div>
      ${group ? `<div style="font-size:15px;font-weight:500;color:#0f1115;margin-top:3px;padding:0 14px;">${escapeHtml(group)}</div>` : ''}
      <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-top:8px;padding:0 14px;">
        <div style="font-size:22px;font-weight:800;color:#0f1115;letter-spacing:-0.01em;font-variant-numeric:tabular-nums;">${formatNumber(value)}${unit}</div>
        <div style="font-size:15px;color:#0f1115;white-space:nowrap;">${moment(point.date).format('D MMM YYYY')}</div>
      </div>
      ${band}
    </div>`;
}

function lineSeries(lines: LineChart[], view: LinesView): any[] {
  return lines.flatMap((line) => [lineOf(line, view), litLineOf(line, view)]);
}

/* The stretch a statement draws out on the line: a broad pink band under
   the line through the points it names, and the points ringed in it. Named
   as its line, so the legend shows and hides the two together; silent, so
   the line's own points keep the pointer. Always there, empty while nothing
   is lit, so a statement lit or let go is one data update. */
function litLineOf(line: LineChart, view: LinesView): any {
  return {
    id: litLineSeriesId(line.id),
    name: line.name,
    type: 'line',
    xAxisIndex: 1,
    yAxisIndex: VALUE_AXIS_INDEX[valueAxisOf(line)],
    silent: true,
    z: 3,
    symbol: 'circle',
    symbolSize: 14,
    showSymbol: true,
    lineStyle: { width: 10, color: LIT_STRETCH_COLOR, opacity: 0.5, cap: 'round' },
    itemStyle: { color: LIT_STRETCH_COLOR, opacity: 0.5 },
    label: { show: false },
    tooltip: { show: false },
    data: litLineData(line, view.lit ?? [], view.money),
  };
}

function lineOf(line: LineChart, view: LinesView): any {
  return {
    id: lineSeriesId(line.id),
    name: line.name,
    type: 'line',
    xAxisIndex: 1,
    yAxisIndex: VALUE_AXIS_INDEX[valueAxisOf(line)],
    showSymbol: true,
    symbolSize: 7,
    /* Over the event lines' copy (z 3) and the period bands (z 1). */
    z: 4,
    cursor: 'pointer',
    lineStyle: { width: 2, color: line.color },
    itemStyle: { color: line.color },
    /* Filled to zero in the colours of `zeroSideVisualMaps`; no colour of its own. */
    ...(line.goodSide ? { areaStyle: { origin: 0, opacity: ZERO_SIDE_FILL_OPACITY } } : {}),
    /* The point under the cursor shows its number even with the labels off. */
    emphasis: { focus: 'series', lineStyle: { width: 3 }, label: { show: true } },
    label: {
      show: view.labels,
      position: 'top',
      fontFamily: 'Sofia Sans',
      fontSize: 13,
      color: '#1f2937',
      formatter: (params: any) => formatLabel(params.value[1]),
    },
    /* Lines run close together, and long figures reach their neighbours: what
       would collide is left out, and stays a hover away. */
    labelLayout: { hideOverlap: true },
    tooltip: {
      formatter: (params: any) => pointTooltip(line, params.dataIndex, view.money, params.marker),
    },
    data: lineSeriesData(line, view.pick, view.money),
  };
}

/** How the lines grid is shown: the lines switched off, the clicked point, and
 *  the width the legend column takes from the chart's right (0 while the
 *  legend runs under the chart). */
export interface LinesView {
  hidden: ReadonlySet<string>;
  pick: LinePick | null;
  legendRight: number;
  /** The money the lines are stated in. */
  money: MoneyView;
  /** Whether each point shows its number. */
  labels: boolean;
  /** The chart's height in px, which the two grids share equally; null before it is measured. */
  height: number | null;
  /** The stretches a statement over the chart has lit; none when absent. */
  lit?: readonly LitStretch[];
}

const NO_LINES_VIEW: LinesView = {
  hidden: new Set(),
  pick: null,
  legendRight: 0,
  money: { currency: 'EUR', magnitude: 1_000_000_000 },
  labels: false,
  height: null,
};
/* The grids' right margin: room for the roles slider and its 40px rail, and
   with the legend beside them a little air past the rail. Without the slider
   — the roles all fit — the legend stands closer. */
const GRID_RIGHT_PX = 72;
const GRID_RIGHT_BESIDE_LEGEND_PX = 48;

/** The grids' right margin in the chart's box, with the legend column
 *  `legendRight` px wide beside them (0 while it runs under), and the roles
 *  slider between them or not. */
export const gridRightPx = (legendRight: number, slider: boolean): number => {
  if (!legendRight) return GRID_RIGHT_PX;
  return legendRight + (slider ? GRID_RIGHT_BESIDE_LEGEND_PX : LEGEND_GAP_PX);
};

export const EVENT_LINE_SERIES_ID = 'line-0';
/** The event lines' copy in the lines' grid — see `buildEventLineEcho`. */
export const EVENT_LINE_ECHO_SERIES_ID = 'line-0-echo';

/** Both grids' left edge: room for the role labels, and for the value axes of
 *  the lines on, which stand in the same gutter under them. */
export function gridLeftFor(roleLabels: string[], lines: LineChart[], view: Pick<LinesView, 'hidden' | 'money'>): number {
  const axes = lines.length ? valueAxesReach(lines, view.hidden, valueAxisLayout(lines, view.money)) : 0;
  return Math.max(AXIS_LEFT_MIN, measureMaxLabelWidth(roleLabels) + AXIS_LEFT_GUTTER, axes + AXIS_LEFT_GUTTER);
}

/* Where the roles slider's window starts so that `lane` is inside it, moved
   as little as possible from `current`: a lane above the window lands at its
   top, one below at its bottom. The start is clamped to the rows there are —
   zero when they all fit — and `null` just keeps `current`, clamped. */
export function rolesWindowStart(lane: number | null, current: number, total: number): number {
  const span = ROLES_MAX_VISIBLE_ROWS - 1;
  const maxStart = Math.max(0, total - 1 - span);
  const clamp = (start: number) => Math.max(0, Math.min(maxStart, start));
  const start = clamp(current);
  if (lane === null || (lane >= start && lane <= start + span)) return start;
  return clamp(lane < start ? lane : lane - span);
}

export function timeline(
  series: any,
  yAxisRoles: { labels: string[]; isGroupStart: boolean[] },
  /* Where the time axis ends: an ISO day, or so many years past today. */
  axisEnd: number | string = 6,
  slideZoom = false,
  startZoom = 0,
  endZoom = 100,
  /* The row the roles slider's window opens on — see `rolesWindowStart`. */
  rolesStart = 0,
  /* Where the time axis begins, ISO day; the page derives it from its data. */
  axisStart = '1875-01-01',
  /* Row label → the office's full title, shown on hovering the label (only
     rows whose label abbreviates the institution have one). */
  labelTitles: Record<string, string> = {},
  /* The lines of charts.json, drawn in a second grid under the roles. */
  lines: LineChart[] = [],
  linesView: LinesView = NO_LINES_VIEW,
  /* The spans of periods.json, shaded behind both grids, and the one whose card is open. */
  periods: readonly TimelinePeriod[] = [],
  selectedPeriodId: string | null = null,
  /* Row labels drawn bold: the boards whose card is pressed above the chart. */
  strongRows: ReadonlySet<string> = new Set()
) {
  const hasLines = lines.length > 0;
  const legendRight = hasLines ? linesView.legendRight : 0;
  const rolesRowCount = yAxisRoles.labels.length;
  const needsSlider = slideZoom && rolesRowCount > ROLES_MAX_VISIBLE_ROWS;
  const gridRight = gridRightPx(legendRight, needsSlider);
  const linesBlock = linesBlockPx(linesView.height);
  const rolesBottom = hasLines ? linesBlock : XAXIS_LABELS_PX;
  const min = axisStart;
  const max = typeof axisEnd === 'string' ? axisEnd : moment().add(axisEnd, 'years').format('YYYY-MM-DD');

  const gridLeft = gridLeftFor(yAxisRoles.labels, lines, linesView);

  const dataZoom: any[] = [
    {
      id: XAXIS_ZOOM_ID,
      type: 'inside',
      xAxisIndex: hasLines ? [0, 1] : [0],
      start: startZoom,
      end: endZoom,
      /* Nothing is dropped: a line needs its points outside
         the window to run on to the edge of the grid, which clips it — with a
         filter it would start at its first point inside, cut short. The bars
         clip themselves (`clipRectByRect` in `buildGanttChart`), and the value
         axes are ranged from the window by the page, not from what is kept. */
      filterMode: 'none',
      /* The wheel alone zooms the years, with no Ctrl (`ctrl-wheel.ts` is not
         set on this chart): it fills the window under the toolbar, so the page
         has little to scroll past it. */
    },
  ];

  if (needsSlider) {
    const maxSpan = ROLES_MAX_VISIBLE_ROWS - 1;
    dataZoom.push({
      id: ROLES_SLIDER_ID,
      type: 'slider',
      yAxisIndex: [0],
      zoomLock: true,
      startValue: rolesStart,
      endValue: rolesStart + maxSpan,
      minValueSpan: maxSpan,
      maxValueSpan: maxSpan,
      showDataShadow: false,
      showDetail: false,
      orient: 'vertical',
      right: ROLES_SLIDER_RIGHT_PX + legendRight,
      top: ROLES_GRID_TOP_PX,
      bottom: rolesBottom,
      width: ROLES_SLIDER_WIDTH_PX,
      brushSelect: false,
      backgroundColor: 'rgba(15, 17, 21, 0.22)',
      borderColor: 'transparent',
      fillerColor: 'rgba(15, 17, 21, 0.92)',
      handleSize: 0,
      moveHandleSize: 16,
      moveHandleStyle: {
        color: 'rgba(15, 17, 21, 0.92)',
      },
      emphasis: {
        moveHandleStyle: {
          color: '#0f1115',
        },
      },
    });
  }

  const yAxisCommon = {
    inverse: true,
    axisTick: { show: false },
    axisLine: { show: false },
    axisLabel: {
      fontFamily: 'Sofia Sans',
      fontSize: 14,
      color: '#1f2937',
      margin: AXIS_LABEL_MARGIN,
      interval: 0,
      rich: {
        tag: {
          fontFamily: 'Sofia Sans',
          fontWeight: 700,
          fontSize: 14,
          color: '#2563eb',
          padding: [0, 0, 0, 0],
        },
        /* A picked board's row: blue on a pale blue pill. The colour alone
           would read as one more taxonomy header (bold blue too), so the
           fill is what tells it apart. The 4px each side stays inside the
           gutter's spare 16px (AXIS_LEFT_GUTTER), so the widest label is
           not cut off when it is the one picked. */
        strong: {
          fontFamily: 'Sofia Sans',
          fontWeight: 700,
          fontSize: 14,
          color: '#1d4ed8',
          backgroundColor: '#dbeafe',
          borderRadius: 3,
          padding: [1, 4],
        },
      },
      formatter: ganttAxisLabelFormatter(strongRows),
    },
    axisPointer: { show: false },
  };

  /* The pointer under the cursor: a dashed hairline down the grid, with the
     day it stands on printed at the axis in a small ink pill. It is a reading aid only — the
     tooltip stays with the bar under the cursor (`triggerTooltip: false`),
     and it must not light bars: an axis-triggered emphasis would lift the
     nearest bar of every row as the mouse moves, and `snap` would jump the
     line to bar starts instead of following the hand. */
  const xAxisPointer = {
    show: true,
    type: 'line',
    snap: false,
    triggerTooltip: false,
    triggerEmphasis: false,
    lineStyle: { color: '#0f1115', type: 'dashed', width: 1 },
    label: {
      show: true,
      margin: 3,
      padding: [2, 6],
      backgroundColor: '#1f2937',
      borderWidth: 0,
      shadowBlur: 0,
      color: '#ffffff',
      fontFamily: 'Sofia Sans',
      fontSize: 12,
    },
  };

  const xAxisCommon = {
    show: true,
    type: 'time',
    splitLine: { show: true, lineStyle: { color: '#e5e7eb', type: 'solid' } },
    axisTick: { show: true, lineStyle: { color: '#d1d5db' } },
    axisLine: { show: true, lineStyle: { color: '#e5e7eb' } },
    axisLabel: {
      show: true,
      hideOverlap: true,
      fontFamily: 'Sofia Sans',
      fontSize: 11.5,
      color: '#6b7280',
      formatter: (value: number) => {
        const d = new Date(value);
        const month = d.getMonth();
        const date = d.getDate();
        if (month === 0 && date === 1) return String(d.getFullYear());
        if (date === 1) return BG_MONTHS[month];
        return `${date} ${BG_MONTHS[month]}`;
      },
    },
    axisPointer: xAxisPointer,
    min,
    max,
  };

  return {
    /* Only the label formatter is global; the rest of the pointer is set on
       the axis (`xAxisPointer`), which inherits it. */
    axisPointer: {
      ...(hasLines ? { link: [{ xAxisIndex: [0, 1] }] } : {}),
      label: {
        formatter: (params: any) => {
          if (params.axisDimension !== 'x') return String(params.value);
          const d = new Date(params.value);
          return `${d.getDate()} ${BG_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
        },
      },
    },
    tooltip: {
      /* Styled in tailwind.css: hidden while empty, which is how a row label
         without a full title shows no tooltip (see the y-axis `tooltip`). */
      className: 'chart-tooltip',
      confine: true,
      /* Out of the stage: inside the chart's own box it sits
         under the lines' legend (a positioned sibling, z-index 3), which shows
         through any tooltip that reaches it. */
      appendTo: 'body',
      transitionDuration: 0,
      position: (
        point: [number, number],
        _params: unknown,
        _dom: HTMLElement,
        _rect: unknown,
        size: { contentSize: [number, number]; viewSize: [number, number] }
      ) => {
        const [px, py] = point;
        const [tw, th] = size.contentSize;
        const [vw] = size.viewSize;
        let x = px + 20;
        let y = py - th - 10;
        if (x + tw > vw) x = px - tw - 20;
        if (y < 0) y = py + 20;
        return [Math.round(x), Math.round(y)];
      },
      backgroundColor: '#ffffff',
      borderColor: 'rgba(15,17,21,0.08)',
      borderWidth: 1,
      padding: 0,
      extraCssText: 'box-shadow:0 2px 8px rgba(15,17,21,0.06),0 12px 32px rgba(15,17,21,0.1);border-radius:8px;overflow:hidden;',
      textStyle: {
        fontFamily: "'Sofia Sans', sans-serif",
        fontSize: 14,
        color: '#1e293b',
      },
    },
    grid: [
      {
        top: ROLES_GRID_TOP_PX,
        bottom: rolesBottom,
        right: gridRight,
        left: gridLeft,
        outerBoundsMode: 'none',
      },
      ...(hasLines
        ? [{ height: linesBlock - LINES_GAP_PX - XAXIS_LABELS_PX, bottom: XAXIS_LABELS_PX, right: gridRight, left: gridLeft, outerBoundsMode: 'none' }]
        : []),
    ],
    dataZoom,
    xAxis: [
      ...(hasLines
        ? [
            /* The dates are read under the lines' grid only — the pointer's
               day too: the linked pointer prints it there, and a second pill
               at the foot of the roles would sit on the lines' grid. */
            {
              ...xAxisCommon,
              gridIndex: 0,
              axisLabel: { ...xAxisCommon.axisLabel, show: false },
              axisPointer: { ...xAxisPointer, label: { ...xAxisPointer.label, show: false } },
            },
            /* Its line is the zero level: ECharts lays a time axis on the zero
               of the grid's first value axis (`axisLine.onZero`, on by default),
               and the dates stay at the bottom. Black, as the line the values
               are read against: above it or below. */
            { ...xAxisCommon, gridIndex: 1, axisLine: { show: true, lineStyle: { color: ZERO_LINE_COLOR, width: 1 } } },
          ]
        : [{ ...xAxisCommon, gridIndex: 0 }]),
      /* Last, so the time axes keep their indices: the row separators' own,
         out of the time zoom's reach. */
      { type: 'value', gridIndex: 0, show: false, min: 0, max: 1, axisPointer: { show: false } },
    ],
    yAxis: [
      {
        ...yAxisCommon,
        gridIndex: 0,
        /* Row labels are clickable — they open the institutions panel.
           Click params: { componentType: 'yAxis', targetType: 'axisLabel',
           value: <raw label incl. sentinels> }. */
        triggerEvent: true,
        /* The full title of an abbreviated office (`fullTitle` in roles.json).
           A label without one returns '' and the empty box is hidden by CSS —
           ECharts has no per-label switch for the axis tooltip. */
        tooltip: {
          show: true,
          formatter: (params: any) => {
            const title = labelTitles[params?.value];
            return title ? `<div style="padding:6px 10px;font-size:13px;">${escapeHtml(title)}</div>` : '';
          },
        },
        data: yAxisRoles.labels,
        /* Drawn by `buildRowSeparators`, between rows only. */
        splitLine: { show: false },
      },
      /* Ranged for the lines on in the window opened, with zero level across them; the page re-ranges them as the zoom and the legend move. */
      ...(hasLines
        ? valueAxes(lines, linesView.money, linesView.hidden, timeWindow({ start: startZoom, end: endZoom }, { min: +new Date(min), max: +new Date(max) }))
        : []),
    ],
    ...(hasLines
      ? {
          /* Drawn in HTML beside the grids (`app-lines-legend`); this one is
             hidden and only holds which lines are on. */
          legend: {
            show: false,
            data: lines.map((l) => l.name),
            selected: Object.fromEntries(lines.map((l) => [l.name, !linesView.hidden.has(l.id)])),
          },
        }
      : {}),
    ...(hasLines ? { visualMap: zeroSideVisualMaps(lines) } : {}),
    animation: false,
    series: [
      buildRowSeparators(yAxisRoles.isGroupStart, hasLines ? 2 : 1),
      ...buildPeriodSeries(periods, hasLines, selectedPeriodId),
      ...series,
      /* The event lines and today's go on down through the lines' grid. Its
         first value axis stands for the grid: a markLine with only `xAxis`
         spans it whole. */
      ...(hasLines ? [...buildEventLineEcho(1, 1, EVENT_LINE_ECHO_SERIES_ID), buildCurrentDateLine(1)] : []),
      ...lineSeries(lines, linesView),
    ],
    textStyle: {
      fontFamily: 'Sofia Sans',
      fontSize: 14,
    },
  };
}
