import type { LineChart } from './chart';
import { MoneyView } from './money';
import { timeWindow, valueAxisFormatter, valueAxisOf, valueAxisPatches, valueAxisRanges } from './value-axes';

const MONEY: MoneyView = { currency: 'BGN', magnitude: 1 };
const NONE: ReadonlySet<string> = new Set();
const allYears = { from: Date.UTC(2000, 0, 1), to: Date.UTC(2030, 0, 1) };
const line = (id: string, unit: string, ...values: number[]): LineChart => ({
  id,
  name: id,
  unit,
  points: values.map((value, index) => ({ date: `20${10 + index}-12-31`, value })),
});
const zeroShare = ({ min, max }: { min: number; max: number }) => -min / (max - min);

describe('valueAxisRanges', () => {
  it('stands zero at the same height on both axes', () => {
    const ranges = valueAxisRanges([line('loss', 'лв.', -30, 400), line('gas', 'лв./MWh', 20, 180)], MONEY, NONE, allYears);

    expect(zeroShare(ranges.amount!)).toBeCloseTo(zeroShare(ranges.price!), 9);
    expect(ranges.amount!.min).toBeLessThan(0);
    expect(ranges.price!.min).toBeLessThan(0);
  });

  it('gives each axis a round step of its own', () => {
    const ranges = valueAxisRanges([line('loss', 'лв.', 0, 400), line('gas', 'лв./MWh', 0, 180)], MONEY, NONE, allYears);

    expect(ranges.amount).toEqual({ min: 0, max: 400, interval: 100 });
    expect(ranges.price).toEqual({ min: 0, max: 200, interval: 50 });
  });

  it('keeps zero in when every value is above it', () => {
    expect(valueAxisRanges([line('gas', 'лв./MWh', 40, 60)], MONEY, NONE, allYears).price?.min).toBe(0);
  });

  it('drops a line switched off, and its axis with it', () => {
    const ranges = valueAxisRanges([line('loss', 'лв.', -500, 10), line('gas', 'лв./MWh', 20, 180)], MONEY, new Set(['loss']), allYears);

    expect(ranges.amount).toBeNull();
    expect(ranges.price?.min).toBe(0);
  });

  it('counts only the points in view, and the line where it crosses the view’s edges', () => {
    const rising = line('gas', 'лв./MWh', 0, 1000);
    /* Halfway between the two points: the line stands near 500 there. */
    const firstHalf = { from: Date.UTC(2010, 0, 1), to: Date.UTC(2011, 6, 1) };
    const max = valueAxisRanges([rising], MONEY, NONE, firstHalf).price?.max ?? 0;

    expect(max).toBeGreaterThanOrEqual(500);
    expect(max).toBeLessThan(1000);
  });

  it('reads the money as the reader states it', () => {
    const inMillions = valueAxisRanges([line('loss', 'хил. лв.', 0, 4_000)], { currency: 'BGN', magnitude: 1_000_000 }, NONE, allYears);

    expect(inMillions.amount?.max).toBe(4);
  });
});

describe('a share in percent', () => {
  const loss = line('loss', 'хил. лв.', -100, 300);
  const heatLost = line('heat-lost', '%', 16, 22);

  it('is read on an axis of its own, not among the amounts', () => {
    expect(valueAxisOf(heatLost)).toBe('share');
    expect(valueAxisOf(loss)).toBe('amount');
    expect(valueAxisOf(line('gas', 'лв./MWh', 40))).toBe('price');
  });

  it('gets a round step of its own, with zero at the height of the amounts’', () => {
    const ranges = valueAxisRanges([loss, heatLost], MONEY, NONE, allYears);

    expect(ranges.share).toEqual(jasmine.objectContaining({ interval: 5 }));
    expect(ranges.share!.max).toBeGreaterThanOrEqual(22);
    expect(zeroShare(ranges.share!)).toBeCloseTo(zeroShare(ranges.amount!), 9);
    expect(ranges.price).toBeNull();
  });

  it('is not scaled by the money the reader picked', () => {
    const inMillions = valueAxisRanges([heatLost], { currency: 'EUR', magnitude: 1_000_000 }, NONE, allYears);

    expect(inMillions.share).toEqual({ min: 0, max: 25, interval: 5 });
    expect(inMillions.amount).toBeNull();
  });
});

describe('timeWindow', () => {
  it('measures a zoom in percent against the axis', () => {
    expect(timeWindow({ start: 50, end: 100 }, { min: 0, max: 1000 })).toEqual({ from: 500, to: 1000 });
  });
});

describe('valueAxisPatches', () => {
  const layout = { widths: { amount: 80, price: 70, share: 60 }, units: { amount: 'млн. €', price: '€/MWh', share: '%' } };
  const share = { min: 0, max: 25, interval: 5 };

  it('stands the first axis on at the grid and the next beside it, with the gridlines on the first', () => {
    const patches = valueAxisPatches({ amount: { min: 0, max: 4, interval: 1 }, price: { min: 0, max: 200, interval: 50 }, share }, layout);

    expect(patches.amount).toEqual(jasmine.objectContaining({ show: true, offset: 0, splitLine: { show: true } }));
    expect(patches.price).toEqual(jasmine.objectContaining({ show: true, offset: 80, splitLine: { show: false } }));
    expect(patches.share).toEqual(jasmine.objectContaining({ show: true, offset: 150, splitLine: { show: false } }));
  });

  it('hides an axis with no line on and moves the next into its place', () => {
    const patches = valueAxisPatches({ amount: null, price: { min: 0, max: 200, interval: 50 }, share }, layout);

    expect(patches.amount.show).toBeFalse();
    expect(patches.price).toEqual(jasmine.objectContaining({ show: true, offset: 0, splitLine: { show: true } }));
    expect(patches.share).toEqual(jasmine.objectContaining({ show: true, offset: 70, splitLine: { show: false } }));
  });

  it('ranges an axis that is off as one that is on, so the zero line the first axis places stays level with them', () => {
    const patches = valueAxisPatches({ amount: null, price: null, share }, layout);

    expect(patches.amount).toEqual(jasmine.objectContaining({ show: false, min: 0, max: 25, interval: 5 }));
    expect(patches.share).toEqual(jasmine.objectContaining({ show: true, offset: 0, min: 0, max: 25 }));
  });
});

describe('valueAxisFormatter', () => {
  it('puts the unit after the top figure only', () => {
    const format = valueAxisFormatter('€/MWh', { min: -50, max: 200, interval: 50 });

    expect(format(200)).toBe('200 €/MWh');
    expect(format(150)).toBe('150');
    expect(format(0)).toBe('0');
    expect(format(-50)).toBe('−50');
  });
});
