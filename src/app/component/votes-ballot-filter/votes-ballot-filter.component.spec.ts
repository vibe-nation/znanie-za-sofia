import { TestBed } from '@angular/core/testing';
import type { Ballot } from '../../services/council-votes/model';
import { decode, type Votes, type VotesFile, type VotesFileVote } from '../../services/council-votes/model';
import { VotesBallotFilterComponent } from './votes-ballot-filter.component';

/* Спаси София: Борис Бонев (0), Гергин Борисов (1); ГЕРБ–СДС: Анна
   Стойкова (2). Бонев votes „за“ four times, „против“ twice, and once casts
   no ballot; the last vote is not verified and counts nowhere. */
function vote(id: string, ballots: string, extra: Partial<VotesFileVote> = {}): VotesFileVote {
  const counted = ['f', 'a', 's'].map((x) => Array.from(ballots).filter((b) => b === x).length);
  return { id, point: 0, kind: 'main', outcome: 'Приема се.', result: 'passed', announced: counted, counted, page: 1, quote: 'Резултат', ballots, ...extra };
}

const FILE: VotesFile = {
  description: 'test',
  from: { no: 5, date: '2024-03-07' },
  asOf: { no: 5, date: '2024-03-07' },
  protocols: 1,
  groups: [
    { name: 'ГЕРБ–СДС', color: '#2563eb' },
    { name: 'Спаси София', color: '#F4B42B' },
  ],
  committees: [],
  members: [
    { name: 'Борис Бонев', fullName: 'Борис Бориславов Бонев', slug: 'boris-bonev' },
    { name: 'Гергин Борисов', fullName: 'Гергин Иванов Борисов', slug: 'gergin-borisov' },
    { name: 'Анна Стойкова', fullName: 'Анна Петрова Стойкова', slug: 'anna-stoykova' },
  ],
  sessions: [
    {
      id: '2024-03-07-5',
      no: 5,
      date: '2024-03-07',
      protocol: 'https://council.sofia.bg/documents/d/guest/protokol-5',
      scanned: false,
      seats: [
        [0, 1],
        [1, 1],
        [2, 0],
      ],
    },
  ],
  /* The votes „против“ are on a point of its own, which is the only one in a category. */
  categories: [
    { id: 'predmet', label: 'По предмет' },
    { id: 'predmet-sport', label: 'Спорт', parent: 0 },
  ],
  points: [
    { session: 0, no: 1, subject: 'Бюджет' },
    { session: 0, no: 2, subject: 'Спорт', tags: [1] },
  ],
  votes: [
    ...Array.from({ length: 4 }, (_, i) => vote(`f${i}`, 'ffa')),
    ...Array.from({ length: 2 }, (_, i) => vote(`a${i}`, 'afa', { point: 1 })),
    vote('n0', '-fa'),
    vote('x0', 'aff', { reasons: ['count-mismatch'] }),
  ],
  audit: { votes: 8, verified: 7, reasons: { 'count-mismatch': 1 }, declared: 0, scanned: 0, checkedByHand: null },
  check: {},
};

describe('VotesBallotFilterComponent', () => {
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  let votes: Votes;
  let emitted: (Ballot | null)[];

  beforeEach(() => {
    votes = decode(FILE);
    emitted = [];
  });

  function render(ballot: Ballot | null = null, category: number | null = null) {
    TestBed.configureTestingModule({ imports: [VotesBallotFilterComponent] });
    const fixture = TestBed.createComponent(VotesBallotFilterComponent);
    fixture.componentRef.setInput('votes', votes);
    fixture.componentRef.setInput('period', 'all');
    fixture.componentRef.setInput('member', 0);
    fixture.componentRef.setInput('ballot', ballot);
    fixture.componentRef.setInput('category', category);
    fixture.componentInstance.ballotChange.subscribe((b) => emitted.push(b));
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, fixture };
  }

  const button = (el: HTMLElement, label: string) => [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => text(b).startsWith(label)) ?? null;

  it('counts the verified votes by ballot, with a strip of their shares, and a count of none cannot be pressed', () => {
    const { el } = render();
    expect([...el.querySelectorAll('.vbf-ballot')].map(text)).toEqual(['За 4', 'Против 2', 'Въздържал се 0', 'Не гласува 1']);
    expect(button(el, 'Въздържал се')?.disabled).toBeTrue();
    expect(el.querySelectorAll('.vbf-strip-part').length).toBe(3);
  });

  it('says what is counted and what „Не гласува“ is, and nothing of declared ballots where there are none', () => {
    const { el } = render();
    const small = [...el.querySelectorAll('.vbf-small')].map(text);
    expect(small).toContain('Броят се само сверените гласувания. Натиснете бутон, за да останат в списъка само тези гласувания.');
    expect(small).toContain(
      'Не гласува: в поименния списък на гласуването няма глас. Протоколът не казва дали това е отсъствие от заседанието или от залата, или присъствие без глас.'
    );
    expect(small.some((t) => t.startsWith('Заявено след гласуването'))).toBeFalse();
  });

  it('asks for the ballot pressed, shows it pressed, and lets go with a second press', () => {
    const { el, fixture } = render();
    button(el, 'Против')!.click();
    expect(emitted).toEqual(['against']);
    fixture.componentRef.setInput('ballot', 'against');
    fixture.detectChanges();
    expect(button(el, 'Против')!.getAttribute('aria-pressed')).toBe('true');
    expect(button(el, 'За')!.getAttribute('aria-pressed')).toBe('false');
    button(el, 'Против')!.click();
    expect(emitted[1]).toBeNull();
  });

  it('counts within the category the list is narrowed to, a branch with what is under it, and says so', () => {
    for (const category of [1, 0]) {
      const { el } = render(null, category);
      expect([...el.querySelectorAll('.vbf-ballot')].map(text)).toEqual(['За 0', 'Против 2', 'Въздържал се 0', 'Не гласува 0']);
      expect(text(el.querySelector('.vbf-category'))).toBe('Броят се гласуванията от избраната категория.');
      TestBed.resetTestingModule();
    }
  });

  it('says nothing of a category while none is chosen', () => {
    expect(render().el.querySelector('.vbf-category')).toBeNull();
  });
});
