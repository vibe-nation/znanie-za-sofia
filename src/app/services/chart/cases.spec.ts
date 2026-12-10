import { V } from './content';
import { TAG_HEADER_PREFIX } from './utils';
import {
  CASES_SERIES_ID,
  CaseItem,
  CasePerson,
  CaseRow,
  CasesData,
  OUTCOMES_SERIES_ID,
  UNKNOWN_END_TEXT,
  caseAxisLabel,
  caseGroups,
  casesChart,
  casesChartHeight,
  rowOutcomes,
} from './cases';

const item = (phase: string, name: string, value: [string, string | null]): CaseItem => ({ phase, name, value });
const row = (label: string, items: CaseItem[], outcome?: string): CaseRow => ({ label, items, ...(outcome ? { outcome } : {}) });
const person = (name: string, rows: CaseRow[]): CasePerson => ({ name, rows });
const data = (people: CasePerson[]): CasesData => ({
  phases: [
    { id: 'office', name: 'длъжност', color: '#111111' },
    { id: 'trial', name: 'съд', color: '#222222' },
  ],
  people,
});

describe('caseGroups', () => {
  it('keeps same-named rows of two people apart, each under its person', () => {
    const groups = caseGroups(
      data([
        person('А', [row('Длъжност', [item('office', 'директор', ['2002-01-01', '2006-01-01'])])]),
        person('Б', [row('Длъжност', [item('office', 'директор', ['2006-01-01', '2006-12-01'])])]),
      ])
    );
    expect(groups.map((g) => g.tag)).toEqual([['А'], ['Б']]);
    expect(new Set(groups.map((g) => g.name)).size).toBe(2);
    expect(groups.map((g) => caseAxisLabel(g.name))).toEqual(['Длъжност', 'Длъжност']);
  });

  it('colours a bar by its phase, grey for a phase the file does not list', () => {
    const [g] = caseGroups(
      data([person('А', [row('Дело', [item('trial', 'СГС', ['2008-01-01', '2010-01-01']), item('nope', 'x', ['2010-01-01', '2011-01-01'])])])])
    );
    expect(g.items.map((i: any) => i.color)).toEqual(['#222222', '#9ca3af']);
  });
});

describe('caseAxisLabel', () => {
  it('wraps a person header, blanks an extra lane', () => {
    expect(caseAxisLabel(TAG_HEADER_PREFIX + 'А')).toBe('{tag|А}');
    expect(caseAxisLabel('\0Дело\x02А')).toBe('');
  });
});

describe('casesChart', () => {
  const series = (d: CasesData, id: string) => casesChart(d).series.find((s: any) => s.id === id);
  const bars = (d: CasesData) => series(d, CASES_SERIES_ID).data;
  const outcomes = (d: CasesData) => series(d, OUTCOMES_SERIES_ID).data;

  it('names a bar by person and row', () => {
    const [bar] = bars(data([person('А', [row('Дело', [item('trial', 'СГС', ['2008-01-01', '2010-01-01'])])])]));
    expect(bar.content.id).toBe('case|А|Дело|2008-01-01');
    expect(bar.content.group).toBe('А · Дело');
    expect(bar.content.name).toBe('СГС');
  });

  it("gives a bar its row's description when it has none of its own", () => {
    const r = row('Дело', [item('trial', 'СГС', ['2008-01-01', '2010-01-01']), { ...item('trial', 'САС', ['2010-01-01', '2011-01-01']), description: 'своя' }]);
    r.description = 'обвинението';
    expect(bars(data([person('А', [r])])).map((b: any) => b.content.description)).toEqual(['обвинението', 'своя']);
  });

  it('writes the outcome after the last item, on its lane', () => {
    /* Two items overlap: the one that ends later sits on the row's second lane. */
    const d = data([
      person('А', [row('Дело', [item('trial', 'СГС', ['2008-01-01', '2012-01-01']), item('trial', 'САС', ['2011-01-01', '2015-02-01'])], 'оправдан')]),
    ]);
    const last = bars(d).find((b: any) => b.content.name === 'САС');
    expect(last.value[V.lane]).not.toBe(bars(d).find((b: any) => b.content.name === 'СГС').value[V.lane]);
    expect(outcomes(d)).toEqual([[last.value[V.lane], Date.parse('2015-02-01'), 'оправдан']]);
    const oneLane = data([person('А', [row('Дело', [item('trial', 'СГС', ['2008-01-01', '2012-01-01'])])])]);
    expect(casesChartHeight(d)).toBeGreaterThan(casesChartHeight(oneLane));
  });

  it('marks an unknown end with „?“', () => {
    const open: CaseItem = { ...item('trial', 'СГС', ['2008-01-01', '2010-01-01']), openEnd: true };
    expect(outcomes(data([person('А', [row('Дело', [open])])]))[0][2]).toBe(UNKNOWN_END_TEXT);
  });

  it('says nothing after a row that still runs, whatever it is flagged', () => {
    const running: CaseItem = { ...item('trial', 'САС', ['2020-01-01', null]), openEnd: true };
    expect(outcomes(data([person('А', [row('Дело', [running], 'осъден')])]))).toEqual([]);
  });

  it('says nothing after a closed row without an outcome', () => {
    const d = data([person('А', [row('Длъжност', [item('office', 'директор', ['2002-01-01', '2006-01-01'])])])]);
    expect(rowOutcomes(d, bars(d))).toEqual([]);
  });

  it('builds with a person without rows and a row without items', () => {
    expect(() => casesChart(data([person('А', []), person('Б', [row('Дело', [])])]))).not.toThrow();
  });
});
