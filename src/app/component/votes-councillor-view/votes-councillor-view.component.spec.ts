import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { GroupPick } from '../../services/council-votes/councillor';
import { decode, type Votes, type VotesFile, type VotesFileVote } from '../../services/council-votes/model';
import type { CouncillorFilter } from './votes-councillor-view.component';
import { VotesCouncillorViewComponent } from './votes-councillor-view.component';

/* Спаси София: Борис Бонев (0), Гергин Борисов (1), Деян Дечев (2); ГЕРБ–СДС:
   Анна Стойкова (3), Антон Хекимян (4). Twelve contested votes in 2024: in
   nine Спаси София votes „за“ and ГЕРБ–СДС „против“, Бонев with his group;
   in three he votes „против“ against his group's „за“. In 2025 Бонев has no
   seat, and Антон Бранков (5) sits for one sitting, his group unsure. */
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
    page: 1,
    quote: 'Резултат',
    ballots,
    ...extra,
  };
}

const FILE: VotesFile = {
  description: 'test',
  from: { no: 5, date: '2024-03-07' },
  asOf: { no: 30, date: '2025-03-13' },
  protocols: 2,
  groups: [
    { name: 'ГЕРБ–СДС', color: '#2563eb' },
    { name: 'Спаси София', color: '#F4B42B' },
    { name: 'Временен (за Иван Алексиев)', color: '#9ca3af' },
  ],
  committees: [{ id: 'economy', label: 'Икономика и собственост' }],
  members: [
    { name: 'Борис Бонев', fullName: 'Борис Бориславов Бонев', slug: 'boris-bonev' },
    { name: 'Гергин Борисов', fullName: 'Гергин Иванов Борисов', slug: 'gergin-borisov' },
    { name: 'Деян Дечев', fullName: 'Деян Иванов Дечев', slug: 'deyan-dechev' },
    { name: 'Анна Стойкова', fullName: 'Анна Петрова Стойкова', slug: 'anna-stoykova' },
    { name: 'Антон Хекимян', fullName: 'Антон Хекимян Хекимян', slug: 'anton-hekimyan' },
    { name: 'Антон Бранков', slug: 'anton-brankov' },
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
        [2, 1],
        [3, 0],
        [4, 0],
      ],
    },
    {
      id: '2025-03-13-30',
      no: 30,
      date: '2025-03-13',
      protocol: 'https://council.sofia.bg/documents/d/guest/protokol-30',
      scanned: false,
      seats: [
        [1, 1],
        [2, 1],
        [3, 0],
        [4, 0],
        [5, 2, 1],
      ],
    },
  ],
  points: [
    { session: 0, no: 1, subject: 'Бюджет', committee: 'economy' },
    { session: 1, no: 1, subject: 'Друго' },
  ],
  votes: [
    ...Array.from({ length: 9 }, (_, i) => vote(`t${i}`, 0, 'fffaa')),
    ...Array.from({ length: 3 }, (_, i) => vote(`d${i}`, 0, 'affaa', { result: 'failed' })),
    vote('late', 1, 'ffaaf'),
  ],
  audit: { votes: 13, verified: 13, reasons: {}, declared: 0, scanned: 0, checkedByHand: null },
  check: {},
};

describe('VotesCouncillorViewComponent', () => {
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  let votes: Votes;
  let emitted: CouncillorFilter[];

  beforeEach(() => {
    votes = decode(FILE);
    emitted = [];
  });

  function render(inputs: { member: number; period?: string; ballot?: string | null; pick?: GroupPick | null; committee?: string | null }) {
    TestBed.configureTestingModule({ imports: [VotesCouncillorViewComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(VotesCouncillorViewComponent);
    fixture.componentRef.setInput('votes', votes);
    fixture.componentRef.setInput('period', inputs.period ?? 'all');
    fixture.componentRef.setInput('member', inputs.member);
    fixture.componentRef.setInput('ballot', inputs.ballot ?? null);
    fixture.componentRef.setInput('pick', inputs.pick ?? null);
    fixture.componentRef.setInput('committee', inputs.committee ?? null);
    fixture.componentInstance.filter.subscribe((patch) => emitted.push(patch));
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, fixture };
  }

  const button = (el: HTMLElement, label: string) => [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => text(b).startsWith(label)) ?? null;

  it('says only that there is nothing, under the name, for a period without a seat: no number, no bar', () => {
    const { el } = render({ member: 0, period: '2025' });
    expect(text(el.querySelector('h2'))).toBe('Борис Бонев');
    expect(text(el.querySelector('.vcv-nothing'))).toBe('Няма гласувания в този период.');
    expect(text(el.querySelector('.vcv-back'))).toBe('← всички съветници');
    expect(el.querySelector('.vcv-ballots')).toBeNull();
    expect(el.querySelector('.vcv-strip')).toBeNull();
    expect(el.querySelector('.vcv-bar')).toBeNull();
    expect(el.querySelector('.vcv-stretches')).toBeNull();
    expect(el.querySelector('h3')).toBeNull();
    expect(el.textContent).not.toContain('NaN');
    expect(el.textContent).not.toContain('%');
  });

  it('gives the groups with their days, how often they voted, and the four counts', () => {
    const { el } = render({ member: 0 });
    expect([...el.querySelectorAll('.vcv-stretch')].map(text)).toEqual(['Спаси София (07.03.2024)']);
    expect(text(el.querySelector('.vcv-part'))).toBe('Глас в 12 от 12 сверени гласувания от заседанията, на които е в състава на съвета 100%');
    expect([...el.querySelectorAll('.vcv-ballot')].map(text)).toEqual(['За 9', 'Против 3', 'Въздържал се 0', 'Не гласува 0']);
    expect(button(el, 'Въздържал се')?.disabled).toBeTrue();
    expect(el.querySelectorAll('.vcv-strip-part').length).toBe(2);
  });

  it('says what „Не гласува“ is, and what is compared, in plain words', () => {
    const { el } = render({ member: 0 });
    const small = [...el.querySelectorAll('.vcv-small')].map(text);
    expect(small).toContain('Броят се само сверените гласувания. Натиснете бутон, за да останат в списъка по-долу само тези гласувания.');
    expect(small).toContain(
      'Не гласува: в поименния списък на гласуването няма глас. Протоколът не казва дали това е отсъствие от заседанието или от залата, или присъствие без глас.'
    );
    // No ballot was declared after the roll call: no word of it.
    expect(small.some((t) => t.startsWith('Заявено след гласуването'))).toBeFalse();
    expect(small).toContain('Сравнението е върху гласуванията с разделен съвет: в останалите почти всички гласуват еднакво.');
    expect(small).toContain(
      'Заедно: гласът съвпада с този на мнозинството от групата в същото гласуване. Групата има позиция в гласуване, когато в него гласуват поне двама нейни членове.'
    );
  });

  it('sets the ballot of the list with a button, and lets go with a second press', () => {
    const { el, fixture } = render({ member: 0 });
    button(el, 'Против')!.click();
    expect(emitted).toEqual([{ ballot: 'against' }]);
    fixture.componentRef.setInput('ballot', 'against');
    fixture.detectChanges();
    expect(button(el, 'Против')!.getAttribute('aria-pressed')).toBe('true');
    expect(button(el, 'За')!.getAttribute('aria-pressed')).toBe('false');
    button(el, 'Против')!.click();
    expect(emitted[1]).toEqual({ ballot: null });
  });

  it('lists the groups they vote with, their own first, and sets the list to the votes behind a count', () => {
    const { el, fixture } = render({ member: 0 });
    const rows = [...el.querySelectorAll('.vcv-with')];
    expect(rows.map((r) => text(r.querySelector('.vcv-with-name')))).toEqual(['Спаси София своята група', 'ГЕРБ–СДС']);
    expect(text(rows[0].querySelector('.vcv-with-counts'))).toBe('заедно в 9 различно в 3 75% от 12');
    expect(rows[0].querySelector<HTMLElement>('.vcv-bar-fill')!.style.width).toBe('75%');

    button(rows[0] as HTMLElement, 'различно в')!.click();
    const pick = emitted[0].pick!;
    expect(pick.group).toBe(1);
    expect(pick.together).toBeFalse();
    expect([...pick.ids].sort()).toEqual(['d0', 'd1', 'd2']);

    fixture.componentRef.setInput('pick', pick);
    fixture.detectChanges();
    expect(button(rows[0] as HTMLElement, 'различно в')!.getAttribute('aria-pressed')).toBe('true');
    button(rows[0] as HTMLElement, 'различно в')!.click();
    expect(emitted[1]).toEqual({ pick: null });
  });

  it('lets go of a pressed count when the switch changes what the counts are of', () => {
    const { el, fixture } = render({ member: 0 });
    fixture.componentRef.setInput('pick', { group: 1, together: true, ids: new Set(['t0']) });
    fixture.detectChanges();
    button(el, 'всички гласувания')!.click();
    expect(emitted).toEqual([{ pick: null }]);
  });

  it('gives the ballots by committee, and a press on a row sets the list to it', () => {
    const { el } = render({ member: 0 });
    const row = el.querySelector<HTMLButtonElement>('.vcv-committee')!;
    expect(text(row)).toBe('Икономика и собственост За 9 · Против 3 · Въздържал се 0');
    row.click();
    expect(emitted).toEqual([{ committee: 'economy' }]);
  });

  it('says there is too little to compare when no group has ten votes in common', () => {
    const { el } = render({ member: 1, period: '2025' });
    expect(el.querySelector('.vcv-with')).toBeNull();
    expect(text(el.querySelector('.vcv-section .pg-empty'))).toBe('Няма достатъчно общи гласувания за сравнение в този период.');
  });

  it('marks the substitute: initials, the unsure group, that his place is inferred, and no comparison with the groups', () => {
    const { el } = render({ member: 5 });
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('#vcv-groups-title')).toBeNull();
    expect([...el.querySelectorAll('.vcv-stretch')].map(text)).toEqual(['Временен (за Иван Алексиев) ? (от 13.03.2025)']);
    // The „?“ of his stretch, explained by his own sentence.
    expect(text(el.querySelector('.vcv-warn'))).toBe(
      '? Че гласува на мястото на друг съветник, е извод от гласуванията, не от източник. Тези гласове не влизат в числата на групите.'
    );
  });
});
