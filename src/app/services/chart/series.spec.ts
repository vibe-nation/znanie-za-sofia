import moment from 'moment';
import 'moment/locale/bg';
import { buildEventLineEcho, buildGanttChart, buildMarkLine, buildRowSeparators, councilSeatsHtml, electionHtml, keepDatesWhole } from './series';
import { toPersonRoster } from '../person-photo';

const COORD_SYS = { x: 0, y: 0, width: 1_000_000, height: 1000 };

/* The slice of the custom-series `api` that `renderItem` reads: the value
   tuple of one data item, a flat time→x mapping and a 20px lane. */
function fakeApi(item: any) {
  return {
    value: (dim: number) => item.value[dim],
    coord: ([x, lane]: [number, number]) => [x / 1e9, lane * 20],
    size: () => [0, 20],
    visual: () => item.itemStyle.color,
  };
}

describe('buildGanttChart tooltip', () => {
  beforeAll(() => moment.locale('bg'));
  afterAll(() => moment.locale('en'));

  it('escapes every data field it prints, like the event tooltip does', () => {
    const series = buildGanttChart([], 0, 1, 'gantt-x');
    const html = series.tooltip.formatter({
      data: {
        content: {
          group: 'Офис <b>bold</b>',
          name: 'Иван & Ко',
          description: '<i>описание</i>',
          comment: 'коментар "в кавички"',
          photo: 'x.jpg" onerror="alert(1)',
          from: new Date('2013-06-14').getTime(),
          to: new Date('2014-06-14').getTime(),
        },
        itemStyle: { color: '#123456' },
      },
    });

    expect(html).not.toContain('<b>');
    expect(html).not.toContain('<i>');
    expect(html).not.toContain('onerror="alert');
    expect(html).toContain('Офис &lt;b&gt;bold&lt;/b&gt;');
    expect(html).toContain('Иван &amp; Ко');
    expect(html).toContain('&lt;i&gt;описание&lt;/i&gt;');
    expect(html).toContain('коментар &quot;в кавички&quot;');
    expect(html).toContain('src="x.jpg&quot; onerror=&quot;alert(1)"');
  });

  it('draws the party’s logo for its name after the person, and keeps what follows', () => {
    const head = (byline: string) => {
      const box = document.createElement('div');
      box.innerHTML = buildGanttChart([], 0, 1, 'gantt-x').tooltip.formatter({
        data: {
          content: {
            group: 'Председател',
            name: 'Иван Иванов',
            byline,
            bylineLogo: { name: 'ГЕРБ', src: 'assets/parties/gerb.svg', width: 59, height: 28 },
            from: new Date('2013-06-14').getTime(),
            to: new Date('2014-06-14').getTime(),
          },
        },
      });
      return { alt: box.querySelector('img')?.alt, text: box.textContent };
    };
    expect(head('ГЕРБ до 1 май 2014 г.').alt).toBe('ГЕРБ');
    expect(head('ГЕРБ до 1 май 2014 г.').text).toContain('до 1 май 2014 г.');
    expect(head('ГЕРБ').text).not.toContain('ГЕРБ');
    /* A byline that begins otherwise is printed whole. */
    expect(head('Независим').alt).toBeUndefined();
    expect(head('Независим').text).toContain('Иван Иванов · Независим');
  });

  it('sets the post in a row over the body it is in, where it is told both', () => {
    const html = buildGanttChart([], 0, 1, 'gantt-x').tooltip.formatter({
      data: {
        content: {
          group: 'Председател на Комисия по финанси',
          groupRows: ['Председател', 'Комисия по финанси'],
          name: 'Иван Иванов',
          from: new Date('2013-06-14').getTime(),
          to: new Date('2014-06-14').getTime(),
        },
      },
    });
    expect(html).toMatch(/>Председател<\/div><div [^>]*>Комисия по финанси<\/div>/);
    expect(html).not.toContain('Председател на');
  });

  it('sets a byline in a row under the name where it is told to', () => {
    const html = buildGanttChart([], 0, 1, 'gantt-x').tooltip.formatter({
      data: {
        content: {
          group: 'Председател',
          name: 'Иван Иванов',
          byline: 'Независим, избран от листата на БСП',
          bylineBelow: true,
          from: new Date('2013-06-14').getTime(),
          to: new Date('2014-06-14').getTime(),
        },
      },
    });
    expect(html).toMatch(/Иван Иванов<div [^>]*>Независим, избран от листата на БСП<\/div>/);
  });

  it('draws the logo of the list an independent was elected on, in a row under the byline', () => {
    const box = document.createElement('div');
    box.innerHTML = buildGanttChart([], 0, 1, 'gantt-x').tooltip.formatter({
      data: {
        content: {
          group: 'Председател',
          name: 'Иван Иванов',
          byline: 'Независим от 12 юни 2025 г.',
          bylineBelow: true,
          description: 'Независим от 12 юни 2025 г., избран от листата на БСП',
          bylineElected: 'Избран от листата на БСП',
          bylineLogo: { name: 'БСП', src: 'assets/parties/bsp.png', width: 20, height: 28 },
          from: new Date('2013-06-14').getTime(),
          to: new Date('2014-06-14').getTime(),
        },
      },
    });
    expect(box.querySelector('img')?.alt).toBe('БСП');
    expect(box.textContent).toContain('Независим от 12 юни 2025 г.');
    /* The description says the same in one sentence, and is left out. */
    expect(box.textContent).not.toContain('избран от листата');
    expect(box.textContent).toMatch(/Избран от листата на\s*$|Избран от листата на(?!\s*БСП)/);
  });
});

describe('buildMarkLine tooltip', () => {
  beforeAll(() => moment.locale('bg'));
  afterAll(() => moment.locale('en'));

  it('prints the civil day of the event, not the axis value echarts hands it', () => {
    const series = buildMarkLine([{ name: 'Събитие', date: '2003-11-29' }], false, 0, 0, 'Публикации', 'line-0', undefined, '');
    const item = series.markLine.data[0];
    /* ECharts parses a date-only `xAxis` string as *local* midnight; the civil
       day must come from the item itself, never from that instant. */
    const html = series.markLine.tooltip.formatter({ data: { ...item, value: new Date(2003, 10, 29).getTime() } });
    expect(html).toContain('29 ноември 2003 г.');
  });
});

describe('buildMarkLine hover', () => {
  it('thickens the hovered line through its emphasis state, so a hover costs no setOption', () => {
    const series = buildMarkLine([{ name: 'Събитие', date: '2003-11-29' }], false, 0, 0, 'Публикации', 'line-0', undefined, '');
    expect(series.markLine.emphasis).toEqual({ lineStyle: { width: 3, opacity: 1 } });
  });
});

describe('buildGanttChart portraits', () => {
  const roster = toPersonRoster([
    { name: 'Бойко Борисов', fullName: 'Бойко Методиев Борисов', photo: 'assets/persons/boyko-borisov.jpg' },
    { name: 'Росен Желязков', photo: 'assets/persons/rosen-zhelyazkov.jpg' },
  ]);

  it('resolves each bar’s photo by exact name only', () => {
    const series = buildGanttChart(
      [
        {
          name: 'Министър-председател',
          items: [
            { name: 'Бойко Борисов', value: ['2009-07-27', '2013-03-13'] },
            { name: 'Желязков', value: ['2025-01-16', null] },
          ],
        },
      ],
      0,
      1,
      'gantt-x',
      roster
    );
    const photos = series.data.map((d: any) => d.content.photo);
    expect(photos).toEqual(['assets/persons/boyko-borisov.jpg', undefined]);
  });
});

describe('buildGanttChart content.id', () => {
  it('is unique per bar: the same person twice in one office gets two ids', () => {
    const series = buildGanttChart(
      [
        {
          name: 'Министър-председател',
          items: [
            { name: 'Бойко Борисов', value: ['2009-07-27', '2013-03-13'] },
            { name: 'Бойко Борисов', value: ['2014-11-07', '2017-01-27'] },
          ],
        },
      ],
      0,
      1,
      'gantt-x'
    );
    const ids = series.data.map((d: any) => d.content.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).not.toBe(ids[1]);
  });
});

describe('buildGanttChart mandate hatch', () => {
  const group = {
    name: 'Офис',
    items: [{ name: 'Иван Иванов', value: ['2020-01-01', null] }],
    mandate: [{ value: ['2020-01-01', '2099-01-01'] }],
  };

  function renderTerm() {
    const series = buildGanttChart([group], 0, 1, 'gantt-x');
    const term = series.data.find((d: any) => d.content.type === 'mandate');
    return series.renderItem({ coordSys: COORD_SYS }, fakeApi(term)) as any;
  }

  function withDevicePixelRatio(dpr: number, run: () => void) {
    const original = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    Object.defineProperty(window, 'devicePixelRatio', { value: dpr, configurable: true });
    try {
      run();
    } finally {
      if (original) Object.defineProperty(window, 'devicePixelRatio', original);
      else delete (window as any).devicePixelRatio;
    }
  }

  it('redraws the stripes when the device pixel ratio changes', () => {
    let atTwo: any;
    let atOne: any;
    withDevicePixelRatio(2, () => (atTwo = renderTerm().style.fill));
    withDevicePixelRatio(1, () => (atOne = renderTerm().style.fill));
    expect(atTwo.scaleX).toBe(0.5);
    expect(atOne.scaleX).toBe(1);
  });
});

describe('buildGanttChart status badge', () => {
  const group = {
    name: 'Надзорен съвет',
    badgeStatuses: ['временно'],
    items: [
      { name: 'Иван Иванов', status: 'временно', value: ['2000-01-01', '2010-01-01'] },
      { name: 'Иван Иванов', value: ['2010-01-01', '2015-01-01'] },
      { name: 'Петър Петров', status: 'служебен', value: ['2000-01-01', '2010-01-01'] },
    ],
  };

  function badgeOf(item: any) {
    const series = buildGanttChart([group], 0, 1, 'gantt-x');
    const drawn = series.renderItem({ coordSys: COORD_SYS }, fakeApi(item)) as any;
    return drawn.children.find((c: any) => c.name === 'badge');
  }

  it("puts the status' first letter in a disc at the start of a badged bar, and the status in its content", () => {
    const [temporary] = buildGanttChart([group], 0, 1, 'gantt-x').data;
    expect(temporary.content.status).toBe('временно');
    expect(badgeOf(temporary).children[1].style.text).toBe('В');
  });

  it('leaves alone a bar with no status, and one whose status the row does not badge', () => {
    const [, regular, other] = buildGanttChart([group], 0, 1, 'gantt-x').data;
    expect(regular.content.status).toBeUndefined();
    expect(badgeOf(regular)).toBeUndefined();
    expect(other.content.status).toBeUndefined();
    expect(badgeOf(other)).toBeUndefined();
  });

  it('shows the status beside the role in the tooltip', () => {
    const series = buildGanttChart([group], 0, 1, 'gantt-x');
    const html = series.tooltip.formatter({ data: series.data[0] });
    expect(html).toContain('>временно</span>');
  });
});

describe('buildRowSeparators', () => {
  it("marks the top of each row's first lane and the bottom of its last, never between the lanes of one row", () => {
    const series = buildRowSeparators([true, true, false, false, true, false]);
    expect(series.data).toEqual([
      [0, 1, 1, 0],
      [1, 1, 0, 0],
      [3, 0, 1, 0],
      [4, 1, 0, 0],
      [5, 0, 1, 0],
    ]);
  });

  it('draws nothing without rows', () => {
    expect(buildRowSeparators([]).data).toEqual([]);
  });
});

describe('buildEventLineEcho', () => {
  it('lets the copy under the lines take the hover and show the event tooltip, the rims staying silent', () => {
    const [halo, copy] = buildEventLineEcho(1, 1, 'line-0-echo');
    expect(halo.markLine.silent).toBeTrue();
    expect(copy.markLine.silent).toBeFalse();
    const html = (copy.markLine.tooltip as any).formatter({
      data: { name: 'Събитие', xAxis: '2024-08-02', lineStyle: { color: '#123456' }, content: { date: '2024-08-02', personPills: [] } },
    });
    expect(html).toContain('Събитие');
    expect(html).toContain('#123456');
  });
});

describe('councilSeatsHtml', () => {
  it('draws nothing for a bar without seats', () => {
    expect(councilSeatsHtml(undefined)).toBe('');
    expect(councilSeatsHtml([])).toBe('');
  });

  it('lists the groups largest first, with the total and the majority, escaped', () => {
    const html = councilSeatsHtml([
      { name: 'БСП', count: 23, color: '#dc2626' },
      { name: 'ОДО <b>', count: 31, color: '#1e3a8a' },
      { name: 'БКП', count: 1, color: '#7f1d1d' },
    ]);
    expect(html).toContain('Групи · 55 места');
    expect(html).toContain('мнозинство 28');
    expect(html).not.toContain('<b>');
    expect(html.indexOf('ОДО &lt;b&gt;')).toBeLessThan(html.indexOf('БСП'));
    expect(html).toContain('<span class="council-seat-count">31</span>');
  });
});

describe('keepDatesWhole', () => {
  it('holds a date together and leaves the rest of the text to wrap', () => {
    const nb = ' ';
    expect(keepDatesWhole('вписва Ани Христов до 17.10.2024 г.: двамата')).toBe(`вписва Ани Христов до 17.10.2024${nb}г.: двамата`);
    expect(keepDatesWhole('от 11 юни 2026 г. насам')).toBe(`от 11${nb}юни${nb}2026${nb}г. насам`);
    expect(keepDatesWhole('Решение № 340')).toBe('Решение № 340');
  });
});

describe('electionHtml of a post', () => {
  const election = {
    decision: 'Решение № 4 от 08.02.2024 г.',
    notes: ['С едно гласуване са избрани председателите, зам.-председателите и членовете на всички комисии.', 'Втора бележка.'],
    sides: [{ vote: 'За', count: 1, parties: [{ party: 'ГЕРБ', color: '#2563eb', people: ['Анна'], of: 1 }] }],
  } as any;

  it('says the decision elected the person, and that the vote was on all the committees at once', () => {
    const html = electionHtml(election, 'Лорита Георгиева Радева');
    expect(html).toContain(keepDatesWhole('Избрана с Решение № 4 от 08.02.2024 г.'));
    expect(html).toContain('С едно гласуване са избрани');
    expect(html).not.toContain('Втора бележка');
    expect(electionHtml(election, 'Прошко Прошков')).toContain('Избран с');
  });

  it('keeps „Избор“ without a person, as for a company’s board', () => {
    const html = electionHtml(election);
    expect(html).toContain(keepDatesWhole('Избор · Решение № 4 от 08.02.2024 г.'));
    expect(html).not.toContain('С едно гласуване');
  });
});
