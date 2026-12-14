import { indexPeople, toPersonRoster } from '../person-photo';
import { humanDate } from '../utils';
import { personOfBar } from './bar-person';
import companiesJson from '../../../../public/data/companies.json';
import companyPhotosJson from '../../../../public/data/company-photos.json';
import pageTextsJson from '../../../../public/data/page-texts.json';
import { COMPANY_PHOTOS_DIR, CompaniesData, CompanyPost, WINDOW_FROM, allCompanyHits, companyHits, companyPortrait, companyTables } from './companies-data';
import { CompanyParties, PartyTie } from './company-parties';
import { electionHtml, keepDatesWhole, partiesHtml } from './series';
import {
  type CompaniesView,
  COMPANIES_SERIES_ID,
  NEUTRAL_COLOR,
  companiesChart,
  companiesLayout,
  companyStretches,
  councilPast,
  electionOf,
  namesToggle,
  voteStrip,
} from './companies';
import { textWidth } from './committees';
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

describe('the name search over the chart', () => {
  const d = data(
    [
      post('Иван Петров Иванов', ['2012-01-01', null], { role: 'executive' }),
      post('Мария Георгиева Колева', ['2012-01-01', '2015-06-01']),
      post('Мария Георгиева Колева', ['2016-01-01', '2018-03-01'], { company: 'pazar' }),
      post('Стар Член Преди', ['2004-01-01', '2006-01-01']),
      post('Стоян Братоев Иванов', ['2012-01-01', null], { company: 'pazar' }),
    ],
    { shortNames: { 'Стоян Братоев Иванов': 'Стоян Братоев' } }
  );
  d.companies[0].names.unshift({ name: '„Метро“ ЕАД', from: '2000-01-01', to: '2008-01-01' });
  const keys = (query: string, groups?: ReadonlySet<string>) => companyHits(d, query, groups).map((hit) => hit.key);

  it('finds nothing for a blank query', () => {
    expect(keys('')).toEqual([]);
    expect(keys('  „“ ')).toEqual([]);
  });

  it('finds a company by its label, its name now and a name it went by', () => {
    expect(keys('пазари')).toEqual(['company:pazar']);
    expect(keys('„Метрополитен“ ЕАД')).toEqual(['company:metro']);
    expect(keys('метро еад')).toEqual(['company:metro']);
  });

  it('finds a person by the start of each of their names, in any order, and the two they go by', () => {
    expect(keys('иванов петров')).toEqual(['person:Иван Петров Иванов']);
    expect(keys('братоев')).toEqual(['person:Стоян Братоев Иванов']);
    /* „Иван“ begins „Иванов“ too; the people by name. */
    expect(keys('иван')).toEqual(['person:Иван Петров Иванов', 'person:Стоян Братоев Иванов']);
  });

  it('does not join the names of two people into one', () => {
    expect(keys('мария иванов')).toEqual([]);
  });

  it('leaves out whoever left before the chart begins, as the tables do', () => {
    expect(keys('преди')).toEqual([]);
  });

  it('reads Latin typing as Cyrillic', () => {
    expect(keys('koleva')).toEqual(['person:Мария Георгиева Колева']);
  });

  it('says under a person where and when they sat, and stands for every company of theirs', () => {
    const [maria] = companyHits(d, 'колева');
    expect(maria).toEqual(
      jasmine.objectContaining({ name: 'Мария Георгиева Колева', sub: 'Метрополитен, Пазари Юг · 2012 – 2018', companies: ['metro', 'pazar'] })
    );
    const [ivan] = companyHits(d, 'иван петров');
    expect(ivan.sub).toBe('Метрополитен · 2012 – днес');
  });

  it('lists the companies first, in the file’s order, then the people by name', () => {
    expect(allCompanyHits(d).map((hit) => hit.key)).toEqual([
      'company:metro',
      'company:pazar',
      'person:Иван Петров Иванов',
      'person:Мария Георгиева Колева',
      'person:Стоян Братоев Иванов',
    ]);
  });

  it('finds nothing of a kind the filter hides', () => {
    const grouped = {
      ...d,
      companies: d.companies.map((c) => ({ ...c, group: c.id })),
      groups: [
        { id: 'metro', label: 'М' },
        { id: 'pazar', label: 'П' },
      ],
    };
    expect(companyHits(grouped, 'иван', new Set(['metro'])).map((hit) => hit.key)).toEqual(['person:Иван Петров Иванов']);
    expect(companyHits(grouped, 'пазари', new Set(['metro']))).toEqual([]);
    /* Someone who sat in both stands for the shown one alone. */
    expect(companyHits(grouped, 'колева', new Set(['metro']))[0].companies).toEqual(['metro']);
  });

  it('finds the companies of the real data by their numbers, and no other', () => {
    const real = companiesJson as unknown as CompaniesData;
    const companies = (query: string) => companyHits(real, query).flatMap((hit) => (hit.kind === 'company' ? [hit.key] : []));
    expect(companies('ДКЦ 7')).toEqual(['company:dkc-7']);
    expect(companies('клементина')).toEqual(['company:mbal-klementina']);
    expect(companies('топлофикация')).toEqual(['company:toplofikacia']);
  });

  it('lights the bars of the people and the companies picked, and fades the rest', () => {
    /* Each bar's person and whether it is faded, as drawn. */
    const faded = (lit: CompaniesView['lit']) => {
      const [series] = companiesChart(d, council, { lit }).series;
      const api = { coord: ([t]: number[]) => [t / 1e9, 0] };
      return Object.fromEntries(
        series.data.flatMap((item: any, i: number) => {
          if (!item.content?.title) return [];
          const { children } = series.renderItem({ dataIndex: i, coordSys: { x: 0, y: 0, width: 1e7, height: 1e7 } }, api);
          return [[item.content.title, children[0].style.opacity !== undefined]];
        })
      );
    };
    expect(Object.values(faded(null))).not.toContain(true);
    expect(faded({ people: new Set(['Стоян Братоев Иванов']), companies: new Set() })).toEqual(
      jasmine.objectContaining({ 'Стоян Братоев Иванов': false, 'Иван Петров Иванов': true })
    );
    expect(faded({ people: new Set(), companies: new Set(['metro']) })).toEqual(
      jasmine.objectContaining({ 'Стоян Братоев Иванов': true, 'Иван Петров Иванов': false })
    );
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

  it('keeps the strip on a board’s lane folded up, thinner', () => {
    const board = post('Б Б Б', ['2024-07-11', null], { role: 'supervisory', elected: 'd340' });
    const { series } = companiesChart(data([elected, board]), council);
    const index = series[0].data.findIndex((item: any) => item.content?.title === 'Б Б Б');
    const api = { coord: ([t]: number[]) => [(t - Date.parse(WINDOW_FROM)) / 1e9, 0], visual: () => '', value: () => 0 };
    const item = series[0].renderItem({ dataIndex: index, coordSys: { x: 0, y: 0, width: 5000, height: 5000 } }, api);
    const [bar, ...strip] = item.children.filter((c: any) => c.type === 'rect');
    expect(bar.shape.height).toBe(9);
    expect(strip.map((c: any) => [c.style.fill, c.shape.height])).toEqual([['#dc2626', 3]]);
  });

  it('sums the vote up in the tooltip, by side and group, without the names', () => {
    const html = electionHtml(electionOf(data([]), elected));
    for (const text of [keepDatesWhole('Решение № 340 от 11.07.2024 г.'), '<b>2</b> за', 'БСП', '<b>1</b> против', 'ПП–ДБ']) expect(html).toContain(text);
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
    expect(metro.about).toEqual({
      text: 'Експлоатира метрото.',
      sources: [{ label: 'Търговски регистър', href: 'https://example.org/tr', title: 'Търговски регистър' }],
    });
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
      sources: [{ label: 'Търговски регистър', href: 'https://example.org/tr', title: 'Търговски регистър' }],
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
    /* A party whose logo is kept has it before its name. */
    expect(html).toContain('assets/parties/gerb.svg');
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

describe('a handover the register kept entered for some days', () => {
  /* The outgoing director stays on record 18 days into the next one's post,
     as Кацаров did beside Петров in „Княгиня Клементина“ in 2012. */
  const d = data([
    post('А А А', ['2008-08-14', '2012-10-29'], { role: 'executive', comment: 'Двамата се застъпват в тези дни.' }),
    post('Б Б Б', ['2012-10-11', '2025-07-14'], { role: 'executive' }),
  ]);

  it('keeps the successor on the thick lane and ends the drawn bar of the one who left where the next begins', () => {
    const [left, came] = companyStretches(d, council);
    expect([left.lane, came.lane]).toEqual([0, 0]);
    expect(left.to).toBe(Date.parse('2012-10-11'));
    expect(came.to).toBe(Date.parse('2025-07-14'));
    expect(companiesLayout(d).rows.find((r) => r.id === 'metro')!.lanes).toBe(0);
  });

  it('keeps the true dates and the word on the overlap on the card', () => {
    const card = companiesChart(d, council).series[0].data.find((i: any) => i.content?.title === 'А А А').content;
    expect([card.from, card.to, card.period]).toEqual([
      Date.parse('2008-08-14'),
      Date.parse('2012-10-29'),
      [Date.parse('2008-08-14'), Date.parse('2012-10-29')],
    ]);
    expect(card.comment).toContain('Двамата се застъпват в тези дни.');
  });

  it('puts the later one under the thick lane where the two ran side by side for long', () => {
    const lanes = companyStretches(
      data([post('А А А', ['2008-01-01', '2012-01-01'], { role: 'manager' }), post('Б Б Б', ['2011-01-01', '2014-01-01'], { role: 'manager' })]),
      council
    ).map((s) => [s.lane, s.to]);
    expect(lanes).toEqual([
      [0, Date.parse('2012-01-01')],
      [1, Date.parse('2014-01-01')],
    ]);
  });
});

describe('the words in a gap', () => {
  const start = Date.parse('2008-01-01');
  const gap = (company: string, from: string, label?: string) => {
    const to = new Date(Date.parse(from) + 1000 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    return { company, value: [from, to] as [string, string], ...(label ? { label } : {}) };
  };
  /* The text drawn in the gap of index `i`, with a gap of 1000 days `wide` pixels across. */
  const drawn = (d: CompaniesData, i: number, wide: number) => {
    const { series } = companiesChart(d, council);
    const perPx = (1000 * 24 * 3600 * 1000) / wide;
    const api = { coord: ([t]: number[]) => [(t - start) / perPx, 0] };
    const group = series[0].renderItem({ dataIndex: i, coordSys: { x: 0, y: 0, width: 1e6, height: 5000 } }, api);
    return group.children.find((c: any) => c.type === 'text')?.style.text ?? null;
  };
  const d = data([], {
    gaps: [
      gap('metro', '2008-05-23', 'изпълнителният директор не е установен'),
      gap('pazar', '2008-05-23', 'преди вписването в регистъра'),
      gap('metro', '2012-01-01', 'директорът още не е вписан'),
      gap('pazar', '2012-01-01'),
    ],
  });

  it('prints the whole label where there is room', () => {
    expect(drawn(d, 0, 2000)).toBe('изпълнителният директор не е установен');
    expect(drawn(d, 1, 2000)).toBe('преди вписването в регистъра');
  });

  it('falls back on the end of the label itself, or on nothing, never on words the label does not say', () => {
    const wide = textWidth('не е установен') + 2 * 6 + 2;
    expect(drawn(d, 0, wide)).toBe('не е установен');
    expect(drawn(d, 1, wide)).toBeNull();
    expect(drawn(d, 2, wide)).toBe('не е вписан');
    expect(drawn(d, 3, wide)).toBe('няма данни');
  });
});

describe('the tooltip of a gap', () => {
  const d = data([], {
    gaps: [
      { company: 'metro', value: ['2007-11-19', '2008-08-15'], label: 'преди вписването в регистъра' },
      { company: 'pazar', value: ['2012-01-01', '2013-01-01'] },
      { company: 'pazar', value: ['2020-01-01', null] },
      { company: 'metro', value: ['2024-07-11', '2099-01-01'], label: 'директорът още не е вписан' },
    ],
    posts: [post('А А А', ['2024-07-11', null], { elected: 'd340' })],
  });
  /* Built in each test, as the expected days are: the days in words take the locale of the moment. */
  const gapTips = () => {
    const { series } = companiesChart(d, council);
    return series[0].data.filter((i: any) => !i.content && !i.rowId).map((item: any) => series[0].tooltip.formatter({ data: item }));
  };

  it('says what every gap is and when, from the chart’s start to the day the register first enters anyone', () => {
    const tips = gapTips();
    expect(tips.length).toBe(4);
    expect(tips[0]).toContain('Преди вписването в регистъра');
    expect(tips[0]).toContain(keepDatesWhole(`${humanDate('2007-11-19')} — ${humanDate('2008-08-15')}`));
    expect(tips[1]).toContain('Няма данни');
    expect(tips[1]).toContain(keepDatesWhole(`${humanDate('2012-01-01')} — ${humanDate('2013-01-01')}`));
  });

  it('gives an open gap, or one drawn on to a term’s end, its start alone', () => {
    const tips = gapTips();
    expect(tips[2]).toContain(keepDatesWhole(`от ${humanDate('2020-01-01')}`));
    expect(tips[2]).not.toContain(' — ');
    expect(tips[3]).toContain('Директорът още не е вписан');
    expect(tips[3]).toContain(keepDatesWhole(`от ${humanDate('2024-07-11')}`));
    expect(tips[3]).not.toContain('2099');
  });

  it('keeps the vote on the board the place waits on', () => {
    const tips = gapTips();
    expect(tips[3]).toContain(keepDatesWhole('Избор · Решение № 340 от 11.07.2024 г.'));
  });
});

describe('who runs a company today, where nobody is on record', () => {
  it('stands under the post the company’s own heads hold', () => {
    const d = data([post('А А А', ['2016-07-25', '2020-01-01'], { role: 'manager' })], { gaps: [{ company: 'metro', value: ['2020-01-01', null] }] });
    expect(companyTables(d)[0].now).toEqual([{ body: 'Управител', people: [], pending: 'няма данни', runs: true }]);
  });

  it('stands under the executive where the company has no head on record at all', () => {
    const d = data([], { gaps: [{ company: 'metro', value: ['2020-01-01', null], label: 'директорът още не е вписан' }] });
    expect(companyTables(d)[0].now).toEqual([{ body: 'Изпълнителен директор', people: [], pending: 'още не е вписан', runs: true }]);
  });
});

describe('the portrait of someone of a healthcare company', () => {
  const photos = indexPeople(
    toPersonRoster([
      { name: 'А Б Иванов', photo: 'assets/councillors/a.jpg' },
      { name: 'Г Д Петров', photo: 'assets/company-people/g.jpg' },
      { name: 'Е Ж Стоев', photo: 'assets/persons/e.jpg' },
    ])
  );

  it('is never one found by the name alone, but by the tie to a councillor or among the companies’ own portraits', () => {
    expect(companyPortrait(photos, 'dkc', { name: 'А Иванов', fullName: 'А Б Иванов' }, true)).toBeUndefined();
    expect(companyPortrait(photos, 'dkc', { name: 'Е Стоев', fullName: 'Е Ж Стоев' }, true)).toBeUndefined();
    expect(companyPortrait(photos, 'dkc', { name: 'А Иванов', fullName: 'А Б Иванов', councillor: 'А Б Иванов' }, true)).toBe('assets/councillors/a.jpg');
    expect(companyPortrait(photos, 'dkc', { name: 'Г Петров', fullName: 'Г Д Петров' }, true)).toBe('assets/company-people/g.jpg');
  });

  it('is found by the three names as before in the other companies', () => {
    expect(companyPortrait(photos, 'metro', { name: 'А Иванов', fullName: 'А Б Иванов' })).toBe('assets/councillors/a.jpg');
    expect(companyPortrait(photos, 'metro', { name: 'Е Стоев', fullName: 'Е Ж Стоев' })).toBe('assets/persons/e.jpg');
  });

  it('is so on the chart’s card too', () => {
    const d = data([post('А Б Иванов', ['2024-07-11', null]), post('А Б Иванов', ['2024-07-11', null], { company: 'pazar' })], {
      groups: [
        { id: 'a', label: 'А' },
        { id: 'h', label: 'Болници', health: true },
      ],
      councillors: {},
    });
    d.companies[0].group = 'a';
    d.companies[1].group = 'h';
    const people = toPersonRoster([{ name: 'А Б Иванов', photo: 'assets/councillors/a.jpg' }]);
    const cards = companiesChart(d, council, { people })
      .series[0].data.filter((i: any) => i.content)
      .map((i: any) => [i.content.id.split('|')[1], i.content.photo]);
    expect(cards).toEqual([
      ['metro', 'assets/councillors/a.jpg'],
      ['pazar', undefined],
    ]);
  });

  it('keeps the companies’ own portraits where the check looks for them', () => {
    expect(companyPhotosJson.every((entry: { photo: string }) => entry.photo.startsWith(COMPANY_PHOTOS_DIR))).toBeTrue();
  });
});

describe('the company’s later names on a card', () => {
  const renamed = (from: string, to: string | null) => {
    const d = data([post('А А А', [from, to], { role: 'manager' })]);
    d.companies[0].names = [
      { name: '„Център 7 – София“ ООД', from: '2007-11-19', to: '2009-04-09' },
      { name: '„Център 7 – София“ ЕООД', from: '2009-04-09', to: '2009-04-13' },
      { name: '„Център VII – София“ ЕООД', from: '2009-04-13', to: null },
    ];
    const { series } = companiesChart(d, council);
    const item = series[0].data.find((i: any) => i.content);
    return { content: item.content, tip: series[0].tooltip.formatter({ data: item }) };
  };

  it('stand a line each under the name it had when the post began', () => {
    const { content, tip } = renamed('2008-07-21', null);
    expect(content.group).toBe('Управител · „Център 7 – София“ ООД');
    const lines = [`от ${humanDate('2009-04-09')} – „Център 7 – София“ ЕООД`, `от ${humanDate('2009-04-13')} – „Център VII – София“ ЕООД`];
    expect(content.groupRenamed).toEqual(lines);
    for (const line of lines) expect(tip).toContain(line);
  });

  it('are none where the name held all through the post', () => {
    expect(renamed('2010-01-01', null).content.groupRenamed).toBeUndefined();
    expect(renamed('2008-01-01', '2009-04-09').content.groupRenamed).toBeUndefined();
  });
});

describe('a sentence that ends with a date', () => {
  it('ends with the date’s own full stop', () => {
    const comment = (p: CompanyPost) => companiesChart(data([p]), council).series[0].data.find((i: any) => i.content).content.comment;
    const entered = comment(post('А А А', ['2008-08-20', '2012-01-01'], { registered: ['from'] }));
    expect(entered).toBe(`Вписан в Търговския регистър на ${humanDate('2008-08-20')}`);
    expect(entered).not.toContain('..');
    const struck = comment(post('А А А', ['2008-08-20', '2012-01-01'], { registered: ['to'] }));
    expect(struck).toBe(`Заличаването е вписано в Търговския регистър на ${humanDate('2012-01-01')}`);
  });
});

describe('the letters in place of a logo', () => {
  const marks = (labels: string[]) => {
    const d = data([]);
    d.companies = labels.map((label, i) => ({ id: `c${i}`, label, names: [] }));
    return companyTables(d).map((t) => t.mark);
  };

  it('stay as they were for the companies that are not healthcare ones', () => {
    const today: [string, string][] = [
      ['Метрополитен', 'М'],
      ['Столичен автотранспорт', 'Са'],
      ['Столичен електротранспорт', 'Се'],
      ['Център за градска мобилност', 'Цзгм'],
      ['Топлофикация София', 'ТС'],
      ['ВиК – София', 'ВиК'],
      ['Пазари Възраждане', 'ПВ'],
      ['Пазари Запад', 'ПЗ'],
      ['Пазари Изток', 'ПИ'],
      ['Пазари Север', 'ПС'],
      ['Пазари Юг', 'ПЮ'],
      ['Софийски имоти', 'Си'],
      ['Софинвест', 'С'],
      ['Софекострой', 'С'],
      ['Спортна София', 'СС'],
      ['Егида-София', 'ЕС'],
      ['Лозана', 'Л'],
      ['ГИС – София', 'ГИС'],
    ];
    expect(marks(today.map(([label]) => label))).toEqual(today.map(([, mark]) => mark));
  });

  it('keep an abbreviation’s number and a numeral’s abbreviation, and drop a name in quotes', () => {
    const health: [string, string][] = [
      ['I МБАЛ', 'I МБАЛ'],
      ['II МБАЛ', 'II МБАЛ'],
      ['IV МБАЛ', 'IV МБАЛ'],
      ['МБАЛ „Княгиня Клементина“', 'МБАЛ'],
      ['I САГБАЛ „Св. София“', 'I САГБАЛ'],
      ['II САГБАЛ „Шейново“', 'II САГБАЛ'],
      ['СБАЛОЗ „Проф. Мушмов“', 'СБАЛОЗ'],
      ['СБПЛР – Бухово', 'СБПЛР'],
      ['СБР на ДЦП „Св. София“', 'СБР'],
      ['ДКЦ 7', 'ДКЦ 7'],
      ['ДКЦ 30', 'ДКЦ 30'],
      ['Дентален център 2', 'Дц 2'],
      ['МЦ 31 – Нови Искър', 'МЦ 31'],
      ['ЦПЗ „Проф. Шипковенски“', 'ЦПЗ'],
      ['Кожно-венерически център', 'Квц'],
    ];
    expect(marks(health.map(([label]) => label))).toEqual(health.map(([, mark]) => mark));
  });

  it('carry no punctuation for any company of the data', () => {
    const all = companyTables(companiesJson as unknown as CompaniesData).map((t) => t.mark);
    expect(all.filter((mark) => !/^[\p{L}\p{N}]+( [\p{L}\p{N}]+)?$/u.test(mark))).toEqual([]);
  });
});

describe('the sources of a company’s paragraph', () => {
  it('carry the source’s own words after its name, for the chip’s title', () => {
    const d = data([]);
    d.companies[0].shared = {
      to: '2009-06-01',
      text: 'До 1 юни 2009 г. дружеството е АД.',
      sources: [{ name: 'Търговски регистър', link: ['https://example.org/tr'], quote: 'Правна форма: Акционерно дружество' }],
    };
    d.companies[1].about = { text: 'Пазари.', sources: [{ name: 'Устав', link: ['https://example.org/u'] }] };
    const [metro, pazar] = companyTables(d);
    expect(metro.shared!.sources).toEqual([
      { label: 'Търговски регистър', href: 'https://example.org/tr', title: 'Търговски регистър\nПравна форма: Акционерно дружество' },
    ]);
    expect(pazar.about!.sources).toEqual([{ label: 'Устав', href: 'https://example.org/u', title: 'Устав' }]);
  });
});

describe('the names’ button', () => {
  const rows = (d: CompaniesData, groups: ReadonlySet<string> | null = null) => companiesLayout(d, { groups }).rows;
  const d = data([post('А А А', ['2012-01-01', null], { role: 'executive' }), post('Б Б Б', ['2012-01-01', null])]);
  d.groups = [{ id: 'a', label: 'А' }];
  d.companies.forEach((company) => (company.group = 'a'));

  it('opens every company that has lanes, and says all are open once they are', () => {
    expect(namesToggle(rows(d), new Set())).toEqual({ ids: ['metro'], allOpen: false });
    expect(namesToggle(rows(d), new Set(['metro']))).toEqual({ ids: ['metro'], allOpen: true });
  });

  it('has nothing to open, and nothing open, with no kind ticked', () => {
    expect(namesToggle(rows(d, new Set()), new Set())).toEqual({ ids: [], allOpen: false });
  });
});

describe('companiesChart with no kind ticked', () => {
  it('draws no bar, only the row that says why', () => {
    const d = data([post('А А А', ['2012-01-01', null], { role: 'executive' })], { gaps: [{ company: 'metro', value: ['2007-11-19', '2012-01-01'] }] });
    d.groups = [{ id: 'a', label: 'А' }];
    d.companies.forEach((company) => (company.group = 'a'));
    const items = companiesChart(d, council, { groups: new Set() }).series[0].data;
    expect(items.map((i: any) => i.rowId)).toEqual(['none']);
  });
});

describe('the id of a company bar’s card', () => {
  it('reads company|<the company’s id>|…, which the page holds against the companies taken off the chart', () => {
    const d = data([post('А А А', ['2012-01-01', null], { role: 'executive' }), post('Б Б Б', ['2012-01-01', null], { company: 'pazar' })]);
    const ids = companiesChart(d, council)
      .series[0].data.filter((i: any) => i.content)
      .map((i: any) => i.content.id.split('|').slice(0, 2));
    expect(ids).toEqual([
      ['company', 'metro'],
      ['company', 'pazar'],
    ]);
  });
});

describe('page-texts.json on the companies', () => {
  it('gives the numbers of the companies and of the healthcare ones that companies.json has', () => {
    const { text } = (pageTextsJson as unknown as Record<string, { text: string }>)['companies'];
    const data = companiesJson as unknown as CompaniesData;
    const health = new Set(data.groups!.filter((group) => group.health).map((group) => group.id));
    expect(text).toContain(`На тази страница са ${data.companies.length} дружества`);
    expect(text).toContain(`; ${data.companies.filter((company) => company.group && health.has(company.group)).length} от тях са лечебни заведения`);
  });
});
