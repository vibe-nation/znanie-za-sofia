import type { LineChart } from './chart';
import { MoneyView, SHARE_UNIT, axisSuffix, displayValue, formatLabel, isPrice, isShare, pricePer, priceSuffix } from './money';

/* The lines grid's value axes. ECharts ranges each
   value axis on its own, and `alignTicks` matches the axes' tick counts, not
   where their zeros fall: the same level would stand at different heights. So
   all are ranged here: each gets a nice step of its own, and they share how
   many of those steps lie below and above zero. Zero is then one height on
   all of them, and every gridline a round number on each.

   There is one axis per kind of unit, not per line: amounts of money, which
   the reader's magnitude scales together; prices; and shares in percent, such
   as the heat lost in the network. A share among amounts in millions would lie
   flat on zero, and under an axis that names a currency. */

export type ValueAxisName = 'amount' | 'price' | 'share';

export interface AxisRange {
  readonly min: number;
  readonly max: number;
  readonly interval: number;
}

/** `null` for an axis with no line switched on. */
export type ValueAxisRanges = Readonly<Record<ValueAxisName, AxisRange | null>>;

/** The time span in view, in epoch ms. */
export interface TimeWindow {
  readonly from: number;
  readonly to: number;
}

type Extent = readonly [number, number];

/* All stand left of the grid, in the row labels' gutter: the first one on at
   the grid's edge, the next beside it, further out. An axis switched off gives
   its place to the next. */
export const VALUE_AXIS_ORDER: readonly ValueAxisName[] = ['amount', 'price', 'share'];

/* The y-axes' indices in the option: the roles, then these in their order. */
export const VALUE_AXIS_INDEX: Readonly<Record<ValueAxisName, number>> = { amount: 1, price: 2, share: 3 };

const TARGET_TICKS = 5;
const NICE_STEPS = [1, 2, 5, 10];
/* Spares a value that sits on a step from a further tick over a rounding error. */
const EPSILON = 1e-9;
/* A tick ECharts lays at min + n × interval may miss the max by a rounding error. */
const TOP_TICK_TOLERANCE = 1e-6;

export const VALUE_AXIS_FONT_FAMILY = 'Sofia Sans';
export const VALUE_AXIS_FONT_PX = 13;
const VALUE_AXIS_FONT = `${VALUE_AXIS_FONT_PX}px "${VALUE_AXIS_FONT_FAMILY}"`;
/* What an axis takes across besides its figures: ECharts' margin between the
   line and the figures, and the space before the next axis out. */
const VALUE_AXIS_CHROME_PX = 28;
/* The least room an axis takes, for its figures without the unit. */
const VALUE_AXIS_MIN_PX = 52;

/** Which axis a line is read on: a price or a share on its own, beside the amounts in millions it would lie flat on zero. */
export const valueAxisOf = (line: LineChart): ValueAxisName => (isPrice(line) ? 'price' : isShare(line) ? 'share' : 'amount');

/** The time span a zoom in percent shows of the axis from `min` to `max`, epoch ms. */
export function timeWindow(zoom: { start: number; end: number }, axis: { min: number; max: number }): TimeWindow {
  const span = axis.max - axis.min;
  return { from: axis.min + (span * zoom.start) / 100, to: axis.min + (span * zoom.end) / 100 };
}

function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));
  return (NICE_STEPS.find((step) => step * power >= rough * (1 - EPSILON)) ?? 10) * power;
}

const time = (date: string) => +new Date(date);

/* Where a line stands at `at`, between the points either side of it; nothing
   outside its points, where no line is drawn. */
function lineValueAt(line: LineChart, at: number): number[] {
  const next = line.points.findIndex(({ date }) => time(date) > at);
  if (next < 1) return [];
  const before = line.points[next - 1];
  const after = line.points[next];
  const from = time(before.date);
  return [before.value + ((after.value - before.value) * (at - from)) / (time(after.date) - from)];
}

/* Zero is always in: it is what the axes line up on. So is the line at both
   edges of the view, where it runs on to points outside. */
function visibleExtent(lines: readonly LineChart[], money: MoneyView, window: TimeWindow): Extent | null {
  if (lines.length === 0) return null;
  const values = lines.flatMap((line) =>
    [
      ...line.points.filter(({ date }) => time(date) >= window.from && time(date) <= window.to).map(({ value }) => value),
      ...lineValueAt(line, window.from),
      ...lineValueAt(line, window.to),
    ].map((value) => displayValue(line, value, money))
  );
  return [Math.min(0, ...values), Math.max(0, ...values)];
}

function stepsOf([low, high]: Extent) {
  const step = niceStep((high - low) / TARGET_TICKS || 1);
  return { step, below: Math.ceil(-low / step - EPSILON), above: Math.ceil(high / step - EPSILON) };
}

/** Ranges for the value axes, from the lines on in the window, with zero at the same height on all. */
export function valueAxisRanges(lines: readonly LineChart[], money: MoneyView, hidden: ReadonlySet<string>, window: TimeWindow): ValueAxisRanges {
  const shown = lines.filter((line) => !hidden.has(line.id));
  const steps = Object.fromEntries(
    VALUE_AXIS_ORDER.map((axis) => {
      const extent = visibleExtent(
        shown.filter((line) => valueAxisOf(line) === axis),
        money,
        window
      );
      return [axis, extent && stepsOf(extent)];
    })
  ) as Record<ValueAxisName, ReturnType<typeof stepsOf> | null>;
  const all = VALUE_AXIS_ORDER.map((axis) => steps[axis]);
  const below = Math.max(...all.map((s) => s?.below ?? 0));
  const above = Math.max(...all.map((s) => s?.above ?? 0));
  const range = (s: { step: number } | null): AxisRange | null =>
    s && { min: +(-below * s.step).toFixed(12), max: +(above * s.step).toFixed(12), interval: s.step };
  return Object.fromEntries(VALUE_AXIS_ORDER.map((axis) => [axis, range(steps[axis])])) as Record<ValueAxisName, AxisRange | null>;
}

/** Per axis: the room it takes across in px, figures and space, and the unit its top figure carries. */
export interface ValueAxisLayout {
  readonly widths: Readonly<Record<ValueAxisName, number>>;
  readonly units: Readonly<Record<ValueAxisName, string>>;
}

function measureWidth(text: string): number {
  const ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!ctx) return 0;
  ctx.font = VALUE_AXIS_FONT;
  return Math.ceil(ctx.measureText(text).width);
}

/* Twice the largest value on offer: the axis rounds its top tick up, which can
   add a digit, and a line switched on later must not outgrow the room left. */
function widestTop(lines: readonly LineChart[], money: MoneyView): string {
  const values = lines.flatMap((line) => line.points.map(({ value }) => Math.abs(displayValue(line, value, money))));
  return formatLabel(Math.round(Math.max(0, ...values) * 2));
}

/* Each axis is as wide as its widest figure, the top one, which carries the
   unit, measured over all the lines it reads, on or off: the room stays put as
   lines are switched. */
export function valueAxisLayout(lines: readonly LineChart[], money: MoneyView): ValueAxisLayout {
  const per = lines.map(pricePer).find(Boolean);
  const units: Record<ValueAxisName, string> = { amount: axisSuffix(money), price: per ? priceSuffix(money.currency, per) : '', share: SHARE_UNIT };
  const widths = Object.fromEntries(
    VALUE_AXIS_ORDER.map((axis) => {
      const top = widestTop(lines.filter((line) => valueAxisOf(line) === axis), money);
      return [axis, Math.max(VALUE_AXIS_MIN_PX, measureWidth(`${top} ${units[axis]}`) + VALUE_AXIS_CHROME_PX)];
    })
  ) as Record<ValueAxisName, number>;
  return { widths, units };
}

/** An axis' figures: the top one carries the unit, in place of a name over the axis. */
export function valueAxisFormatter(unit: string, range: AxisRange | null): (value: number) => string {
  return (value) => {
    const top = range && unit && Math.abs(value - range.max) < range.interval * TOP_TICK_TOLERANCE;
    return top ? `${formatLabel(value)} ${unit}` : formatLabel(value);
  };
}

/** An axis as the ranges place it: shown or not, how far out from the grid, and its figures. */
export interface ValueAxisPatch extends Partial<AxisRange> {
  readonly show: boolean;
  readonly offset: number;
  readonly splitLine: { readonly show: boolean };
  readonly axisLabel: { readonly formatter: (value: number) => string };
}

/* What of the axes follows the ranges. The gridlines hang on the first axis that is on. */
export function valueAxisPatches(ranges: ValueAxisRanges, layout: ValueAxisLayout): Record<ValueAxisName, ValueAxisPatch> {
  const patches = {} as Record<ValueAxisName, ValueAxisPatch>;
  /* An axis that is off still places the black zero line: the time axis lies
     on the zero of the grid's first value axis, shown or not. Left alone it
     keeps the range it last had, and the line stays at that height, across
     the lines that are on. So it takes the range of an axis that is on; they
     all stand zero at the same height. */
  const on = VALUE_AXIS_ORDER.map((axis) => ranges[axis]).find(Boolean);
  let offset = 0;
  let gridlines = false;
  for (const axis of VALUE_AXIS_ORDER) {
    const range = ranges[axis];
    const axisLabel = { formatter: valueAxisFormatter(layout.units[axis], range) };
    if (!range) {
      patches[axis] = { ...on, show: false, offset, splitLine: { show: false }, axisLabel };
      continue;
    }
    patches[axis] = { ...range, show: true, offset, splitLine: { show: !gridlines }, axisLabel };
    gridlines = true;
    offset += layout.widths[axis];
  }
  return patches;
}

/** How far out from the grid the value axes of the lines on reach. */
export function valueAxesReach(lines: readonly LineChart[], hidden: ReadonlySet<string>, layout: ValueAxisLayout): number {
  const on = new Set(lines.filter((line) => !hidden.has(line.id)).map(valueAxisOf));
  return VALUE_AXIS_ORDER.filter((axis) => on.has(axis)).reduce((sum, axis) => sum + layout.widths[axis], 0);
}

/* What every value axis shares; the patches set the rest. */
const VALUE_AXIS_COMMON = {
  type: 'value',
  gridIndex: 1,
  position: 'left',
  axisLine: { show: true, lineStyle: { color: '#d1d5db' } },
  axisPointer: { show: false },
};

/** The value axes of the lines grid, in `VALUE_AXIS_ORDER`, ranged for the lines on in the window. */
export function valueAxes(lines: readonly LineChart[], money: MoneyView, hidden: ReadonlySet<string>, window: TimeWindow): any[] {
  const patches = valueAxisPatches(valueAxisRanges(lines, money, hidden, window), valueAxisLayout(lines, money));
  return VALUE_AXIS_ORDER.map((axis) => {
    const patch = patches[axis];
    return {
      ...VALUE_AXIS_COMMON,
      ...patch,
      axisLabel: { fontFamily: VALUE_AXIS_FONT_FAMILY, fontSize: VALUE_AXIS_FONT_PX, color: '#6b7280', ...patch.axisLabel },
      splitLine: { ...patch.splitLine, lineStyle: { color: '#e5e7eb' } },
    };
  });
}
