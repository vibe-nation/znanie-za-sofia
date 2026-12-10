import type { CasesData } from './chart/cases';
import { casesLine, casesRoster } from './page-rosters';

describe('casesRoster', () => {
  const data: CasesData = {
    phases: [],
    people: [
      {
        name: 'Иван Иванов',
        rows: [
          { label: 'Длъжност', items: [{ phase: 'office', name: 'директор', value: ['2002-01-01', '2006-12-13'] }] },
          { label: 'Лишаване от свобода', items: [{ phase: 'custody', name: 'арест', value: ['2006-12-13', '2007-03-01'] }] },
          {
            label: 'Присвояване',
            outcome: 'оправдан',
            items: [
              { phase: 'trial', name: 'СГС', value: ['2009-05-01', '2012-01-01'] },
              { phase: 'investigation', name: 'прокуратура', value: ['2006-12-13', '2009-05-01'] },
            ],
          },
        ],
      },
      { name: 'Мария Маринова', rows: [{ label: 'Безстопанственост', items: [{ phase: 'trial', name: 'СГС', value: ['2010-01-01', null] }] }] },
    ],
  };

  it('keeps the cases, dated by their first stretch, and links the office-holders', () => {
    const roster = casesRoster(data, { persons: [{ slug: 'ivan-ivanov', name: 'Иван Иванов' }] as never });
    expect(roster).toEqual([
      { name: 'Иван Иванов', slug: 'ivan-ivanov', cases: [{ label: 'Присвояване', outcome: 'оправдан', from: '2006' }] },
      { name: 'Мария Маринова', cases: [{ label: 'Безстопанственост', from: '2010' }] },
    ]);
  });
});

describe('casesLine', () => {
  it('puts the cases on one line, with the outcome once there is one', () => {
    expect(
      casesLine([
        { label: 'Присвояване', from: '2006', outcome: 'оправдан' },
        { label: 'Пране на пари', from: '2006' },
      ])
    ).toBe('Присвояване (от 2006, оправдан), Пране на пари (от 2006)');
  });
});
