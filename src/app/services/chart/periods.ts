import { color as echartsColor } from 'echarts/core';

import type { TimelinePeriod } from '../../models';
import { humanDate, humanDateDiff, humanRangeEnd } from '../utils';
import type { DetailContent } from './content';
import { escapeHtml } from './series';

/* A period's band lies under the roles' bars (the gantt series sits at z 10),
   which keep their colours and show it in the gaps between them; under the
   lines it lies beneath the data (a line series draws at z 4) and the event
   lines. */
const UNDER_BARS_Z = 5;
const UNDER_LINES_Z = 1;

/* The clicked band keeps its hue: it is filled stronger, and its two edges are
   drawn, so the start and end it stands for can be read against the axis. */
const SELECTED_FILL_ALPHA = 0.36;
const SELECTED_EDGE_ALPHA = 0.75;

const ROLES_GRID = 0;
const LINES_GRID = 1;

/** Every period band's series id starts with this; the click handler tells them apart by it. */
export const PERIOD_SERIES_PREFIX = 'period-';

const periodSeriesId = (period: TimelinePeriod, grid: number): string => `${PERIOD_SERIES_PREFIX}${period.id}-${grid}`;

/* Epochs rather than the file's ISO days: `Date.parse` reads a bare day as UTC
   midnight, as the bars beside the band are drawn, where ECharts would read
   the string as local midnight. */
const periodEnd = (period: TimelinePeriod): number => (period.to === null ? Date.now() : Date.parse(period.to));

/** What the detail card shows for a period: the card prints a `period` as a range with its length. */
export function periodContent(period: TimelinePeriod): DetailContent {
  const from = Date.parse(period.from);
  const to = periodEnd(period);
  return {
    id: `${PERIOD_SERIES_PREFIX}${period.id}`,
    name: period.title,
    from,
    to,
    period: [from, to],
    description: period.description,
    sources: period.sources,
  };
}

export function periodTooltip(content: DetailContent): string {
  const { name, description, from = 0, to = 0 } = content;
  const desc = description ? `<div style="color:#4b5563;font-size:13px;margin-top:10px;line-height:1.5;">${escapeHtml(description)}</div>` : '';
  return `<div style="font-family:'Sofia Sans',sans-serif;max-width:420px;min-width:220px;border-left:4px solid #6b7280;padding:14px 16px;white-space:normal;word-wrap:break-word;">
    <div style="font-size:16px;font-weight:700;color:#0f1115;line-height:1.25;margin-bottom:10px;">${escapeHtml(name)}</div>
    <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;">
      <div style="font-size:13px;font-weight:600;color:#1f2937;">${humanDate(from)} — ${humanRangeEnd(to)}</div>
      <div style="font-size:13px;color:#4b5563;white-space:nowrap;">${humanDateDiff(from, to)}</div>
    </div>
    ${desc}
  </div>`;
}

/* Every field set on both, so a merge `setOption` that unselects a band takes
   its edges away with it. */
function bandItemStyle(period: TimelinePeriod, selected: boolean) {
  return selected
    ? {
        color: echartsColor.modifyAlpha(period.color, SELECTED_FILL_ALPHA),
        borderColor: echartsColor.modifyAlpha(period.color, SELECTED_EDGE_ALPHA),
        borderWidth: 1,
      }
    : { color: period.color, borderColor: 'transparent', borderWidth: 0 };
}

function bandData(period: TimelinePeriod, selectedId: string | null) {
  const content = periodContent(period);
  return [[{ name: period.title, xAxis: content.from, content, itemStyle: bandItemStyle(period, content.id === selectedId) }, { xAxis: content.to }]];
}

/* One grid's band of a period, which carries the tooltip and opens the card
   in both grids: a short span, a crisis of a few days, is a thin stripe, and
   the reader should not have to find its part under the lines to open it.
   Among the bars it lies under them (z 5 to their 10), so a bar keeps its
   own hover and click; the band answers only in the gaps between bars. */
function periodSeries(period: TimelinePeriod, grid: number, selectedId: string | null) {
  const content = periodContent(period);
  return {
    id: periodSeriesId(period, grid),
    type: 'line',
    data: [],
    xAxisIndex: grid,
    yAxisIndex: grid,
    z: grid === LINES_GRID ? UNDER_LINES_Z : UNDER_BARS_Z,
    markArea: {
      silent: false,
      animation: false,
      emphasis: { disabled: true },
      label: { show: false },
      tooltip: { formatter: () => periodTooltip(content) },
      data: bandData(period, selectedId),
    },
  };
}

const grids = (hasLines: boolean): number[] => (hasLines ? [ROLES_GRID, LINES_GRID] : [ROLES_GRID]);

/**
 * Every period's bands: one in the roles' grid, and one in the lines' grid
 * when the chart has it.
 *
 * @param selectedId The open card's id, baked in so a rebuild keeps its band lit.
 */
export function buildPeriodSeries(periods: readonly TimelinePeriod[], hasLines: boolean, selectedId: string | null = null): any[] {
  return periods.flatMap((period) => grids(hasLines).map((grid) => periodSeries(period, grid, selectedId)));
}

/** The partial series that light the band of `selectedId` and put out every other one. */
export function periodSelectionUpdate(periods: readonly TimelinePeriod[], hasLines: boolean, selectedId: string | null): object[] {
  return periods.flatMap((period) => grids(hasLines).map((grid) => ({ id: periodSeriesId(period, grid), markArea: { data: bandData(period, selectedId) } })));
}
