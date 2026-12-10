import type { Source } from '../../models';
import type { LineChart } from './chart';
import type { DetailContent } from './content';
import { MoneyView, displayValue, formatNumber, unitSuffix } from './money';

/* The lines' legend and card: the rows the legend column lists, how wide that
   column has to be, and what the side panel shows for a clicked point. */

const FONT = 'Sofia Sans';
/* The legend's type, as lines-legend.component.css sets it. */
const LEGEND_FONT = `400 14.5px "${FONT}"`;
const LEGEND_GROUP_FONT = `700 15.5px "${FONT}"`;
/* A row's chrome around its name: the column's and the row's padding, the
   mark and the gap after it, and some room for a scrollbar that takes width. */
const LEGEND_CHROME_PX = 80;
/* The rows' mark and the gap after it, which a heading starts at rather than after. */
const LEGEND_MARK_COLUMN_PX = 22 + 8;
/* The clear icon at the end of the first heading and the gap before it
   (`.legend-clear` and `.group-head` in lines-legend.component.css). */
const LEGEND_CLEAR_PX = 28 + 8;
const LEGEND_MIN_PX = 160;
/* Air between the grid's right edge and the legend beside it. */
export const LEGEND_GAP_PX = 20;
/* The least the grids keep beside the legend column: with less — a phone, or
   a laptop with a panel open — the legend runs under the chart instead. */
const MIN_GRID_BESIDE_LEGEND_PX = 900;

/** Whether a chart this wide puts the legend under itself rather than beside. */
export function legendRunsUnder(chartWidth: number, lines: readonly LineChart[]): boolean {
  return chartWidth - legendColumnWidth(lines) < MIN_GRID_BESIDE_LEGEND_PX;
}

const FALLBACK_COLOR = '#475569';

export interface LegendRow {
  id: string;
  /** The name without its group's prefix. */
  label: string;
  color: string;
  shown: boolean;
}

export interface LegendGroup {
  /** '' for lines whose name names no group. */
  name: string;
  rows: LegendRow[];
}

/** A line's name split at its first „: “ into the group and the row's own name. */
export function splitLineName(name: string): { group: string; label: string } {
  const at = name.indexOf(': ');
  return at > 0 ? { group: name.slice(0, at), label: name.slice(at + 2) } : { group: '', label: name };
}

export function lineColor(line: LineChart): string {
  return line.color ?? FALLBACK_COLOR;
}

/** The legend's rows under their headings, in the order the lines come. */
export function legendGroups(lines: readonly LineChart[], hidden: ReadonlySet<string>): LegendGroup[] {
  const groups: LegendGroup[] = [];
  for (const line of lines) {
    const { group, label } = splitLineName(line.name);
    let entry = groups.find((g) => g.name === group);
    if (!entry) groups.push((entry = { name: group, rows: [] }));
    entry.rows.push({ id: line.id, label, color: lineColor(line), shown: !hidden.has(line.id) });
  }
  return groups;
}

function measure(texts: readonly string[], font: string): number {
  const ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!ctx || !texts.length) return 0;
  ctx.font = font;
  return Math.ceil(Math.max(...texts.map((t) => ctx.measureText(t).width)));
}

/** What the legend column takes from the chart's right, for these lines' names. */
export function legendColumnWidth(lines: readonly LineChart[]): number {
  if (!lines.length) return 0;
  const parts = lines.map((line) => splitLineName(line.name));
  const rows = measure(
    parts.map((p) => p.label),
    LEGEND_FONT
  );
  /* A heading starts where the marks do, so it carries the chrome without the
     mark column; the first also carries the clear icon at its end. */
  const groups = [...new Set(parts.map((p) => p.group))];
  const first = measure([groups[0]].filter(Boolean), LEGEND_GROUP_FONT) + LEGEND_CLEAR_PX;
  const headings = Math.max(first, measure(groups.slice(1).filter(Boolean), LEGEND_GROUP_FONT));
  return Math.max(LEGEND_MIN_PX, rows + LEGEND_CHROME_PX, headings + LEGEND_CHROME_PX - LEGEND_MARK_COLUMN_PX);
}

/* A relative path in the data — a report kept with the site — made a full
   address, so the card can tell it is a PDF; a page number opens it there. */
function absoluteLink(link: string, page?: number): string {
  const base = typeof document === 'undefined' ? 'http://localhost/' : document.baseURI;
  let url: string;
  try {
    url = new URL(link, base).href;
  } catch {
    return link;
  }
  return page && url.toLowerCase().split('#')[0].endsWith('.pdf') ? `${url}#page=${page}` : url;
}

function pointSources(source: LineChart['points'][number]['source'], publisher: string): Source[] {
  if (!source) return [];
  const [first, ...rest] = source.link ?? [];
  /* The reader looks for the number printed on the paper; the link still has
     to name the file's own page, or it opens on the wrong one. */
  const shownPage = source.printedPage ?? source.page;
  return [
    {
      name: shownPage ? `${source.name}, стр. ${shownPage}` : source.name,
      link: [first ? absoluteLink(first, source.page) : '', ...rest].filter(Boolean),
      ...(source.media || publisher ? { media: source.media ?? publisher } : {}),
      ...(source.date ? { date: source.date } : {}),
      ...(source.quote ? { quote: source.quote } : {}),
    },
  ];
}

/** The id the card of a point carries, so a second click on it can close it. */
export function pointCardId(line: LineChart, index: number): string {
  return `chart-point|${line.id}|${line.points[index]?.date}`;
}

/** What the side panel shows for the `index`-th point of `line`: the line's
 *  name, the day, the reading and its change on the point before, what
 *  happened at that point when its data says, what the line measures, and
 *  where the figure stands in its source. */
export function pointCard(line: LineChart, index: number, money: MoneyView): DetailContent | null {
  const point = line.points[index];
  if (!point) return null;
  const previous = line.points[index - 1];
  const { group } = splitLineName(line.name);
  const value = displayValue(line, point.value, money);
  let change: string | undefined;
  if (previous) {
    const delta = value - displayValue(line, previous.value, money);
    const sign = delta > 0 ? '+' : delta < 0 ? '−' : '±';
    change = `${sign}${formatNumber(Math.abs(delta))} спрямо ${previous.date.slice(0, 4)} г.`;
  }
  return {
    id: pointCardId(line, index),
    name: line.name,
    date: point.date,
    reading: { value: formatNumber(value), unit: unitSuffix(line, money), change, color: lineColor(line) },
    description: point.note,
    comment: line.comment,
    sources: pointSources(point.source, group),
    metric: line.id,
  };
}
