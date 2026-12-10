import { LineChart, ROLES_MAX_VISIBLE_ROWS, ROLES_SLIDER_ID, litLineData, lineSeriesData, rolesWindowStart, timeline } from './chart';
import { MoneyView } from './money';

const SPAN = ROLES_MAX_VISIBLE_ROWS - 1;

describe('rolesWindowStart', () => {
  it('keeps the window where it is while the lane is inside it', () => {
    expect(rolesWindowStart(12, 10, 100)).toBe(10);
    expect(rolesWindowStart(10 + SPAN, 10, 100)).toBe(10);
    expect(rolesWindowStart(null, 10, 100)).toBe(10);
  });

  it('lands a lane above the window at its top and one below at its bottom', () => {
    expect(rolesWindowStart(3, 10, 100)).toBe(3);
    expect(rolesWindowStart(10 + SPAN + 5, 10, 100)).toBe(10 + 5);
  });

  it('clamps to the rows there are, and to zero when they all fit', () => {
    expect(rolesWindowStart(null, 80, 60)).toBe(60 - 1 - SPAN);
    expect(rolesWindowStart(59, 0, 60)).toBe(60 - 1 - SPAN);
    expect(rolesWindowStart(null, 7, ROLES_MAX_VISIBLE_ROWS)).toBe(0);
    expect(rolesWindowStart(5, 3, 20)).toBe(0);
  });
});

describe('timeline', () => {
  const rows = (count: number) => ({ labels: Array.from({ length: count }, (_, i) => `Ред ${i}`), isGroupStart: Array(count).fill(true) });

  it('opens the roles slider on the window it is given, so a rebuild keeps the reader’s place', () => {
    const option = timeline([], rows(60), 6, true, 95, 100, 10);
    const slider = option.dataZoom.find((dz: any) => dz.id === ROLES_SLIDER_ID);

    expect(slider.startValue).toBe(10);
    expect(slider.endValue).toBe(10 + SPAN);
  });

  it('adds no slider while the rows fit', () => {
    const option = timeline([], rows(ROLES_MAX_VISIBLE_ROWS), 6, true, 95, 100, 10);

    expect(option.dataZoom.some((dz: any) => dz.id === ROLES_SLIDER_ID)).toBeFalse();
  });

  it('starts the time axis where it is told, so the data decides how far back the chart reaches', () => {
    const option = timeline([], rows(5), 6, true, 0, 100, 0, '1875-01-01');

    expect(option.xAxis[0].min).toBe('1875-01-01');
  });

  it('reads a price line on an axis of its own, left of the amounts’ axis and further out, with zero level across both', () => {
    const amount: LineChart = {
      id: 'loss',
      name: 'Загуба',
      unit: 'хил. лв.',
      points: [
        { date: '2020-12-31', value: -50_000 },
        { date: '2021-12-31', value: 400_000 },
      ],
    };
    const price: LineChart = {
      id: 'gas',
      name: 'Газ',
      unit: 'лв./MWh',
      color: '#0d9488',
      points: [
        { date: '2020-01-01', value: 44 },
        { date: '2022-01-01', value: 180 },
      ],
    };
    const view = {
      hidden: new Set<string>(),
      pick: null,
      legendRight: 0,
      money: { currency: 'EUR' as const, magnitude: 1_000_000 as const },
      labels: false,
      height: null,
    };

    const option = timeline([], rows(5), 6, true, 0, 100, 0, '1875-01-01', {}, [amount, price], view);
    const series = (id: string) => option.series.find((s: any) => s.id === `chart-${id}`);
    const [, amounts, prices] = option.yAxis;
    const zeroShare = ({ min, max }: { min: number; max: number }) => -min / (max - min);

    expect(series('loss').yAxisIndex).toBe(1);
    expect(series('gas').yAxisIndex).toBe(2);
    expect(amounts).toEqual(jasmine.objectContaining({ gridIndex: 1, position: 'left', offset: 0, show: true }));
    expect(prices).toEqual(jasmine.objectContaining({ gridIndex: 1, position: 'left', show: true }));
    expect(prices.offset).toBeGreaterThan(0);
    expect(zeroShare(prices)).toBeCloseTo(zeroShare(amounts), 9);
    /* Plain grey, and only the amounts' axis draws the grid's lines. */
    expect(prices.axisLine.lineStyle.color).toBe(amounts.axisLine.lineStyle.color);
    expect(prices.axisLabel.color).toBe(amounts.axisLabel.color);
    expect(amounts.splitLine.show).toBeTrue();
    expect(prices.splitLine.show).toBeFalse();
    /* The unit rides on the top figure only. */
    expect(prices.axisLabel.formatter(prices.max)).toMatch(/ €\/MWh$/);
    expect(prices.axisLabel.formatter(prices.interval)).not.toContain('€');
    expect(option.grid[1].left).toBeGreaterThan(prices.offset);
  });

  it('reads a share in percent on a third axis, which carries the percent sign and not the money’s unit', () => {
    const amount: LineChart = { id: 'loss', name: 'Загуба', unit: 'хил. лв.', points: [{ date: '2020-12-31', value: 400_000 }] };
    const share: LineChart = {
      id: 'heat-lost',
      name: 'Загуби',
      unit: '%',
      points: [
        { date: '2020-12-31', value: 19.25 },
        { date: '2024-12-31', value: 22.04 },
      ],
    };
    const view = {
      hidden: new Set<string>(),
      pick: null,
      legendRight: 0,
      money: { currency: 'EUR' as const, magnitude: 1_000_000 as const },
      labels: false,
      height: null,
    };

    const option = timeline([], rows(5), 6, true, 0, 100, 0, '1875-01-01', {}, [amount, share], view);
    const [, amounts, prices, shares] = option.yAxis;

    expect(option.series.find((s: any) => s.id === 'chart-heat-lost').yAxisIndex).toBe(3);
    expect(prices.show).toBeFalse();
    expect(shares).toEqual(jasmine.objectContaining({ gridIndex: 1, position: 'left', show: true, min: 0, max: 25, interval: 5 }));
    /* Beside the amounts' axis, in the place the prices' axis leaves free. */
    expect(shares.offset).toBeGreaterThan(amounts.offset);
    expect(shares.axisLabel.formatter(shares.max)).toBe('25 %');
    expect(shares.splitLine.show).toBeFalse();
  });

  it('gives the amounts’ place to the prices while the amounts are off', () => {
    const amount: LineChart = { id: 'loss', name: 'Загуба', unit: 'хил. лв.', points: [{ date: '2020-12-31', value: 1 }] };
    const price: LineChart = { id: 'gas', name: 'Газ', unit: 'лв./MWh', points: [{ date: '2020-01-01', value: 44 }] };
    const view = {
      hidden: new Set<string>(['loss']),
      pick: null,
      legendRight: 0,
      money: { currency: 'EUR' as const, magnitude: 1_000_000 as const },
      labels: false,
      height: null,
    };

    const [, amounts, prices] = timeline([], rows(5), 6, true, 0, 100, 0, '1875-01-01', {}, [amount, price], view).yAxis;

    expect(amounts.show).toBeFalse();
    expect(prices).toEqual(jasmine.objectContaining({ show: true, offset: 0 }));
    expect(prices.splitLine.show).toBeTrue();
  });
});

describe('the sides of zero', () => {
  const rows = { labels: ['Ред'], isGroupStart: [true] };
  const view = {
    hidden: new Set<string>(),
    pick: null,
    legendRight: 0,
    money: { currency: 'EUR' as const, magnitude: 1_000_000 as const },
    labels: false,
    height: null,
  };
  const points = [
    { date: '2020-12-31', value: -50_000 },
    { date: '2021-12-31', value: 30_000 },
  ];
  const profit: LineChart = { id: 'profit', name: 'Печалба', unit: 'хил. лв.', color: '#ea580c', goodSide: 'above', points };
  const gap: LineChart = { id: 'gap', name: 'Разлика', unit: 'хил. лв.', color: '#7c3aed', goodSide: 'below', points };
  const revenue: LineChart = { id: 'revenue', name: 'Приходи', unit: 'хил. лв.', color: '#ca8a04', points };
  const option: any = timeline([], rows, 6, true, 0, 100, 0, '1875-01-01', {}, [profit, gap, revenue], view);
  const series = (id: string) => option.series.find((s: any) => s.id === `chart-${id}`);
  const sides = (id: string) => {
    const map = option.visualMap.find((m: any) => m.seriesId === `chart-${id}`);
    return { above: map.pieces.find((p: any) => p.gte === 0).color, below: map.pieces.find((p: any) => p.lt === 0).color };
  };

  it('draws the zero level in black, on the lines grid’s time axis', () => {
    expect(option.xAxis[1].axisLine.lineStyle.color).toBe('#0f1115');
  });

  it('fills a line with a good side to zero, green on that side and red on the other', () => {
    expect(series('profit').areaStyle.origin).toBe(0);
    expect(sides('profit')).toEqual({ above: '#16a34a', below: '#dc2626' });
    expect(sides('gap')).toEqual({ above: '#dc2626', below: '#16a34a' });
  });

  it('bounds a piece on each side, which ECharts needs to build the gradient at all', () => {
    const pieces = option.visualMap[0].pieces;

    expect(pieces.some((p: any) => p.lt === 0 && Number.isFinite(p.gte))).toBeTrue();
    expect(pieces.some((p: any) => p.gte === 0 && Number.isFinite(p.lte))).toBeTrue();
  });

  it('leaves a line without a good side unfilled', () => {
    expect(series('revenue').areaStyle).toBeUndefined();
    expect(option.visualMap.some((m: any) => m.seriesId === 'chart-revenue')).toBeFalse();
  });

  it('keeps a filled line’s points in its own colour, over the visual map’s', () => {
    expect(series('profit').data.every((d: any) => d.itemStyle.color === '#ea580c')).toBeTrue();
    expect(Array.isArray(lineSeriesData(revenue, null, view.money)[0])).toBeTrue();
  });
});

describe('litLineData', () => {
  const line = {
    id: 'loss',
    name: 'Загуби',
    unit: '%',
    points: [
      { date: '2023-12-31', value: 20.51 },
      { date: '2024-12-31', value: 22.04 },
      { date: '2025-12-31', value: 24.7 },
    ],
  };
  const money = { currency: 'EUR', magnitude: 1 } as MoneyView;

  it('keeps the points of the line’s own stretches, both ends included', () => {
    expect(litLineData(line, [{ lineId: 'loss', from: '2024-07-11', to: '2025-12-31' }], money).map(([date]: [string, number]) => date)).toEqual([
      '2024-12-31',
      '2025-12-31',
    ]);
  });

  it('is empty when no stretch is the line’s', () => {
    expect(litLineData(line, [{ lineId: 'other', from: '2000-01-01', to: '9999-12-31' }], money)).toEqual([]);
  });
});
