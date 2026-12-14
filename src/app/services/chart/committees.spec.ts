import { councillorOfBar, personOfBar } from './bar-person';
import { humanDate } from '../utils';
import {
  CommitteesData,
  CommitteesView,
  CommitteePost,
  MayorRole,
  barLabel,
  bodyOn,
  chairTenures,
  committeeChips,
  shortDuration,
  currentChairs,
  mayorStretches,
  orderByParty,
  withPartyOrder,
  memberStretches,
  committeesChart,
  committeesLayout,
  electionOf,
  postStretches,
  committeePostRows,
  COMMITTEE_POSTS_HEADING,
} from './committees';
import { CouncillorsData, CouncilMandate, GROUP_FOCUS_PREFIX, INDEPENDENT_FOCUS, fade } from './councillors';
import { postMatcher } from './question-lights';
import type { QuestionLights } from '../council-questions';

const day = (iso: string) => Date.parse(iso);
const person = (fullName: string, party: string, term: string, value: [string, string | null], more: Partial<CouncilMandate> = {}): CouncilMandate => ({
  name: `${fullName.split(' ')[0]} ${fullName.split(' ').at(-1)}`,
  fullName,
  party,
  list: party.toUpperCase(),
  term,
  value,
  ...more,
});

const T1: [string, string] = ['2019-11-12', '2023-11-13'];
const T2: [string, null] = ['2023-11-13', null];

const council: CouncillorsData = {
  parties: [
    { id: 'gerb', name: 'ГЕРБ', color: '#2563eb' },
    { id: 'ppdb', name: 'ПП–ДБ (Спаси София)', color: '#6d28d9' },
    { id: 'rb', name: 'Реформаторски блок', color: '#0e7490' },
    { id: 'vaz', name: 'Възраждане', color: '#3f6212' },
  ],
  groups: [{ id: 'spasi', name: 'Спаси София', color: '#F4B42B' }],
  terms: [
    { id: '2019', name: '2019 – 2023', election: '2019-10-27', value: T1 },
    { id: '2023', name: '2023 – 2027', election: '2023-10-29', value: T2 },
  ],
  councillors: [
    person('Димитър Бойков Вучев', 'gerb', '2019', T1),
    person('Димитър Бойков Вучев', 'gerb', '2023', T2),
    person('Севделина Георгиева Петрова', 'vaz', '2023', T2, { independent: { from: '2024-02-08' } }),
    person('Росица Юри Николова', 'ppdb', '2023', T2, { group: { id: 'spasi', from: '2025-04-24' } }),
    person('Стефан Марчев Марков', 'rb', '2019', T1),
    person('Стефан Марчев Марков', 'gerb', '2023', T2),
  ],
};

const post = (fullName: string, role: CommitteePost['role'], value: [string, string | null], more: Partial<CommitteePost> = {}): CommitteePost => ({
  committee: 'fin',
  role,
  fullName,
  value,
  sources: ['r1'],
  ...more,
});

const data = (posts: CommitteePost[]): CommitteesData => ({
  committees: [
    {
      id: 'fin',
      label: 'Финанси и бюджет',
      names: [
        { name: 'Комисия по финанси', from: '2011-11-14', to: '2021-01-01' },
        { name: 'Комисия по финанси и бюджет', from: '2021-01-01', to: null },
      ],
    },
    { id: 'arch', label: 'Архитектура', names: [{ name: 'Комисия по архитектура', from: '2011-11-14', to: null }] },
  ],
  sources: { r1: { name: 'Решение', link: ['https://example.org/'] } },
  posts,
  gaps: [],
});

const postsSeries = (options: any) => {
  const series = options.series.find((s: any) => s.id === 'committee-posts');
  /* The bars alone: after them come the rest of their terms, and a handle a row, for the hover. */
  const isTerm = (d: any) => d.content?.type === 'mandate';
  return { ...series, data: series.data.filter((d: any) => d.content && !isTerm(d)), terms: series.data.filter(isTerm), all: series.data };
};

/* A day within the term of the 2023 council, for what is drawn past it. */
const atDay = (iso: string) => {
  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(iso));
  });
  afterEach(() => jasmine.clock().uninstall());
};

describe('bodyOn', () => {
  it('is the list until the councillor moves, and the group from the day of the move', () => {
    expect(bodyOn(council, 'Росица Юри Николова', '2025-04-23')?.id).toBe('ppdb');
    expect(bodyOn(council, 'Росица Юри Николова', '2025-04-24')?.id).toBe(GROUP_FOCUS_PREFIX + 'spasi');
  });

  it('is the independents from the day the councillor left the list', () => {
    expect(bodyOn(council, 'Севделина Георгиева Петрова', '2024-02-07')?.id).toBe('vaz');
    expect(bodyOn(council, 'Севделина Георгиева Петрова', '2024-02-08')?.id).toBe(INDEPENDENT_FOCUS);
  });

  it('stays the list where nobody says when the councillor left it', () => {
    const undated = { ...council, councillors: [person('Методи Лалов', 'gerb', '2023', T2, { independent: {} })] };
    expect(bodyOn(undated, 'Методи Лалов', '2024-01-01')?.id).toBe('gerb');
  });

  it('takes the list of the mandate that day falls in', () => {
    expect(bodyOn(council, 'Стефан Марчев Марков', '2023-11-12')?.id).toBe('rb');
    expect(bodyOn(council, 'Стефан Марчев Марков', '2023-11-13')?.id).toBe('gerb');
  });

  it('prints a list without what stands in brackets after it', () => {
    expect(bodyOn(council, 'Росица Юри Николова', '2024-01-01')?.name).toBe('ПП–ДБ');
  });

  it('knows nothing of someone who sat on no council that day', () => {
    expect(bodyOn(council, 'Иван Иванов', '2024-01-01')).toBeNull();
    expect(bodyOn(council, 'Димитър Бойков Вучев', '2010-01-01')).toBeNull();
  });
});

describe('postStretches', () => {
  it('is one stretch for a post whose holder stayed put', () => {
    const [only, ...rest] = postStretches(data([post('Димитър Бойков Вучев', 'chair', ['2024-02-08', '2025-01-30'])]), council);
    expect(rest).toEqual([]);
    expect([only.from, only.to, only.ongoing]).toEqual([day('2024-02-08'), day('2025-01-30'), false]);
    expect([only.row, only.lane, only.body.id]).toEqual([0, 0, 'gerb']);
  });

  it('splits a post on the day its holder changed group', () => {
    const stretches = postStretches(data([post('Росица Юри Николова', 'vice', ['2024-02-08', '2026-01-01'])]), council);
    expect(stretches.map((s) => [s.body.id, s.from, s.to])).toEqual([
      ['ppdb', day('2024-02-08'), day('2025-04-24')],
      ['group:spasi', day('2025-04-24'), day('2026-01-01')],
    ]);
    expect(stretches.map((s) => s.lane)).toEqual([1, 1]);
  });

  it('has no empty stretch when the post starts on the day of the move', () => {
    const stretches = postStretches(data([post('Севделина Георгиева Петрова', 'chair', ['2024-02-08', null], { committee: 'arch' })]), council);
    expect(stretches.map((s) => s.body.id)).toEqual([INDEPENDENT_FOCUS]);
    expect(stretches[0].row).toBe(1);
  });

  it('runs a post without an end to today', () => {
    const [only] = postStretches(data([post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null])]), council);
    expect(only.ongoing).toBe(true);
    expect(Math.abs(only.to - Date.now())).toBeLessThan(60_000);
  });

  it('gives the two vice-chairs a lane each, and a successor of the same day the lane that came free', () => {
    const stretches = postStretches(
      data([
        post('Димитър Бойков Вучев', 'vice', ['2024-02-08', '2025-01-30']),
        post('Севделина Георгиева Петрова', 'vice', ['2024-02-08', null]),
        post('Стефан Марчев Марков', 'vice', ['2025-01-30', null]),
      ]),
      council
    );
    expect(stretches.map((s) => s.lane)).toEqual([1, 2, 1]);
  });

  it('keeps the stretch of a post that is confirmed, cut to each part', () => {
    const [list, group] = postStretches(
      data([post('Росица Юри Николова', 'vice', ['2024-02-08', '2026-01-01'], { confirmed: ['2024-03-01', '2025-06-01'] })]),
      council
    );
    expect(list.confirmed).toEqual([day('2024-03-01'), day('2025-04-24')]);
    expect(group.confirmed).toEqual([day('2025-04-24'), day('2025-06-01')]);
  });

  it('leaves the members out', () => {
    expect(postStretches(data([post('Димитър Бойков Вучев', 'member', ['2024-02-08', null])]), council)).toEqual([]);
  });
});

describe('committeeChips', () => {
  it('counts the chairs and vice-chairs of each group, the most chairs first', () => {
    const chips = committeeChips(
      data([
        post('Росица Юри Николова', 'vice', ['2024-02-08', '2026-01-01']),
        post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null]),
        post('Севделина Георгиева Петрова', 'chair', ['2024-02-08', null], { committee: 'arch' }),
        post('Стефан Марчев Марков', 'vice', ['2024-02-08', null], { committee: 'arch' }),
      ]),
      council
    );
    expect(chips.map((c) => [c.name, c.chairs, c.vices])).toEqual([
      ['ГЕРБ', 1, 1],
      ['Независими', 1, 0],
      ['ПП–ДБ', 0, 1],
      ['Спаси София', 0, 1],
    ]);
  });

  it('counts a person once a term on the same post', () => {
    const twiceInATerm = [post('Димитър Бойков Вучев', 'chair', ['2024-02-08', '2024-05-01']), post('Димитър Бойков Вучев', 'chair', ['2025-01-01', null])];
    const [once] = committeeChips(data(twiceInATerm), council);
    expect(once.chairs).toBe(1);
    const [twice] = committeeChips(data([...twiceInATerm, post('Димитър Бойков Вучев', 'chair', ['2020-01-01', '2021-01-01'])]), council);
    expect(twice.chairs).toBe(2);
  });
});

describe('chairTenures', () => {
  atDay('2026-02-08');

  const tenures = () =>
    chairTenures(
      data([
        post('Стефан Марчев Марков', 'chair', ['2019-11-12', '2023-11-13']),
        post('Димитър Бойков Вучев', 'chair', ['2023-11-13', null]),
        post('Росица Юри Николова', 'vice', ['2024-02-08', null]),
        post('Севделина Георгиева Петрова', 'chair', ['2024-02-08', null], { committee: 'arch' }),
      ]),
      council
    );
  const read = (row: ReturnType<typeof tenures>[number]) => row.shares.map((s) => [s.name, shortDuration(s.duration)]);

  it('adds up the chairs of each group in a committee, to today, and leaves the vice-chairs out', () => {
    const fin = tenures().find((row) => row.id === 'fin')!;
    expect(read(fin)).toEqual([
      ['Реформаторски блок', '4 г.'],
      ['ГЕРБ', '2 г. 2 м.'],
    ]);
    expect(fin.shares.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1);
    expect(fin.shares[1].spells).toEqual([{ name: 'Димитър Вучев', from: day('2023-11-13'), to: Date.now(), ongoing: true }]);
  });

  it('counts a chair who left their list for the independents from that day', () => {
    const arch = tenures().find((row) => row.id === 'arch')!;
    expect(read(arch)).toEqual([['Независими', '2 г.']]);
  });

  it('puts all the committees together first, the longest in the chair first, and every row in that order', () => {
    const [all] = tenures();
    expect(all.id).toBeNull();
    expect(all.shares.map((s) => s.name)).toEqual(['Реформаторски блок', 'ГЕРБ', 'Независими']);
    expect(all.days).toBe(all.shares.reduce((sum, s) => sum + s.days, 0));
  });

  it('leaves out a committee nobody chaired', () => {
    const rows = chairTenures(data([post('Димитър Бойков Вучев', 'chair', ['2023-11-13', null])]), council);
    expect(rows.map((row) => row.id)).toEqual([null, 'fin']);
  });
});

describe('shortDuration', () => {
  it('is the years and the months, and the days alone under a month', () => {
    expect(shortDuration({ years: 12, months: 1, days: 9 })).toBe('12 г. 1 м.');
    expect(shortDuration({ years: 0, months: 3, days: 0 })).toBe('3 м.');
    expect(shortDuration({ years: 0, months: 0, days: 1 })).toBe('1 ден');
  });
});

describe('barLabel', () => {
  const width = (s: string) => s.length * 10;

  it('is the full name and the party, then the full name, then the surname, then nothing', () => {
    const [s] = postStretches(data([post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null])]), council);
    expect(barLabel(s, 250, width)).toBe('Димитър Вучев · ГЕРБ');
    expect(barLabel(s, 150, width)).toBe('Димитър Вучев');
    expect(barLabel(s, 80, width)).toBe('Вучев');
    expect(barLabel(s, 20, width)).toBe('');
  });

  it('calls one independent so in their own gender', () => {
    const [s] = postStretches(data([post('Севделина Георгиева Петрова', 'chair', ['2024-02-08', null])]), council);
    expect(barLabel(s, 500, width)).toBe('Севделина Петрова · независима');
  });
});

const MAYORS = { 'Йорданка Асенова Фандъкова': 'gerb', 'Васил Александров Терзиев': 'ppdb' };
const ROLES: MayorRole[] = [
  { name: 'Управител', items: [{ name: 'Иван Иванов', value: ['2019-11-12', null] }] },
  {
    name: 'Кмет на София',
    items: [
      { name: 'Бойко Борисов', fullName: 'Бойко Методиев Борисов', value: ['2005-11-10', '2007-11-19'] },
      {
        name: 'Йорданка Фандъкова',
        fullName: 'Йорданка Асенова Фандъкова',
        value: ['2019-11-12', '2023-11-13'],
        comment: 'Четвърти мандат.',
        sources: [{ name: 'Клетва', link: ['https://example.org/k'] }],
      },
      { name: 'Васил Терзиев', fullName: 'Васил Александров Терзиев', value: ['2023-11-13', null] },
    ],
  },
];

describe('mayorStretches', () => {
  const stretches = mayorStretches({ ...data([]), mayorParties: MAYORS }, council, ROLES);

  it('is the mayors whose party the file knows, in its colour', () => {
    expect(stretches.map((s) => [s.post.fullName, s.body.id, s.lane, s.ongoing])).toEqual([
      ['Йорданка Асенова Фандъкова', 'gerb', 0, false],
      ['Васил Александров Терзиев', 'ppdb', 0, true],
    ]);
  });

  it('prints the mayor and the party', () => {
    expect(stretches.map((s) => barLabel(s, 1000, (t) => t.length))).toEqual(['Йорданка Фандъкова · ГЕРБ', 'Васил Терзиев · ПП–ДБ']);
  });

  it('takes a tenure’s own party first, and says whose candidate only then', () => {
    const roles = ROLES.map((r) =>
      r.name === 'Кмет на София' ? { ...r, items: r.items.map((i) => (i.name === 'Васил Терзиев' ? { ...i, party: 'gerb' } : i)) } : r
    );
    const own = mayorStretches({ ...data([]), mayorParties: MAYORS }, council, roles);
    expect(own.map((s) => [s.body.id, s.partyText])).toEqual([
      ['gerb', 'ГЕРБ'],
      ['gerb', 'Кандидат на ГЕРБ'],
    ]);
  });

  it('is none without the roles or without the parties', () => {
    expect(mayorStretches({ ...data([]), mayorParties: MAYORS }, council, null)).toEqual([]);
    expect(mayorStretches(data([]), council, ROLES)).toEqual([]);
  });
});

describe('committeesChart with the mayor', () => {
  const withMayors = { ...data([post('Димитър Бойков Вучев', 'chair', ['2020-02-08', '2021-01-01'])]), mayorParties: MAYORS };
  const options = committeesChart(withMayors, council, { roles: ROLES });

  it('puts the mayor over the committees', () => {
    const bars = postsSeries(options).data;
    expect(bars.map((b: any) => [b.name, b.value[0]])).toEqual([
      ['Йорданка Фандъкова', 0],
      ['Васил Терзиев', 0],
      ['Димитър Вучев', 1],
    ]);
  });

  it('tells the mayor by the office, the party, the note and the sources of roles.json', () => {
    const { content } = postsSeries(options).data[0];
    expect(content.group).toBe('Кмет на София');
    expect(content.description).toBe('ГЕРБ');
    expect(content.comment).toBe('Четвърти мандат.');
    expect(content.sources.map((s: any) => s.name)).toEqual(['Клетва']);
  });

  it('is taller by the mayor’s row, which is lower than a committee’s', () => {
    const height = (d: CommitteesData, roles?: MayorRole[]) => committeesLayout(d, council, { roles }).height;
    const fewer = { ...withMayors, committees: withMayors.committees.slice(1) };
    const taller = height(withMayors, ROLES) - height(withMayors);
    expect(taller).toBeGreaterThan(0);
    expect(taller).toBeLessThan(height(withMayors) - height(fewer));
  });

  it('does not count the mayor among the chairs', () => {
    expect(committeeChips(withMayors, council).map((c) => [c.name, c.chairs])).toEqual([['ГЕРБ', 1]]);
  });
});

describe('the sources of a post', () => {
  it('carry what the decision says of that post, and of no other', () => {
    const [chair, vice] = postStretches(
      data([
        post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null], { quotes: { r1: '2.1. Димитър Вучев - председател' } }),
        post('Стефан Марчев Марков', 'vice', ['2024-02-08', null]),
      ]),
      council
    );
    expect(chair.sources.map((s) => s.quote)).toEqual(['2.1. Димитър Вучев - председател']);
    expect(vice.sources.length).toBe(1);
    expect(vice.sources[0].quote).toBeUndefined();
  });
});

describe('electionOf', () => {
  const voted: CommitteesData = {
    ...data([]),
    sources: { r1: { name: 'Решение № 4', link: ['x'], date: '2024-02-08' } },
    elections: {
      r1: {
        decision: 'Решение № 4 от 08.02.2024 г.',
        link: 'x',
        notes: ['С едно гласуване.'],
        ballots: [
          ['Анна', 'За', 'ГЕРБ'],
          ['Боян', 'Не гласува', 'БСП'],
          ['Вера', 'За', 'БСП'],
        ],
      },
    },
    voteColors: { ГЕРБ: '#2563eb' },
  };

  it('is the roll call of the decision the post began with', () => {
    const card = electionOf(voted, post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null]));
    expect(card?.decision).toBe('Решение № 4 от 08.02.2024 г.');
    expect(card?.sides.map((s) => [s.vote, s.count, s.parties.map((p) => p.party)])).toEqual([
      ['За', 2, ['БСП', 'ГЕРБ']],
      ['Не гласува', 1, ['БСП']],
    ]);
  });

  it('is of the posts that began when a returned decision came into force', () => {
    const returned = { ...voted, elections: { r1: { ...voted.elections!['r1'], inForce: '2024-02-22' } } };
    expect(electionOf(returned, post('Димитър Бойков Вучев', 'chair', ['2024-02-22', null]))?.decision).toBe('Решение № 4 от 08.02.2024 г.');
    expect(electionOf(returned, post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null]))).toBeUndefined();
  });

  it('is none of a post that began later, or whose vote is not known', () => {
    expect(electionOf(voted, post('Димитър Бойков Вучев', 'member', ['2025-01-30', null]))).toBeUndefined();
    expect(electionOf(voted, post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null], { sources: ['r2'] }))).toBeUndefined();
    expect(electionOf(data([]), post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null]))).toBeUndefined();
  });
});

describe('currentChairs', () => {
  const chairs = (posts: CommitteePost[]) =>
    Object.fromEntries([...currentChairs(data(posts), council)].map(([id, { name, bodies }]) => [id, [name, ...bodies.map((b) => b.name)]]));

  it('is who chairs a committee today, with the group they sit for', () => {
    expect(
      chairs([
        post('Стефан Марчев Марков', 'chair', ['2024-02-08', '2025-01-30']),
        post('Димитър Бойков Вучев', 'chair', ['2025-01-30', null]),
        post('Стефан Марчев Марков', 'vice', ['2025-01-30', null]),
      ])
    ).toEqual({ fin: ['Димитър Вучев', 'ГЕРБ'] });
  });

  it('says of an independent that they are one, then the list they were elected on', () => {
    expect(chairs([post('Севделина Георгиева Петрова', 'chair', ['2024-02-08', null])])).toEqual({
      fin: ['Севделина Петрова', 'Независима', 'Възраждане'],
    });
  });

  it('says of one who moved to another group the one they are in', () => {
    expect(chairs([post('Росица Юри Николова', 'chair', ['2024-02-08', null])])).toEqual({ fin: ['Росица Николова', 'Спаси София'] });
  });

  it('has none for a committee whose chair’s time is over', () => {
    expect(chairs([post('Димитър Бойков Вучев', 'chair', ['2024-02-08', '2025-01-30'])])).toEqual({});
  });
});

describe('orderByParty', () => {
  const body = (id: string) => ({ id, name: id, color: '#000' });
  const card = (id: string, ...parties: string[]) => ({ id, chair: parties.length ? { name: id, fullName: id, bodies: parties.map(body) } : undefined });

  it('goes by the parties’ own order, the independents before ПП–ДБ, and puts last who has no chair', () => {
    const cards = [
      card('a', INDEPENDENT_FOCUS, 'vaz'),
      card('b', 'ppdb'),
      card('c'),
      card('d', 'itn'),
      card('e', INDEPENDENT_FOCUS, 'bsp'),
      card('f', 'bsp'),
      card('g', 'gerb'),
      card('h', 'gerb'),
    ];
    expect(orderByParty(cards).map((c) => c.id)).toEqual(['g', 'h', 'f', 'd', 'a', 'e', 'b', 'c']);
  });

  it('puts a party the order does not name after those it does, its cards together', () => {
    const cards = [card('a', 'x'), card('b', 'y'), card('c', 'x'), card('d', 'ppdb')];
    expect(orderByParty(cards).map((c) => c.id)).toEqual(['d', 'a', 'c', 'b']);
  });
});

describe('withPartyOrder', () => {
  const chairOfArch = [post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null], { committee: 'arch' })];

  it('puts the rows of the chart by the party of who chairs each today', () => {
    const ordered = withPartyOrder(data(chairOfArch), council);
    expect(committeesLayout(ordered, council).rows.map((r) => r.id)).toEqual(['arch', 'fin']);
    expect(postStretches(ordered, council).map((s) => [s.post.committee, s.row])).toEqual([['arch', 0]]);
  });

  it('leaves the file’s own order alone', () => {
    const file = data(chairOfArch);
    withPartyOrder(file, council);
    expect(file.committees.map((c) => c.id)).toEqual(['fin', 'arch']);
  });
});

describe('memberStretches', () => {
  it('is the members alone, each in a lane under the vice-chairs', () => {
    const stretches = memberStretches(
      data([post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null]), post('Стефан Марчев Марков', 'member', ['2024-02-08', null])]),
      council
    );
    expect(stretches.map((s) => [s.post.fullName, s.lane])).toEqual([['Стефан Марчев Марков', 3]]);
  });

  it('puts the larger group first, and a successor in the lane that came free', () => {
    const stretches = memberStretches(
      data([
        post('Росица Юри Николова', 'member', ['2024-02-08', '2025-01-01']),
        post('Димитър Бойков Вучев', 'member', ['2024-02-08', null]),
        post('Стефан Марчев Марков', 'member', ['2024-02-08', null]),
        post('Севделина Георгиева Петрова', 'member', ['2025-01-01', null]),
      ]),
      council
    );
    const lane = Object.fromEntries(stretches.map((s) => [s.post.fullName.split(' ')[0], s.lane]));
    expect(lane).toEqual({ Димитър: 3, Стефан: 4, Росица: 5, Севделина: 5 });
  });

  it('splits a member who changed group, in one lane', () => {
    const stretches = memberStretches(data([post('Росица Юри Николова', 'member', ['2024-02-08', null])]), council);
    expect(stretches.map((s) => [s.body.id, s.lane])).toEqual([
      ['ppdb', 3],
      ['group:spasi', 3],
    ]);
  });

  it('prints a member by both names where they fit', () => {
    const [s] = memberStretches(data([post('Димитър Бойков Вучев', 'member', ['2024-02-08', null])]), council);
    const width = (t: string) => t.length * 10;
    expect(barLabel(s, 500, width)).toBe('Димитър Вучев · ГЕРБ');
    expect(barLabel(s, 130, width)).toBe('Димитър Вучев');
    expect(barLabel(s, 60, width)).toBe('Вучев');
  });
});

describe('committeesLayout', () => {
  const members = [post('Димитър Бойков Вучев', 'member', ['2024-02-08', null]), post('Стефан Марчев Марков', 'member', ['2024-02-08', null])];

  it('is a row a committee, named, each under the one before', () => {
    const { rows } = committeesLayout(data([]), council);
    expect(rows.map((r) => [r.id, r.label, r.members])).toEqual([
      ['fin', 'Финанси и бюджет', 0],
      ['arch', 'Архитектура', 0],
    ]);
    expect(rows[1].top).toBe(rows[0].top + rows[0].height);
  });

  it('counts the lanes of a committee’s members, and makes room for them once it is open', () => {
    const shut = committeesLayout(data(members), council);
    expect(shut.rows[0].members).toBe(2);
    const open = committeesLayout(data(members), council, { open: new Set(['fin']) });
    expect(open.rows[0].height).toBeGreaterThan(shut.rows[0].height);
    expect(open.rows[1].height).toBe(shut.rows[1].height);
    expect(open.height - shut.height).toBe(open.rows[0].height - shut.rows[0].height);
  });
});

describe('what the hover dims', () => {
  atDay('2026-06-01');
  const posts = [
    post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null]),
    post('Росица Юри Николова', 'vice', ['2024-02-08', '2026-01-01']),
    post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null], { committee: 'arch' }),
  ];
  /* What the chart draws of a bar, on a canvas of a thousand px. */
  const drawn = (options: any, dataIndex: number) => {
    const start = Date.parse('2019-01-01');
    const x = (t: number) => ((t - start) / (Date.now() - start)) * 1000;
    return postsSeries(options).renderItem(
      { dataIndex, coordSys: { x: 0, y: 0, width: 1000, height: 1000 } },
      { coord: ([t]: number[]) => [x(t), 0], visual: () => '#2563eb' }
    );
  };

  it('keeps a person’s own bars lit, in every committee', () => {
    const options = committeesChart(data(posts), council);
    const names = postsSeries(options).data.map((b: any) => b.name);
    expect(names).toEqual(['Димитър Вучев', 'Росица Николова', 'Росица Николова', 'Димитър Вучев']);
    /* And the rest of their two terms, after the bars. */
    expect(drawn(options, 0).focus).toEqual([0, 3, 4, 5]);
    expect(drawn(options, 2).focus).toEqual([1, 2]);
    expect(drawn(options, 0).blurScope).toBe('series');
    expect(drawn(options, 0).children.every((c: any) => c.blur.style.opacity < 1)).toBe(true);
  });

  it('dims the rest by half', () => {
    const options = committeesChart(data(posts), council);
    expect(drawn(options, 0).children.every((c: any) => c.blur.style.opacity === 0.5)).toBe(true);
  });

  it('dims nothing with the dimming turned off: no bar has others to blur, nor a row', () => {
    const options = committeesChart(data(posts), council, { hoverDim: false });
    const count = postsSeries(options).data.length;
    for (let i = 0; i < count; i++) {
      const group = drawn(options, i);
      expect(group.focus).toBeUndefined();
      expect(group.blurScope).toBeUndefined();
      expect(group.children.every((c: any) => c.blur === undefined)).toBe(true);
    }
  });

  it('still dims the rest for an open card with the hover’s dimming off', () => {
    const selected = postsSeries(committeesChart(data(posts), council)).data[1].content.id;
    const options = committeesChart(data(posts), council, { selected, hoverDim: false });
    expect(drawn(options, 0).children.every((c: any) => c.style.opacity === 0.4)).toBe(true);
  });

  it('keeps the years out of the bars’ numbering, which the hover goes by', () => {
    expect(committeesChart(data(posts), council).dataZoom.every((z: any) => z.filterMode === 'none')).toBe(true);
  });

  it('has a handle for each row, which keeps the row’s bars lit', () => {
    const options = committeesChart(data(posts), council);
    const all = postsSeries(options).all;
    expect(all.slice(6).map((d: any) => d.row)).toEqual([0, 1]);
    expect(drawn(options, 6).focus).toEqual([0, 1, 2, 4]);
    expect(drawn(options, 7).focus).toEqual([3, 5]);
    expect(drawn(options, 7).children).toEqual([]);
  });
});

describe('a pressed bar', () => {
  const posts = [
    post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null]),
    post('Росица Юри Николова', 'vice', ['2024-02-08', null]),
    post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null], { committee: 'arch' }),
  ];
  const draw = (selected: string | null, i: number, committee: string | null = null) => {
    const options = committeesChart(data(posts), council, { selected, committee });
    const params = { dataIndex: i, coordSys: { x: 0, y: 0, width: 1000, height: 1000 } };
    /* One „now“ for the whole bar: a millisecond between two reads of the clock would part its ends. */
    const now = Date.now();
    const x = (t: number) => ((t - Date.parse('2019-01-01')) / (now - Date.parse('2019-01-01'))) * 1000;
    return postsSeries(options).renderItem(params, { coord: ([t]: number[]) => [x(t), 0], visual: () => '#2563eb' }).children[0].style;
  };
  const ids = postsSeries(committeesChart(data(posts), council)).data.map((b: any) => b.content.id);

  it('tells whose a bar is, in either chart', () => {
    expect(personOfBar(ids[0])).toBe('Димитър Бойков Вучев');
    expect(personOfBar('council|Димитър Бойков Вучев|2023-11-13')).toBe('Димитър Бойков Вучев');
    expect(personOfBar(null)).toBeNull();
    expect(councillorOfBar(ids[0])).toBe('Димитър Бойков Вучев');
    expect(councillorOfBar('committee||chair|Васил Александров Терзиев|1')).toBeNull();
  });

  it('keeps that person’s bars, wherever they are, and dims the rest', () => {
    /* 0 and 3 are Вучев’s; 1 and 2 Николова’s, before and after her move. */
    expect([0, 1, 2, 3].map((i) => draw(ids[0], i).opacity ?? 1)).toEqual([1, 0.4, 0.4, 1]);
    expect([0, 1, 2, 3].map((i) => draw(null, i).opacity ?? 1)).toEqual([1, 1, 1, 1]);
  });

  it('keeps the chosen committee’s bars and dims the rest, unless a person’s card is open', () => {
    expect([0, 1, 2, 3].map((i) => draw(null, i, 'fin').opacity ?? 1)).toEqual([1, 1, 1, 0.4]);
    expect([0, 1, 2, 3].map((i) => draw(ids[0], i, 'fin').opacity ?? 1)).toEqual([1, 0.4, 0.4, 1]);
  });

  it('rings the pressed bar alone', () => {
    const ring = draw(ids[0], 0).lineWidth;
    expect(ring).toBeGreaterThan(draw(ids[0], 3).lineWidth);
    expect(draw(null, 0).lineWidth).toBe(draw(ids[0], 3).lineWidth);
  });
});

describe('the rest of the term', () => {
  atDay('2026-06-01');
  const now = day('2026-06-01');
  const end = day('2027-11-13');
  const MANDATE = {
    value: ['2023-11-13', '2027-11-20'] as [string, string],
    comment: 'Краят е прогноза.',
    sources: [{ name: 'Клетва', link: ['https://example.org/k'] }],
  };
  const roles = ROLES.map((role) => (role.name === 'Кмет на София' ? { ...role, mandate: [MANDATE] } : role));
  const chair = post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null]);
  const member = post('Стефан Марчев Марков', 'member', ['2024-02-08', null]);
  const withMayors = (posts: CommitteePost[]) => ({ ...data(posts), mayorParties: MAYORS });

  it('carries a post that still runs on from today, to four years after the council’s first sitting', () => {
    const { terms } = postsSeries(committeesChart(data([chair]), council));
    expect(terms.map((t: any) => t.value)).toEqual([[0, now, end]]);
    expect(terms[0].itemStyle.color).toBe('#2563eb');
  });

  it('is none of a post that is over', () => {
    expect(postsSeries(committeesChart(data([{ ...chair, value: ['2024-02-08', '2025-01-30'] }]), council)).terms).toEqual([]);
  });

  it('is none once the four years are over', () => {
    jasmine.clock().mockDate(new Date('2027-11-14'));
    const options = committeesChart(data([chair]), council);
    expect(postsSeries(options).terms).toEqual([]);
    expect(options.xAxis.max.getTime()).toBe(Date.now());
  });

  it('is of the members too, once their committee is open', () => {
    const count = (open: string[]) => postsSeries(committeesChart(data([chair, member]), council, { open: new Set(open) })).terms.length;
    expect([count([]), count(['fin'])]).toEqual([1, 2]);
  });

  it('is of the last part alone of a post split by a move', () => {
    const { terms } = postsSeries(committeesChart(data([post('Росица Юри Николова', 'vice', ['2024-02-08', null])]), council));
    expect(terms.map((t: any) => t.itemStyle.color)).toEqual(['#F4B42B']);
  });

  it('runs a mayor’s to the day roles.json gives, with its note and sources', () => {
    const [term] = postsSeries(committeesChart(withMayors([]), council, { roles })).terms;
    expect(term.value).toEqual([0, now, day('2027-11-20')]);
    expect(term.content).toEqual(jasmine.objectContaining({ group: 'Кмет на София', name: 'Мандат', comment: MANDATE.comment, sources: MANDATE.sources }));
    expect(term.content.period).toEqual([day('2023-11-13'), day('2027-11-20')]);
  });

  it('is none of a mayor whose term roles.json does not give', () => {
    expect(postsSeries(committeesChart(withMayors([]), council, { roles: ROLES })).terms).toEqual([]);
  });

  it('tells the council’s term, and that its end is expected', () => {
    /* The source's words are of its first sitting, not of the term. */
    const sources = [{ name: 'Съвет', link: ['https://example.org/s'], quote: 'Съветник 13.11.2023' }];
    const sourced = { ...council, terms: council.terms.map((t) => ({ ...t, sources })) };
    const [{ content }] = postsSeries(committeesChart(data([chair]), sourced)).terms;
    expect(content.name).toBe('Мандат');
    expect(content.groupRows).toEqual(['Председател', 'Комисия по финанси и бюджет']);
    expect(content.period).toEqual([day('2023-11-13'), end]);
    expect(content.comment).toContain('Краят е прогноза');
    expect(content.sources).toEqual([{ name: 'Съвет', link: ['https://example.org/s'] }]);
    /* Whose bars to light, and no chair's own bar. */
    expect(personOfBar(content.id)).toBe('Димитър Бойков Вучев');
    expect(content.id).not.toContain('|chair|');
  });

  it('is striped, where the bar ends', () => {
    const options = committeesChart(data([chair]), council);
    const x = (t: number) => ((t - day('2019-01-01')) / (end - day('2019-01-01'))) * 1000;
    const draw = (dataIndex: number) =>
      postsSeries(options).renderItem(
        { dataIndex, coordSys: { x: 0, y: 0, width: 1000, height: 1000 } },
        { coord: ([t]: number[]) => [x(t), 0], visual: () => '#2563eb' }
      ).children;
    const [bar] = draw(0);
    const [term, ...rest] = draw(1);
    expect(rest).toEqual([]);
    expect(term.style.fill.image).toBeDefined();
    expect(term.shape.x).toBeCloseTo(bar.shape.x + bar.shape.width);
    expect(term.shape.x + term.shape.width).toBeCloseTo(1000);
    expect([term.shape.y, term.shape.height]).toEqual([bar.shape.y, bar.shape.height]);
  });

  it('fits in the years of the chart, past a line at today', () => {
    const options = committeesChart(withMayors([chair]), council, { roles });
    expect(options.xAxis.max.getTime()).toBe(day('2027-11-20'));
    const line = options.series.find((s: any) => s.id === 'committee-now').markLine.data[0];
    expect(line.xAxis).toBe(now);
  });

  it('draws with the one kind of series its page brings ECharts', () => {
    const options = committeesChart(withMayors([chair]), council, { roles });
    expect(options.series.map((s: any) => s.type)).toEqual(options.series.map(() => 'custom'));
  });
});

describe('committeesChart with members', () => {
  const posts = [post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null]), post('Стефан Марчев Марков', 'member', ['2024-02-08', null])];

  it('draws the members of an open committee only', () => {
    expect(postsSeries(committeesChart(data(posts), council)).data.length).toBe(1);
    expect(postsSeries(committeesChart(data(posts), council, { open: new Set(['arch']) })).data.length).toBe(1);
    const { data: bars } = postsSeries(committeesChart(data(posts), council, { open: new Set(['fin']) }));
    expect(bars.map((b: any) => b.content.group)).toEqual(['Председател на Комисия по финанси и бюджет', 'Член на Комисия по финанси и бюджет']);
  });

  it('grows the vice-chairs’ bars of an open committee to take their names, over its members', () => {
    const vice = post('Росица Юри Николова', 'vice', ['2024-02-08', '2025-01-01']);
    const draw = (open: string[]) => {
      const series = postsSeries(committeesChart(data([...posts, vice]), council, { open: new Set(open) }));
      const x = (t: number) => (t - Date.parse('2019-01-01')) / 1e8;
      const [chair, its, member] = series.data.map((_: any, dataIndex: number) => {
        const params = { dataIndex, coordSys: { x: 0, y: 0, width: 5000, height: 1000 } };
        const { children } = series.renderItem(params, { coord: ([t]: number[]) => [x(t), 0], visual: () => '#2563eb' });
        return { ...children[0].shape, text: children.find((c: any) => c.type === 'text')?.style.text };
      });
      return { chair, its, member };
    };
    const shut = draw([]);
    const open = draw(['fin']);
    expect(shut.its.text).toBeUndefined();
    expect(open.its.text).toBe('Росица Николова · ПП–ДБ');
    expect(open.its.height).toBeGreaterThan(shut.its.height);
    expect(open.chair.y).toBe(shut.chair.y);
    /* Clear of the lane of the second vice-chair, which is empty here. */
    expect(open.member.y).toBeGreaterThan(open.its.y + 2 * open.its.height);
    /* Another committee's being open changes nothing here. */
    expect(draw(['arch']).its.height).toBe(shut.its.height);
  });

  it('leaves a committee’s name where it was when it opens, under the pointer that opened it', () => {
    const middle = (open: string[]) => committeesLayout(data(posts), council, { open: new Set(open) }).rows[0].nameMiddle;
    expect(middle(['fin'])).toBe(middle([]));
  });

  it('does not count the members in the legend', () => {
    expect(committeeChips(data(posts), council).map((c) => [c.name, c.chairs, c.vices])).toEqual([['ГЕРБ', 1, 0]]);
  });
});

describe('committeesChart', () => {
  const posts = [
    post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null]),
    post('Росица Юри Николова', 'vice', ['2020-06-01', '2020-07-01']),
    post('Росица Юри Николова', 'vice', ['2024-02-08', '2025-01-01'], { confirmed: ['2024-03-01', '2025-01-01'], comment: 'Бележка.' }),
  ];

  it('tells each bar by its person, post, committee, party, dates and sources', () => {
    const [chair] = postsSeries(committeesChart(data(posts), council)).data;
    expect(chair.content.name).toBe('Димитър Вучев');
    expect(chair.content.group).toBe('Председател на Комисия по финанси и бюджет');
    expect(chair.content.description).toBe('ГЕРБ');
    expect(chair.content.groupRows).toEqual(['Председател', 'Комисия по финанси и бюджет']);
    expect(chair.content.bylineBelow).toBeUndefined();
    expect(chair.content.bylineLogo).toEqual(jasmine.objectContaining({ name: 'ГЕРБ', src: 'assets/parties/gerb.svg' }));
    expect(chair.content.from).toBe(day('2024-02-08'));
    expect(chair.content.sources.length).toBe(1);
    expect(chair.itemStyle.color).toBe('#2563eb');
  });

  it('gives both parts of a split post its whole time, and says which part is whose', () => {
    const { data: bars } = postsSeries(committeesChart(data([post('Росица Юри Николова', 'vice', ['2024-02-08', '2026-01-01'])]), council));
    expect(bars.map((b: any) => [b.content.from, b.content.to])).toEqual([
      [day('2024-02-08'), day('2026-01-01')],
      [day('2024-02-08'), day('2026-01-01')],
    ]);
    expect(bars.map((b: any) => b.content.description)).toEqual([`ПП–ДБ до ${humanDate('2025-04-24')}`, `Спаси София от ${humanDate('2025-04-24')}`]);
    expect(new Set(bars.map((b: any) => b.content.id)).size).toBe(2);
    expect(bars.map((b: any) => b.value.slice(1))).toEqual([
      [day('2024-02-08'), day('2025-04-24')],
      [day('2025-04-24'), day('2026-01-01')],
    ]);
  });

  it('says of an independent whose list they were elected on', () => {
    const [bar] = postsSeries(committeesChart(data([post('Севделина Георгиева Петрова', 'chair', ['2024-02-08', null])]), council)).data;
    /* The day she left the list, though the post began with it. */
    expect(bar.content.description).toBe(`Независима от ${humanDate('2024-02-08')}, избрана от листата на Възраждане`);
    expect(bar.content.byline).toBe(`Независима от ${humanDate('2024-02-08')}`);
    expect(bar.content.bylineElected).toBe('Избрана от листата на Възраждане');
    expect(bar.content.bylineLogo).toEqual(jasmine.objectContaining({ name: 'Възраждане', src: 'assets/parties/vazrazhdane.png' }));
    expect(bar.content.bylineBelow).toBeTrue();
  });

  it('leaves out a post held by nobody on the council that day', () => {
    /* Росица Николова was not yet elected in 2020. */
    expect(postsSeries(committeesChart(data(posts), council)).data.length).toBe(2);
  });

  it('says from when an unconfirmed post is confirmed, after the note it has', () => {
    const vice = postsSeries(committeesChart(data(posts), council)).data[1];
    expect(vice.content.comment).toBe(`Бележка. Потвърдено от ${humanDate('2024-03-01')}; точното начало не е известно.`);
  });

  it('names the committee as it was called when the bar starts', () => {
    const [bar] = postsSeries(committeesChart(data([post('Димитър Бойков Вучев', 'chair', ['2020-01-01', '2021-06-01'])]), council)).data;
    expect(bar.content.group).toBe('Председател на Комисия по финанси');
  });

  it('fades every group but the pressed one', () => {
    const { data: bars } = postsSeries(committeesChart(data(posts), council, { focus: 'ppdb' }));
    expect(bars.map((b: any) => b.itemStyle.color)).toEqual([fade('#2563eb'), '#6d28d9']);
  });

  it('opens on the last two terms on a phone, and on all of them elsewhere', () => {
    const wide = committeesChart(data(posts), council);
    expect([wide.dataZoom[0].start, wide.dataZoom[0].end]).toEqual([0, 100]);
    const narrow = committeesChart(data(posts), council, { narrow: true });
    expect(narrow.dataZoom.every((z: any) => z.type === 'slider')).toBe(true);
  });

  it('puts a gap of a vice-chair in the lane that came free', () => {
    const held = [post('Димитър Бойков Вучев', 'vice', ['2024-02-08', null]), post('Стефан Марчев Марков', 'vice', ['2024-02-08', '2025-01-30'])];
    const gaps = [{ committee: 'fin', role: 'vice' as const, value: ['2025-01-30', null] as [string, null] }];
    const options = committeesChart({ ...data(held), gaps }, council);
    const [gap] = options.series.find((s: any) => s.id === 'committee-gaps').data;
    expect(gap[3]).toBe(2);
    const { formatter } = options.series.find((s: any) => s.id === 'committee-gaps').tooltip;
    expect(formatter({ value: gap })).toContain('Няма данни кой е бил зам.-председател');
  });

  it('zooms the years with the wheel', () => {
    const inside = committeesChart(data(posts), council).dataZoom.filter((z: any) => z.type === 'inside');
    expect(inside).toEqual([jasmine.objectContaining({ zoomOnMouseWheel: true, moveOnMouseWheel: false })]);
    expect(inside[0].zoomLock).toBeFalsy();
  });

  it('gives a phone taller rows, for the names over the bars', () => {
    expect(committeesLayout(data([]), council, { narrow: true }).height).toBeGreaterThan(committeesLayout(data([]), council).height);
  });
});

describe('a question’s lights', () => {
  atDay('2026-06-01');
  const MANDATE = { value: ['2023-11-13', '2027-11-20'] as [string, string], comment: 'Краят е прогноза.' };
  const roles = ROLES.map((role) => (role.name === 'Кмет на София' ? { ...role, mandate: [MANDATE] } : role));
  const posts = [
    post('Димитър Бойков Вучев', 'chair', ['2020-02-08', '2021-01-01']),
    post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null]),
    post('Росица Юри Николова', 'vice', ['2024-02-08', null]),
    post('Стефан Марчев Марков', 'chair', ['2024-02-08', null], { committee: 'arch' }),
    post('Севделина Георгиева Петрова', 'member', ['2024-02-08', null]),
  ];
  const d = { ...data(posts), mayorParties: MAYORS };
  /* The reader's own choices, each of which lights or dims something else: a
     group pressed, a card of a bar open, a committee's card pressed. */
  const vice = postsSeries(committeesChart(d, council, { roles })).data.find((b: any) => b.name === 'Росица Николова').content.id;
  const readers: CommitteesView[] = [
    { roles, focus: 'ppdb' },
    { roles, selected: vice },
    { roles, committee: 'arch', open: new Set(['arch']) },
  ];
  const lights = (lit: QuestionLights) => postMatcher(lit);
  const chair = lights({ posts: [{ committee: 'fin', fullName: 'Димитър Бойков Вучев', from: '2024-01-01', to: null }] });
  const nobody = lights({ posts: [{ fullName: 'Никой Никой' }] });
  /* What the chart draws of a bar, on a canvas of a thousand px. */
  const drawn = (options: any, dataIndex: number) => {
    const start = options.xAxis.min.getTime();
    const x = (t: number) => ((t - start) / (options.xAxis.max.getTime() - start)) * 1000;
    return postsSeries(options).renderItem(
      { dataIndex, coordSys: { x: 0, y: 0, width: 1000, height: 1000 } },
      { coord: ([t]: number[]) => [x(t), 0], visual: () => '#2563eb' }
    );
  };
  /* The options and what the chart draws of each bar: the dimming is the render function's. */
  const plain = (options: any) => JSON.parse(JSON.stringify({ options, drawn: postsSeries(options).all.map((_: unknown, i: number) => drawn(options, i)) }));
  const colors = (bars: any[]) => bars.map((b: any) => [b.name, b.itemStyle.color]);

  it('keeps the colour of the stretch it holds and fades the rest and the mayors, whatever the reader chose', () => {
    for (const reader of readers) {
      const options = committeesChart(d, council, { ...reader, question: chair });
      expect(colors(postsSeries(options).data)).toEqual([
        ['Йорданка Фандъкова', fade('#2563eb')],
        ['Васил Терзиев', fade('#6d28d9')],
        ['Димитър Вучев', fade('#2563eb')],
        ['Димитър Вучев', '#2563eb'],
        ['Росица Николова', fade('#6d28d9')],
        ['Росица Николова', fade('#F4B42B')],
        ['Стефан Марков', fade('#2563eb')],
      ]);
      /* No open card or pressed committee dims a bar over it. */
      const lit = postsSeries(options).data.findIndex((b: any) => b.itemStyle.color === '#2563eb');
      expect(drawn(options, lit).children.every((c: any) => c.style.opacity === undefined)).toBe(true);
    }
  });

  it('never lights a mayor, even where it would hold the bar', () => {
    const options = committeesChart(d, council, { roles, question: () => true });
    expect(colors(postsSeries(options).data.slice(0, 2))).toEqual([
      ['Йорданка Фандъкова', fade('#2563eb')],
      ['Васил Терзиев', fade('#6d28d9')],
    ]);
  });

  it('keeps the rest of the term past a lit post that still runs lit with it', () => {
    const { terms } = postsSeries(committeesChart(d, council, { roles, question: chair }));
    expect(terms.map((t: any) => [personOfBar(t.content.id), t.itemStyle.color])).toEqual([
      ['Васил Александров Терзиев', fade('#6d28d9')],
      ['Димитър Бойков Вучев', '#2563eb'],
      ['Росица Юри Николова', fade('#F4B42B')],
      ['Стефан Марчев Марков', fade('#2563eb')],
    ]);
  });

  it('lights the members it holds where their committee is open', () => {
    const members = lights({ posts: [{ committee: 'fin', role: 'member' }] });
    const { data: bars } = postsSeries(committeesChart(d, council, { roles, open: new Set(['fin']), question: members }));
    /* She was elected from her list's, already independent. */
    expect(colors(bars).filter(([name]: string[]) => name === 'Севделина Петрова')).toEqual([['Севделина Петрова', '#8a919b']]);
    expect(colors(bars).filter(([name]: string[]) => name === 'Димитър Вучев')).toEqual([
      ['Димитър Вучев', fade('#2563eb')],
      ['Димитър Вучев', fade('#2563eb')],
    ]);
  });

  it('changes nothing when it holds no bar of the chart', () => {
    for (const reader of readers) {
      expect(plain(committeesChart(d, council, { ...reader, question: nobody }))).toEqual(plain(committeesChart(d, council, reader)));
    }
    /* A member's post is no bar while its committee is shut. */
    const members = lights({ posts: [{ committee: 'fin', role: 'member' }] });
    expect(plain(committeesChart(d, council, { roles, question: members }))).toEqual(plain(committeesChart(d, council, { roles })));
  });

  it('leaves the reader’s choices as they were once it is let go', () => {
    for (const reader of readers) {
      const before = plain(committeesChart(d, council, reader));
      expect(plain(committeesChart(d, council, { ...reader, question: chair }))).not.toEqual(before);
      expect(plain(committeesChart(d, council, { ...reader, question: null }))).toEqual(before);
    }
  });

  it('widens the window to hold a lit stretch out of view, in both the slider and the wheel', () => {
    const early = lights({ posts: [{ committee: 'fin', fullName: 'Димитър Бойков Вучев', to: '2022-01-01' }] });
    const options = committeesChart(d, council, { roles, window: { start: 90, end: 100 }, question: early });
    const [min, max] = [options.xAxis.min.getTime(), options.xAxis.max.getTime()];
    const percent = (t: number) => ((t - min) / (max - min)) * 100;
    for (const zoom of options.dataZoom) {
      expect(zoom.start).toBeCloseTo(percent(day('2020-02-08')));
      expect(zoom.end).toBe(100);
    }
    /* A post that still runs ends today, which this window already holds,
       and not at the end of the term, which it does not. */
    const today = { start: 40, end: percent(Date.now()) + 0.01 };
    expect(committeesChart(d, council, { roles, window: today, question: chair }).dataZoom[0]).toEqual(jasmine.objectContaining(today));
  });

  it('widens the window a phone opens on, the last two terms', () => {
    const T0: [string, string] = ['2015-11-10', '2019-11-12'];
    const three: CouncillorsData = {
      ...council,
      terms: [{ id: '2015', name: '2015 – 2019', election: '2015-10-25', value: T0 }, ...council.terms],
      councillors: [person('Димитър Бойков Вучев', 'gerb', '2015', T0), ...council.councillors],
    };
    const older = { ...d, posts: [post('Димитър Бойков Вучев', 'chair', ['2016-01-01', '2017-01-01']), ...d.posts] };
    const early = lights({ posts: [{ committee: 'fin', fullName: 'Димитър Бойков Вучев', to: '2018-01-01' }] });
    const opening = committeesChart(older, three, { roles, narrow: true }).dataZoom[0];
    const widened = committeesChart(older, three, { roles, narrow: true, question: early }).dataZoom[0];
    expect(opening.start).toBeGreaterThan(0);
    expect(widened.start).toBeLessThan(opening.start);
    expect(widened.end).toBe(opening.end);
  });
});

describe('electionOf and the key', () => {
  it('is the key of the decision in the file’s elections', () => {
    const voted: CommitteesData = {
      ...data([]),
      sources: { r7: { name: 'Решение № 4', link: ['x'], date: '2024-02-08' } },
      elections: { r7: { decision: 'Решение № 4', link: 'x', notes: [], ballots: [['Анна', 'За', 'ГЕРБ']] } },
    };
    expect(electionOf(voted, post('Димитър Бойков Вучев', 'chair', ['2024-02-08', null], { sources: ['r7'] }))?.key).toBe('r7');
  });
});

describe('committeePostRows', () => {
  const posts = data([
    post('Росица Юри Николова', 'member', ['2023-11-20', '2024-02-08'], { committee: 'arch' }),
    post('Росица Юри Николова', 'vice', ['2024-02-08', '2026-01-01']),
    post('Росица Юри Николова', 'chair', ['2020-01-01', '2021-06-01'], { fullName: 'Димитър Бойков Вучев' }),
  ]);

  it('lists a row a post, the members’ too, earliest first, by the committee’s name of the day', () => {
    const rows = committeePostRows(posts, council, 'Росица Юри Николова', null);
    expect(rows.map((r) => [r.role, r.from, r.to, r.heading, r.uncounted])).toEqual([
      ['Член на Комисия по архитектура', day('2023-11-20'), day('2024-02-08'), COMMITTEE_POSTS_HEADING, true],
      ['Зам.-председател на Комисия по финанси и бюджет', day('2024-02-08'), day('2026-01-01'), COMMITTEE_POSTS_HEADING, true],
    ]);
    expect(committeePostRows(posts, council, 'Димитър Бойков Вучев', null).map((r) => r.role)).toEqual(['Председател на Комисия по финанси']);
  });

  it('gives a post split by a move the id and the colour of its last part, and marks it by either', () => {
    const [, vice] = committeePostRows(posts, council, 'Росица Юри Николова', null);
    expect(vice.id).toBe(`committee|fin|vice|Росица Юри Николова|${day('2025-04-24')}`);
    expect(vice.color).toBe('#F4B42B');
    const first = `committee|fin|vice|Росица Юри Николова|${day('2024-02-08')}`;
    expect(committeePostRows(posts, council, 'Росица Юри Николова', first).map((r) => r.isCurrent)).toEqual([false, true]);
  });

  it('finds the card of each row by the id of a bar the chart draws, its members shown', () => {
    const series = postsSeries(committeesChart(posts, council, { open: new Set(['arch']) }));
    const ids = new Set(series.data.map((d: any) => d.content.id));
    expect(committeePostRows(posts, council, 'Росица Юри Николова', null).every((r) => ids.has(r.id!))).toBeTrue();
  });
});
