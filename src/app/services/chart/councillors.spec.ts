import {
  CouncillorsData,
  CouncilMandate,
  INDEPENDENT_FOCUS,
  GROUP_FOCUS_PREFIX,
  FULL_WINDOW,
  MOVES_SERIES_ID,
  defaultWindow,
  councillorFacts,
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
    const series = councillorsChart(d).series[0];
    expect(series.data.map((x: any) => x.itemStyle.color)).toEqual(['#111111', '#111111', '#111111']);
    expect(series.data[0].content.group).toBe('A · СОС 2019 – 2023');
    expect(new Set(series.data.map((x: any) => x.content.id)).size).toBe(3);
  });

  it('marks each council’s first sitting', () => {
    const lines = councillorsChart(d).series[0].markLine.data;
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
    const bars = chart.series[0].data;
    expect(bars.map((b: any) => b.value[9])).toEqual(['Н', 'Н', '']);
    expect(bars[0].content.status).toBe('независим от 08.02.2021 г.');
    const stripes = chart.series.find((s: any) => s.id === MOVES_SERIES_ID);
    expect(stripes.silent).toBeTrue();
    expect(stripes.data).toEqual([[0, new Date('2021-02-08').getTime(), new Date('2023-11-13').getTime(), 0]]);
  });

  it('keeps only the independents in colour under their focus', () => {
    const colors = councillorsChart(d, [], INDEPENDENT_FOCUS).series[0].data.map((b: any) => b.itemStyle.color);
    expect(colors[0]).toBe('#111111');
    expect(colors[1]).toBe('#111111');
    expect(colors[2]).not.toBe('#222222');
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
    expect(chart.series[0].data.map((b: any) => b.value[9])).toEqual(['', 'Н', '']);
    expect(chart.series[0].data[0].content.status).toBe('Спаси София от 24.04.2025 г.');
    const moves = chart.series.find((s: any) => s.id === MOVES_SERIES_ID).data;
    expect(moves.map((m: any[]) => m[3])).toEqual([1, 0]);
  });

  it('keeps only the group in colour under its focus', () => {
    const colors = councillorsChart(d, [], GROUP_FOCUS_PREFIX + 'g').series[0].data.map((b: any) => b.itemStyle.color);
    expect(colors.slice(0, 2)).toEqual(['#222222', '#222222']);
    expect(colors[2]).not.toBe('#222222');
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
    const colors = councillorsChart(d, [], 'a', FULL_WINDOW, ['Петър Иванов Петров']).series[0].data.map((b: any) => b.itemStyle.color);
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
    const colors = councillorsChart(d, [], null, FULL_WINDOW, [], { min: 4, max: 8 }).series[0].data.map((b: any) => b.itemStyle.color);
    const lit = colors.filter((c: string) => c === '#111111' || c === '#222222').length;
    expect(lit).toBe(3);
  });

  it('narrows a pick too: a picked person outside the range fades', () => {
    const colors = councillorsChart(d, [], null, FULL_WINDOW, ['Кратък Почти Година'], { min: 4, max: 8 }).series[0].data.map((b: any) => b.itemStyle.color);
    expect(colors.some((c: string) => c === '#111111' || c === '#222222')).toBeFalse();
  });
});

describe('the opening window', () => {
  it('shows the last twenty years of a longer axis', () => {
    const w = defaultWindow(new Date('1995-11-18'), new Date('2025-11-18'));
    expect(w.end).toBe(100);
    expect(w.start).toBeCloseTo(33.3, 0);
  });

  it('shows all of an axis shorter than twenty years', () => {
    expect(defaultWindow(new Date('2019-11-12'), new Date('2025-11-18'))).toEqual(FULL_WINDOW);
  });
});

describe('the card’s figures', () => {
  const d = data([
    mandate('Петър Иванов Петров', 'a', 't1', ['2019-11-12', '2023-11-13']),
    mandate('Петър Иванов Петров', 'b', 't2', ['2023-11-13', null]),
    mandate('Иван Петров Колев', 'a', 't1', ['2019-11-12', '2020-10-20']),
  ]);

  it('gives the years and the councils, back-to-back ones joined', () => {
    expect(councillorFacts(d, 'Петър Иванов Петров', 7)).toEqual([
      { label: 'Години в съвета', value: '7 години' },
      { label: 'Мандати', value: '2 · 2019 – 2027' },
    ]);
    expect(councillorFacts(d, 'Иван Петров Колев', 1)[0].value).toBe('1 година');
  });

  it('puts them on every bar of the chart', () => {
    const bars = councillorsChart(d).series[0].data;
    expect(bars.every((b: any) => b.content.facts?.length === 2)).toBeTrue();
  });
});
