import moment from 'moment';
import 'moment/locale/bg';
import { adjustImpreciseOverlaps, durationParts, fullDuration, monthsDuration, humanDate, humanDateDiff, humanRangeEnd, sumDurations } from './utils';

function imprecise(fromYM: [number, number], toYM: [number, number]) {
  return [
    {
      from: { dateYear: fromYM[0], dateMonth: fromYM[1] },
      to: { dateYear: toYM[0], dateMonth: toYM[1] },
    },
  ];
}

function preciseFromImpreciseTo(fromDate: string, toYM: [number, number]) {
  return [
    {
      from: { date: fromDate },
      to: { dateYear: toYM[0], dateMonth: toYM[1] },
    },
  ];
}

function impreciseFromPreciseTo(fromYM: [number, number], toDate: string) {
  return [
    {
      from: { dateYear: fromYM[0], dateMonth: fromYM[1] },
      to: { date: toDate },
    },
  ];
}

function precise(fromDate: string, toDate: string) {
  return [{ from: { date: fromDate }, to: { date: toDate } }];
}

describe('adjustImpreciseOverlaps', () => {
  it('adjusts overlapping pair when both boundaries are imprecise', () => {
    const groups = [
      {
        title: 'Директор на ГДБОП',
        items: [
          {
            name: 'Валентин Трифонов',
            value: ['2013-04-01', '2015-02-28'],
            sources: imprecise([2013, 4], [2015, 2]),
          },
          {
            name: 'Ивайло Спиридонов',
            value: ['2015-02-01', '2020-06-26'],
            sources: impreciseFromPreciseTo([2015, 2], '2020-06-26'),
          },
        ],
      },
    ];

    adjustImpreciseOverlaps(groups);

    expect(groups[0].items[0].value).toEqual(['2013-04-01', '2015-02-15']);
    expect(groups[0].items[1].value).toEqual(['2015-02-15', '2020-06-26']);
  });

  it('leaves non-overlapping pairs unchanged', () => {
    const groups = [
      {
        items: [
          { name: 'A', value: ['2010-01-01', '2010-12-31'], sources: imprecise([2010, 1], [2010, 12]) },
          { name: 'B', value: ['2011-03-01', '2011-12-31'], sources: imprecise([2011, 3], [2011, 12]) },
        ],
      },
    ];

    adjustImpreciseOverlaps(groups);

    expect(groups[0].items[0].value).toEqual(['2010-01-01', '2010-12-31']);
    expect(groups[0].items[1].value).toEqual(['2011-03-01', '2011-12-31']);
  });

  it('leaves overlapping pair unchanged when one boundary is precise', () => {
    const groups = [
      {
        items: [
          { name: 'A', value: ['2013-04-01', '2015-02-28'], sources: preciseFromImpreciseTo('2013-04-01', [2015, 2]) },
          { name: 'B', value: ['2015-02-15', '2020-06-26'], sources: precise('2015-02-15', '2020-06-26') },
        ],
      },
    ];

    adjustImpreciseOverlaps(groups);

    expect(groups[0].items[0].value).toEqual(['2013-04-01', '2015-02-28']);
    expect(groups[0].items[1].value).toEqual(['2015-02-15', '2020-06-26']);
  });

  it('leaves overlapping pair unchanged when both boundaries are precise', () => {
    const groups = [
      {
        items: [
          { name: 'A', value: ['2010-01-01', '2010-12-31'], sources: precise('2010-01-01', '2010-12-31') },
          { name: 'B', value: ['2010-06-01', '2011-06-01'], sources: precise('2010-06-01', '2011-06-01') },
        ],
      },
    ];

    adjustImpreciseOverlaps(groups);

    expect(groups[0].items[0].value).toEqual(['2010-01-01', '2010-12-31']);
    expect(groups[0].items[1].value).toEqual(['2010-06-01', '2011-06-01']);
  });

  it('adjusts each consecutive imprecise overlap independently', () => {
    const groups = [
      {
        items: [
          { name: 'A', value: ['1992-01-01', '1992-02-28'], sources: imprecise([1992, 1], [1992, 2]) },
          { name: 'B', value: ['1992-02-01', '1992-04-30'], sources: imprecise([1992, 2], [1992, 4]) },
          { name: 'C', value: ['1992-04-01', '1992-06-30'], sources: imprecise([1992, 4], [1992, 6]) },
        ],
      },
    ];

    adjustImpreciseOverlaps(groups);

    expect(groups[0].items[0].value).toEqual(['1992-01-01', '1992-02-15']);
    expect(groups[0].items[1].value).toEqual(['1992-02-15', '1992-04-15']);
    expect(groups[0].items[2].value).toEqual(['1992-04-15', '1992-06-30']);
  });

  it('skips groups with fewer than two items', () => {
    const groups = [{ items: [] }, { items: [{ name: 'Solo', value: ['2020-01-01', '2020-12-31'], sources: imprecise([2020, 1], [2020, 12]) }] }];

    expect(() => adjustImpreciseOverlaps(groups)).not.toThrow();
    expect(groups[1].items[0].value).toEqual(['2020-01-01', '2020-12-31']);
  });

  it('ignores ongoing roles (value[1] is null)', () => {
    const groups = [
      {
        items: [
          { name: 'A', value: ['2020-01-01', null], sources: [{ from: { date: '2020-01-01' } }] },
          { name: 'B', value: ['2021-01-01', '2021-12-31'], sources: imprecise([2021, 1], [2021, 12]) },
        ],
      },
    ];

    adjustImpreciseOverlaps(groups);

    expect(groups[0].items[0].value).toEqual(['2020-01-01', null]);
    expect(groups[0].items[1].value).toEqual(['2021-01-01', '2021-12-31']);
  });

  it('leaves pair unchanged when overlap is 31 days or more', () => {
    const groups = [
      {
        items: [
          { name: 'A', value: ['2012-01-01', '2013-06-30'], sources: imprecise([2012, 1], [2013, 6]) },
          { name: 'B', value: ['2013-01-01', '2014-06-30'], sources: imprecise([2013, 1], [2014, 6]) },
        ],
      },
    ];

    adjustImpreciseOverlaps(groups);

    expect(groups[0].items[0].value).toEqual(['2012-01-01', '2013-06-30']);
    expect(groups[0].items[1].value).toEqual(['2013-01-01', '2014-06-30']);
  });

  it('adjusts pair when overlap spans exactly one 31-day month', () => {
    const groups = [
      {
        items: [
          {
            name: 'Кирил Георгиев',
            value: ['2007-08-02', '2009-01-31'],
            sources: [{ from: { date: '2007-08-02' }, to: { dateYear: 2009, dateMonth: 1 } }],
          },
          {
            name: 'Станимир Флоров',
            value: ['2009-01-01', '2013-04-30'],
            sources: imprecise([2009, 1], [2013, 4]),
          },
        ],
      },
    ];

    adjustImpreciseOverlaps(groups);

    expect(groups[0].items[0].value).toEqual(['2007-08-02', '2009-01-15']);
    expect(groups[0].items[1].value).toEqual(['2009-01-15', '2013-04-30']);
  });

  it('adjusts pair when overlap is under 30 days', () => {
    const groups = [
      {
        items: [
          { name: 'A', value: ['2015-01-01', '2015-02-28'], sources: imprecise([2015, 1], [2015, 2]) },
          { name: 'B', value: ['2015-02-01', '2015-12-31'], sources: imprecise([2015, 2], [2015, 12]) },
        ],
      },
    ];

    adjustImpreciseOverlaps(groups);

    expect(groups[0].items[0].value).toEqual(['2015-01-01', '2015-02-15']);
    expect(groups[0].items[1].value).toEqual(['2015-02-15', '2015-12-31']);
  });

  it('processes items out of chronological order in the input array', () => {
    const groups = [
      {
        items: [
          { name: 'B', value: ['2015-02-01', '2020-06-26'], sources: impreciseFromPreciseTo([2015, 2], '2020-06-26') },
          { name: 'A', value: ['2013-04-01', '2015-02-28'], sources: imprecise([2013, 4], [2015, 2]) },
        ],
      },
    ];

    adjustImpreciseOverlaps(groups);

    const a = groups[0].items.find((i) => i.name === 'A')!;
    const b = groups[0].items.find((i) => i.name === 'B')!;
    expect(a.value).toEqual(['2013-04-01', '2015-02-15']);
    expect(b.value).toEqual(['2015-02-15', '2020-06-26']);
  });
});

describe('durationParts', () => {
  it('splits a span into calendar years, months and days', () => {
    expect(durationParts('2013-10-23', '2021-09-30')).toEqual({ years: 7, months: 11, days: 7 });
  });

  it('counts whole months rather than 30-day blocks', () => {
    expect(durationParts('2021-02-01', '2021-03-01')).toEqual({ years: 0, months: 1, days: 0 });
  });

  it('measures an open-ended tenure to today', () => {
    const parts = durationParts(Date.now(), null);
    expect(parts).toEqual({ years: 0, months: 0, days: 0 });
  });

  it('does not lose a day to a DST change inside the span', () => {
    /* The card heading prints this exact range through the `dateDiff` pipe as
       "3 години, 7 месеца, 14 дни"; measured off raw timestamps it comes out a
       day short, because summer and winter dates sit an hour apart. */
    const summerToWinter = durationParts(new Date('2009-07-27').getTime(), new Date('2013-03-13').getTime());
    expect(summerToWinter).toEqual({ years: 3, months: 7, days: 14 });
  });

  it('reads a reversed range as its length, not a negative', () => {
    expect(durationParts('2021-09-30', '2013-10-23')).toEqual({ years: 7, months: 11, days: 7 });
  });
});

describe('monthsDuration', () => {
  it('drops the days, cut off rather than rounded', () => {
    expect(monthsDuration({ years: 3, months: 11, days: 29 })).toBe('3 години, 11 месеца');
    expect(monthsDuration({ years: 4, months: 0, days: 1 })).toBe('4 години');
  });

  it('keeps the days of a span under a month', () => {
    expect(monthsDuration({ years: 0, months: 0, days: 12 })).toBe('12 дни');
    expect(monthsDuration({ years: 0, months: 0, days: 0 })).toBe('0 дни');
  });
});

describe('fullDuration', () => {
  it('spells out each unit', () => {
    expect(fullDuration({ years: 7, months: 11, days: 7 })).toBe('7 години, 11 месеца, 7 дни');
  });

  it('uses the singular for one', () => {
    expect(fullDuration({ years: 1, months: 1, days: 1 })).toBe('1 година, 1 месец, 1 ден');
  });

  it('drops empty units', () => {
    expect(fullDuration({ years: 0, months: 3, days: 0 })).toBe('3 месеца');
  });

  it('never renders blank', () => {
    expect(fullDuration({ years: 0, months: 0, days: 0 })).toBe('0 дни');
  });
});

describe('sumDurations', () => {
  it('adds spans through the calendar', () => {
    const total = sumDurations([
      ['2013-01-01', '2014-01-01'],
      ['2015-03-01', '2015-06-01'],
    ]);
    expect(total).toEqual({ years: 1, months: 3, days: 0 });
  });

  it('counts concurrent tenures once each', () => {
    const total = sumDurations([
      ['2021-01-01', '2022-01-01'],
      ['2021-01-01', '2022-01-01'],
    ]);
    expect(total).toEqual({ years: 2, months: 0, days: 0 });
  });

  it('is empty for an empty list', () => {
    expect(sumDurations([])).toEqual({ years: 0, months: 0, days: 0 });
  });
});

/* The chart turns every `YYYY-MM-DD` in the data into an epoch with
   `new Date(iso)`, which is UTC midnight of that civil day. Read back in the
   viewer's local time, that instant is the evening *before* for anyone west of
   Greenwich — so each helper here has to print the civil day it was given,
   whatever timezone the test runs in (run the suite under
   `TZ=America/New_York` to see the local-time readings fail). */
describe('civil dates survive the viewer timezone', () => {
  const JUNE_14 = new Date('2013-06-14').getTime();

  beforeAll(() => moment.locale('bg'));
  afterAll(() => moment.locale('en'));

  it('humanDate prints the civil day of a date-only epoch', () => {
    expect(humanDate(JUNE_14)).toBe('14 юни 2013 г.');
  });

  it('humanDate prints a date-only string as that day', () => {
    expect(humanDate('2013-06-14')).toBe('14 юни 2013 г.');
  });

  it('humanRangeEnd prints the civil day of a past end', () => {
    expect(humanRangeEnd(JUNE_14)).toBe('14 юни 2013 г.');
  });

  it('humanRangeEnd reads the `now` an ongoing bar carries as open-ended', () => {
    expect(humanRangeEnd(Date.now())).toBe('до днес');
    expect(humanRangeEnd(null)).toBe('до днес');
  });

  it('humanDateDiff counts whole civil days between an epoch and a string', () => {
    expect(humanDateDiff(JUNE_14, '2013-06-20')).toBe('6 дни');
  });

  it('durationParts counts whole civil days between an epoch and a string', () => {
    expect(durationParts(JUNE_14, '2013-06-20')).toEqual({ years: 0, months: 0, days: 6 });
  });
});

/* A reader in Sofia at half past midnight: the local day has turned, the UTC
   day has not. Civil dates are reckoned against the viewer's own day, so an
   ongoing tenure and its day count read right through the night. (In a
   timezone west of Greenwich the two days agree at this hour and the cases
   below pass either way.) */
describe('today, just after midnight', () => {
  const civil = (iso: string) => new Date(iso).getTime();

  beforeAll(() => moment.locale('bg'));
  afterAll(() => moment.locale('en'));
  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 2, 0, 30));
  });
  afterEach(() => jasmine.clock().uninstall());

  it('humanRangeEnd reads a tenure ending on the viewer’s today as open-ended', () => {
    expect(humanRangeEnd(civil('2026-11-02'))).toBe('до днес');
    expect(humanRangeEnd(Date.now())).toBe('до днес');
    expect(humanRangeEnd(civil('2026-11-01'))).toBe('1 ноември 2026 г.');
  });

  it('durationParts measures an ongoing tenure to the viewer’s today', () => {
    expect(durationParts(civil('2026-11-01'), null)).toEqual({ years: 0, months: 0, days: 1 });
    expect(durationParts(civil('2026-11-01'), Date.now())).toEqual({ years: 0, months: 0, days: 1 });
  });

  it('humanDateDiff measures to the viewer’s today', () => {
    expect(humanDateDiff(civil('2026-11-01'), Date.now())).toBe('1 ден');
  });
});
