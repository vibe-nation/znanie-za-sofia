import {
  findHighlight,
  Highlight,
  highlightBarIds,
  highlightMatcher,
  highlightRows,
  chipRefs,
  highlightRefs,
  highlightStretches,
  highlightText,
  holdsHighlight,
  partSource,
  sourceLabel,
} from './highlights';

const owners = 'Собственост и управление на Топлофикация София';
const municipality: Highlight = {
  id: 'obshtinata-ot-2010',
  text: 'От 22 декември 2010 г. „Топлофикация София“ се управлява от Столична община.',
  bars: [
    { row: owners, name: 'Общината · едностепенно', from: '2010-12-22' },
    { row: owners, name: 'Общината · двустепенно', from: '2018-12-20' },
  ],
};

describe('highlightBarIds', () => {
  it('names the bars as the chart does: row, name and first day', () => {
    expect(highlightBarIds(municipality)).toEqual([`${owners}|Общината · едностепенно|2010-12-22`, `${owners}|Общината · двустепенно|2018-12-20`]);
  });
});

describe('highlightRows', () => {
  it('lists each row once', () => {
    expect(highlightRows(municipality)).toEqual([owners]);
  });
});

describe('highlightMatcher', () => {
  const day = (iso: string) => Date.parse(iso);
  const fandakova: Highlight = {
    id: 'gerb-fandakova',
    text: '',
    spans: [{ rows: ['Кмет на София', 'Директор на Топлофикация София'], from: '2009-11-23', to: '2023-11-13' }],
  };
  const lit = highlightMatcher(fandakova);
  const bar = (group: string, from: string, to: string) => ({ id: `${group}|x|${from}`, group, from: day(from), to: day(to) });

  it('lights every bar of the rows that runs within the span', () => {
    expect(lit(bar('Кмет на София', '2015-11-12', '2019-11-12'))).toBeTrue();
    expect(lit(bar('Директор на Топлофикация София', '2008-01-01', '2010-06-01'))).toBeTrue();
  });

  it('leaves out a tenure that only touches the span at its edge', () => {
    expect(lit(bar('Кмет на София', '2023-11-13', '2026-12-09'))).toBeFalse();
    expect(lit(bar('Кмет на София', '2007-11-19', '2009-07-27'))).toBeFalse();
  });

  it('leaves out the rows the span does not name', () => {
    expect(lit(bar('Народно събрание', '2015-01-01', '2016-01-01'))).toBeFalse();
  });

  it('with `starting`, lights only the bars that begin in the span', () => {
    const appointed = highlightMatcher({
      id: 'appointed',
      text: '',
      spans: [{ rows: ['Директор на Топлофикация София'], from: '2010-12-22', to: '2023-11-13', starting: true }],
    });
    expect(appointed(bar('Директор на Топлофикация София', '2010-12-22', '2012-01-01'))).toBeTrue();
    expect(appointed(bar('Директор на Топлофикация София', '2009-06-01', '2011-06-01'))).toBeFalse();
    expect(appointed(bar('Директор на Топлофикация София', '2023-11-13', '2024-06-01'))).toBeFalse();
  });

  it('lights a bar named one by one', () => {
    expect(highlightMatcher(municipality)({ id: `${owners}|Общината · едностепенно|2010-12-22`, group: owners, from: 0, to: 1 })).toBeTrue();
  });
});

describe('highlightStretches', () => {
  it('draws nothing out on a line named without a stretch', () => {
    expect(highlightStretches({ id: 'x', text: '', lines: [{ id: 'toplofikacia-network-heat-loss' }] })).toEqual([]);
  });

  it('runs a stretch with no end to the line’s last point', () => {
    const stretches = highlightStretches({ id: 'x', text: '', lines: [{ id: 'toplofikacia-network-heat-loss', from: '2024-07-11', to: null }] });
    expect(stretches).toEqual([{ lineId: 'toplofikacia-network-heat-loss', from: '2024-07-11', to: '9999-12-31' }]);
  });
});

describe('sourceLabel', () => {
  it('names the source, then who published it and when', () => {
    expect(sourceLabel({ name: 'Остър сблъсък', media: 'NOVA', date: '2026-12-09', link: [] })).toBe('Остър сблъсък (NOVA, 09.12.2026)');
  });

  it('is the title alone without publisher or day', () => {
    expect(sourceLabel({ name: 'Остър сблъсък', link: [] })).toBe('Остър сблъсък');
  });
});

describe('highlightRefs', () => {
  it('numbers the sources from one, each with its first link', () => {
    const refs = highlightRefs({ id: 'x', text: '', sources: [{ name: 'Видео', media: 'NOVA', link: ['https://example.org/a', 'https://example.org/b'] }] });
    expect(refs).toEqual([{ href: 'https://example.org/a', label: 'Видео (NOVA)', no: 1 }]);
  });

  it('gives a source with a quote the tooltip of its passage over its name', () => {
    const [ref] = highlightRefs({
      id: 'x',
      text: '',
      sources: [{ name: 'Видео', media: 'NOVA', quote: '„Казано […] там.“', link: ['https://example.org/a'] }],
    });
    const tip = ref.tip!();
    expect(tip).toContain('Казано <span class="quote-tip-gap">…</span> там.');
    expect(tip).toContain('<p class="quote-tip-source">Видео (NOVA)</p>');
  });
});

describe('a statement in parts', () => {
  const boards: Highlight = {
    id: 'boards',
    parts: [
      { id: 'boards-until-2018', text: 'До 2018 г. Съвета на директорите', spans: [{ rows: ['Съвет на директорите'], from: '2010-12-16', to: '2018-12-20' }] },
      { text: ', а ' },
      { id: 'boards-since-2018', text: 'от 2018 г. – Надзорния съвет', spans: [{ rows: ['Надзорен съвет'], from: '2018-12-20', to: null }] },
      { text: '.' },
    ],
    spans: [{ rows: ['Съвет на директорите', 'Надзорен съвет'], from: '2010-12-16', to: null }],
  };

  it('reads as its parts run together', () => {
    expect(highlightText(boards)).toBe('До 2018 г. Съвета на директорите, а от 2018 г. – Надзорния съвет.');
    expect(highlightText(municipality)).toBe(municipality.text!);
  });

  it('finds the whole by its id, and a clause by its own', () => {
    expect(findHighlight([municipality, boards], 'boards')).toBe(boards);
    const clause = findHighlight([municipality, boards], 'boards-since-2018');
    expect(clause?.id).toBe('boards-since-2018');
    expect(highlightRows(clause!)).toEqual(['Надзорен съвет']);
    expect(findHighlight([municipality, boards], 'nothing')).toBeNull();
  });

  it('holds what its clauses light', () => {
    expect(holdsHighlight(boards, 'boards')).toBeTrue();
    expect(holdsHighlight(boards, 'boards-until-2018')).toBeTrue();
    expect(holdsHighlight(boards, 'obshtinata-ot-2010')).toBeFalse();
    expect(holdsHighlight(boards, null)).toBeFalse();
  });
});

describe('partSource', () => {
  const crisis: Highlight = {
    id: 'crisis',
    parts: [{ text: 'Авариите. ' }, { text: 'Х иска оставката', source: 1 }, { text: '.' }],
    sources: [{ name: 'Сблъсък', media: 'NOVA', date: '2026-12-09', link: ['https://example.org/v'] }],
  };

  it('links a clause to the source of its number', () => {
    expect(partSource(crisis, crisis.parts![1])).toEqual({ href: 'https://example.org/v', label: 'Сблъсък (NOVA, 09.12.2026)', no: 1 });
  });

  it('leaves the linked source out of the chips, the others keeping their numbers', () => {
    expect(chipRefs(crisis)).toEqual([]);
    const two: Highlight = { ...crisis, sources: [...crisis.sources!, { name: 'Друго', link: ['https://example.org/w'] }] };
    expect(chipRefs(two).map(({ no }) => no)).toEqual([2]);
  });

  it('gives nothing for plain words, or a number past the sources', () => {
    expect(partSource(crisis, crisis.parts![0])).toBeNull();
    expect(partSource(crisis, { text: 'x', source: 2 })).toBeNull();
  });
});
