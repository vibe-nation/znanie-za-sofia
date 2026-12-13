import type { Vote, VotesFile } from './model';
import type { Profile } from './stats';
import { ballotButtons, committeeCounts, groupStretches, nameMatches, participation, percent, pickLine, unreadDeclared, withGroupRows } from './councillor';

/* Only what the functions read of a file: the groups and the last sitting. */
const FILE = {
  groups: [
    { name: 'ГЕРБ–СДС', color: '#2563eb' },
    { name: 'Спаси София', color: '#F4B42B' },
    { name: 'Независими', color: '#6b7280' },
    { name: 'ПП–ДБ–Спаси София', color: '#6d28d9' },
    { name: 'ПП–ДБ', color: '#6d28d9' },
  ],
  sessions: [{ date: '2024-02-08' }, { date: '2025-04-24' }, { date: '2026-11-19' }],
} as unknown as VotesFile;

const NO_COUNTS = { for: 0, against: 0, abstain: 0, none: 0, declared: 0, corrected: 0 };

function makeProfile(patch: Partial<Profile>): Profile {
  return { member: 0, groups: [], seatVotes: 0, counts: { ...NO_COUNTS }, withGroups: [], byCommittee: [], ...patch };
}

/* Votes stand in for the lists of `withGroups`, whose lengths alone count here. */
const votesOf = (n: number, prefix = 'v') => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}` }) as Vote);

describe('council votes: a councillor', () => {
  describe('nameMatches', () => {
    const bonev = { name: 'Борис Бонев', fullName: 'Борис Бориславов Бонев', slug: 'boris-bonev' };
    const brankov = { name: 'Антон Бранков', slug: 'anton-brankov' };

    it('matches the start of the first or the last name, blind to case', () => {
      expect(nameMatches(bonev, 'бон')).toBeTrue();
      expect(nameMatches(bonev, 'БОР')).toBeTrue();
      expect(nameMatches(bonev, '  Бонев ')).toBeTrue();
      expect(nameMatches(brankov, 'бран')).toBeTrue();
    });

    it('matches any part of the three names, and the names typed together', () => {
      expect(nameMatches(bonev, 'бориславов')).toBeTrue();
      expect(nameMatches(bonev, 'онев')).toBeTrue();
      expect(nameMatches(bonev, 'борис бонев')).toBeTrue();
      expect(nameMatches(bonev, 'бонев борис')).toBeTrue();
    });

    it('matches the name in Latin letters, as the address writes it', () => {
      expect(nameMatches(bonev, 'Bonev')).toBeTrue();
      expect(nameMatches(brankov, 'anton')).toBeTrue();
    });

    it('matches everyone with no query, and no one with a name they do not have', () => {
      expect(nameMatches(bonev, '')).toBeTrue();
      expect(nameMatches(bonev, 'стойкова')).toBeFalse();
      expect(nameMatches(brankov, 'бон')).toBeFalse();
    });
  });

  describe('participation', () => {
    it('counts a ballot of the roll call, a corrected one included, of the seat votes, with the share beside it', () => {
      const p = makeProfile({ seatVotes: 50, counts: { for: 30, against: 5, abstain: 4, none: 7, declared: 3, corrected: 1 } });
      // 30 + 5 + 4 + 1 recorded; „не гласува“ and a ballot declared afterwards are not in the roll call.
      expect(participation(p)).toEqual({
        text: 'Глас в 40 от 50 сверени гласувания от заседанията, на които е в състава на съвета',
        share: '80%',
      });
    });

    it('gives no share of nothing', () => {
      expect(participation(makeProfile({}))).toEqual({
        text: 'Глас в 0 от 0 сверени гласувания от заседанията, на които е в състава на съвета',
        share: null,
      });
    });
  });

  describe('ballotButtons', () => {
    it('gives the four ballots in order, and a declared or corrected ballot as one count apart', () => {
      const p = makeProfile({ seatVotes: 50, counts: { for: 30, against: 5, abstain: 4, none: 7, declared: 3, corrected: 1 } });
      expect(ballotButtons(p)).toEqual({
        buttons: [
          { ballot: 'for', label: 'За', count: 30 },
          { ballot: 'against', label: 'Против', count: 5 },
          { ballot: 'abstain', label: 'Въздържал се', count: 4 },
          { ballot: 'none', label: 'Не гласува', count: 7 },
        ],
        declared: 4,
      });
    });
  });

  describe('groupStretches', () => {
    it('gives the latest first, „от“ for the group still held at the last sitting', () => {
      const stretches = groupStretches(FILE, [
        { group: 3, from: '2024-02-08', to: '2025-04-10', unsure: false },
        { group: 1, from: '2025-04-24', to: '2026-11-19', unsure: false },
      ]);
      expect(stretches.map((s) => s.label)).toEqual(['Спаси София (от 24.04.2025)', 'ПП–ДБ–Спаси София (08.02.2024 – 10.04.2025)']);
      expect(stretches[0]).toEqual(jasmine.objectContaining({ group: 1, name: 'Спаси София', color: '#F4B42B', unsure: false, when: 'от 24.04.2025' }));
    });

    it('joins stretches of one group and one sureness across a time without a seat, and keeps a change of sureness apart', () => {
      const stretches = groupStretches(FILE, [
        { group: 3, from: '2024-02-08', to: '2024-03-28', unsure: false },
        { group: 2, from: '2024-04-11', to: '2024-05-30', unsure: true },
        { group: 2, from: '2024-06-13', to: '2024-09-12', unsure: false },
        { group: 2, from: '2024-10-10', to: '2026-11-19', unsure: false },
      ]);
      expect(stretches.map((s) => s.label)).toEqual([
        'Независими (от 13.06.2024)',
        'Независими ? (11.04.2024 – 30.05.2024)',
        'ПП–ДБ–Спаси София (08.02.2024 – 28.03.2024)',
      ]);
      expect(stretches.map((s) => s.unsure)).toEqual([false, true, false]);
    });

    it('gives every stretch of one who left the council its end, and one day once', () => {
      const stretches = groupStretches(FILE, [
        { group: 0, from: '2024-02-08', to: '2025-01-16', unsure: false },
        { group: 2, from: '2025-01-30', to: '2025-01-30', unsure: false },
      ]);
      expect(stretches.map((s) => s.label)).toEqual(['Независими (30.01.2025)', 'ГЕРБ–СДС (08.02.2024 – 16.01.2025)']);
    });

    it('gives nothing for no seat', () => {
      expect(groupStretches(FILE, [])).toEqual([]);
    });
  });

  describe('withGroupRows', () => {
    it('gives each group its counts, the share of „заедно“ and how many votes it is of', () => {
      const p = makeProfile({
        groups: [{ group: 1, from: '2024-02-08', to: '2026-11-19', unsure: false }],
        seats: { from: '2024-02-08', to: '2026-11-19' },
        withGroups: [
          { group: 1, own: true, together: votesOf(193), apart: votesOf(26, 'a') },
          { group: 0, own: false, together: votesOf(3), apart: votesOf(9, 'a') },
        ],
      });
      expect(withGroupRows(FILE, p)).toEqual([
        {
          group: 1,
          name: 'Спаси София',
          color: '#F4B42B',
          own: true,
          tag: 'своята група',
          together: 193,
          apart: 26,
          of: 219,
          share: 193 / 219,
          label: '88% от 219',
        },
        { group: 0, name: 'ГЕРБ–СДС', color: '#2563eb', own: false, tag: null, together: 3, apart: 9, of: 12, share: 0.25, label: '25% от 12' },
      ]);
    });

    it('says when an own group was left or joined within the period, and marks the votes outside a group once theirs', () => {
      const p = makeProfile({
        groups: [
          { group: 3, from: '2024-02-08', to: '2024-03-28', unsure: false },
          { group: 2, from: '2024-04-11', to: '2025-05-15', unsure: false },
          { group: 1, from: '2025-06-12', to: '2026-11-19', unsure: false },
        ],
        seats: { from: '2024-02-08', to: '2026-11-19' },
        withGroups: [
          { group: 1, own: true, together: votesOf(20), apart: [] },
          { group: 2, own: true, together: votesOf(20), apart: [] },
          { group: 3, own: true, together: votesOf(84), apart: votesOf(83, 'a') },
          { group: 3, own: false, together: votesOf(10), apart: votesOf(10, 'a') },
        ],
      });
      expect(withGroupRows(FILE, p).map((r) => r.tag)).toEqual([
        'своята група от 12.06.2025',
        'своята група от 11.04.2024 до 15.05.2025',
        'своята група до 28.03.2024',
        'извън групата',
      ]);
    });

    it('gives an own group plainly where it was theirs for the whole period shown', () => {
      const p = makeProfile({
        groups: [
          { group: 3, from: '2024-02-08', to: '2025-04-10', unsure: false },
          { group: 1, from: '2025-04-24', to: '2026-11-19', unsure: false },
        ],
        seats: { from: '2026-01-15', to: '2026-11-19' },
        withGroups: [{ group: 1, own: true, together: votesOf(12), apart: [] }],
      });
      expect(withGroupRows(FILE, p)[0].tag).toBe('своята група');
    });
  });

  describe('percent', () => {
    it('rounds to a whole percent, and gives none of nothing', () => {
      expect(percent(193, 219)).toBe('88%');
      expect(percent(1, 3)).toBe('33%');
      expect(percent(0, 0)).toBeNull();
    });
  });

  describe('pickLine', () => {
    it('says which votes the list shows, and with which group', () => {
      expect(pickLine(26, 'Спаси София', false)).toBe('Показани са 26 гласувания, в които гласът е различен от мнозинството на „Спаси София“.');
      expect(pickLine(193, 'ГЕРБ–СДС', true)).toBe('Показани са 193 гласувания, в които гласът съвпада с мнозинството на „ГЕРБ–СДС“.');
    });

    it('says one vote and no vote in their own words', () => {
      expect(pickLine(1, 'БСП', true)).toBe('Показано е 1 гласуване, в което гласът съвпада с мнозинството на „БСП“.');
      expect(pickLine(0, 'БСП', false)).toBe('Няма показани гласувания, в които гласът е различен от мнозинството на „БСП“.');
    });
  });

  describe('committeeCounts', () => {
    it('gives the three counts in a line', () => {
      expect(committeeCounts({ for: 640, against: 120, abstain: 60 })).toBe('За 640 · Против 120 · Въздържал се 60');
    });
  });

  describe('unreadDeclared', () => {
    const withNotes = (notes: string[]) => ({ notes }) as unknown as Vote;

    it('finds a sentence of one who did not manage to vote and asks for a ballot', () => {
      expect(unreadDeclared(withNotes(['Г-н Ив.Таков и г-жа Ек. Йорданова казват, че не са успели да гласуват и гласовете им да се зачетат „За']))).toBeTrue();
      expect(unreadDeclared(withNotes(['Стефанова казва, че не е успяла да гласува и гласът й да се зачете „За']))).toBeTrue();
      expect(unreadDeclared(withNotes(['казват, че не са успели да гласуват и гласовете им да се зачетат „Въздържал се Не се приема']))).toBeTrue();
    });

    it('leaves out a sentence of one whose ballot the roll call recorded, and a vote with no such sentence', () => {
      expect(unreadDeclared(withNotes(['Г-жа Пл. Терзирадева казва, че е гласувала „Въздържал се“, но гласът й да се зачете „За']))).toBeFalse();
      expect(unreadDeclared(withNotes(['Г-н Ив. Гаков, г-н Н. Велчев казват, че са гласували „Против“, но гласът им да се зачете „За']))).toBeFalse();
      expect(unreadDeclared(withNotes([]))).toBeFalse();
    });
  });
});
