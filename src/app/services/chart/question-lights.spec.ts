import type { CouncilQuestion, QuestionLights } from '../council-questions';
import type { CommitteesData, PostStretch } from './committees';
import { postStretches } from './committees';
import type { CouncilMandate, CouncillorsData } from './councillors';
import { checkQuestions, mandateMatcher, memberCommittees, postMatcher } from './question-lights';

/* Two councils, three lists and a group formed in the council. */
const ALEKSIEV = 'Иван Михайлов Алексиев';
const PROSHKOV = 'Прошко Прошков Прошков';
const VUCHEV = 'Димитър Вучев Вучев';
const BONEV = 'Борис Бонев Бонев';
const PETROVA = 'Мария Петрова Петрова';

const mandate = (fullName: string, party: string, term: string, value: [string, string | null], more: Partial<CouncilMandate> = {}): CouncilMandate => ({
  name: fullName.split(' ')[0],
  fullName,
  party,
  list: party,
  term,
  value,
  ...more,
});

const council: CouncillorsData = {
  parties: [
    { id: 'gerb', name: 'ГЕРБ', color: '#0054a6' },
    { id: 'vaz', name: 'Възраждане', color: '#c8a400' },
    { id: 'ppdb', name: 'ПП–ДБ', color: '#f6c' },
  ],
  groups: [{ id: 'ss', name: 'Спаси София', color: '#2a9d8f' }],
  terms: [
    { id: '2019', name: '2019 – 2023', election: '2019-10-27', value: ['2019-11-12', '2023-11-13'] },
    { id: '2023', name: '2023 – 2027', election: '2023-10-29', value: ['2023-11-13', null] },
  ],
  councillors: [
    mandate(ALEKSIEV, 'vaz', '2023', ['2023-11-13', null], { independent: { from: '2023-11-13' } }),
    mandate(PROSHKOV, 'gerb', '2019', ['2019-11-12', '2023-11-13']),
    mandate(PROSHKOV, 'gerb', '2023', ['2023-11-13', null]),
    mandate(VUCHEV, 'gerb', '2023', ['2023-11-13', null]),
    mandate(BONEV, 'ppdb', '2023', ['2023-11-13', null], { group: { id: 'ss', from: '2025-03-01' } }),
    mandate(PETROVA, 'vaz', '2023', ['2023-11-13', null]),
  ],
};

/* Two committees, five posts and one roll call of four ballots. */
const committees: CommitteesData = {
  committees: [
    { id: 'econ', label: 'Икономика', names: [{ name: 'Икономика', from: '2011-11-01', to: null }] },
    { id: 'budget', label: 'Финанси', names: [{ name: 'Финанси', from: '2011-11-01', to: null }] },
  ],
  posts: [
    { committee: 'econ', role: 'chair', fullName: PROSHKOV, value: ['2019-11-28', '2023-11-13'] },
    { committee: 'econ', role: 'chair', fullName: PROSHKOV, value: ['2024-02-22', null] },
    { committee: 'budget', role: 'chair', fullName: VUCHEV, value: ['2024-02-22', null] },
    /* Split in two on 1 March 2025, when Бонев moves to „Спаси София“. */
    { committee: 'budget', role: 'vice', fullName: BONEV, value: ['2024-02-22', null] },
    { committee: 'econ', role: 'member', fullName: PETROVA, value: ['2024-02-22', null] },
  ],
  elections: {
    '2024-004': {
      decision: 'Решение № 4 от 08.02.2024 г.',
      link: 'https://example.org/4',
      notes: [],
      ballots: [
        ['Иван Алексиев', 'За', 'Независими'],
        ['Прошко Прошков', 'За', 'ГЕРБ'],
        ['Димитър Вучев', 'За', 'ГЕРБ'],
        ['Борис Бонев', 'Против', 'ПП–ДБ'],
      ],
    },
    '2024-006': { decision: 'Решение № 6 от 22.02.2024 г.', link: 'https://example.org/6', notes: [] },
  },
};

const SOURCE = { name: 'Решение № 4', link: ['https://example.org/4'], quote: 'избира' };

/* A question every rule passes. */
const sound: CouncilQuestion = {
  id: 'sound',
  question: 'Кой води комисиите?',
  parts: [
    { text: 'Прошков', strong: true },
    { text: ' и ' },
    { id: 'sound-vuchev', text: 'Вучев', posts: [{ committee: 'budget', fullName: VUCHEV }] },
    { id: 'sound-card', text: ' с гласовете', card: { committee: 'budget', role: 'chair', fullName: VUCHEV } },
    { text: ' на независимите', source: 1 },
  ],
  councillors: [{ fullName: ALEKSIEV, term: '2023' }, { fullName: PROSHKOV }],
  chip: { id: 'independent', term: '2023' },
  posts: [
    { committee: 'econ', from: '2019-11-28', to: null, body: 'gerb', only: true },
    { committee: 'econ', role: 'member', fullName: PETROVA },
    { committee: 'budget', role: 'vice', body: 'group:ss' },
  ],
  ballots: { election: '2024-004', vote: 'За', names: ['Иван Алексиев', 'Прошко Прошков'], count: 3 },
  sources: [SOURCE],
};

const check = (...questions: CouncilQuestion[]) => checkQuestions(questions, council, committees);
/* The problems of the sound question with `change` made to it. */
const problemsWith = (change: Partial<CouncilQuestion>) => check({ ...sound, ...change });

describe('mandateMatcher', () => {
  const lit = (lights: QuestionLights) => council.councillors.filter(mandateMatcher(lights)!).map((m) => `${m.fullName} ${m.term}`);

  it('is null where the question names nobody on the councillors chart', () => {
    expect(mandateMatcher(null)).toBeNull();
    expect(mandateMatcher({ posts: [{ committee: 'econ' }] })).toBeNull();
  });

  it('lights all of a councillor’s mandates, or only the one of the term named', () => {
    expect(lit({ councillors: [{ fullName: PROSHKOV }] })).toEqual([`${PROSHKOV} 2019`, `${PROSHKOV} 2023`]);
    expect(lit({ councillors: [{ fullName: PROSHKOV, term: '2023' }] })).toEqual([`${PROSHKOV} 2023`]);
  });

  it('lights what a chip lights, or only that in the term named', () => {
    expect(lit({ chip: { id: 'independent' } })).toEqual([`${ALEKSIEV} 2023`]);
    expect(lit({ chip: { id: 'group:ss' } })).toEqual([`${BONEV} 2023`]);
    expect(lit({ chip: { id: 'gerb', term: '2019' } })).toEqual([`${PROSHKOV} 2019`]);
  });

  it('lights the councillors and the chip together', () => {
    expect(lit({ councillors: [{ fullName: VUCHEV }], chip: { id: 'independent' } })).toEqual([`${ALEKSIEV} 2023`, `${VUCHEV} 2023`]);
  });
});

describe('postMatcher', () => {
  const stretches = postStretches(committees, council);
  const lit = (lights: QuestionLights, now?: number) =>
    stretches.filter(postMatcher(lights, now)!).map((s) => `${s.post.committee} ${s.post.role} ${s.body.id} ${new Date(s.from).toISOString().slice(0, 10)}`);

  it('is null where the question names no post', () => {
    expect(postMatcher(null)).toBeNull();
    expect(postMatcher({ councillors: [{ fullName: VUCHEV }] })).toBeNull();
  });

  it('takes the chair where no role is named', () => {
    expect(lit({ posts: [{ committee: 'budget' }] })).toEqual(['budget chair gerb 2024-02-22']);
    expect(lit({ posts: [{ committee: 'budget', role: 'vice' }] })).toEqual(['budget vice ppdb 2024-02-22', 'budget vice group:ss 2025-03-01']);
  });

  it('lights by person and by the body sat for on the day', () => {
    expect(lit({ posts: [{ fullName: PROSHKOV }] })).toEqual(['econ chair gerb 2019-11-28', 'econ chair gerb 2024-02-22']);
    expect(lit({ posts: [{ role: 'vice', body: 'group:ss' }] })).toEqual(['budget vice group:ss 2025-03-01']);
  });

  it('lights a stretch only where it shares more than a day’s edge with the period', () => {
    expect(lit({ posts: [{ committee: 'econ', from: '2023-11-13', to: '2024-02-22' }] })).toEqual([]);
    expect(lit({ posts: [{ committee: 'econ', from: '2023-11-12', to: '2024-02-23' }] })).toEqual(['econ chair gerb 2019-11-28', 'econ chair gerb 2024-02-22']);
  });

  it('takes a period’s `to: null` for now', () => {
    const stretch: Pick<PostStretch, 'post' | 'body' | 'from' | 'to'> = {
      post: { committee: 'econ', role: 'chair', fullName: PROSHKOV, value: ['2024-01-01', '2028-01-01'] },
      body: { id: 'gerb', name: 'ГЕРБ', color: '#0054a6' },
      from: Date.parse('2024-01-01'),
      to: Date.parse('2028-01-01'),
    };
    const lights = { posts: [{ from: '2020-01-01', to: null }] };
    expect(postMatcher(lights, Date.parse('2023-01-01'))!(stretch)).toBeFalse();
    expect(postMatcher(lights, Date.parse('2025-01-01'))!(stretch)).toBeTrue();
  });
});

describe('memberCommittees', () => {
  it('gives the committees whose members a question lights, each once', () => {
    expect(
      memberCommittees({
        posts: [{ committee: 'econ', role: 'member' }, { committee: 'budget' }, { committee: 'econ', role: 'member', fullName: PETROVA }],
      })
    ).toEqual(['econ']);
    expect(memberCommittees(null)).toEqual([]);
  });
});

describe('checkQuestions', () => {
  it('finds nothing wrong with a question the data bears out', () => {
    expect(check(sound)).toEqual([]);
    expect(problemsWith({ parts: undefined, text: 'Прошков и Вучев.' })).toEqual([]);
  });

  it('reports an id used twice, among the questions and their parts', () => {
    expect(check(sound, { ...sound, parts: undefined, text: 'Друг.' })).toEqual([jasmine.stringContaining('sound')]);
    expect(check(sound, { ...sound, id: 'sound-card', parts: undefined, text: 'Друг.' })).toEqual([jasmine.stringContaining('sound-card')]);
  });

  it('reports a question without its question, its text or a source', () => {
    /* Without sources, the part that links to the first would be a problem of its own. */
    const unlinked = sound.parts!.filter(({ source }) => source === undefined);
    for (const change of [{ question: ' ' }, { parts: [{ text: '' }] }, { parts: undefined }, { sources: [], parts: unlinked }]) {
      const problems = problemsWith(change);
      expect(problems.length).withContext(JSON.stringify(change)).toBe(1);
      expect(problems[0]).toContain('sound');
    }
  });

  it('reports a source without a link or a quote', () => {
    expect(problemsWith({ sources: [{ ...SOURCE, link: [] }] })).toEqual([jasmine.stringContaining('sound')]);
    expect(problemsWith({ sources: [{ name: 'Без цитат', link: ['https://example.org'] }] })).toEqual([jasmine.stringContaining('sound')]);
  });

  it('reports a part’s source that is not among the question’s', () => {
    for (const source of [0, 2]) {
      expect(problemsWith({ parts: [...sound.parts!, { text: '.', source }] })).toEqual([jasmine.stringContaining(`source ${source}`)]);
    }
  });

  it('reports a councillor not on the council, or not in the term named', () => {
    expect(problemsWith({ councillors: [{ fullName: 'Някой Друг Човек' }] })).toEqual([jasmine.stringContaining('Някой Друг Човек')]);
    expect(problemsWith({ councillors: [{ fullName: ALEKSIEV, term: '2019' }] })).toEqual([jasmine.stringContaining(ALEKSIEV)]);
  });

  it('reports a chip the legend does not have', () => {
    expect(problemsWith({ chip: { id: 'group:nope' } })).toEqual([jasmine.stringContaining('group:nope')]);
  });

  it('reports a chip named with a term in which it lights no mandate', () => {
    /* The group was formed in the council of 2023, and nobody was independent in 2019. */
    expect(problemsWith({ chip: { id: 'group:ss', term: '2019' } })).toEqual([jasmine.stringContaining('group:ss')]);
    expect(problemsWith({ chip: { id: 'independent', term: '2019' } })).toEqual([jasmine.stringContaining('2019')]);
    expect(problemsWith({ chip: { id: 'group:ss', term: '2023' } })).toEqual([]);
  });

  it('reports a committee the file does not have', () => {
    expect(problemsWith({ posts: [{ committee: 'nope' }] })).toEqual([jasmine.stringContaining('nope')]);
    const parts = [...sound.parts!, { text: '.', card: { committee: 'nope', role: 'chair' as const, fullName: VUCHEV } }];
    expect(problemsWith({ parts })).toEqual([jasmine.stringContaining('nope')]);
  });

  it('reports a post target that lights no bar', () => {
    expect(problemsWith({ posts: [{ committee: 'econ', fullName: VUCHEV }] })).toEqual([jasmine.stringContaining('sound')]);
    expect(problemsWith({ posts: [{ committee: 'budget', role: 'member' }] })).toEqual([jasmine.stringContaining('sound')]);
  });

  it('reports a card that opens no post', () => {
    const parts = [...sound.parts!, { text: '.', card: { committee: 'econ', role: 'vice' as const, fullName: VUCHEV } }];
    expect(problemsWith({ parts })).toEqual([jasmine.stringContaining('sound')]);
  });

  it('reports `only` where a bar of the committee and role in the period is another body’s', () => {
    expect(problemsWith({ posts: [{ committee: 'budget', role: 'vice', from: '2024-02-22', to: '2025-03-01', body: 'ppdb', only: true }] })).toEqual([]);
    expect(problemsWith({ posts: [{ committee: 'budget', role: 'vice', from: '2024-02-22', to: null, body: 'ppdb', only: true }] })).toEqual([
      jasmine.stringContaining('group:ss'),
    ]);
  });

  it('reports a member’s post without its committee', () => {
    expect(problemsWith({ posts: [{ role: 'member', fullName: PETROVA }] })).toEqual([jasmine.stringContaining('sound')]);
  });

  it('reports a claim about a roll call the data does not bear out', () => {
    const ballots = sound.ballots!;
    expect(problemsWith({ ballots: { ...ballots, election: '2024-006' } })).toEqual([jasmine.stringContaining('2024-006')]);
    expect(problemsWith({ ballots: { ...ballots, election: 'nope' } })).toEqual([jasmine.stringContaining('nope')]);
    expect(problemsWith({ ballots: { ...ballots, names: ['Иван Алексиев', 'Някой Друг'] } })).toEqual([jasmine.stringContaining('Някой Друг')]);
    expect(problemsWith({ ballots: { ...ballots, names: ['Борис Бонев'] } })).toEqual([jasmine.stringContaining('Борис Бонев')]);
    expect(problemsWith({ ballots: { ...ballots, count: 4 } })).toEqual([jasmine.stringContaining('count 4')]);
  });

  it('checks the targets of the parts as well as the question’s', () => {
    const parts = [...sound.parts!, { id: 'sound-bad', text: '.', councillors: [{ fullName: 'Някой Друг Човек' }] }];
    expect(problemsWith({ parts })).toEqual([jasmine.stringContaining('sound')]);
  });
});
