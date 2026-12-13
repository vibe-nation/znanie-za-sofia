import { convertToParamMap } from '@angular/router';
import { decode, type Votes, type VotesFile, type VotesFileVote } from './model';
import {
  ballotLabel,
  cardSides,
  countsLabel,
  dayLabel,
  filterVotes,
  groupPosition,
  kindLabel,
  listedCommittees,
  type ListFilter,
  monthSpan,
  NO_FILTER,
  pointTitle,
  readParams,
  whereLabel,
  reasonTexts,
  reference,
  resultLabel,
  voteResultLabel,
  SCANNED_NOTE,
  seatOf,
  sittingLabel,
  voteParams,
} from './list';
import { profile } from './stats';

/* A small file by hand: groups A (members 0-2) and B (members 3-5), and an
   independent (member 6) who sits only in the second session. Member 7 is in
   neither session. */
const PROTOCOL = 'https://council.sofia.bg/documents/d/guest/protokol-15';

function vote(id: string, point: number, ballots: string, extra: Partial<VotesFileVote> = {}): VotesFileVote {
  const counted = ['f', 'a', 's'].map((x) => Array.from(ballots).filter((b) => b === x).length);
  return {
    id,
    point,
    kind: 'main',
    outcome: 'Приема се.',
    result: 'passed',
    announced: counted,
    counted,
    page: 10,
    quote: 'Резултат от гласуването',
    ballots,
    ...extra,
  };
}

function makeFile(): VotesFile {
  return {
    description: 'test',
    from: { no: 14, date: '2024-02-08' },
    asOf: { no: 15, date: '2026-11-19' },
    protocols: 2,
    groups: [
      { name: 'ГЕРБ–СДС', color: '#2563eb' },
      { name: 'БСП', color: '#dc2626' },
      { name: 'Независими', color: '#6b7280' },
    ],
    committees: [
      { id: 'economy', label: 'Икономика и собственост' },
      { id: 'transport', label: 'Транспорт' },
    ],
    members: ['Анна Стойкова', 'Антон Хекимян', 'Вили Лилков', 'Борис Бонев', 'Гергин Борисов', 'Деян Дечев', 'Ема Иванова', 'Жоро Жеков'].map((name, i) => ({
      name,
      fullName: `${name} Пълно`,
      slug: `m${i}`,
    })),
    sessions: [
      {
        id: '2024-02-08-14',
        no: 14,
        date: '2024-02-08',
        protocol: 'https://council.sofia.bg/documents/d/guest/protokol-14',
        scanned: false,
        seats: [
          [0, 0],
          [1, 0],
          [2, 0],
          [3, 1],
          [4, 1],
          [5, 1],
        ],
      },
      {
        id: '2024-07-11-15',
        no: 15,
        date: '2024-07-11',
        protocol: PROTOCOL,
        scanned: true,
        seats: [
          [0, 0],
          [1, 0],
          [2, 0],
          [3, 1],
          [4, 1],
          [5, 1, 1],
          [6, 2],
        ],
      },
    ],
    points: [
      { session: 0, no: 3, subject: 'Бюджет на Столична община за 2024 г.', committee: 'economy', committeeQuote: 'комисията по икономика, като водеща' },
      { session: 1, no: 16, subject: 'Избор на надзорен съвет на „Топлофикация София“ ЕАД', committee: 'economy' },
      { session: 1, no: 17, heading: 'СОА24-ВК66-12345/11.07.2024 г.', committee: 'transport' },
    ],
    votes: [
      // 0: session 14, everyone „за“: not contested.
      vote('a1', 0, 'ffffff'),
      // 1: session 14, B against A: contested and failed; Борис (3) with his group.
      vote('a2', 0, 'fffaaa', { result: 'failed', motion: 'Предложение на Борис Бонев за промяна' }),
      // 2: session 15, the Топлофикация revote; Анна (0) against her group.
      vote('b1', 1, 'affaaa-', { kind: 'revote', page: 130, quote: "Резултат от гласуването: 'за' - 31. Приема се" }),
      // 3: session 15, unverified: the list does not give the announced count.
      vote('b2', 1, 'affaaff', { reasons: ['count-mismatch'], announced: [5, 2, null], result: 'failed' }),
      // 4: session 15, point with no subject; declared and corrected ballots.
      vote('c1', 2, 'dcffaa-', {
        kind: 'other',
        counted: [2, 3, 0],
        page: 128,
        printedPage: 126,
        declared: [
          { member: 0, vote: 'f', quote: 'Г-жа А. Стойкова казва, че гласът й да се зачете „За' },
          { member: 1, vote: 's', was: 'a', quote: 'Г-н А. Хекимян казва, че е гласувал „Против“, но да се зачете „Въздържал се' },
        ],
        notes: ['Г-н Б. казва, че гласът му да се зачете „За'],
      }),
    ],
    audit: { votes: 5, verified: 4, reasons: { 'count-mismatch': 1 }, declared: 2, scanned: 3, checkedByHand: null },
    check: { '2024': { votes: 4, contested: 2, failed: 1, cohesion: {}, agreement: {} } },
  };
}

const ids = (list: readonly { id: string }[]) => list.map((v) => v.id);

describe('council votes: the list', () => {
  let votes: Votes;
  const filter = (patch: Partial<ListFilter>) => ids(filterVotes(votes, votes.votes, { ...NO_FILTER, ...patch }));

  beforeEach(() => {
    votes = decode(makeFile());
  });

  it('lists every vote, the newest first, when nothing is set', () => {
    expect(filter({})).toEqual(['c1', 'b2', 'b1', 'a2', 'a1']);
  });

  it('searches the subject, the heading and the motion, blind to case, every word', () => {
    expect(filter({ text: 'ТОПЛОФИКАЦИЯ' })).toEqual(['b2', 'b1']);
    expect(filter({ text: 'бонев' })).toEqual(['a2']);
    expect(filter({ text: 'ВК66' })).toEqual(['c1']);
    expect(filter({ text: 'надзорен  софия' })).toEqual(['b2', 'b1']);
    expect(filter({ text: 'надзорен бюджет' })).toEqual([]);
    expect(filter({ text: '   ' })).toEqual(['c1', 'b2', 'b1', 'a2', 'a1']);
  });

  it('keeps the votes of a committee', () => {
    expect(filter({ committee: 'economy' })).toEqual(['b2', 'b1', 'a2', 'a1']);
    expect(filter({ committee: 'transport' })).toEqual(['c1']);
  });

  it('keeps, of a member, only the votes of the sittings at which they held a seat', () => {
    expect(filter({ member: 6 })).toEqual(['c1', 'b2', 'b1']);
    expect(filter({ member: 7 })).toEqual([]);
  });

  it('keeps the verified votes in which the member cast the ballot asked for', () => {
    // b2, where Анна voted against too, is not verified.
    expect(filter({ member: 0, ballot: 'against' })).toEqual(['b1']);
    expect(filter({ member: 0, ballot: 'declared' })).toEqual(['c1']);
    expect(filter({ member: 6, ballot: 'none' })).toEqual(['c1', 'b1']);
  });

  it('keeps under „declared“ a ballot declared wrong too: both were said after the roll call', () => {
    // Member 1's ballot in c1 is corrected, not declared.
    expect(filter({ member: 1, ballot: 'declared' })).toEqual(['c1']);
    expect(filter({ member: 1, ballot: 'corrected' })).toEqual(['c1']);
  });

  it("lists for a ballot exactly as many votes as the councillor's count of it, an unverified vote in the file", () => {
    const of = votes.votes;
    expect(of.some((v) => !v.verified)).toBeTrue();
    for (const member of [0, 1, 3, 5, 6]) {
      const { counts } = profile(votes, of, member, false);
      for (const ballot of ['for', 'against', 'abstain', 'none'] as const) {
        expect(filter({ member, ballot }).length).withContext(`${member} ${ballot}`).toBe(counts[ballot]);
      }
      expect(filter({ member, ballot: 'declared' }).length)
        .withContext(`${member} declared`)
        .toBe(counts.declared + counts.corrected);
    }
  });

  it('keeps only the verified contested votes, and only the verified failed ones', () => {
    expect(filter({ contestedOnly: true })).toEqual(['c1', 'b1', 'a2']);
    expect(filter({ failedOnly: true })).toEqual(['a2']);
  });

  it('adds the filters up', () => {
    expect(filter({ committee: 'economy', contestedOnly: true })).toEqual(['b1', 'a2']);
    expect(filter({ committee: 'economy', contestedOnly: true, failedOnly: true })).toEqual(['a2']);
    expect(filter({ committee: 'economy', contestedOnly: true, text: 'топлофикация' })).toEqual(['b1']);
    expect(filter({ member: 6, committee: 'economy' })).toEqual(['b2', 'b1']);
  });

  it('keeps the votes where the member voted unlike the majority of their group', () => {
    // Анна is against where ГЕРБ–СДС is for (b1); b2 is unverified and stays out.
    expect(filter({ member: 0, againstOwnGroup: true })).toEqual(['b1']);
    // Борис always went with БСП.
    expect(filter({ member: 3, againstOwnGroup: true })).toEqual([]);
    // The independent has no group to differ from.
    expect(filter({ member: 6, againstOwnGroup: true })).toEqual([]);
    // Деян's seat in session 15 is unsure: no comparison there.
    expect(filter({ member: 5, againstOwnGroup: true })).toEqual([]);
  });

  it('keeps only the votes named, when names are given', () => {
    expect(filter({ ids: new Set(['a1', 'b1']) })).toEqual(['b1', 'a1']);
  });

  it('gives the group of a seat its position only on a verified vote, and never to the independents', () => {
    const [a1, a2, b1, b2] = votes.votes;
    // by the seat: Борис (3) of БСП, Антон (1) and Анна (0) of ГЕРБ–СДС, Ема (6) independent
    expect(groupPosition(votes, a2, 3)).toBe('against');
    expect(groupPosition(votes, b1, 1)).toBe('for');
    expect(groupPosition(votes, b2, 1)).toBeNull();
    expect(groupPosition(votes, b1, 6)).toBeNull();
    // БСП has two sure seats in session 15, both against.
    expect(groupPosition(votes, b1, 3)).toBe('against');
    expect(groupPosition(votes, a1, 0)).toBe('for');
  });

  it('takes one ballot for a group’s position, but never beside the councillor whose own ballot it is', () => {
    // c1: of ГЕРБ–СДС only Вили (2) cast a counting ballot, „за“; Анна's was declared, Антон's corrected.
    const c1 = votes.votes[4];
    expect(groupPosition(votes, c1, 0)).toBe('for');
    expect(groupPosition(votes, c1, 2)).toBeNull();
    // Вили is never „different from his group“ on his own lone ballot
    expect(filter({ member: 2, againstOwnGroup: true })).toEqual([]);
  });

  it('names each kind of vote as the protocol does', () => {
    expect(kindLabel('main')).toBe('Гласуване по основния въпрос');
    expect(kindLabel('revote')).toBe('Прегласуване');
    expect(kindLabel('disputed')).toBe('Оспорено гласуване');
    expect(kindLabel('other')).toBe('Друго гласуване по точката');
  });

  it('names the outcome and the reasons a vote is not verified', () => {
    expect(resultLabel('passed')).toBe('ПРИЕТО');
    expect(resultLabel('failed')).toBe('НЕПРИЕТО');
    expect(resultLabel('unread')).toBe('ИЗХОДЪТ НЕ Е РАЗЧЕТЕН');
    expect(resultLabel('no-quorum')).toBe('НЯМА РЕШЕНИЕ: няма кворум');
    expect(reasonTexts(votes.votes[3])).toEqual(['списъкът дава 4 „за“, 3 „против“, 0 „въздържали се“, а са обявени 5, 2, не се чете']);
    expect(reasonTexts(votes.votes[2])).toEqual([]);
    const other = { ...votes.votes[3], reasons: ['count-unread', 'outcome-unread', 'no-quorum'] as const };
    expect(reasonTexts(other)).toEqual(['обявеният сбор не се чете в протокола', 'изходът не е разчетен от протокола', 'няма взето решение: няма кворум']);
  });

  it('says of a vote on the leading committee’s opinion that „за“ there is no support for the report', () => {
    const opinion = { ...votes.votes[3], reasons: ['opinion-vote'] as const };
    expect(reasonTexts(opinion)).toEqual(['гласувано е становището на водещата комисия, а не самият доклад: „за“ тук е глас за становището, не за доклада']);
  });

  it('labels a vote on the committee’s opinion as such, not as an outcome unread, whatever else it carries', () => {
    const opinion = { ...votes.votes[3], result: 'unread' as const, reasons: ['opinion-vote'] as const };
    expect(voteResultLabel(opinion)).toBe('ГЛАСУВАНО Е СТАНОВИЩЕ НА КОМИСИЯ');
    const both = { ...opinion, reasons: ['outcome-unread', 'opinion-vote'] as const };
    expect(voteResultLabel(both)).toBe('ГЛАСУВАНО Е СТАНОВИЩЕ НА КОМИСИЯ');
    expect(reasonTexts(both).length).toBe(2);
    // A plainly unread vote, and any other, keeps the label of its result.
    expect(voteResultLabel({ ...votes.votes[3], result: 'unread', reasons: ['outcome-unread'] })).toBe('ИЗХОДЪТ НЕ Е РАЗЧЕТЕН');
    expect(voteResultLabel(votes.votes[3])).toBe('НЕПРИЕТО');
    expect(voteResultLabel(votes.votes[2])).toBe('ПРИЕТО');
  });

  it('names a ballot, a declared and a corrected one too', () => {
    const c1 = votes.votes[4];
    expect(ballotLabel(c1, seatOf(votes, c1, 0))).toBe('Заявено след гласуването: За');
    expect(ballotLabel(c1, seatOf(votes, c1, 1))).toBe('По списъка: Против; заявено: Въздържал се');
    expect(ballotLabel(c1, seatOf(votes, c1, 2))).toBe('За');
    expect(ballotLabel(c1, seatOf(votes, c1, 6))).toBe('Не гласува');
    expect(seatOf(votes, c1, 7)).toBe(-1);
  });

  it('keeps a corrected ballot whose recorded side is not known out of the sides, and says the roll call had one', () => {
    const c1 = votes.votes[4];
    const unknown = { ...c1, declared: [c1.declared[0], { member: 1, vote: 'abstain' as const, quote: 'q' }] };
    expect(ballotLabel(unknown, 1)).toBe('Заявено след гласуването: Въздържал се (в списъка има записан глас)');
    const card = cardSides(votes, unknown);
    expect(card.declared.map((d) => [d.name, d.declared, d.recorded])).toEqual([
      ['Анна Стойкова', 'За', false],
      ['Антон Хекимян', 'Въздържал се', true],
    ]);
    expect(card.sides.flatMap((s) => s.groups.flatMap((g) => g.members.map((m) => m.name)))).not.toContain('Антон Хекимян');
  });

  it('puts a corrected ballot on the side the roll call recorded, from `recorded` before `was`', () => {
    const file = makeFile();
    file.votes[4] = {
      ...file.votes[4],
      counted: [3, 2, 0],
      declared: [
        { member: 0, vote: 'f', quote: 'Г-жа А. Стойкова казва, че гласът й да се зачете „За' },
        { member: 1, vote: 's', was: 'a', recorded: 'f', quote: 'Г-н А. Хекимян казва, че е гласувал „Против“' },
      ],
    };
    const decoded = decode(file);
    const c1 = decoded.votes[4];
    expect(ballotLabel(c1, seatOf(decoded, c1, 1))).toBe('По списъка: За; заявено: Въздържал се');
    const card = cardSides(decoded, c1);
    expect(card.sides.map((side) => [side.label, side.count])).toEqual([
      ['За', 3],
      ['Против', 2],
      ['Не гласува', 1],
    ]);
    // Each side adds up to the roll call's count.
    expect(card.sides.slice(0, 2).map((side) => side.count)).toEqual([...c1.counted.slice(0, 2)]);
    expect(card.sides[0].groups[0].members).toEqual([
      jasmine.objectContaining({ name: 'Антон Хекимян', declared: 'Въздържал се', quote: jasmine.stringContaining('Хекимян') }),
      jasmine.objectContaining({ name: 'Вили Лилков' }),
    ]);
    expect(card.declared.map((d) => d.name)).toEqual(['Анна Стойкова']);
  });

  it('points to the page of the protocol', () => {
    const b1 = votes.votes[2];
    const ref = reference(votes, b1);
    expect(ref.link).toBe(`${PROTOCOL}#page=130`);
    expect(ref.label).toBe('Протокол № 15 от 11.07.2024 г., стр. 130');
    expect(ref.quote).toBe("Резултат от гласуването: 'за' - 31. Приема се");
    expect(ref.scanned).toBeTrue();
    expect(reference(votes, votes.votes[0]).scanned).toBeFalse();
    expect(SCANNED_NOTE).toContain('сканиран');
  });

  it('gives both pages where the number printed on the page differs', () => {
    const ref = reference(votes, votes.votes[4]);
    expect(ref.link).toBe(`${PROTOCOL}#page=128`);
    expect(ref.label).toBe('Протокол № 15 от 11.07.2024 г., стр. 126 от протокола (стр. 128 от PDF файла)');
  });

  it('reads the councillor, the committee and the vote from the address', () => {
    expect(readParams(votes, convertToParamMap({ savetnik: 'm3', komisiya: 'transport', glasuvane: 'b1', str: '130' }))).toEqual({
      member: 3,
      committee: 'transport',
      category: null,
      vote: votes.votes[2],
      stale: false,
    });
  });

  it('reads nothing from an address that names nobody, and does not throw', () => {
    expect(readParams(votes, convertToParamMap({ savetnik: 'nobody', komisiya: 'nothing', glasuvane: 'nothing' }))).toEqual({
      member: null,
      committee: null,
      category: null,
      vote: null,
      stale: false,
    });
    expect(readParams(votes, convertToParamMap({}))).toEqual({ member: null, committee: null, category: null, vote: null, stale: false });
  });

  /* Point 0 is under „Бюджет“, point 1 under „Избор“ and, by another tree, under „Топлофикация София“. */
  function withCategories(): Votes {
    const file = makeFile();
    file.categories = [
      { id: 'predmet', label: 'По предмет' },
      { id: 'predmet-finansi', label: 'Финанси и бюджет', parent: 0 },
      { id: 'predmet-finansi-byudzhet', label: 'Бюджет', parent: 1 },
      { id: 'vid', label: 'По вид на решението' },
      { id: 'vid-izbor', label: 'Избор и назначение', parent: 3 },
      { id: 'druzhestvo', label: 'По дружество' },
      { id: 'druzhestvo-obshtinski', label: 'Общински дружества', parent: 5 },
      { id: 'druzhestvo-obshtinski-toplofikacia', label: 'Топлофикация София', parent: 6 },
    ];
    file.points[0].tags = [2];
    file.points[1].tags = [4, 7];
    return decode(file);
  }

  it('keeps the votes of the points in a category or under it', () => {
    const sorted = withCategories();
    const of = (category: number) => ids(filterVotes(sorted, sorted.votes, { ...NO_FILTER, category }));
    expect(of(2)).toEqual(['a2', 'a1']);
    // a branch holds what is under its leaves
    expect(of(1)).toEqual(['a2', 'a1']);
    expect(of(6)).toEqual(['b2', 'b1']);
    expect(of(4)).toEqual(['b2', 'b1']);
    // with the other filters, as each of them
    expect(ids(filterVotes(sorted, sorted.votes, { ...NO_FILTER, category: 4, member: 0, ballot: 'against' }))).toEqual(['b1']);
  });

  it('reads from the address a category under one of the trees, and nothing from a tree itself or an unknown name', () => {
    const sorted = withCategories();
    const read = (kategoriya: string) => readParams(sorted, convertToParamMap({ kategoriya })).category;
    expect(read('predmet-finansi-byudzhet')).toBe(2);
    expect(read('druzhestvo-obshtinski')).toBe(6);
    expect(read('predmet')).toBeNull();
    expect(read('nothing')).toBeNull();
    // a file without categories: nothing to choose, and no error
    expect(readParams(votes, convertToParamMap({ kategoriya: 'predmet-finansi' })).category).toBeNull();
  });

  it('writes the page of a vote into its address beside the id', () => {
    expect(voteParams(votes.votes[2])).toEqual({ glasuvane: 'b1', str: 130 });
  });

  it('opens a vote whose page is the one its address gives, and no other: a parser change renumbers votes', () => {
    const read = (glasuvane: string, str?: string) => readParams(votes, convertToParamMap(str === undefined ? { glasuvane } : { glasuvane, str }));
    expect(read('b1', '130')).toEqual(jasmine.objectContaining({ vote: votes.votes[2], stale: false }));
    // The id now names a vote on another page, or no vote at all: the link was made from older data.
    expect(read('b1', '129')).toEqual(jasmine.objectContaining({ vote: null, stale: true }));
    expect(read('b9', '130')).toEqual(jasmine.objectContaining({ vote: null, stale: true }));
    // Without the page (no such link is public yet) the id alone opens the vote, as before.
    expect(read('b1')).toEqual(jasmine.objectContaining({ vote: votes.votes[2], stale: false }));
  });

  it('accepts from the address only a committee the list can show: one that led a point with a vote', () => {
    const file = makeFile();
    file.committees.push({ id: 'ethics', label: 'Етика' });
    const withEthics = decode(file);
    expect(listedCommittees(withEthics).map((c) => c.id)).toEqual(['economy', 'transport']);
    expect(readParams(withEthics, convertToParamMap({ komisiya: 'ethics' })).committee).toBeNull();
    expect(readParams(withEthics, convertToParamMap({ komisiya: 'economy' })).committee).toBe('economy');
  });

  it('titles a vote by its subject, or by the point and its heading', () => {
    expect(pointTitle(votes, votes.votes[2])).toEqual({ title: 'Избор на надзорен съвет на „Топлофикация София“ ЕАД' });
    expect(pointTitle(votes, votes.votes[4])).toEqual({ title: 'Точка 17', heading: 'СОА24-ВК66-12345/11.07.2024 г.' });
    expect(countsLabel(votes.votes[2])).toBe('2 за · 4 против · 0 въздържали се');
  });

  it('names the agenda and the procedure, point 0, in words, never „т. 0“', () => {
    const file = makeFile();
    file.points[0].no = 0;
    const agenda = decode(file);
    expect(whereLabel(agenda, agenda.votes[0])).toBe('08.02.2024 · Заседание № 14 · дневен ред и процедура');
    expect(sittingLabel(agenda, agenda.votes[0])).toBe('Заседание № 14 от 08.02.2024 г., дневен ред и процедура');
    expect(sittingLabel(votes, votes.votes[4])).toBe('Заседание № 15 от 11.07.2024 г., точка 17');
    delete file.points[2].no;
    const unnumbered = decode(file);
    expect(sittingLabel(unnumbered, unnumbered.votes[4])).toBe('Заседание № 15 от 11.07.2024 г.');
  });

  it('gives a point whose number did not read no „т. …“, and its heading for a title', () => {
    expect(whereLabel(votes, votes.votes[4])).toBe('11.07.2024 · Заседание № 15 · т. 17');
    const file = makeFile();
    delete file.points[2].no;
    const unnumbered = decode(file);
    expect(whereLabel(unnumbered, unnumbered.votes[4])).toBe('11.07.2024 · Заседание № 15');
    expect(pointTitle(unnumbered, unnumbered.votes[4])).toEqual({ title: 'СОА24-ВК66-12345/11.07.2024 г.' });
    delete file.points[2].heading;
    expect(pointTitle(decode(file), unnumbered.votes[4])).toEqual({ title: 'Точка от дневния ред' });
    expect(JSON.stringify([whereLabel(unnumbered, unnumbered.votes[4]), pointTitle(unnumbered, unnumbered.votes[4])])).not.toContain('undefined');
  });

  it('writes the days and the months as the page does', () => {
    expect(dayLabel('2024-07-11')).toBe('11.07.2024');
    expect(monthSpan('2024-02-08', '2026-11-19')).toBe('февруари 2024 – ноември 2026 г.');
  });

  it('splits a vote into sides, by group in the file’s order, the declared apart', () => {
    const c1 = votes.votes[4];
    const card = cardSides(votes, c1);
    expect(card.sides.map((s) => [s.ballot, s.count])).toEqual([
      ['for', 2],
      ['against', 3],
      ['none', 1],
    ]);
    const against = card.sides[1];
    expect(against.groups.map((g) => g.name)).toEqual(['ГЕРБ–СДС', 'БСП']);
    expect(against.groups[0].members).toEqual([
      jasmine.objectContaining({ member: 1, name: 'Антон Хекимян', declared: 'Въздържал се', quote: jasmine.stringContaining('Хекимян') }),
    ]);
    // Деян's seat is unsure.
    expect(against.groups[1].members.map((m) => [m.name, m.unsure])).toEqual([
      ['Гергин Борисов', false],
      ['Деян Дечев', true],
    ]);
    expect(card.declared).toEqual([jasmine.objectContaining({ member: 0, name: 'Анна Стойкова', group: 'ГЕРБ–СДС', declared: 'За', recorded: false })]);
    expect(card.notes).toEqual(['Г-н Б. казва, че гласът му да се зачете „За']);
    expect(cardSides(votes, votes.votes[2]).sides.map((s) => s.label)).toEqual(['За', 'Против', 'Не гласува']);
  });
});
