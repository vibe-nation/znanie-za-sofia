import moment from 'moment';
import 'moment/locale/bg';
import { personOfBar } from './bar-person';
import {
  CouncillorsData,
  CouncilMandate,
  INDEPENDENT_FOCUS,
  GROUP_FOCUS_PREFIX,
  FULL_WINDOW,
  TERMS_SERIES_ID,
  fade,
  openingWindow,
  councillorFacts,
  councillorMandateRows,
  mandateSteps,
  COUNCIL_MANDATES_HEADING,
  councillorHits,
  councillorRowTop,
  councillorsChart,
  independentCount,
  groupLegend,
  legendChips,
  pinChip,
  independentStatus,
  moveStatus,
  partyLegend,
  peopleCount,
  seatRows,
  yearsInCouncil,
  type CouncilMayors,
  MAYOR_GROUP,
  councillorsChartHeight,
  mayorTenures,
  chipHolds,
  windowHolding,
} from './councillors';

const mandate = (fullName: string, party: string, term: string, value: [string, string | null], replaces?: string): CouncilMandate => ({
  name: fullName.split(' ')[0],
  fullName,
  party,
  list: party.toUpperCase(),
  term,
  value,
  ...(replaces ? { replaces } : {}),
});

const data = (councillors: CouncilMandate[]): CouncillorsData => ({
  parties: [
    { id: 'a', name: 'A', color: '#111111' },
    { id: 'b', name: 'B', color: '#222222' },
  ],
  terms: [
    { id: 't1', name: '2019 – 2023', election: '2019-10-27', value: ['2019-11-12', '2023-11-13'] },
    { id: 't2', name: '2023 – 2027', election: '2023-10-29', value: ['2023-11-13', null] },
  ],
  councillors,
});

/* The bars, and the rest of the term past those that still run. */
const isTerm = (d: any) => d.content.type === 'mandate';
const barsOf = (chart: any) => chart.series[0].data.filter((d: any) => !isTerm(d));
const termsOf = (chart: any) => chart.series[0].data.filter(isTerm);
/* What the chart draws of a bar, on a canvas that a day is a px of, from 2019 on. */
const DAY = 24 * 3600 * 1000;
const dayPx = (t: number) => (t - Date.parse('2019-01-01')) / DAY;
const drawn = (chart: any, dataIndex: number) => {
  const [series] = chart.series;
  const { value, itemStyle } = series.data[dataIndex];
  return series.renderItem(
    { dataIndex, coordSys: { x: 0, y: 0, width: 5000, height: 1000 } },
    {
      value: (i: number) => value[i],
      coord: ([t, lane]: number[]) => [dayPx(t), 15 + lane * 30],
      size: () => [0, 30],
      visual: () => itemStyle.color,
    }
  );
};
const leaves = (el: any): any[] => (el.children ? el.children.flatMap(leaves) : [el]);
/* The part of a bar after a move: from that day to the mandate's end. */
const moved = (chart: any, dataIndex: number, day: string) =>
  (drawn(chart, dataIndex).children ?? []).filter((c: any) => c.type === 'rect' && Math.abs(c.shape.x - dayPx(Date.parse(day))) < 0.01);

describe('seatRows', () => {
  it('seats the larger party first, by name within a party', () => {
    const rows = seatRows(
      data([
        mandate('B2', 'b', 't1', ['2019-11-12', '2023-11-13']),
        mandate('A1', 'a', 't1', ['2019-11-12', '2023-11-13']),
        mandate('B1', 'b', 't1', ['2019-11-12', '2023-11-13']),
      ])
    );
    expect(rows).toEqual([1, 2, 0]);
  });

  it('gives a successor the row of the councillor they replaced', () => {
    const rows = seatRows(
      data([
        mandate('A1', 'a', 't1', ['2019-11-12', '2023-11-13']),
        mandate('A2', 'a', 't1', ['2019-11-12', '2021-04-21']),
        mandate('A3', 'a', 't1', ['2019-11-12', '2021-05-12']),
        mandate('A4', 'a', 't1', ['2021-05-12', '2023-11-13'], 'A3'),
        mandate('A5', 'a', 't1', ['2021-04-21', '2023-11-13'], 'A2'),
      ])
    );
    expect(rows[3]).toBe(2);
    expect(rows[4]).toBe(1);
  });

  it('starts every council over from the first row', () => {
    const rows = seatRows(
      data([
        mandate('A1', 'a', 't1', ['2019-11-12', '2023-11-13']),
        mandate('B1', 'b', 't2', ['2023-11-13', null]),
        mandate('A1', 'a', 't2', ['2023-11-13', null]),
        mandate('A2', 'a', 't2', ['2023-11-13', null]),
      ])
    );
    expect(rows).toEqual([0, 2, 0, 1]);
  });

  it('opens a new row only when no seat of the party is free', () => {
    const rows = seatRows(data([mandate('A1', 'a', 't1', ['2019-11-12', '2023-11-13']), mandate('A2', 'a', 't1', ['2020-01-01', '2023-11-13'])]));
    expect(rows).toEqual([0, 1]);
  });
});

describe('councillors chart', () => {
  const d = data([
    mandate('A1 Middle Last', 'a', 't1', ['2019-11-12', '2021-04-21']),
    mandate('A2 Middle Last', 'a', 't1', ['2021-04-21', '2023-11-13'], 'A1 Middle Last'),
    mandate('A1 Middle Last', 'a', 't2', ['2023-11-13', null]),
  ]);

  it('counts each person once and each party by its mandates', () => {
    expect(peopleCount(d)).toBe(2);
    expect(partyLegend(d)).toEqual([{ party: d.parties[0], mandates: 3 }]);
  });

  it('puts the party with the most mandates first, whatever the file says', () => {
    const term: [string, string] = ['2019-11-12', '2023-11-13'];
    const won = data([
      mandate('A1 Middle Last', 'a', 't1', term),
      mandate('B1 Middle Last', 'b', 't1', ['2019-11-12', '2020-01-01']),
      mandate('B1 Middle Last', 'b', 't1', ['2021-01-01', '2023-11-13']),
      mandate('B2 Middle Last', 'b', 't1', term),
    ]);
    expect(partyLegend(won).map((x) => [x.party.id, x.mandates])).toEqual([
      ['b', 2],
      ['a', 1],
    ]);
    /* Equal: as the file has them. */
    expect(partyLegend(data(won.councillors.slice(0, 2))).map((x) => x.party.id)).toEqual(['a', 'b']);
  });

  it('gives every bar the party colour, its party and council, and a unique id', () => {
    const bars = barsOf(councillorsChart(d));
    expect(bars.map((x: any) => x.itemStyle.color)).toEqual(['#111111', '#111111', '#111111']);
    expect(bars[0].content.group).toBe('A · 2019 – 2023');
    expect(new Set(bars.map((x: any) => x.content.id)).size).toBe(3);
  });

  it('marks each council’s first sitting', () => {
    /* Not on the bars: the hover that dims those would dim the names too. */
    const chart = councillorsChart(d);
    expect(chart.series[0].markLine).toBeUndefined();
    const lines = chart.series.find((s: any) => s.id === TERMS_SERIES_ID).markLine.data;
    expect(lines.map((l: any) => [l.name, l.xAxis])).toEqual([
      ['2019 – 2023', '2019-11-12'],
      ['2023 – 2027', '2023-11-13'],
    ]);
  });
});

describe('independents', () => {
  const d = data([
    { ...mandate('А1 Middle Last', 'a', 't1', ['2019-11-12', '2023-11-13']), independent: { from: '2021-02-08' } },
    { ...mandate('А2 Средно Ластова', 'a', 't1', ['2019-11-12', '2023-11-13']), independent: {} },
    mandate('B1 Middle Last', 'b', 't1', ['2019-11-12', '2023-11-13']),
  ]);

  it('words the status by gender, with the day when the council gives one', () => {
    expect(independentStatus(d.councillors[0])).toBe('независим от 08.02.2021 г.');
    expect(independentStatus(d.councillors[1])).toBe('независима');
    expect(independentStatus(d.councillors[2])).toBeUndefined();
    expect(independentCount(d)).toBe(2);
  });

  it('badges every independent bar and stripes only the dated part', () => {
    const chart = councillorsChart(d);
    const bars = barsOf(chart);
    expect(bars.map((b: any) => b.value[9])).toEqual(['Н', 'Н', '']);
    expect(bars[0].content.status).toBe('независим от 08.02.2021 г.');
    const [stripes, ...more] = moved(chart, 0, '2021-02-08');
    expect(more).toEqual([]);
    expect(stripes.silent).toBeTrue();
    expect(stripes.shape.x + stripes.shape.width).toBeCloseTo(dayPx(Date.parse('2023-11-13')));
    expect(stripes.style.fill.image).toBeDefined();
    expect(leaves(drawn(chart, 1)).some((c: any) => c.style.fill?.image)).toBeFalse();
  });

  it('keeps only the independents in colour under their focus', () => {
    const colors = barsOf(councillorsChart(d, [], INDEPENDENT_FOCUS)).map((b: any) => b.itemStyle.color);
    expect(colors[0]).toBe('#111111');
    expect(colors[1]).toBe('#111111');
    expect(colors[2]).not.toBe('#222222');
  });
});

describe('the rest of the term', () => {
  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-06-01'));
  });
  afterEach(() => jasmine.clock().uninstall());

  const [now, end] = [Date.parse('2026-06-01'), Date.parse('2027-11-13')];
  const d: CouncillorsData = {
    ...data([
      mandate('A1 Middle Last', 'a', 't1', ['2019-11-12', '2023-11-13']),
      mandate('A1 Middle Last', 'a', 't2', ['2023-11-13', null]),
      mandate('A2 Middle Last', 'a', 't2', ['2023-11-13', '2025-01-01']),
      mandate('A3 Middle Last', 'a', 't2', ['2025-01-01', null], 'A2 Middle Last'),
      { ...mandate('B1 Middle Last', 'b', 't2', ['2023-11-13', null]), group: { id: 'g', from: '2025-04-24' } },
    ]),
    groups: [{ id: 'g', name: 'Спаси София', color: '#10b981' }],
  };

  it('carries each mandate that still runs on from today, to four years after the first sitting', () => {
    expect(termsOf(councillorsChart(d)).map((t: any) => t.value.slice(0, 3))).toEqual([
      [0, now, end],
      [1, now, end],
      [2, now, end],
    ]);
  });

  it('is in the colour the bar ends in, and fades with it', () => {
    const colors = (focus: string | null) => termsOf(councillorsChart(d, [], focus)).map((t: any) => t.itemStyle.color);
    expect(colors(null)).toEqual(['#111111', '#111111', '#10b981']);
    expect(colors('a').slice(0, 2)).toEqual(['#111111', '#111111']);
    expect(colors('a')[2]).not.toBe('#10b981');
  });

  it('tells the council’s term, that its end is expected, and whose bars to light', () => {
    const { content } = termsOf(councillorsChart(d))[1];
    expect(content.name).toBe('Мандат');
    expect(content.group).toBe('СОС 2023 – 2027');
    expect(content.period).toEqual([Date.parse('2023-11-13'), end]);
    expect(content.comment).toContain('Краят е прогноза');
    expect(personOfBar(content.id)).toBe('A3 Middle Last');
    expect(barsOf(councillorsChart(d)).map((b: any) => b.content.id)).not.toContain(content.id);
  });

  it('fits in the years of the chart, past a line at today', () => {
    const chart = councillorsChart(d);
    expect(chart.xAxis.max.getTime()).toBe(end);
    const line = chart.series.find((s: any) => s.id === 'council-now');
    expect(line.markLine.data[0].xAxis).toBe(now);
    /* The one kind of series the page brings ECharts. */
    expect(line.type).toBe('custom');
  });

  it('is none once the four years are over', () => {
    jasmine.clock().mockDate(new Date('2027-11-14'));
    const chart = councillorsChart(d);
    expect(termsOf(chart)).toEqual([]);
    expect(chart.xAxis.max.getTime()).toBe(Date.now());
  });
});

describe('council groups', () => {
  const d: CouncillorsData = {
    ...data([
      { ...mandate('B1 Middle Last', 'b', 't2', ['2023-11-13', null]), group: { id: 'g', from: '2025-04-24' } },
      { ...mandate('B2 Middle Last', 'b', 't2', ['2023-11-13', null]), group: { id: 'g', from: '2025-04-24' }, independent: { from: '2025-06-26' } },
      mandate('B3 Middle Last', 'b', 't2', ['2023-11-13', null]),
    ]),
    groups: [{ id: 'g', name: 'Спаси София', color: '#10b981' }],
  };

  it('names the group and its day, the independents first when both apply', () => {
    expect(moveStatus(d.councillors[0], d.groups)).toBe('Спаси София от 24.04.2025 г.');
    expect(moveStatus(d.councillors[1], d.groups)).toBe('независим от 26.06.2025 г.');
    expect(moveStatus(d.councillors[2], d.groups)).toBeUndefined();
    expect(groupLegend(d)).toEqual([{ group: d.groups![0], mandates: 2 }]);
  });

  it('lists the legend as parties, then council groups, then the independents', () => {
    expect(legendChips(d).map((c) => [c.id, c.name, c.mandates])).toEqual([
      ['b', d.parties.find((p) => p.id === 'b')!.name, 3],
      ['group:g', 'Група „Спаси София“', 2],
      ['independent', 'Независими', 1],
    ]);
    expect(legendChips(d)[2].color).toBeUndefined();
  });

  it('brings a pressed chip to the front only when the folded row would hide it', () => {
    const chips = legendChips(d);
    const ids = (fit: number, focus: string | null) => pinChip(chips, fit, focus).map((c) => c.id);
    expect(ids(2, null)).toEqual(['b', 'group:g', 'independent']);
    expect(ids(2, 'group:g')).toEqual(['b', 'group:g', 'independent']);
    expect(ids(2, 'independent')).toEqual(['independent', 'b', 'group:g']);
    expect(ids(2, 'gone')).toEqual(['b', 'group:g', 'independent']);
  });

  it('badges only the move to the independents, and colours the move to a group', () => {
    const chart = councillorsChart(d);
    expect(barsOf(chart).map((b: any) => b.value[9])).toEqual(['', 'Н', '']);
    expect(barsOf(chart)[0].content.status).toBe('Спаси София от 24.04.2025 г.');
    const [solid] = moved(chart, 0, '2025-04-24');
    const color = d.groups!.find((g) => g.id === 'g')!.color;
    expect(solid.style.fill).toBe(color);
    /* Dimmed, it is as pale as the rest and still opaque: the bar's own colour lies under it. */
    expect(solid.blur.style).toEqual({ fill: fade(color, 0.5), opacity: 1 });
  });

  it('keeps only the group in colour under its focus', () => {
    const colors = barsOf(councillorsChart(d, [], GROUP_FOCUS_PREFIX + 'g')).map((b: any) => b.itemStyle.color);
    expect(colors.slice(0, 2)).toEqual(['#222222', '#222222']);
    expect(colors[2]).not.toBe('#222222');
  });
});

describe('what the hover dims', () => {
  const d = data([
    mandate('А1 Middle Last', 'a', 't1', ['2019-11-12', '2023-11-13']),
    { ...mandate('B1 Middle Last', 'b', 't1', ['2019-11-12', '2023-11-13']), independent: { from: '2021-02-08' } },
    mandate('А1 Middle Last', 'a', 't2', ['2023-11-13', null]),
  ]);
  const nameAt = (chart: any, i: number) => chart.series[0].data[i].content.id.split('|')[1];
  const all = (chart: any) => chart.series[0].data.map((_: unknown, i: number) => drawn(chart, i));

  it('keeps all the mandates of a person lit, and the rest of the one that runs', () => {
    const chart = councillorsChart(d);
    all(chart).forEach((el: any, i: number) => {
      const own = chart.series[0].data.flatMap((_: unknown, j: number) => (nameAt(chart, j) === nameAt(chart, i) ? [j] : []));
      expect(el.focus).toEqual(own);
      expect(el.blurScope).toBe('series');
    });
  });

  it('dims every part of a bar by half, the badge’s and the stripes’ too', () => {
    const parts = all(councillorsChart(d)).flatMap(leaves);
    expect(parts.length).toBeGreaterThan(5);
    expect(parts.every((c: any) => c.blur.style.opacity === (c.style.opacity ?? 1) * 0.5)).toBeTrue();
  });

  it('dims nothing with the dimming turned off', () => {
    const els = all(councillorsChart(d, [], null, null, [], null, false));
    expect(els.every((el: any) => el.focus === undefined && el.blurScope === undefined)).toBeTrue();
    expect(els.flatMap(leaves).every((c: any) => c.blur === undefined)).toBeTrue();
  });

  it('keeps the years out of the bars’ numbering, which the hover goes by', () => {
    expect(councillorsChart(d).dataZoom.every((z: any) => z.filterMode === 'none')).toBeTrue();
  });
});

describe('the name search', () => {
  const d = data([
    mandate('Петър Иванов Петров', 'a', 't1', ['2019-11-12', '2023-11-13']),
    mandate('Петър Иванов Петров', 'b', 't2', ['2023-11-13', null]),
    mandate('Иван Петров Колев', 'a', 't1', ['2019-11-12', '2023-11-13']),
    mandate('Анна Колева Иванова', 'b', 't2', ['2023-11-13', null]),
  ]);

  it('finds a person by every word typed, in any order, once however many councils', () => {
    const hits = councillorHits(d, '  петров ПЕТЪР ');
    expect(hits.map((h) => h.fullName)).toEqual(['Петър Иванов Петров']);
    expect(hits[0].terms).toBe(2);
    expect(hits[0].color).toBe('#222222');
  });

  it('joins back-to-back councils into one span of years', () => {
    expect(councillorHits(d, 'петър')[0].years).toBe('2019 – 2027');
    expect(councillorHits(d, 'колев петров')[0].years).toBe('2019 – 2023');
  });

  it('lists the hits in the alphabet’s order and answers nothing to no text', () => {
    expect(councillorHits(d, 'иван').map((h) => h.fullName)).toEqual(['Анна Колева Иванова', 'Иван Петров Колев', 'Петър Иванов Петров']);
    expect(councillorHits(d, '   ')).toEqual([]);
  });

  it('lights only the picked people, whatever party is in focus', () => {
    const colors = barsOf(councillorsChart(d, [], 'a', FULL_WINDOW, ['Петър Иванов Петров'])).map((b: any) => b.itemStyle.color);
    expect(colors.filter((c: string) => c === '#111111' || c === '#222222').length).toBe(2);
  });

  it('gives the top of the highest row a picked person sits in', () => {
    const rows = seatRows(d);
    const top = councillorRowTop(d, ['Иван Петров Колев']);
    expect(top).not.toBeNull();
    expect(councillorRowTop(d, ['Никой'])).toBeNull();
    expect(councillorRowTop(d, ['Иван Петров Колев', 'Петър Иванов Петров'])).toBe(Math.min(top!, councillorRowTop(d, ['Петър Иванов Петров'])!));
    expect(rows.length).toBe(4);
  });
});

describe('years in the council', () => {
  const d = data([
    mandate('Дълги Двата Мандата', 'a', 't1', ['2015-11-12', '2019-11-12']),
    mandate('Дълги Двата Мандата', 'a', 't1', ['2019-11-12', '2023-11-13']),
    mandate('Кратък Почти Година', 'b', 't1', ['2019-11-12', '2020-10-20']),
    mandate('Без Четири Седмици', 'b', 't1', ['2019-11-19', '2023-10-16']),
  ]);

  it('sums every mandate of a person and rounds to whole years', () => {
    const years = yearsInCouncil(d);
    expect(years.get('Дълги Двата Мандата')).toBe(8);
    expect(years.get('Кратък Почти Година')).toBe(1);
    expect(years.get('Без Четири Седмици')).toBe(4);
  });

  it('fades the bars of everyone outside the range, both ends included', () => {
    const colors = barsOf(councillorsChart(d, [], null, FULL_WINDOW, [], { min: 4, max: 8 })).map((b: any) => b.itemStyle.color);
    const lit = colors.filter((c: string) => c === '#111111' || c === '#222222').length;
    expect(lit).toBe(3);
  });

  it('narrows a pick too: a picked person outside the range fades', () => {
    const colors = barsOf(councillorsChart(d, [], null, FULL_WINDOW, ['Кратък Почти Година'], { min: 4, max: 8 })).map((b: any) => b.itemStyle.color);
    expect(colors.some((c: string) => c === '#111111' || c === '#222222')).toBeFalse();
  });
});

describe('the opening window', () => {
  const day = 24 * 3600 * 1000;
  const min = Date.parse('1995-11-17');
  const max = Date.parse('2035-11-01');
  const term = { value: ['2023-11-14', '2027-11-14'] as [string, string] };

  it('runs from the axis’ start to a day past the end of the sitting council', () => {
    const w = openingWindow(min, max, term);
    expect(w.start).toBe(0);
    expect(min + (w.end / 100) * (max - min)).toBeCloseTo(Date.parse('2027-11-14') + day, -3);
  });

  it('starts where it is told to', () => {
    const from = Date.parse('2019-11-11');
    const w = openingWindow(min, max, term, from);
    expect(min + (w.start / 100) * (max - min)).toBeCloseTo(from, -3);
  });

  it('runs to the axis’ end without a sitting council, and no further than it', () => {
    expect(openingWindow(min, max, undefined)).toEqual(FULL_WINDOW);
    expect(openingWindow(min, Date.parse('2027-11-14'), term).end).toBe(100);
  });
});

describe('the card’s figures', () => {
  const d = data([
    mandate('Петър Иванов Петров', 'a', 't1', ['2019-11-12', '2023-11-13']),
    mandate('Петър Иванов Петров', 'b', 't2', ['2023-11-13', null]),
    mandate('Иван Петров Колев', 'a', 't1', ['2019-11-12', '2020-10-20']),
  ]);

  it('gives the time to the day and the councils, back-to-back ones joined', () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-12-14T12:00:00Z'));
    try {
      expect(councillorFacts(d, 'Петър Иванов Петров')).toEqual([
        { label: 'Години в съвета', value: '7 години, 1 месец, 2 дни' },
        { label: 'Мандати', value: '2 · 2019 – 2027' },
      ]);
      expect(councillorFacts(d, 'Иван Петров Колев')[0].value).toBe('11 месеца, 8 дни');
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('puts them on every bar of the chart', () => {
    const bars = barsOf(councillorsChart(d));
    expect(bars.every((b: any) => b.content.facts?.length === 2)).toBeTrue();
  });
});

describe('the mayors’ row', () => {
  const d = data([mandate('Анна Б В', 'a', 't1', ['2019-11-12', '2023-11-13']), mandate('Борис Г Д', 'b', 't2', ['2023-11-13', null])]);
  const mayors: CouncilMayors = {
    items: [
      { name: 'Стар Кмет', fullName: 'Стар Х Кмет', value: ['2015-11-12', '2018-01-01'] },
      { name: 'Първи Кмет', fullName: 'Първи Х Кмет', value: ['2018-01-01', '2020-01-01'] },
      { name: 'Първи Кмет', fullName: 'Първи Х Кмет', value: ['2020-01-01', '2023-11-13'] },
      { name: 'Нов Кмет', fullName: 'Нов Х Кмет', value: ['2023-11-13', null] },
    ],
    mandate: [{ value: ['2023-11-13', '2099-11-13'], comment: 'Прогноза.' }],
    parties: { 'Първи Х Кмет': 'a', 'Нов Х Кмет': 'b' },
  };

  it('keeps every mayor, those before the first council too, a party only from when it sat', () => {
    expect(mayorTenures(d, mayors).map((t) => [t.item.value[0], t.party?.id])).toEqual([
      ['2015-11-12', undefined],
      ['2018-01-01', undefined],
      ['2020-01-01', 'a'],
      ['2023-11-13', 'b'],
    ]);
  });

  it('takes a tenure’s own party first', () => {
    const own: CouncilMayors = { ...mayors, items: [{ ...mayors.items[3], party: 'a' }] };
    expect(mayorTenures(d, own).map((t) => t.party?.id)).toEqual(['a']);
  });

  it('names whose candidate a mayor was only where the tenure says so', () => {
    const description = (item: Partial<CouncilMayors['items'][number]>) => {
      const own: CouncilMayors = { ...mayors, items: [{ ...mayors.items[3], ...item }] };
      return barsOf(councillorsChart(d, [], null, FULL_WINDOW, [], null, true, own))[0].content.description;
    };
    expect(description({ party: 'a' })).toBe('Кандидат на A');
    expect(description({ party: 'a', partyMember: true })).toBe('A');
    expect(description({})).toBe('B');
  });

  it('puts them in a row over the seats, an empty one between, which it adds to the height', () => {
    const chart = councillorsChart(d, [], null, FULL_WINDOW, [], null, true, mayors);
    const rowOf = (name: string) => barsOf(chart).find((b: any) => b.name === name).value[0];
    expect(rowOf('Първи Кмет')).toBe(0);
    expect(rowOf('Нов Кмет')).toBe(0);
    expect(rowOf('Анна')).toBe(2);
    expect(councillorsChartHeight(d, mayors) - councillorsChartHeight(d)).toBe(44);
    expect(councillorRowTop(d, ['Анна Б В'], mayors)! - councillorRowTop(d, ['Анна Б В'])!).toBe(44);
  });

  it('carries the mayor on to the end of the term, by the committees’ ids', () => {
    const chart = councillorsChart(d, [], null, FULL_WINDOW, [], null, true, mayors);
    const rest = termsOf(chart).find((t: any) => t.content.group === MAYOR_GROUP);
    expect(rest.value[0]).toBe(0);
    expect(rest.value[2]).toBe(Date.parse('2099-11-13'));
    expect(rest.content.id).toBe('committee||term|Нов Х Кмет|2023-11-13');
    const bar = barsOf(chart).find((b: any) => b.name === 'Нов Кмет');
    expect(personOfBar(bar.content.id)).toBe('Нов Х Кмет');
    expect(bar.content.description).toBe('B');
  });

  it('starts the axis at the first mayor’s first day, and opens on the first council', () => {
    const chart = councillorsChart(d, [], null, null, [], null, true, mayors);
    const min = Date.parse('2015-11-12');
    expect(chart.xAxis.min.getTime()).toBe(min);
    const span = chart.xAxis.max.getTime() - min;
    expect(chart.dataZoom[0].start).toBeCloseTo(((Date.parse('2019-11-12') - DAY - min) / span) * 100, 6);
    expect(barsOf(chart).some((b: any) => b.name === 'Стар Кмет')).toBeTrue();
    /* Without the mayors, a day before the first council's first sitting. */
    expect(councillorsChart(d).xAxis.min.getTime()).toBe(Date.parse('2019-11-12') - DAY);
  });

  it('lights a mayor by their party’s chip', () => {
    const chart = councillorsChart(d, [], 'b', FULL_WINDOW, [], null, true, mayors);
    const color = (name: string) => barsOf(chart).filter((b: any) => b.name === name)[0].itemStyle.color;
    expect(color('Нов Кмет')).toBe('#222222');
    expect(color('Първи Кмет')).toBe(fade('#9ca3af'));
  });
});

describe('chipHolds', () => {
  const m = { party: 'a', group: { id: 'g', from: '2025-01-01' }, independent: undefined };
  it('holds a mandate by its party, its council group or its move to the independents', () => {
    expect(chipHolds('a', m)).toBeTrue();
    expect(chipHolds('b', m)).toBeFalse();
    expect(chipHolds(GROUP_FOCUS_PREFIX + 'g', m)).toBeTrue();
    expect(chipHolds(GROUP_FOCUS_PREFIX + 'h', m)).toBeFalse();
    expect(chipHolds(INDEPENDENT_FOCUS, m)).toBeFalse();
    expect(chipHolds(INDEPENDENT_FOCUS, { party: 'a', independent: {} })).toBeTrue();
  });
});

describe('windowHolding', () => {
  it('widens the window just enough to hold the stretch', () => {
    expect(windowHolding({ start: 40, end: 100 }, 0, 1000, 100, 200)).toEqual({ start: 10, end: 100 });
    expect(windowHolding({ start: 0, end: 30 }, 0, 1000, 100, 500)).toEqual({ start: 0, end: 50 });
  });

  it('keeps the window that already holds it', () => {
    const window = { start: 5, end: 60 };
    expect(windowHolding(window, 0, 1000, 100, 200)).toBe(window);
  });

  it('stays within the axis', () => {
    expect(windowHolding({ start: 40, end: 60 }, 0, 1000, -500, 2000)).toEqual({ start: 0, end: 100 });
  });
});

describe('a question’s lights', () => {
  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-06-01'));
  });
  afterEach(() => jasmine.clock().uninstall());

  const d: CouncillorsData = data([
    mandate('Анна Б В', 'a', 't1', ['2019-11-12', '2023-11-13']),
    { ...mandate('Борис Г Д', 'b', 't2', ['2023-11-13', null]), independent: { from: '2024-02-08' } },
    { ...mandate('Вера Е Ж', 'b', 't2', ['2023-11-13', null]), independent: { from: '2024-02-08' } },
    mandate('Галя З И', 'a', 't2', ['2023-11-13', null]),
  ]);
  const mayors: CouncilMayors = {
    items: [
      { name: 'Първи Кмет', fullName: 'Първи Х Кмет', value: ['2019-11-12', '2023-11-13'] },
      { name: 'Нов Кмет', fullName: 'Нов Х Кмет', value: ['2023-11-13', null] },
    ],
    mandate: [{ value: ['2023-11-13', '2027-11-13'] }],
    parties: { 'Първи Х Кмет': 'a', 'Нов Х Кмет': 'b' },
  };
  const holds =
    (...names: string[]) =>
    (m: { fullName: string }) =>
      names.includes(m.fullName);
  /* What the chart draws, bar by bar, besides its options: the moves are
     drawn by the render function and not set in the options. */
  const plain = (chart: any) => JSON.parse(JSON.stringify({ chart, drawn: chart.series[0].data.map((_: unknown, i: number) => drawn(chart, i)) }));
  /* The reader's own choices, each of which lights someone else: a pick in
     the search, and a chip pressed with the years narrowed (Борис and Вера,
     three years each, and no mayor). */
  type Reader = Parameters<typeof councillorsChart>;
  const picking: Reader = [d, [], null, FULL_WINDOW, ['Галя З И'], null, true, mayors];
  const pressing: Reader = [d, [], 'b', FULL_WINDOW, [], { min: 3, max: 3 }, true, mayors];
  const build = ([council, people, focus, window, picked, years, dim, mayorsRow]: Reader, question: Reader[8] = null) =>
    councillorsChart(council, people, focus, window, picked, years, dim, mayorsRow, question);
  const colors = (chart: any) => barsOf(chart).map((b: any) => [b.name, b.itemStyle.color]);

  it('keeps the colour of the bars it holds and fades the rest and the mayors, whatever the reader chose', () => {
    for (const reader of [picking, pressing]) {
      expect(colors(build(reader, holds('Анна Б В')))).toEqual([
        ['Първи Кмет', fade('#111111')],
        ['Нов Кмет', fade('#222222')],
        ['Анна', '#111111'],
        ['Борис', fade('#222222')],
        ['Вера', fade('#222222')],
        ['Галя', fade('#111111')],
      ]);
    }
  });

  it('keeps the rest of a lit mandate’s term lit with it', () => {
    const rest = termsOf(build(picking, holds('Борис Г Д'))).filter((t: any) => t.content.id.startsWith('council|'));
    expect(rest.map((t: any) => [personOfBar(t.content.id), t.itemStyle.color])).toEqual([
      ['Борис Г Д', '#222222'],
      ['Вера Е Ж', fade('#222222')],
      ['Галя З И', fade('#111111')],
    ]);
  });

  it('draws the move of the bars it holds, and of no other', () => {
    const chart = build(picking, holds('Борис Г Д'));
    const at = (name: string) => chart.series[0].data.findIndex((b: any) => b.name === name && !isTerm(b));
    expect(moved(chart, at('Борис'), '2024-02-08').length).toBe(1);
    expect(moved(chart, at('Вера'), '2024-02-08')).toEqual([]);
  });

  it('changes nothing when it holds no bar of the chart', () => {
    for (const reader of [picking, pressing]) {
      expect(plain(build(reader, holds('Никой')))).toEqual(plain(build(reader)));
    }
  });

  it('leaves the reader’s choices as they were once it is let go', () => {
    for (const reader of [picking, pressing]) {
      const before = plain(build(reader));
      expect(plain(build(reader, holds('Анна Б В')))).not.toEqual(before);
      expect(plain(build(reader, null))).toEqual(before);
    }
  });

  it('widens the window to hold a lit bar out of view, in both the slider and the wheel', () => {
    const window = { start: 90, end: 100 };
    const chart = councillorsChart(d, [], null, window, [], null, true, null, holds('Анна Б В'));
    const [min, max] = [chart.xAxis.min.getTime(), chart.xAxis.max.getTime()];
    const start = ((Date.parse('2019-11-12') - min) / (max - min)) * 100;
    expect(chart.dataZoom[0].start).toBeCloseTo(start);
    expect(chart.dataZoom[0].end).toBe(100);
    expect(chart.dataZoom[1].start).toBeCloseTo(start);
    expect(chart.dataZoom[1].end).toBe(100);
    /* A mandate that still runs ends today, which this window already
       holds, and not at the end of the term, which it does not. */
    const now = { start: 40, end: 85 };
    expect(councillorsChart(d, [], null, now, [], null, true, null, holds('Галя З И')).dataZoom[0]).toEqual(jasmine.objectContaining(now));
  });
});

describe('councillorMandateRows', () => {
  const council = data([
    mandate('Анна Б В', 'b', 't2', ['2023-11-13', null]),
    mandate('Анна Б В', 'a', 't1', ['2019-11-12', '2023-11-13']),
    mandate('Иван Б В', 'a', 't1', ['2019-11-12', '2023-11-13']),
  ]);

  it('lists the person’s mandates alone, earliest first, as their bars’ cards name them', () => {
    const rows = councillorMandateRows(council, 'Анна Б В', null);
    expect(rows.map((r) => [r.role, r.color, r.from, r.heading, r.uncounted])).toEqual([
      ['A · 2019 – 2023', '#111111', Date.parse('2019-11-12'), COUNCIL_MANDATES_HEADING, undefined],
      ['B · 2023 – 2027', '#222222', Date.parse('2023-11-13'), COUNCIL_MANDATES_HEADING, undefined],
    ]);
  });

  it('finds each row’s card by the id of its bar', () => {
    const chart = councillorsChart(council);
    const ids = new Set(barsOf(chart).map((d: any) => d.content.id));
    const rows = councillorMandateRows(council, 'Анна Б В', null);
    expect(rows.every((r) => ids.has(r.id!))).toBeTrue();
    const groups = new Map(barsOf(chart).map((d: any) => [d.content.id, d.content.group]));
    expect(rows.map((r) => groups.get(r.id!))).toEqual(rows.map((r) => r.role));
  });

  it('marks the open card’s mandate, and the running one for the rest of its term', () => {
    const [first, last] = councillorMandateRows(council, 'Анна Б В', 'council|Анна Б В|2019-11-12');
    expect([first.isCurrent, last.isCurrent]).toEqual([true, false]);
    const [, running] = councillorMandateRows(council, 'Анна Б В', 'council|Анна Б В|мандат');
    expect(running.isCurrent).toBeTrue();
  });

  it('is empty for someone who never sat', () => {
    expect(councillorMandateRows(council, 'Никой', null)).toEqual([]);
  });
});

describe('mandateSteps', () => {
  beforeAll(() => moment.locale('bg'));
  afterAll(() => moment.locale('en'));
  const council: CouncillorsData = {
    ...data([]),
    parties: [{ id: 'vaz', name: 'Възраждане', color: '#3f6212' }],
    groups: [{ id: 'spasi', name: 'Спаси София', color: '#F4B42B' }],
  };
  const m = (more: Partial<CouncilMandate>): CouncilMandate => ({
    ...mandate('Иван Михайлов Алексиев', 'vaz', 't2', ['2023-11-13', null]),
    list: 'ВЪЗРАЖДАНЕ',
    ...more,
  });

  it('is the list alone, with its logo and election, for a mandate that never moved', () => {
    const [list, ...rest] = mandateSteps(m({ value: ['2019-11-12', '2023-11-13'], term: 't1' }), council);
    expect(rest).toEqual([]);
    expect([list.kind, list.name, list.color, list.logo?.src]).toEqual(['list', 'Възраждане', '#3f6212', 'assets/parties/vazrazhdane.png']);
    expect(list.note).toBe('Избран от листата „ВЪЗРАЖДАНЕ“ на изборите на 27 октомври 2019 г.');
    expect(list.when).toBe('12 ноември 2019 г. — 13 ноември 2023 г.');
    expect(list.share).toBe(1);
  });

  it('gives a list left on the first day no days of its own, and the independents theirs to today', () => {
    const [list, independent] = mandateSteps(m({ independent: { from: '2023-11-13' } }), council);
    expect(list.when).toBe('');
    expect([independent.kind, independent.name, independent.when]).toEqual(['independent', 'Независим', '13 ноември 2023 г. — до днес']);
    /* Striped in the card, as on the bar: the list's colour, all of the strip. */
    expect(independent.color).toBe(list.color);
    expect([list.share, independent.share]).toEqual([0, 1]);
  });

  it('ends the list on the day of a move to a group, which takes the group’s name, colour and logo', () => {
    const [list, group] = mandateSteps(m({ group: { id: 'spasi', from: '2025-04-24' } }), council);
    expect(list.when).toBe('13 ноември 2023 г. — 24 април 2025 г.');
    expect([group.kind, group.name, group.color, group.logo?.src]).toEqual(['group', 'Спаси София', '#F4B42B', 'assets/parties/spasi-sofia.svg']);
    expect(list.share! + group.share!).toBeCloseTo(1, 9);
    expect(list.share!).toBeGreaterThan(0);
  });

  it('says a woman was elected and is independent, and leaves the days out where the move has none', () => {
    const [list, independent] = mandateSteps(m({ fullName: 'Ваня Руменова Григорова', independent: {} }), council);
    expect(list.note.startsWith('Избрана')).toBeTrue();
    expect([list.when, independent.name, independent.when]).toEqual(['', 'Независима', '']);
    expect([list.share, independent.share]).toEqual([null, null]);
  });
});

describe('the open card’s bar', () => {
  const d = data([
    mandate('Анна Б В', 'a', 't1', ['2019-11-12', '2023-11-13']),
    mandate('Анна Б В', 'b', 't2', ['2023-11-13', null]),
    mandate('Иван Б В', 'a', 't1', ['2019-11-12', '2023-11-13']),
  ]);
  const states = (selected: string | null) => {
    const chart = councillorsChart(d, [], null, null, [], null, true, null, null, [], selected);
    return Object.fromEntries(barsOf(chart).map((b: any) => [b.content.id, b.value[7]]));
  };

  it('is pressed as on the timeline, the person’s other bars related, the rest as they were', () => {
    expect(states('council|Анна Б В|2019-11-12')).toEqual({
      'council|Анна Б В|2019-11-12': 1,
      'council|Анна Б В|2023-11-13': 3,
      'council|Иван Б В|2019-11-12': 0,
    });
  });

  it('presses the running mandate for the rest of its term', () => {
    expect(states('council|Анна Б В|мандат')['council|Анна Б В|2023-11-13']).toBe(1);
  });

  it('presses nothing without a card, or with one of another chart', () => {
    expect(Object.values(states(null))).toEqual([0, 0, 0]);
    expect(Object.values(states('committee|fin|chair|Анна Б В|0'))).toEqual([0, 0, 0]);
  });
});
