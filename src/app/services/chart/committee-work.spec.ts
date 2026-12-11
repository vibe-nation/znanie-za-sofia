import { type CommitteeWork, committeeWork, moneyLabel, monthLabel, shareLabel } from './committee-work';
import type { CommitteePost, CommitteesData } from './committees';
import type { CouncillorsData } from './councillors';

const TERM: [string, null] = ['2023-11-13', null];

const council: CouncillorsData = {
  parties: [{ id: 'gerb', name: 'ГЕРБ', color: '#2563eb' }],
  groups: [],
  terms: [{ id: '2023', name: '2023 – 2027', election: '2023-10-29', value: TERM }],
  councillors: ['Димитър Бойков Вучев', 'Стефан Марчев Марков'].map((fullName) => ({
    name: `${fullName.split(' ')[0]} ${fullName.split(' ').at(-1)}`,
    fullName,
    party: 'gerb',
    list: 'ГЕРБ',
    term: '2023',
    value: TERM,
  })),
};

const post = (committee: string, fullName: string, role: CommitteePost['role']): CommitteePost => ({
  committee,
  role,
  fullName,
  value: ['2024-02-08', null],
  sources: [],
});

const data: CommitteesData = {
  committees: ['fin', 'arch', 'eth'].map((id) => ({ id, label: id.toUpperCase(), names: [{ name: id, from: '2011-11-14', to: null }] })),
  posts: [post('fin', 'Димитър Бойков Вучев', 'chair'), post('fin', 'Стефан Марчев Марков', 'vice')],
};

const work: CommitteeWork = {
  asOf: '2026-11',
  from: '2024-02',
  protocols: 72,
  reports: 200,
  committees: { fin: { lead: 50, opinions: 120 }, arch: { lead: 150, opinions: 30 } },
  money: { year: 2026, committees: { fin: { amount: 1543, note: 'целият бюджет', sources: [] } } },
};

describe('committeeWork', () => {
  const ids = () => committeeWork(data, council, work).map((row) => row.id);

  it('puts the committee that led the most reports first, and one the file does not count last', () => {
    expect(ids()).toEqual(['arch', 'fin', 'eth']);
  });

  it('gives each its share of the reports with a leading committee', () => {
    const rows = committeeWork(data, council, work);
    expect(rows.map((row) => row.leadShare)).toEqual([0.75, 0.25, 0]);
    expect(rows.map((row) => row.opinionShare)).toEqual([0.15, 0.6, 0]);
  });

  it('names who chairs each today, and the money of its field', () => {
    const fin = committeeWork(data, council, work).find((row) => row.id === 'fin');
    expect(fin?.chair?.name).toBe('Димитър Вучев');
    expect(fin?.money?.amount).toBe(1543);
  });
});

describe('the labels of the table', () => {
  it('writes a share in whole per cent, a small one to a tenth, and none as a dash', () => {
    expect(shareLabel(0.404)).toBe('40%');
    expect(shareLabel(0.0026)).toBe('0,3%');
    expect(shareLabel(0)).toBe('–');
  });

  it('writes millions of euro, and billions past a thousand of them', () => {
    expect(moneyLabel(559.7)).toBe('559,7 млн. евро');
    expect(moneyLabel(110)).toBe('110 млн. евро');
    expect(moneyLabel(1543)).toBe('1,54 млрд. евро');
  });

  it('writes a month with its year', () => {
    expect(monthLabel('2026-11')).toBe('ноември 2026 г.');
  });
});
