import type { CasesData } from './chart/cases';
import type { CouncillorsData } from './chart/councillors';
import { casesLine, casesRoster, councilRoster } from './page-rosters';

describe('councilRoster', () => {
  const data: CouncillorsData = {
    parties: [
      { id: 'a', name: 'Листа А', color: '#111111' },
      { id: 'b', name: 'Листа Б', color: '#222222' },
    ],
    terms: [
      { id: '2019', name: '2019 – 2023', election: '2019-10-27', value: ['2019-11-05', '2023-11-13'] },
      { id: '2023', name: '2023 – 2027', election: '2023-10-29', value: ['2023-11-13', null] },
    ],
    councillors: [
      { name: 'Петър Петров', fullName: 'Петър Иванов Петров', party: 'a', list: 'А', term: '2019', value: ['2019-11-05', '2023-11-13'] },
      { name: 'Ана Белова', fullName: 'Ана Иванова Белова', party: 'b', list: 'Б', term: '2023', value: ['2023-11-13', null] },
      { name: 'Борис Борисов', fullName: 'Борис Иванов Борисов', party: 'a', list: 'А', term: '2023', value: ['2023-11-13', '2024-01-01'] },
      {
        name: 'Васил Василев',
        fullName: 'Васил Иванов Василев',
        party: 'a',
        list: 'А',
        term: '2023',
        value: ['2024-01-01', null],
        group: { id: 'g', from: '2025-01-01' },
      },
    ],
  };

  it('puts the latest council first, the largest list first, the names in order', () => {
    const [latest, earlier] = councilRoster(data);
    expect(latest.id).toBe('2023');
    expect(latest.count).toBe(3);
    expect(latest.lists.map((list) => list.name)).toEqual(['Листа А', 'Листа Б']);
    expect(latest.lists[0].members).toEqual(['Борис Борисов', 'Васил Василев']);
    expect(earlier.lists).toEqual([{ name: 'Листа А', color: '#111111', members: ['Петър Петров'] }]);
  });
});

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
