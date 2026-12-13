import { personSlug } from '../slugs';
import { decode, isContested, type VotesFile } from './model';

type FileVote = VotesFile['votes'][number];

/* A two-session file by hand: the first session has three seats, the second two. */
function makeFile(votes: Partial<FileVote>[]): VotesFile {
  return {
    description: 'test',
    from: { no: 1, date: '2024-01-01' },
    asOf: { no: 2, date: '2025-02-02' },
    protocols: 2,
    groups: [
      { name: 'A', color: '#111111' },
      { name: 'B', color: '#222222' },
    ],
    committees: [{ id: 'finance', label: 'Финанси' }],
    members: [
      { name: 'Първи Първов', fullName: 'Първи Х Първов', slug: 'parvi-parvov' },
      { name: 'Втори Второв', fullName: 'Втори Х Второв', slug: 'vtori-vtorov' },
      { name: 'Трети Третов', fullName: 'Трети Х Третов', slug: 'treti-tretov' },
    ],
    sessions: [
      {
        id: '2024-01-01-01',
        no: 1,
        date: '2024-01-01',
        protocol: 'https://example.test/1',
        scanned: false,
        seats: [
          [0, 0],
          [1, 1, 1],
          [2, 0],
        ],
      },
      {
        id: '2025-02-02-02',
        no: 2,
        date: '2025-02-02',
        protocol: 'https://example.test/2',
        scanned: true,
        seats: [
          [0, 1],
          [2, 0],
        ],
      },
    ],
    points: [
      { session: 0, no: 1, subject: 'Първа' },
      { session: 1, no: 1, subject: 'Втора', committee: 'finance', committeeQuote: 'водеща' },
    ],
    votes: votes.map((v, i): FileVote => ({
      id: `v${i}`,
      point: 0,
      kind: 'main',
      outcome: 'Приема се.',
      result: 'passed',
      counted: [1, 1, 0],
      page: 3,
      quote: 'q',
      ballots: 'fa-',
      ...v,
      announced: v.announced ?? [1, 1, 0],
    })),
    audit: { votes: votes.length, verified: 0, reasons: {}, declared: 0, scanned: 0, checkedByHand: null },
    check: {},
  };
}

describe('decode', () => {
  it('turns the ballot characters into ballots', () => {
    const { votes } = decode(makeFile([{ ballots: 'fa-' }, { ballots: 'sd', point: 1 }, { ballots: 'c-s' }]));
    expect(votes[0].ballots).toEqual(['for', 'against', 'none']);
    expect(votes[1].ballots).toEqual(['abstain', 'declared']);
    expect(votes[2].ballots).toEqual(['corrected', 'none', 'abstain']);
  });

  it('reads a vote with no reasons as verified', () => {
    const { votes } = decode(makeFile([{}, { reasons: ['count-mismatch'] }, { reasons: ['no-quorum'] }]));
    expect(votes.map((v) => v.verified)).toEqual([true, false, false]);
    expect(votes[1].reasons).toEqual(['count-mismatch']);
  });

  it('never reads a vote on the leading committee’s opinion as verified, whatever its words', () => {
    const [vote] = decode(makeFile([{ result: 'unread', reasons: ['opinion-vote'] }])).votes;
    expect(vote.verified).toBeFalse();
    expect(vote.contested).toBeFalse();
    expect(vote.reasons).toEqual(['opinion-vote']);
  });

  it('reads missing reasons, declared, notes and printed page as empty', () => {
    const [vote] = decode(makeFile([{}])).votes;
    expect(vote.reasons).toEqual([]);
    expect(vote.declared).toEqual([]);
    expect(vote.notes).toEqual([]);
    expect(vote.printedPage).toBeUndefined();
    expect(vote.committee).toBeUndefined();
  });

  it('keeps a printed page and the announced counts, with a missing one as null', () => {
    const [vote] = decode(makeFile([{ printedPage: 1, announced: [1, null, 0] }])).votes;
    expect(vote.printedPage).toBe(1);
    expect(vote.announced).toEqual([1, null, 0]);
  });

  it('takes date, year, scanned, seats and committee from the session and the point', () => {
    const { votes } = decode(makeFile([{ point: 0 }, { point: 1, ballots: 'fa' }]));
    expect(votes[0].session).toBe(0);
    expect(votes[0].date).toBe('2024-01-01');
    expect(votes[0].year).toBe('2024');
    expect(votes[0].scanned).toBeFalse();
    expect(votes[0].committee).toBeUndefined();
    expect(votes[0].seats).toEqual([
      { member: 0, group: 0, unsure: false },
      { member: 1, group: 1, unsure: true },
      { member: 2, group: 0, unsure: false },
    ]);
    expect(votes[1].session).toBe(1);
    expect(votes[1].point).toBe(1);
    expect(votes[1].date).toBe('2025-02-02');
    expect(votes[1].year).toBe('2025');
    expect(votes[1].scanned).toBeTrue();
    expect(votes[1].committee).toBe('finance');
  });

  it('shares the seats of a session between its votes', () => {
    const { votes } = decode(makeFile([{}, {}]));
    expect(votes[0].seats).toBe(votes[1].seats);
  });

  it('decodes the declared ballots', () => {
    const [vote] = decode(
      makeFile([
        {
          ballots: 'cd-',
          declared: [
            { member: 0, vote: 's', was: 'f', quote: 'a' },
            { member: 1, vote: 'a', quote: 'b' },
          ],
        },
      ])
    ).votes;
    expect(vote.declared).toEqual([
      { member: 0, vote: 'abstain', was: 'for', quote: 'a' },
      { member: 1, vote: 'against', quote: 'b' },
    ]);
  });

  it('decodes the side the roll call recorded for a corrected ballot', () => {
    const [vote] = decode(makeFile([{ ballots: 'c--', declared: [{ member: 0, vote: 'f', recorded: 'a', quote: 'a' }] }])).votes;
    expect(vote.declared).toEqual([{ member: 0, vote: 'for', recorded: 'against', quote: 'a' }]);
  });

  it('decodes a member without a full name', () => {
    const file = makeFile([]);
    file.members.push({ name: 'Антон Бранков', slug: 'anton-brankov' });
    const votes = decode(file);
    expect(votes.memberBySlug.get('anton-brankov')).toBe(3);
    expect(votes.file.members[3].fullName).toBeUndefined();
  });

  it('decodes a point whose number did not read, and keeps it without one', () => {
    const file = makeFile([{ ballots: 'fff' }]);
    delete file.points[0].no;
    const votes = decode(file);
    expect(votes.votes[0].point).toBe(0);
    expect(votes.file.points[0].no).toBeUndefined();
  });

  it('gives a vote every category its point is in: the point’s own nodes and their ancestors, each once', () => {
    const file = makeFile([{ point: 0 }, { point: 0 }, { point: 1, ballots: 'fa' }]);
    file.categories = [
      { id: 'predmet', label: 'По предмет' },
      { id: 'predmet-imoti', label: 'Имоти и собственост', parent: 0 },
      { id: 'predmet-imoti-naem', label: 'Наем', parent: 1 },
      { id: 'predmet-imoti-prodazhba', label: 'Продажба', parent: 1 },
      { id: 'rayon', label: 'По район' },
      { id: 'rayon-bankya', label: 'Банкя', parent: 4 },
    ];
    file.points[0].tags = [2, 3, 5];
    const { votes, categories, categoryById } = decode(file);
    expect([...votes[0].tags].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    // the votes of one point share the list
    expect(votes[1].tags).toBe(votes[0].tags);
    expect(votes[2].tags).toEqual([]);
    expect(categories.length).toBe(6);
    expect(categoryById.get('rayon-bankya')).toBe(5);
  });

  it('reads a file without categories as one with none, and a tag that names no node as no tag', () => {
    const file = makeFile([{ point: 0 }]);
    file.points[0].tags = [7];
    const { votes, categories, categoryById } = decode(file);
    expect(votes[0].tags).toEqual([]);
    expect(categories).toEqual([]);
    expect(categoryById.size).toBe(0);
  });

  it('indexes the members by slug', () => {
    const { memberBySlug } = decode(makeFile([]));
    expect(memberBySlug.get('treti-tretov')).toBe(2);
    expect(memberBySlug.size).toBe(3);
  });

  it('keeps the no-quorum result', () => {
    const [vote] = decode(makeFile([{ result: 'no-quorum', reasons: ['no-quorum'] }])).votes;
    expect(vote.result).toBe('no-quorum');
    expect(vote.contested).toBeFalse();
  });

  it('throws on a ballots string that does not fit the seats, naming the vote', () => {
    expect(() => decode(makeFile([{ ballots: 'f' }]))).toThrowError('council-votes.json: vote v0 has 1 ballots for 3 seats');
    expect(() => decode(makeFile([{ ballots: 'fa-f' }]))).toThrowError('council-votes.json: vote v0 has 4 ballots for 3 seats');
  });

  it('throws on an unknown ballot character, naming the vote', () => {
    expect(() => decode(makeFile([{ ballots: 'fx-' }]))).toThrowError(/vote v0.*"x"/);
  });
});

describe('isContested', () => {
  it('is false for a minority under a fifth', () => {
    expect(isContested([41, 7, 2], 'passed')).toBeFalse();
  });
  it('is true for a minority of exactly a fifth', () => {
    expect(isContested([40, 8, 2], 'passed')).toBeTrue();
  });
  it('counts the abstentions with the against votes', () => {
    expect(isContested([40, 0, 10], 'passed')).toBeTrue();
  });
  it('is true for anything failed', () => {
    expect(isContested([50, 0, 0], 'failed')).toBeTrue();
    expect(isContested([0, 0, 0], 'failed')).toBeTrue();
  });
  it('is false whenever the result was not read or no decision was taken', () => {
    expect(isContested([20, 20, 0], 'unread')).toBeFalse();
    expect(isContested([20, 20, 0], 'no-quorum')).toBeFalse();
  });
  it('is false for a passed vote with no ballots at all', () => {
    expect(isContested([0, 0, 0], 'passed')).toBeFalse();
  });
});

describe('the slugs of the file', () => {
  it('match personSlug for three pinned names', () => {
    expect(personSlug('Борис Бонев')).toBe('boris-bonev');
    expect(personSlug('Емилия Ангелова')).toBe('emilia-angelova');
    expect(personSlug('Красимир Гълъбов')).toBe('krasimir-galabov');
  });
});
