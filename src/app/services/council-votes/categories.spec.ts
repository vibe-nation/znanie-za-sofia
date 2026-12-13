import { categoryPath, categoryTree } from './categories';
import { decode, type Votes, type VotesFile, type VotesFileVote } from './model';

/* Three points: a sale in Банкя, a lease in Банкя, and a point no rule knows.
   The first has two votes. */
function vote(id: string, point: number): VotesFileVote {
  return {
    id,
    point,
    kind: 'main',
    outcome: 'Приема се.',
    result: 'passed',
    announced: [1, 0, 0],
    counted: [1, 0, 0],
    page: 1,
    quote: 'Резултат',
    ballots: 'f',
  };
}

const FILE: VotesFile = {
  description: 'test',
  from: { no: 5, date: '2024-03-07' },
  asOf: { no: 5, date: '2024-03-07' },
  protocols: 1,
  groups: [{ name: 'БСП', color: '#dc2626' }],
  committees: [],
  categories: [
    { id: 'predmet', label: 'По предмет' },
    { id: 'predmet-imoti', label: 'Имоти и собственост', parent: 0 },
    { id: 'predmet-imoti-prodazhba', label: 'Продажба', parent: 1 },
    { id: 'predmet-imoti-naem', label: 'Наем', parent: 1 },
    { id: 'predmet-sport', label: 'Спорт', parent: 0 },
    { id: 'rayon', label: 'По район' },
    { id: 'rayon-bankya', label: 'Банкя', parent: 5 },
  ],
  members: [{ name: 'Иван Таков', slug: 'ivan-takov' }],
  sessions: [{ id: '2024-03-07-5', no: 5, date: '2024-03-07', protocol: 'https://x/protokol-5', scanned: false, seats: [[0, 0]] }],
  points: [
    // a sale that is also a lease: one point under two children of „Имоти и собственост“
    { session: 0, no: 1, subject: 'Продажба и наем', tags: [2, 3, 6] },
    { session: 0, no: 2, subject: 'Наем', tags: [3, 6] },
    { session: 0, no: 3, subject: 'Друго' },
  ],
  votes: [vote('a1', 0), vote('a2', 0), vote('b1', 1), vote('c1', 2)],
  audit: { votes: 4, verified: 4, reasons: {}, declared: 0, scanned: 0, checkedByHand: null },
  check: {},
};

describe('council votes: the tree of categories', () => {
  let votes: Votes;
  beforeEach(() => (votes = decode(FILE)));

  const shape = (nodes: ReturnType<typeof categoryTree>): unknown[] => nodes.map((n) => [n.label, n.count, ...(n.children.length ? [shape(n.children)] : [])]);

  it('counts the votes in each node, a vote under two children once in their parent', () => {
    expect(shape(categoryTree(votes, votes.votes, null))).toEqual([
      [
        'По предмет',
        3,
        [
          [
            'Имоти и собственост',
            3,
            [
              ['Продажба', 2],
              ['Наем', 3],
            ],
          ],
        ],
      ],
      ['По район', 3, [['Банкя', 3]]],
    ]);
  });

  it('leaves out the nodes none of the votes is in', () => {
    const tree = categoryTree(votes, [votes.votes[2]], null);
    expect(shape(tree)).toEqual([
      ['По предмет', 1, [['Имоти и собственост', 1, [['Наем', 1]]]]],
      ['По район', 1, [['Банкя', 1]]],
    ]);
    expect(categoryTree(votes, [votes.votes[3]], null)).toEqual([]);
  });

  it('keeps the chosen node and its ancestors, with their zeros, so that the choice can be seen and let go', () => {
    expect(shape(categoryTree(votes, [votes.votes[3]], 2))).toEqual([['По предмет', 0, [['Имоти и собственост', 0, [['Продажба', 0]]]]]]);
  });

  it('gives each node its index and its id', () => {
    const [subject] = categoryTree(votes, votes.votes, null);
    expect([subject.index, subject.id]).toEqual([0, 'predmet']);
    expect([subject.children[0].children[1].index, subject.children[0].children[1].id]).toEqual([3, 'predmet-imoti-naem']);
  });

  it('names a node by the labels from its root down', () => {
    expect(categoryPath(votes, 2)).toEqual(['По предмет', 'Имоти и собственост', 'Продажба']);
    expect(categoryPath(votes, 5)).toEqual(['По район']);
    expect(categoryPath(votes, null)).toEqual([]);
    expect(categoryPath(votes, 99)).toEqual([]);
  });

  it('has no tree for a file without categories', () => {
    const bare = decode({ ...FILE, categories: undefined });
    expect(categoryTree(bare, bare.votes, null)).toEqual([]);
  });
});
