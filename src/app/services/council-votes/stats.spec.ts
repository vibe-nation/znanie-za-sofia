import { decode, type Votes, type VotesFile } from './model';
import { agreement, cohesion, committeeRows, groupTables, inPeriod, majority, profile, shownGroups, summary, tiles } from './stats';

/* A small file by hand. Seats are `[member, group]`, or `[member, group, 1]`
   for an unsure one; a vote's `counted` is its own ballots' tally unless given,
   so that whether it is contested follows from the ballots. */

interface SessionSpec {
  date: string;
  seats: ([number, number] | [number, number, 1])[];
}

interface VoteSpec {
  point?: number;
  kind?: 'main' | 'revote' | 'disputed' | 'other';
  result?: 'passed' | 'failed' | 'unread' | 'no-quorum';
  ballots: string;
  counted?: number[];
  reasons?: ('count-mismatch' | 'count-unread' | 'outcome-unread' | 'no-quorum')[];
}

interface FileSpec {
  groups: string[];
  members: string[];
  sessions: SessionSpec[];
  /** Defaults to one point a session, without a committee. */
  points?: { session: number; committee?: string }[];
  votes: VoteSpec[];
}

function tally(ballots: string): number[] {
  return ['f', 'a', 's'].map((x) => Array.from(ballots).filter((b) => b === x).length);
}

function makeFile(spec: FileSpec): VotesFile {
  const points: { session: number; committee?: string }[] = spec.points ?? spec.sessions.map((_, session) => ({ session }));
  return {
    description: 'test',
    from: { no: 1, date: spec.sessions[0].date },
    asOf: { no: spec.sessions.length, date: spec.sessions[spec.sessions.length - 1].date },
    protocols: spec.sessions.length,
    groups: spec.groups.map((name, i) => ({ name, color: `#00000${i}` })),
    committees: [
      { id: 'finance', label: 'Финанси' },
      { id: 'transport', label: 'Транспорт' },
    ],
    members: spec.members.map((name, i) => ({ name, fullName: `${name} Пълно`, slug: `m${i}` })),
    sessions: spec.sessions.map((s, i) => ({
      id: `${s.date}-${i + 1}`,
      no: i + 1,
      date: s.date,
      protocol: `https://example.test/${i + 1}`,
      scanned: false,
      seats: s.seats,
    })),
    points: points.map((p, i) => ({ session: p.session, no: i + 1, ...(p.committee ? { committee: p.committee } : {}) })),
    votes: spec.votes.map((v, i) => {
      const counted = v.counted ?? tally(v.ballots);
      return {
        id: `v${i}`,
        point: v.point ?? 0,
        kind: v.kind ?? 'main',
        outcome: 'Приема се.',
        result: v.result ?? 'passed',
        announced: counted,
        counted,
        page: 1,
        quote: 'q',
        ballots: v.ballots,
        ...(v.reasons ? { reasons: v.reasons } : {}),
      };
    }),
    audit: { votes: spec.votes.length, verified: 0, reasons: {}, declared: 0, scanned: 0, checkedByHand: null },
    check: {},
  };
}

function load(spec: FileSpec): Votes {
  return decode(makeFile(spec));
}

/* Two groups of three, A (members 0-2) and B (members 3-5), in one session. */
const TWO_GROUPS: Pick<FileSpec, 'groups' | 'members' | 'sessions'> = {
  groups: ['A', 'B'],
  members: ['Анна', 'Борис', 'Вера', 'Галя', 'Дамян', 'Елена'],
  sessions: [
    {
      date: '2024-03-01',
      seats: [
        [0, 0],
        [1, 0],
        [2, 0],
        [3, 1],
        [4, 1],
        [5, 1],
      ],
    },
  ],
};

/** `n` copies of a vote. */
function times(n: number, vote: VoteSpec): VoteSpec[] {
  return Array.from({ length: n }, () => ({ ...vote }));
}

/** Every number of a period, for comparing two files that should give the same. */
function everything(votes: Votes, member: number) {
  const of = votes.votes;
  const t = tiles(of);
  return {
    // `votes` and `sessions` count every vote given, verified or not
    tiles: { verified: t.verified, contested: t.contested, failed: t.failed },
    shown: shownGroups(votes, of),
    cohesion: cohesion(votes, of),
    agreement: agreement(votes, of),
    committees: committeeRows(votes, of, false),
    contestedCommittees: committeeRows(votes, of, true),
    profile: strip(profile(votes, of, member, false)),
    contestedProfile: strip(profile(votes, of, member, true)),
  };
}

/** A profile with its votes replaced by their ids, which compare across two files. */
function strip(p: ReturnType<typeof profile>) {
  return {
    ...p,
    withGroups: p.withGroups.map((g) => ({
      ...g,
      together: g.together.map((v) => v.id),
      apart: g.apart.map((v) => v.id),
    })),
  };
}

describe('majority', () => {
  it('is the single most frequent position', () => {
    expect(majority({ for: 3, against: 1, abstain: 1 })).toBe('for');
    expect(majority({ for: 0, against: 0, abstain: 1 })).toBe('abstain');
  });

  it('is no position on a tie for first or with no ballots', () => {
    expect(majority({ for: 2, against: 2, abstain: 1 })).toBeNull();
    expect(majority({ for: 0, against: 0, abstain: 0 })).toBeNull();
  });
});

describe('inPeriod', () => {
  it('gives every vote for all, and the votes of the year for a year', () => {
    const votes = load({
      groups: ['A'],
      members: ['Анна'],
      sessions: [
        { date: '2024-03-01', seats: [[0, 0]] },
        { date: '2025-03-01', seats: [[0, 0]] },
      ],
      votes: [
        { point: 0, ballots: 'f' },
        { point: 1, ballots: 'a' },
      ],
    });
    expect(inPeriod(votes, 'all').length).toBe(2);
    expect(inPeriod(votes, '2025').map((v) => v.id)).toEqual(['v1']);
    expect(inPeriod(votes, '2023')).toEqual([]);
  });
});

describe('tiles', () => {
  it('counts contested and failed among the verified only, and sessions among all', () => {
    const votes = load({
      groups: ['A'],
      members: ['Анна', 'Борис'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
          ],
        },
        {
          date: '2024-04-01',
          seats: [
            [0, 0],
            [1, 0],
          ],
        },
      ],
      votes: [
        { point: 0, ballots: 'ff' },
        { point: 0, ballots: 'fa' },
        { point: 0, ballots: 'ff', result: 'failed' },
        { point: 1, ballots: 'fa', result: 'failed', reasons: ['count-mismatch'] },
      ],
    });
    expect(tiles(votes.votes)).toEqual({ votes: 4, verified: 3, contested: 2, failed: 1, sessions: 2 });
  });
});

describe('cohesion and agreement', () => {
  it('give the share of ballots with the group majority, a tie by its larger half, over contested votes only', () => {
    const votes = load({
      ...TWO_GROUPS,
      votes: [
        { ballots: 'ffaaaa' }, // contested: A splits 2-1, B is united
        { ballots: 'fa-aa-' }, // contested: A ties 1-1, B is united
        { ballots: 'ffffff' }, // not contested: no number
      ],
    });
    const byGroup = cohesion(votes, votes.votes);
    expect(byGroup.find((c) => c.group === 0)).toEqual({ group: 0, share: 3 / 5, ballots: 5 });
    expect(byGroup.find((c) => c.group === 1)).toEqual({ group: 1, share: 1, ballots: 5 });
  });

  it('leave a tied group out of agreement for that vote', () => {
    const agreeing = times(10, { ballots: 'ffaaaa', result: 'failed' });
    const votes = load({
      ...TWO_GROUPS,
      // the eleventh: A votes for, B ties for and against
      votes: [...agreeing, { ballots: 'fffaf-', result: 'failed' }],
    });
    // A is for 2-1 and B against 3-0: never the same, on the ten
    expect(agreement(votes, votes.votes)).toEqual([{ a: 0, b: 1, share: 0, votes: 10 }]);
  });

  it('need at least ten votes in which both groups have a majority', () => {
    const votes = load({ ...TWO_GROUPS, votes: times(9, { ballots: 'fffaaa', result: 'failed' }) });
    expect(agreement(votes, votes.votes)).toEqual([]);
  });
});

describe('groupTables', () => {
  it('has no row and no pair with „Независими“, which the raw cohesion and agreement do have', () => {
    const votes = load({
      groups: ['A', 'B', 'Независими'],
      members: ['Анна', 'Борис', 'Вера', 'Галя', 'Дамян', 'Елена'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 1],
            [3, 1],
            [4, 2],
            [5, 2],
          ],
        },
      ],
      votes: [...times(10, { ballots: 'ffaaff', result: 'failed' }), ...times(2, { ballots: 'ffaafa', result: 'failed' })],
    });
    expect(cohesion(votes, votes.votes).map((c) => c.group)).toContain(2);
    expect(agreement(votes, votes.votes).filter((p) => p.a === 2 || p.b === 2).length).toBe(2);
    const tables = groupTables(votes, votes.votes);
    expect(tables.shown).toEqual([0, 1]);
    expect(tables.cohesion).toEqual([
      { group: 0, share: 1, ballots: 24 },
      { group: 1, share: 1, ballots: 24 },
    ]);
    expect(tables.agreement).toEqual([{ a: 0, b: 1, share: 0, votes: 12 }]);
  });
});

describe('an unverified vote', () => {
  it('changes no number', () => {
    const base: VoteSpec[] = [...times(10, { ballots: 'ffaaaa' }), ...times(3, { ballots: 'fffffa' }), { point: 1, ballots: 'ffaaas', result: 'failed' }];
    const spec = { ...TWO_GROUPS, points: [{ session: 0 }, { session: 0, committee: 'finance' }] };
    const clean = load({ ...spec, votes: base });
    const unverified: VoteSpec[] = [
      { ballots: 'aaffff', result: 'failed', reasons: ['count-mismatch'] },
      // after the decisive vote, and of a kind that is never decisive: it changes no report
      { point: 1, kind: 'other', ballots: 'ffffff', reasons: ['outcome-unread'], result: 'unread' },
    ];
    const dirty = load({ ...spec, votes: [...base, ...unverified] });
    expect(everything(dirty, 0)).toEqual(everything(clean, 0));
    expect(tiles(dirty.votes).votes).toBe(tiles(clean.votes).votes + 2);
  });
});

describe('an unsure seat', () => {
  it('changes no number of any group', () => {
    const spec = (letter: string): FileSpec => ({
      groups: ['A', 'B', 'Временен'],
      members: ['Анна', 'Борис', 'Вера', 'Галя', 'Дамян', 'Елена', 'Жоро'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 0, 1],
            [3, 1],
            [4, 1],
            [5, 1],
            [6, 2, 1],
          ],
        },
      ],
      points: [{ session: 0, committee: 'finance' }],
      votes: times(12, { ballots: `ff${letter}aaa${letter}`, result: 'failed' }),
    });
    const withFor = load(spec('f'));
    const withAgainst = load(spec('a'));
    // the member's own profile aside: it is the groups' numbers that must not move
    const numbers = (votes: Votes) => {
      const all = everything(votes, 0);
      return { ...all, profile: null, contestedProfile: null };
    };
    expect(numbers(withAgainst)).toEqual(numbers(withFor));
    expect(shownGroups(withFor, withFor.votes)).toEqual([0, 1]);
    // two sure ballots of A and three of B in each of the twelve votes
    expect(cohesion(withFor, withFor.votes)).toEqual([
      { group: 0, share: 1, ballots: 24 },
      { group: 1, share: 1, ballots: 36 },
    ]);
  });

  it('keeps the member out of every group comparison, and in their own counts', () => {
    const votes = load({
      groups: ['A', 'Временен'],
      members: ['Анна', 'Борис', 'Вера'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 1, 1],
          ],
        },
      ],
      points: [{ session: 0, committee: 'finance' }],
      votes: times(10, { ballots: 'ffa', result: 'failed' }),
    });
    const p = profile(votes, votes.votes, 2, false);
    expect(p.seatVotes).toBe(10);
    expect(p.counts.against).toBe(10);
    expect(p.withGroups).toEqual([]);
    expect(p.byCommittee).toEqual([]);
    expect(p.groups).toEqual([{ group: 1, from: '2024-03-01', to: '2024-03-01', unsure: true }]);
  });
});

describe('shownGroups', () => {
  it('leaves out a one-member group, „Независими“ and a group whose every seat is unsure', () => {
    const votes = load({
      groups: ['A', 'Независими', 'Сам', 'Временен'],
      members: ['Анна', 'Борис', 'Вера', 'Галя', 'Дамян', 'Елена', 'Жоро'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 1],
            [3, 1],
            [4, 2],
            [5, 3, 1],
            [6, 3, 1],
          ],
        },
      ],
      votes: [{ ballots: 'ffaaffa' }],
    });
    expect(shownGroups(votes, votes.votes)).toEqual([0]);
  });

  it('needs two members voting in the same vote', () => {
    const votes = load({
      ...TWO_GROUPS,
      votes: [{ ballots: 'f--f--' }, { ballots: '-f--f-' }, { ballots: '--f-ff' }],
    });
    expect(shownGroups(votes, votes.votes)).toEqual([1]);
  });
});

describe('a group absent from the period', () => {
  it('has no row and no column', () => {
    const votes = load({
      groups: ['A', 'B', 'C'],
      members: ['Анна', 'Борис', 'Вера', 'Галя', 'Дамян', 'Елена'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 1],
            [3, 1],
            [4, 2],
            [5, 2],
          ],
        },
        {
          date: '2025-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 1],
            [3, 1],
          ],
        },
      ],
      points: [
        { session: 0, committee: 'finance' },
        { session: 1, committee: 'finance' },
      ],
      votes: [...times(12, { point: 0, ballots: 'ffaaff', result: 'failed' }), ...times(12, { point: 1, ballots: 'ffaa', result: 'failed' })],
    });
    const of = inPeriod(votes, '2025');
    expect(shownGroups(votes, of)).toEqual([0, 1]);
    expect(cohesion(votes, of).map((c) => c.group)).toEqual([0, 1]);
    expect(agreement(votes, of).map((p) => [p.a, p.b])).toEqual([[0, 1]]);
    expect(committeeRows(votes, of, false).flatMap((r) => r.groups.map((g) => g.group))).toEqual([0, 1]);
    expect(profile(votes, of, 0, true).withGroups.map((g) => g.group)).toEqual([0, 1]);
    // the whole file still has C
    expect(shownGroups(votes, votes.votes)).toEqual([0, 1, 2]);
  });
});

describe('a group with one ballot in a vote', () => {
  /* A (members 0-2) and B (3-4, two members). In every vote but the last
     ten, both B members vote; in the last ten only Галя (3) does, and
     against A. */
  const votes = () =>
    load({
      groups: ['A', 'B'],
      members: ['Анна', 'Борис', 'Вера', 'Галя', 'Дамян'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 0],
            [3, 1],
            [4, 1],
          ],
        },
      ],
      points: [
        { session: 0, committee: 'finance' },
        { session: 0, committee: 'transport' },
      ],
      votes: [...times(10, { point: 0, ballots: 'fffff', result: 'failed' }), ...times(10, { point: 1, ballots: 'fffa-', result: 'failed' })],
    });

  it('has no position in it for a councillor to be compared with', () => {
    const v = votes();
    // Анна: with B in the ten votes where both its members voted; not in the ten of Галя alone.
    expect(profile(v, v.votes, 0, true).withGroups.map((g) => [g.group, g.own, g.together.length, g.apart.length])).toEqual([
      [0, true, 20, 0],
      [1, false, 10, 0],
    ]);
  });

  it('has no position in it for two groups to agree on', () => {
    const v = votes();
    expect(agreement(v, v.votes)).toEqual([{ a: 0, b: 1, share: 1, votes: 10 }]);
  });

  it('neither supports nor opposes a report on which one of its members voted', () => {
    const v = votes();
    const rows = committeeRows(v, v.votes, false);
    const b = (id: string) => rows.find((r) => r.id === id)!.groups.find((g) => g.group === 1);
    // One report a point: the decisive vote is the point's last main vote.
    expect(b('finance')).toEqual({ group: 1, supported: 1, of: 1 });
    expect(b('transport')).toEqual({ group: 1, supported: 0, of: 0 });
  });
});

describe('profile', () => {
  it('of a member with no seat in the period is all zeros and empty lists, without NaN', () => {
    const votes = load({
      groups: ['A'],
      members: ['Анна', 'Борис', 'Вера'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 0],
          ],
        },
        {
          date: '2025-03-01',
          seats: [
            [0, 0],
            [1, 0],
          ],
        },
      ],
      votes: [
        { point: 0, ballots: 'ffa', result: 'failed' },
        { point: 1, ballots: 'fa', result: 'failed' },
      ],
    });
    const p = profile(votes, inPeriod(votes, '2025'), 2, true);
    expect(p.seatVotes).toBe(0);
    expect(p.counts).toEqual({ for: 0, against: 0, abstain: 0, none: 0, declared: 0, corrected: 0 });
    expect(p.withGroups).toEqual([]);
    expect(p.byCommittee).toEqual([]);
    expect(p.groups).toEqual([{ group: 0, from: '2024-03-01', to: '2024-03-01', unsure: false }]);
    expect(JSON.stringify(p)).not.toContain('null');
  });

  it('of a member with seats and no contested vote has no group comparison, without NaN', () => {
    const votes = load({ ...TWO_GROUPS, votes: times(12, { ballots: 'ffffff' }) });
    const p = profile(votes, votes.votes, 0, true);
    expect(p.seatVotes).toBe(12);
    expect(p.counts.for).toBe(12);
    expect(p.withGroups).toEqual([]);
    expect(JSON.stringify(p)).not.toContain('null');
  });

  it('counts a declared ballot as declared and not as for', () => {
    const votes = load({ ...TWO_GROUPS, votes: [{ ballots: 'dfffff' }, { ballots: 'cfffff' }, { ballots: '-fffff' }] });
    const p = profile(votes, votes.votes, 0, false);
    expect(p.counts).toEqual({ for: 0, against: 0, abstain: 0, none: 1, declared: 1, corrected: 1 });
    expect(p.seatVotes).toBe(3);
  });

  it('compares with every group that has a majority, with its own counted with the member', () => {
    const votes = load({
      ...TWO_GROUPS,
      votes: [
        ...times(10, { ballots: 'faafff', result: 'failed' }), // A against, B for: Анна apart from A, with B
        ...times(2, { ballots: 'ffaaaa', result: 'failed' }), // A for, B against
        { ballots: 'ffafa-', result: 'failed' }, // B ties: no comparison with B
      ],
    });
    const p = profile(votes, votes.votes, 0, true);
    expect(p.withGroups.map((g) => [g.group, g.own, g.together.length, g.apart.length])).toEqual([
      [0, true, 3, 10],
      [1, false, 10, 2],
    ]);
  });

  it('splits a group the member moves out of: the votes while in it, and those after, never one vote in both', () => {
    /* Анна (0) sits in A for the first sitting and in B for the second; A and
       B keep two members each throughout. */
    const votes = load({
      groups: ['A', 'B'],
      members: ['Анна', 'Борис', 'Вера', 'Галя', 'Дамян'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 0],
            [3, 1],
            [4, 1],
          ],
        },
        {
          date: '2024-09-01',
          seats: [
            [0, 1],
            [1, 0],
            [2, 0],
            [3, 1],
            [4, 1],
          ],
        },
      ],
      votes: [
        // in A: A for with her, B against
        ...times(12, { point: 0, ballots: 'fffaa', result: 'failed' }),
        // in B: A for, B against with her
        ...times(11, { point: 1, ballots: 'affaa', result: 'failed' }),
      ],
    });
    const p = profile(votes, votes.votes, 0, true);
    expect(p.withGroups.map((g) => [g.group, g.own, g.together.length, g.apart.length])).toEqual([
      [1, true, 11, 0],
      [0, true, 12, 0],
      [0, false, 0, 11],
      [1, false, 0, 12],
    ]);
    for (const group of [0, 1]) {
      const [own, other] = [true, false].map((o) => p.withGroups.find((g) => g.group === group && g.own === o)!);
      const ids = (g: typeof own) => [...g.together, ...g.apart].map((v) => v.id);
      expect(ids(own).filter((id) => ids(other).includes(id))).toEqual([]);
    }
  });

  it('lists each part of a split group only with its own ten votes', () => {
    const votes = load({
      groups: ['A', 'B'],
      members: ['Анна', 'Борис', 'Вера', 'Галя', 'Дамян'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 0],
            [3, 1],
            [4, 1],
          ],
        },
        {
          date: '2024-09-01',
          seats: [
            [0, 1],
            [1, 0],
            [2, 0],
            [3, 1],
            [4, 1],
          ],
        },
      ],
      votes: [...times(12, { point: 0, ballots: 'fffaa', result: 'failed' }), ...times(9, { point: 1, ballots: 'affaa', result: 'failed' })],
    });
    // A while in it: 12; A after: 9, not listed; B while in it: 9, not listed; B before: 12.
    expect(profile(votes, votes.votes, 0, true).withGroups.map((g) => [g.group, g.own])).toEqual([
      [0, true],
      [1, false],
    ]);
  });

  it('gives the first and the last day of the votes of the period at which the member held a seat', () => {
    const votes = load({ ...TWO_GROUPS, votes: [{ ballots: 'ffffff' }] });
    expect(profile(votes, votes.votes, 0, false).seats).toEqual({ from: '2024-03-01', to: '2024-03-01' });
    expect(profile(votes, [], 0, false).seats).toBeUndefined();
  });

  it('lists a group only with at least ten votes to compare', () => {
    const votes = load({ ...TWO_GROUPS, votes: times(9, { ballots: 'ffaaaa', result: 'failed' }) });
    expect(profile(votes, votes.votes, 0, true).withGroups).toEqual([]);
  });

  it('does not compare with a one-member group, neither for another member nor for its own', () => {
    const votes = load({
      groups: ['A', 'Сам'],
      members: ['Анна', 'Борис', 'Вера'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 1],
          ],
        },
      ],
      votes: times(10, { ballots: 'ffa', result: 'failed' }),
    });
    const brief = (member: number) => profile(votes, votes.votes, member, true).withGroups.map((g) => [g.group, g.own, g.together.length, g.apart.length]);
    expect(brief(0)).toEqual([[0, true, 10, 0]]);
    expect(brief(2)).toEqual([[0, false, 0, 10]]);
  });

  it('gives the stretches of the member’s group, over the whole file', () => {
    const seats = (group: number, unsure?: 1): SessionSpec['seats'] => [[0, 0], unsure ? [1, group, 1] : [1, group]];
    const votes = load({
      groups: ['A', 'B'],
      members: ['Анна', 'Борис'],
      sessions: [
        { date: '2024-01-10', seats: seats(0) },
        { date: '2024-02-10', seats: seats(0) },
        { date: '2024-03-10', seats: seats(1, 1) },
        { date: '2024-04-10', seats: seats(1) },
        { date: '2024-05-10', seats: [[0, 0]] },
        { date: '2025-06-10', seats: seats(1) },
      ],
      votes: [0, 1, 2, 3, 4, 5].map((point) => ({ point, ballots: point === 4 ? 'f' : 'ff' })),
    });
    expect(profile(votes, inPeriod(votes, '2025'), 1, false).groups).toEqual([
      { group: 0, from: '2024-01-10', to: '2024-02-10', unsure: false },
      { group: 1, from: '2024-03-10', to: '2024-03-10', unsure: true },
      { group: 1, from: '2024-04-10', to: '2024-04-10', unsure: false },
      { group: 1, from: '2025-06-10', to: '2025-06-10', unsure: false },
    ]);
  });

  it('counts the member’s ballots by committee, the busiest first', () => {
    const votes = load({
      ...TWO_GROUPS,
      points: [{ session: 0 }, { session: 0, committee: 'finance' }, { session: 0, committee: 'transport' }],
      votes: [
        { point: 0, ballots: 'ffffff' },
        { point: 1, ballots: 'afffff' },
        { point: 2, ballots: 'ffffff' },
        { point: 2, ballots: 'sfffff' },
        { point: 2, ballots: 'dfffff' },
      ],
    });
    expect(profile(votes, votes.votes, 0, false).byCommittee).toEqual([
      { id: 'transport', label: 'Транспорт', counts: { for: 1, against: 0, abstain: 1 } },
      { id: 'finance', label: 'Финанси', counts: { for: 0, against: 1, abstain: 0 } },
    ]);
  });
});

describe('committeeRows', () => {
  const spec = (votes: VoteSpec[]): FileSpec => ({
    ...TWO_GROUPS,
    points: [
      { session: 0, committee: 'finance' },
      { session: 0, committee: 'finance' },
      { session: 0, committee: 'finance' },
      { session: 0, committee: 'transport' },
      { session: 0 },
    ],
    votes,
  });

  it('takes the revote after the main vote as decisive', () => {
    const votes = load(
      spec([
        { point: 0, kind: 'main', ballots: 'aaafff', result: 'failed' },
        { point: 0, kind: 'revote', ballots: 'ffffff' },
      ])
    );
    expect(committeeRows(votes, votes.votes, false)).toEqual([
      {
        id: 'finance',
        label: 'Финанси',
        reports: 1,
        passed: 1,
        groups: [
          { group: 0, supported: 1, of: 1 },
          { group: 1, supported: 1, of: 1 },
        ],
      },
    ]);
  });

  it('takes a lone revote, a main vote after a revote, and no other kind', () => {
    const votes = load(
      spec([
        { point: 0, kind: 'other', ballots: 'aaaaaa' },
        { point: 0, kind: 'revote', ballots: 'ffffff' }, // decisive, passed
        { point: 1, kind: 'revote', ballots: 'aaaaaa' },
        { point: 1, kind: 'main', ballots: 'ffffff', result: 'failed' }, // decisive, failed
        { point: 2, kind: 'revote', ballots: 'ffffff' },
        { point: 2, kind: 'other', ballots: 'ffffff' }, // no decisive vote
        { point: 3, kind: 'disputed', ballots: 'ffffff' }, // no decisive vote
        { point: 4, kind: 'main', ballots: 'ffffff' }, // no committee
      ])
    );
    expect(committeeRows(votes, votes.votes, false).map((r) => [r.id, r.reports, r.passed])).toEqual([['finance', 2, 1]]);
  });

  it('leaves out a report whose decisive vote is not verified', () => {
    const votes = load(
      spec([
        { point: 0, kind: 'main', ballots: 'ffffff' },
        { point: 0, kind: 'revote', ballots: 'ffffff', reasons: ['count-unread'] },
        { point: 1, kind: 'main', ballots: 'ffffff' },
      ])
    );
    expect(committeeRows(votes, votes.votes, false).map((r) => [r.id, r.reports])).toEqual([['finance', 1]]);
  });

  it('has a group support a report when for is more than half of its ballots', () => {
    const votes = load(
      spec([
        { point: 0, ballots: 'ffafa-' }, // A 2 of 3: supports; B 1 of 2: does not
        { point: 1, ballots: 'fa----' }, // A 1 of 2: does not; B no ballot: no position
        { point: 2, ballots: 'ffsfff' }, // A 2 of 3, B 3 of 3
        { point: 3, ballots: 'ffffff' },
      ])
    );
    const rows = committeeRows(votes, votes.votes, false);
    expect(rows.map((r) => [r.id, r.reports])).toEqual([
      ['finance', 3],
      ['transport', 1],
    ]);
    expect(rows[0].groups).toEqual([
      { group: 0, supported: 2, of: 3 },
      { group: 1, supported: 1, of: 2 },
    ]);
  });

  it('keeps only contested reports when asked', () => {
    const votes = load(
      spec([
        { point: 0, ballots: 'ffffff' },
        { point: 1, ballots: 'fffaaa', result: 'failed' },
      ])
    );
    expect(committeeRows(votes, votes.votes, true).map((r) => [r.id, r.reports, r.passed])).toEqual([['finance', 1, 0]]);
  });
});

describe('summary', () => {
  it('lists the roster by group at the last session, then those who left, then the substitute', () => {
    const votes = load({
      groups: ['A', 'B', 'Временен'],
      members: ['Яна', 'Борис', 'Вера', 'Галя', 'Дамян', 'Елена'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 1],
            [3, 0],
            [5, 2, 1],
          ],
        },
        {
          date: '2025-03-01',
          seats: [
            [0, 0],
            [1, 1],
            [2, 1],
            [4, 1],
          ],
        },
      ],
      votes: [
        { point: 0, ballots: 'ffaaf' },
        { point: 1, ballots: 'ffff' },
      ],
    });
    const s = summary(votes);
    expect(s.roster.map((r) => [r.kind, r.heading, r.group, r.members.map((m) => m.name)])).toEqual([
      ['group', 'B', 1, ['Борис', 'Вера', 'Дамян']],
      ['group', 'A', 0, ['Яна']],
      ['left', 'Вече не са в съвета', undefined, ['Галя']],
      ['substitute', 'Временно заместващ', undefined, ['Елена']],
    ]);
    expect(s.roster[0].members[0]).toEqual({ name: 'Борис', slug: 'm1', fullName: 'Борис Пълно' });
    expect(s.tiles).toEqual(tiles(votes.votes));
    expect(s.from).toEqual({ no: 1, date: '2024-03-01' });
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('keeps cohesion and agreement to the shown groups', () => {
    const votes = load({
      groups: ['A', 'B', 'Независими'],
      members: ['Анна', 'Борис', 'Вера', 'Галя', 'Дамян', 'Елена'],
      sessions: [
        {
          date: '2024-03-01',
          seats: [
            [0, 0],
            [1, 0],
            [2, 1],
            [3, 1],
            [4, 2],
            [5, 2],
          ],
        },
      ],
      points: [{ session: 0, committee: 'finance' }],
      votes: times(10, { ballots: 'ffaaff', result: 'failed' }),
    });
    const s = summary(votes);
    expect(s.shown).toEqual([0, 1]);
    expect(cohesion(votes, votes.votes).map((c) => c.group)).toEqual([0, 1, 2]);
    expect(s.cohesion.map((c) => c.group)).toEqual([0, 1]);
    expect(agreement(votes, votes.votes).length).toBe(3);
    expect(s.agreement).toEqual([{ a: 0, b: 1, share: 0, votes: 10 }]);
    expect(s.committees).toEqual(committeeRows(votes, votes.votes, false));
  });
});
