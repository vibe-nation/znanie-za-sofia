import { indexPeople, toPersonRoster } from '../person-photo';
import { humanDate } from '../utils';
import { personOfBar } from './bar-person';
import { CompaniesData, CompanyPost, WINDOW_FROM, companyPortrait, companyTables } from './companies-data';
import { CompanyParties, PartyTie } from './company-parties';
import { electionHtml, partiesHtml } from './series';
import { COMPANIES_SERIES_ID, NEUTRAL_COLOR, companiesChart, companiesLayout, companyStretches, councilPast, electionOf, voteStrip } from './companies';
import { CouncilMandate, CouncillorsData, GROUP_FOCUS_PREFIX } from './councillors';

const mandate = (fullName: string, party: string, value: [string, string | null], more: Partial<CouncilMandate> = {}): CouncilMandate => ({
  name: `${fullName.split(' ')[0]} ${fullName.split(' ').at(-1)}`,
  fullName,
  party,
  list: party.toUpperCase(),
  term: value[0].slice(0, 4),
  value,
  ...more,
});

const council: CouncillorsData = {
  parties: [
    { id: 'gerb', name: 'ГЕРБ', color: '#2563eb' },
    { id: 'bsp', name: 'БСП', color: '#dc2626' },
    { id: 'ppdb', name: 'ПП–ДБ', color: '#6d28d9' },
  ],
  groups: [{ id: 'spasi', name: 'Спаси София', color: '#F4B42B' }],
  terms: [
    { id: '2011', name: '2011 – 2015', election: '2011-10-23', value: ['2011-11-08', '2015-11-12'] },
    { id: '2015', name: '2015 – 2019', election: '2015-10-25', value: ['2015-11-12', '2019-11-12'] },
    { id: '2023', name: '2023 – 2027', election: '2023-10-29', value: ['2023-11-13', null] },
  ],
  councillors: [
    mandate('Зафир Петров Зарков', 'bsp', ['2011-11-08', '2015-11-12']),
    mandate('Зафир Петров Зарков', 'gerb', ['2015-11-12', '2019-11-12']),
    mandate('Росица Юри Николова', 'ppdb', ['2023-11-13', null], { group: { id: 'spasi', from: '2025-04-24' } }),
  ],
};

const post = (fullName: string, value: [string, string | null], more: Partial<CompanyPost> = {}): CompanyPost => ({
  company: 'metro',
  role: 'member',
  fullName,
  value,
  ...more,
});

const data = (posts: CompanyPost[], more: Partial<CompaniesData> = {}): CompaniesData => ({
  companies: [
    { id: 'metro', label: 'Метрополитен', names: [{ name: '„Метрополитен“ ЕАД', from: '2008-01-01', to: null }] },
    { id: 'pazar', label: 'Пазари Юг', names: [{ name: '„Пазари Юг“ ЕАД', from: '2008-01-01', to: null }] },
  ],
  posts,
  decisions: {
    d340: { label: 'Решение № 340 от 11.07.2024 г.', date: '2024-07-11', link: 'https://example.org/r-340', vote: 'v340' },
    d612: { label: 'Решение № 612 от 24.10.2013 г.', date: '2013-10-24' },
  },
  votes: {
    v340: {
      link: 'https://example.org/protokol-15',
      joint: true,
      ballots: [
        ['А Б', 'За', 'БСП'],
        ['В Г', 'Против', 'ПП–ДБ'],
        ['Д Е', 'За', 'БСП'],
      ],
    },
  },
  voteColors: { БСП: '#dc2626' },
  councillors: { 'Зафир Петров Зарков': { as: 'Зафир Петров Зарков' }, 'Росица Юри Николова': { as: 'Росица Юри Николова' } },
  sources: {},
  ...more,
});

describe('councilPast', () => {
  it('gives the group on the day to a sitting councillor', () => {
    const past = councilPast(data([]), council, 'Зафир Петров Зарков', '2013-01-01')!;
    expect([past.body.name, past.when]).toEqual(['БСП', 'on-day']);
  });

  it('gives the last group before the post to a former one', () => {
    const past = councilPast(data([]), council, 'Зафир Петров Зарков', '2026-11-19')!;
    expect([past.body.name, past.when, past.to]).toEqual(['ГЕРБ', 'before', '2019-11-12']);
  });

  it('gives the first group after the post to a later one', () => {
    const past = councilPast(data([]), council, 'Росица Юри Николова', '2012-01-01')!;
    expect([past.body.name, past.when]).toEqual(['ПП–ДБ', 'after']);
  });

  it('follows a councillor who moved to another group', () => {
    expect(councilPast(data([]), council, 'Росица Юри Николова', '2025-06-01')!.body.id).toBe(GROUP_FOCUS_PREFIX + 'spasi');
  });

  it('gives no one a party for sharing a councillor’s name', () => {
    expect(councilPast(data([], { councillors: {} }), council, 'Зафир Петров Зарков', '2013-01-01')).toBeNull();
  });
});

describe('companyStretches', () => {
  it('cuts a post older than the chart at its edge and leaves out one that ended before it', () => {
    const [only, ...rest] = companyStretches(data([post('А А А', ['2005-05-01', '2013-01-01']), post('Б Б Б', ['2004-01-01', '2006-01-01'])]), council);
    expect(rest).toEqual([]);
    expect(only.from).toBe(Date.parse(WINDOW_FROM));
  });

  it('runs a post without an end to today', () => {
    const [s] = companyStretches(data([post('А А А', ['2024-01-01', null])]), council);
    expect(s.ongoing).toBeTrue();
    expect(Math.abs(s.to - Date.now())).toBeLessThan(5000);
  });

  it('puts whoever runs the company on the thick lane, a successor on the lane of whoever left, a managing board under the supervisory', () => {
    const lanes = companyStretches(
      data([
        post('А А А', ['2012-01-01', null], { role: 'executive' }),
        post('Б Б Б', ['2012-01-01', '2014-01-01'], { role: 'supervisory' }),
        post('В В В', ['2012-01-01', null], { role: 'supervisory' }),
        post('Г Г Г', ['2014-01-01', null], { role: 'supervisory' }),
        post('Д Д Д', ['2012-01-01', null], { role: 'management' }),
      ]),
      council
    ).map((s) => s.lane);
    expect(lanes).toEqual([0, 1, 2, 1, 3]);
  });

  it('puts a second manager under the first', () => {
    const lanes = companyStretches(
      data([
        post('А А А', ['2008-01-01', '2012-01-01'], { role: 'manager' }),
        post('Б Б Б', ['2009-01-01', '2010-01-01'], { role: 'manager' }),
        post('В В В', ['2010-01-01', '2011-01-01'], { role: 'manager' }),
        post('Г Г Г', ['2012-01-01', null], { role: 'executive' }),
        post('Д Д Д', ['2012-01-01', null]),
      ]),
      council
    ).map((s) => s.lane);
    expect(lanes).toEqual([0, 1, 1, 0, 1]);
  });
});

describe('companiesLayout', () => {
  const d = data([post('А А А', ['2012-01-01', null], { role: 'executive' }), post('Б Б Б', ['2012-01-01', null]), post('В В В', ['2012-01-01', null])]);

  it('stands the companies in the file’s order', () => {
    expect(companiesLayout(d).rows.map((r) => r.label)).toEqual(['Метрополитен', 'Пазари Юг']);
  });

  it('makes room for the names of an open company', () => {
    const height = (open: string[]) => companiesLayout(d, { open: new Set(open) }).rows.find((r) => r.id === 'metro')!.height;
    expect(height(['metro'])).toBeGreaterThan(height([]));
    expect(height(['pazar'])).toBe(height([]));
  });
});

describe('companies by shown groups', () => {
  const grouped = (): CompaniesData => ({
    ...data([
      post('А А А', ['2012-01-01', null], { company: 'x1' }),
      post('Б Б Б', ['2012-01-01', null], { company: 'y1' }),
      post('В В В', ['2012-01-01', null], { company: 'x2' }),
    ]),
    companies: [
      { id: 'x1', label: 'Първо', group: 'a', names: [{ name: 'Първо', from: '2008-01-01', to: null }] },
      { id: 'y1', label: 'Второ', group: 'b', names: [{ name: 'Второ', from: '2008-01-01', to: null }] },
      { id: 'x2', label: 'Трето', group: 'a', names: [{ name: 'Трето', from: '2008-01-01', to: null }] },
    ],
    groups: [
      { id: 'a', label: 'А' },
      { id: 'b', label: 'Б', health: true },
    ],
  });
  const roles = [{ name: 'Кмет на София', items: [], mandate: undefined }] as any;

  it('keeps the companies of the shown groups, in the file’s order', () => {
    const d = grouped();
    const rows = companiesLayout(d, { groups: new Set(['a']) }).rows;
    expect(rows.map((r) => r.id)).toEqual(['x1', 'x2']);
    expect(rows.length).toBeLessThan(companiesLayout(d).rows.length);
    expect(companiesLayout(d, { groups: new Set(['a']) }).height).toBeLessThan(companiesLayout(d).height);
  });

  it('puts one row of kind none in place of the companies when no group is shown', () => {
    const d = { ...grouped(), mayorParties: {} };
    const rows = companiesLayout(d, { groups: new Set(), roles }).rows;
    expect(rows.map((r) => r.kind)).toEqual(['mayor', 'none']);
    expect(rows[1]).toEqual(jasmine.objectContaining({ id: 'none', label: 'Няма избран вид', lanes: 0 }));
  });

  it('shows everything without groups, and any company that has no group', () => {
    expect(companiesLayout(grouped()).rows.length).toBe(3);
    expect(companiesLayout(grouped(), { groups: null }).rows.length).toBe(3);
    expect(companiesLayout(data([]), { groups: new Set(['a']) }).rows.length).toBe(2);
  });

  it('draws no item of a hidden group', () => {
    const items = companiesChart(grouped(), council, { groups: new Set(['a']) }).series.find((s: any) => s.id === COMPANIES_SERIES_ID).data;
    const ids = items.flatMap((i: any) => (i.rowId ? [i.rowId] : []));
    expect(ids).toEqual(['x1', 'x2']);
    expect(items.some((i: any) => i.content?.title === 'Б Б Б')).toBeFalse();
  });
});

describe('electionOf', () => {
  it('gives the roll call of a vote on several boards to each, and says so', () => {
    for (const company of ['metro', 'pazar']) {
      const card = electionOf(data([]), post('А А А', ['2024-07-11', null], { company, elected: 'd340' }));
      expect(card.sides.map((s) => [s.vote, s.count])).toEqual([
        ['За', 2],
        ['Против', 1],
      ]);
      expect(card.notes.join(' ')).toContain('няколко дружества');
    }
  });

  it('says whose choice an executive elected by the board is, with the decision on the board', () => {
    const card = electionOf(data([]), post('А А А', ['2024-07-11', null], { role: 'executive', byBoard: true, elected: 'd340' }));
    expect(card.decision).toBe('Решение № 340 от 11.07.2024 г.');
    expect(card.notes[0]).toContain('самият Съвет на директорите');
  });

  it('does not look for a council decision behind an executive the boards chose', () => {
    const card = electionOf(data([]), post('А А А', ['2024-08-02', null], { role: 'executive', byBoard: 'management' }));
    expect(card.notes.length).toBe(1);
    expect(card.notes[0]).toContain('Управителният съвет');
  });

  it('links the decision and the roll call apart', () => {
    const card = electionOf(data([]), post('А А А', ['2024-07-11', null], { elected: 'd340' }));
    expect([card.link, card.voteLink]).toEqual(['https://example.org/r-340', 'https://example.org/protokol-15']);
  });

  it('says when there is no roll call, and when no decision was found', () => {
    expect(electionOf(data([]), post('А А А', ['2013-10-24', null], { elected: 'd612' })).notes).toEqual([
      'За това решение няма публикувано поименно гласуване.',
    ]);
    expect(electionOf(data([]), post('А А А', ['2013-10-24', null])).notes).toEqual(['Решението на Столичния общински съвет не е намерено.']);
  });
});

describe('who voted for', () => {
  const elected = post('А А А', ['2024-07-11', null], { role: 'executive', byBoard: true, elected: 'd340' });

  it('splits the strip among the groups by their votes for, the largest first', () => {
    expect(voteStrip(electionOf(data([]), elected))).toEqual([{ party: 'БСП', color: '#dc2626', votes: 2 }]);
    expect(voteStrip(electionOf(data([]), post('А А А', ['2013-10-24', null], { elected: 'd612' })))).toEqual([]);
  });

  it('draws the strip at the foot of a bar with a roll call alone', () => {
    const fills = (p: CompanyPost) => {
      const { series } = companiesChart(data([p]), council);
      const api = { coord: ([t]: number[]) => [(t - Date.parse(WINDOW_FROM)) / 1e9, 0], visual: () => '', value: () => 0 };
      const item = series[0].renderItem({ dataIndex: 0, coordSys: { x: 0, y: 0, width: 5000, height: 5000 } }, api);
      return item.children.filter((c: any) => c.type === 'rect').map((c: any) => c.style.fill);
    };
    expect(fills(elected)).toContain('#dc2626');
    expect(fills(post('А А А', ['2013-10-24', null], { role: 'executive', elected: 'd612' }))).not.toContain('#dc2626');
  });

  it('sums the vote up in the tooltip, by side and group, without the names', () => {
    const html = electionHtml(electionOf(data([]), elected));
    for (const text of ['Решение № 340 от 11.07.2024 г.', '<b>2</b> за', 'БСП', '<b>1</b> против', 'ПП–ДБ']) expect(html).toContain(text);
    expect(html).not.toContain('А Б');
    expect(electionHtml(undefined)).toBe('');
  });
});

describe('companyTables', () => {
  it('lists each company’s people, the latest first, with their post, dates and decision', () => {
    const [metro] = companyTables(
      data([post('А А А', ['2011-11-01', '2013-10-24'], { before: true }), post('Б Б Б', ['2024-07-11', null], { role: 'executive', elected: 'd340' })])
    );
    expect(metro.name).toBe('„Метрополитен“ ЕАД');
    expect(metro.rows.map((r) => [r.name, r.role, r.to, r.decision])).toEqual([
      ['Б Б Б', 'Изпълнителен директор', 'днес', 'Решение № 340 от 11.07.2024 г.'],
      ['А А А', 'Член на Съвета на директорите', humanDate('2013-10-24'), ''],
    ]);
    expect(metro.rows[1].from).toContain('преди');
  });

  it('says what each company does, with the sources, where that is known', () => {
    const d = data([]);
    d.companies[0].about = { text: 'Експлоатира метрото.', sources: [{ name: 'Търговски регистър', link: ['https://example.org/tr'] }] };
    const [metro, pazar] = companyTables(d);
    expect(metro.about).toEqual({ text: 'Експлоатира метрото.', sources: [{ label: 'Търговски регистър', href: 'https://example.org/tr' }] });
    expect(pazar.about).toBeUndefined();
  });

  it('carries what the register showed before the sole owner, with its sources, where the company has it', () => {
    const d = data([]);
    d.companies[0].shared = {
      to: '2009-06-01',
      text: 'До 1 юни 2009 г. дружеството е ООД с „Столичен медицински холдинг“ ЕАД.',
      sources: [{ name: 'Търговски регистър', link: ['https://example.org/tr'] }],
    };
    const [metro, pazar] = companyTables(d);
    expect(metro.shared).toEqual({
      text: 'До 1 юни 2009 г. дружеството е ООД с „Столичен медицински холдинг“ ЕАД.',
      sources: [{ label: 'Търговски регистър', href: 'https://example.org/tr' }],
    });
    expect(pazar.shared).toBeUndefined();
  });

  it('names who runs each company today, the director on the board too, and says where nobody is known to', () => {
    const d = data(
      [
        post('А Б Иванов', ['2024-07-11', null]),
        post('В Г Петров', ['2024-07-11', null], { role: 'executive', byBoard: true }),
        post('Д Е Стар', ['2011-11-01', '2024-07-11']),
        post('Ж З Нов', ['2024-07-11', null], { company: 'pazar' }),
      ],
      { gaps: [{ company: 'pazar', value: ['2024-07-11', '2999-01-01'], label: 'директорът още не е вписан' }], shortNames: { 'А Б Иванов': 'А Бе' } }
    );
    const [metro, pazar] = companyTables(d);
    const petrov = { name: 'В Петров', fullName: 'В Г Петров' };
    expect(metro.now).toEqual([
      { body: 'Изпълнителен директор', people: [petrov], runs: true },
      { body: 'Съвет на директорите', people: [petrov, { name: 'А Бе', fullName: 'А Б Иванов' }] },
    ]);
    expect(pazar.now).toEqual([
      { body: 'Изпълнителен директор', people: [], pending: 'още не е вписан', runs: true },
      { body: 'Съвет на директорите', people: [{ name: 'Ж Нов', fullName: 'Ж З Нов' }] },
    ]);
  });

  it('carries the names a councillor’s portrait is kept under', () => {
    const [metro] = companyTables(
      data([post('Зафир Петров Зарков', ['2024-07-11', null])], { councillors: { 'Зафир Петров Зарков': { as: 'Зафир П. Зарков' } } })
    );
    expect(metro.now[0].people).toEqual([{ name: 'Зафир Зарков', fullName: 'Зафир Петров Зарков', councillor: 'Зафир П. Зарков' }]);
  });

  it('carries a company’s own site, by its bare address', () => {
    const d = data([]);
    d.companies[0].website = 'https://www.metropolitan.bg/';
    const [metro, pazar] = companyTables(d);
    expect(metro.site).toEqual({ href: 'https://www.metropolitan.bg/', label: 'metropolitan.bg' });
    expect(pazar.site).toBeUndefined();
  });

  it('says which companies have a day of the Trade Register’s, shown with a star', () => {
    const [metro, pazar] = companyTables(
      data([
        post('А А А', ['2015-03-20', '2018-09-13'], { registered: ['from'] }),
        post('Б Б Б', ['2018-09-13', null]),
        post('В В В', ['2018-09-13', null], { company: 'pazar' }),
        /* Its start is not shown, being before the chart. */
        post('Г Г Г', ['2007-11-19', '2018-09-13'], { company: 'pazar', before: true, registered: ['from'] }),
      ])
    );
    expect(metro.rows.some((row) => row.from.endsWith('*'))).toBeTrue();
    expect(metro.starred).toBeTrue();
    expect(pazar.rows.some((row) => row.from.endsWith('*') || row.to.endsWith('*'))).toBeFalse();
    expect(pazar.starred).toBeUndefined();
  });

  it('carries a company’s logo, or the letters that stand for it where there is none', () => {
    const d = data([]);
    d.companies[0].logo = 'assets/companies/metro.png';
    d.companies.push({ id: 'vik', label: 'ВиК – София', names: [] });
    expect(companyTables(d).map((t) => [t.company, t.logo, t.mark])).toEqual([
      ['metro', 'assets/companies/metro.png', 'М'],
      ['pazar', undefined, 'ПЮ'],
      ['vik', undefined, 'ВиК'],
    ]);
  });

  it('marks only the companies of a healthcare group, and keeps the file’s order', () => {
    const d = data([]);
    d.groups = [
      { id: 'enterprises', label: 'Дружества' },
      { id: 'hospitals', label: 'Болници', health: true },
    ];
    d.companies[0].group = 'enterprises';
    d.companies[1].group = 'hospitals';
    d.companies.push({ id: 'free', label: 'Без група', names: [] });
    const tables = companyTables(d);
    expect(tables.map((t) => [t.company, t.health])).toEqual([
      ['metro', undefined],
      ['pazar', true],
      ['free', undefined],
    ]);
    expect(companyTables(data([])).some((t) => t.health)).toBeFalse();
  });

  it('tells a day of the Trade Register from a day of the council, and a choice of the board from one of the council', () => {
    const [metro] = companyTables(
      data([post('А А А', ['2024-08-02', '2025-05-02'], { role: 'executive', byBoard: true, elected: 'd340', registered: ['from', 'to'] })])
    );
    const [row] = metro.rows;
    expect([row.from.endsWith('*'), row.to.endsWith('*')]).toEqual([true, true]);
    expect(row.decision).toBe('Съвета на директорите; в него – с Решение № 340 от 11.07.2024 г.');
  });
});

describe('companyPortrait', () => {
  const photos = indexPeople(
    toPersonRoster([
      { name: 'А Б Иванов', photo: 'full.jpg' },
      { name: 'В Петров', fullName: 'В Г Петров', photo: 'short.jpg' },
    ])
  );

  it('finds a person by the three names', () => {
    expect(companyPortrait(photos, 'metro', { name: 'А Иванов', fullName: 'А Б Иванов' })).toBe('full.jpg');
  });

  it('takes a short name for the same person only in „Топлофикация София“, whose people are of the timeline', () => {
    const person = { name: 'В Петров', fullName: 'В Г Петров' };
    expect(companyPortrait(photos, 'metro', person)).toBeUndefined();
    expect(companyPortrait(photos, 'toplofikacia', person)).toBe('short.jpg');
  });

  it('finds a councillor by the names they have there', () => {
    expect(companyPortrait(photos, 'metro', { name: 'А Иванов', fullName: 'А Бе Иванов', councillor: 'А Б Иванов' })).toBe('full.jpg');
  });
});

describe('the rest of the mayor’s and the council’s term', () => {
  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-06-01'));
  });
  afterEach(() => jasmine.clock().uninstall());

  const [now, start, councilEnd, mayorEnd] = ['2026-06-01', '2023-11-13', '2027-11-13', '2027-11-20'].map((day) => Date.parse(day));
  const source = { name: 'Клетва', link: ['https://example.org/k'] };
  const mayors = {
    name: 'Кмет на София',
    mandate: [{ value: ['2023-11-13', '2027-11-20'] as [string, string], comment: 'Краят е прогноза.', sources: [source] }],
    items: [{ name: 'А Иванов', fullName: 'А Б Иванов', value: ['2023-11-13', null] as [string, null] }],
  };
  const majority = {
    name: 'Най-голяма група в Столичния общински съвет',
    items: [
      { name: 'ПП–ДБ · 22 от 61', color: '#6d28d9', value: ['2023-11-13', '2025-06-26'] as [string, string] },
      { name: 'ГЕРБ · 14 от 61', color: '#2563eb', value: ['2025-06-26', null] as [string, null] },
    ],
  };
  const chart = (roles = [mayors, majority], view = {}) => companiesChart(data([], { mayorParties: { 'А Б Иванов': 'ppdb' } }), council, { roles, ...view });
  const rests = (options: any) => options.series[0].data.filter((i: any) => i.content?.type === 'mandate');

  it('carries on the mayor and the largest group from today, each to the end of its own term, in its colour', () => {
    expect(rests(chart()).map((r: any) => [r.content.group, r.value.slice(1), r.itemStyle.color])).toEqual([
      ['Кмет на София', [now, mayorEnd], '#6d28d9'],
      ['Най-голяма група в Столичния общински съвет', [now, councilEnd], '#2563eb'],
    ]);
  });

  it('tells whose term it is and that its end is expected', () => {
    const [mayor, group] = rests(chart()).map((r: any) => r.content);
    expect([mayor.name, mayor.comment, mayor.sources, mayor.period]).toEqual(['Мандат', 'Краят е прогноза.', [source], [start, mayorEnd]]);
    expect(personOfBar(mayor.id)).toBe('А Б Иванов');
    expect([group.name, group.people, group.period]).toEqual(['Мандат', false, [start, councilEnd]]);
    expect(group.comment).toContain('Краят е прогноза');
    expect(group.comment).toContain('може да се смени');
  });

  it('is striped, where the bar ends', () => {
    const { series } = chart();
    const api = { coord: ([t]: number[]) => [(t - start) / 1e9, 0] };
    const draw = (i: number) => series[0].renderItem({ dataIndex: i, coordSys: { x: 0, y: 0, width: 5000, height: 5000 } }, api).children;
    const [bar] = draw(0);
    const [rest, ...more] = draw(1);
    expect(more).toEqual([]);
    expect(rest.style.fill.image).toBeDefined();
    expect(rest.style.stroke).toBeUndefined();
    expect(rest.shape.x).toBeCloseTo(bar.shape.x + bar.shape.width);
    expect([rest.shape.y, rest.shape.height]).toEqual([bar.shape.y, bar.shape.height]);
  });

  it('fits in the years of the chart', () => {
    expect(chart().xAxis.max.getTime()).toBe(mayorEnd);
  });

  it('is none of a mayor whose term roles.json does not give, nor of a council past its four years', () => {
    expect(rests(chart([{ ...mayors, mandate: [] }, majority])).length).toBe(1);
    jasmine.clock().mockDate(new Date('2027-11-14'));
    expect(rests(chart()).map((r: any) => r.content.group)).toEqual(['Кмет на София']);
  });
});

describe('the parties of whoever ran a company', () => {
  const gerb = { party: 'ГЕРБ', roles: ['член'], sources: [] };
  const movement = { party: 'Движение „Сияние“', short: 'Сияние', roles: ['основател'], sources: [] };
  const parties: CompanyParties = {
    people: { 'А А А': [movement, gerb], 'В В В': [gerb] },
  };
  const d = data([post('А А А', ['2013-01-01', '2016-01-01'], { role: 'executive' }), post('Б Б Б', ['2016-01-01', '2019-01-01'], { role: 'executive' })]);
  const series = (view = {}) => companiesChart(d, council, view).series[0];
  it('are on their card alone', () => {
    const contents = (view = {}) =>
      series(view)
        .data.filter((item: any) => item.content)
        .map((item: any) => item.content.parties?.map((tie: PartyTie) => tie.party));
    expect(contents({ parties })).toEqual([['Движение „Сияние“', 'ГЕРБ'], undefined]);
    expect(contents()).toEqual([undefined, undefined]);
  });

  it('stand after the name, where there is room', () => {
    expect(series({ parties }).data[0].name).toBe('А А · Сияние, ГЕРБ');
    expect(series().data[0].name).toBe('А А');
  });

  it('are told in the tooltip, with what the person was in each', () => {
    const html = partiesHtml([movement, gerb]);
    for (const text of ['Движение „Сияние“', 'основател', 'ГЕРБ', 'член']) expect(html).toContain(text);
    expect(partiesHtml(undefined)).toBe('');
  });
});

describe('companiesChart', () => {
  const d = data([post('Зафир Петров Зарков', ['2026-01-01', null]), post('А А А', ['2012-01-01', null])], {
    gaps: [{ company: 'pazar', value: ['2012-01-01', '2013-01-01'] }],
  });
  const items = (view = {}) => companiesChart(d, council, view).series[0].data;
  const bar = (name: string, view = {}) => items(view).find((i: any) => i.content?.title === name);

  it('wears the party of a councillor and a neutral colour on anyone else', () => {
    expect(bar('Зафир Петров Зарков').itemStyle.color).toBe('#2563eb');
    expect(bar('А А А').itemStyle.color).toBe(NEUTRAL_COLOR);
    expect(bar('Зафир Петров Зарков').content.description).toContain('преди да заеме поста');
  });

  describe('under the pointer', () => {
    const api = { coord: ([t]: number[]) => [(t - Date.parse('2007-01-01')) / 1e8, 0] };
    const groups = (view = {}) => {
      const [series] = companiesChart(d, council, view).series;
      return series.data.map((_: unknown, i: number) => series.renderItem({ dataIndex: i, coordSys: { x: 0, y: 0, width: 5000, height: 5000 } }, api));
    };

    it('dims the rest by half', () => {
      const drawn = groups().filter(Boolean);
      expect(drawn.every((group: any) => Array.isArray(group.focus) && group.blurScope === 'series')).toBe(true);
      expect(drawn.flatMap((group: any) => group.children).every((child: any) => child.blur.style.opacity === 0.5)).toBe(true);
    });

    it('dims nothing with the dimming turned off: no bar has others to blur, nor a row', () => {
      const drawn = groups({ hoverDim: false }).filter(Boolean);
      expect(drawn.length).toBeGreaterThan(3);
      expect(drawn.every((group: any) => group.focus === undefined && group.blurScope === undefined)).toBe(true);
      expect(drawn.flatMap((group: any) => group.children).every((child: any) => child.blur === undefined)).toBe(true);
    });
  });

  it('draws the rest of a term still running, pale, to its end', () => {
    const { series } = companiesChart(data([post('А А А', ['2026-11-19', null], { term: '2099-11-19' })]), council);
    const [bar, rest] = series[0].data.filter((i: any) => i.content);
    expect(rest.value[1]).toBe(bar.value[2]);
    expect(rest.value[2]).toBe(Date.parse('2099-11-19'));
    expect(rest.itemStyle.color).not.toBe(bar.itemStyle.color);
    expect(rest.content.id).toBe(bar.content.id);
  });

  it('gives a person the portrait kept under their three names, and one kept under two only where the timeline has them', () => {
    const people = toPersonRoster([
      { name: 'Николай Найденов Найденов', photo: 'three.jpg' },
      { name: 'Петър Петров', fullName: 'Петър Руменов Петров', photo: 'two.jpg' },
    ]);
    const heat = data(
      [
        post('Николай Найденов Найденов', ['2024-07-11', null]),
        post('Николай Найденов', ['2024-07-11', null]),
        post('Петър Руменов Петров', ['2024-07-11', null]),
        post('Петър Руменов Петров', ['2024-07-11', null], { company: 'toplofikacia' }),
      ],
      {}
    );
    heat.companies.push({ id: 'toplofikacia', label: 'Топлофикация София', names: [] });
    const photos = companiesChart(heat, council, { people })
      .series[0].data.filter((i: any) => i.content)
      .map((i: any) => [i.content.id.split('|')[1], i.content.title, i.content.photo]);
    expect(photos).toEqual(
      jasmine.arrayWithExactContents([
        ['metro', 'Николай Найденов Найденов', 'three.jpg'],
        ['metro', 'Николай Найденов', undefined],
        ['metro', 'Петър Руменов Петров', undefined],
        ['toplofikacia', 'Петър Руменов Петров', 'two.jpg'],
      ])
    );
  });

  it('draws the line at today of the councillors’ chart, with the one kind of series its page brings ECharts', () => {
    const { series } = companiesChart(d, council);
    const line = series.find((s: any) => s.id === 'company-now');
    expect(Math.abs(line.markLine.data[0].xAxis - Date.now())).toBeLessThan(5000);
    expect(series.map((s: any) => s.type)).toEqual(series.map(() => 'custom'));
  });

  it('marks the time nobody is known for', () => {
    expect(items().some((i: any) => i.name === 'няма данни' && !i.content)).toBeTrue();
  });

  it('zooms the years with the wheel, but leaves the finger to the page on a phone', () => {
    const inside = (view = {}) => companiesChart(d, council, view).dataZoom.filter((z: any) => z.type === 'inside');
    expect(inside()).toEqual([jasmine.objectContaining({ xAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseWheel: false })]);
    expect(inside()[0].zoomLock).toBeFalsy();
    expect(inside({ narrow: true })).toEqual([]);
  });

  it('gives a bar an id its person can be read from', () => {
    expect(personOfBar(bar('А А А').content.id)).toBe('А А А');
  });
});
