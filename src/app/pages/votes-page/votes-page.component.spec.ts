import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NEVER, type Observable, of, throwError } from 'rxjs';
import type { VotesFile } from '../../services/council-votes/model';
import type { VotesSummary } from '../../services/council-votes/stats';
import { DataService } from '../../services/data.service';
import { VotesPageComponent } from './votes-page.component';

/* What the resolver hands the page: the numbers of the whole term. */
const SUMMARY: VotesSummary = {
  from: { no: 2, date: '2024-02-08' },
  asOf: { no: 72, date: '2026-11-19' },
  protocols: 72,
  groups: [
    { name: 'ГЕРБ–СДС', color: '#2563eb' },
    { name: 'БСП', color: '#dc2626' },
  ],
  audit: { votes: 3, verified: 2, reasons: {}, declared: 0, scanned: 0, checkedByHand: null },
  tiles: { votes: 3144, verified: 2802, contested: 570, failed: 306, sessions: 64 },
  roster: [
    { kind: 'group', heading: 'ГЕРБ–СДС', group: 0, members: [{ name: 'Анна Стойкова', slug: 'anna-stoykova' }] },
    { kind: 'group', heading: 'БСП', group: 1, members: [{ name: 'Борис Бонев', slug: 'boris-bonev' }] },
  ],
  shown: [],
  cohesion: [],
  agreement: [],
  committees: [],
};

/* A file of one sitting: two votes, one of them not verified. */
const FILE: VotesFile = {
  description: 'test',
  from: { no: 15, date: '2024-07-11' },
  asOf: { no: 15, date: '2024-07-11' },
  protocols: 1,
  groups: SUMMARY.groups,
  committees: [{ id: 'economy', label: 'Икономика и собственост' }],
  members: [
    { name: 'Анна Стойкова', slug: 'anna-stoykova' },
    { name: 'Борис Бонев', slug: 'boris-bonev' },
    { name: 'Вили Лилков', slug: 'vili-lilkov' },
  ],
  sessions: [
    {
      id: '2024-07-11-15',
      no: 15,
      date: '2024-07-11',
      protocol: 'https://council.sofia.bg/documents/d/guest/protokol-15',
      scanned: false,
      seats: [
        [0, 0],
        [1, 1],
        [2, 0],
      ],
    },
  ],
  points: [{ session: 0, no: 16, subject: 'Избор на надзорен съвет', committee: 'economy', committeeQuote: 'като водеща' }],
  votes: [
    {
      id: 'v1',
      point: 0,
      kind: 'main',
      outcome: 'Не се приема.',
      result: 'failed',
      announced: [2, 2, 0],
      counted: [2, 1, 0],
      reasons: ['count-mismatch'],
      page: 129,
      quote: 'Резултат',
      ballots: 'faf',
    },
    {
      id: 'v2',
      point: 0,
      kind: 'revote',
      outcome: 'Приема се.',
      result: 'passed',
      announced: [2, 1, 0],
      counted: [2, 1, 0],
      page: 130,
      quote: "Резултат от гласуването: 'за' - 2. Приема се",
      ballots: 'faf',
    },
  ],
  audit: { votes: 2, verified: 1, reasons: { 'count-mismatch': 1 }, declared: 0, scanned: 0, checkedByHand: null },
  check: { '2024': { votes: 1, contested: 1, failed: 0, cohesion: {}, agreement: {} } },
};

/* A file of two sittings, one in 2024 and one in 2025, with `perSession`
   verified votes each: enough rows for more than one page of the list. */
function manyVotes(perSession: number): VotesFile {
  const sessions = ['2024-03-07', '2025-03-13'].map((date, i) => ({
    ...FILE.sessions[0],
    id: `${date}-${i + 5}`,
    no: i + 5,
    date,
  }));
  return {
    ...FILE,
    from: { no: 5, date: sessions[0].date },
    asOf: { no: 6, date: sessions[1].date },
    sessions,
    points: [
      { session: 0, no: 1, subject: 'Точка от 2024' },
      { session: 1, no: 1, subject: 'Точка от 2025' },
    ],
    votes: Array.from({ length: 2 * perSession }, (_, i) => ({
      ...FILE.votes[1],
      id: `m${i}`,
      point: i < perSession ? 0 : 1,
      result: i % 2 ? 'failed' : 'passed',
    })),
    check: {
      '2024': { votes: perSession, contested: perSession, failed: perSession / 2, cohesion: {}, agreement: {} },
      '2025': { votes: perSession, contested: perSession, failed: perSession / 2, cohesion: {}, agreement: {} },
    },
  };
}

describe('VotesPageComponent', () => {
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  let harness: RouterTestingHarness;

  /* Lets the file arrive (after the first render), the address change and the page draw again. */
  async function settle(): Promise<void> {
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  async function open(url: string, data: Observable<VotesFile>): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'glasuvaniya-sos', component: VotesPageComponent, data: { votes: SUMMARY } }], withComponentInputBinding()),
        /* The votes as the test gives them; no portraits. */
        { provide: DataService, useValue: { getData: (file: string) => (file === 'council-votes.json' ? data : of([])) } },
      ],
    });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, VotesPageComponent);
    await settle();
    return harness.routeNativeElement as HTMLElement;
  }

  it('keeps the title, the lead and the numbers when the votes do not load, and says they did not', async () => {
    const el = await open(
      '/glasuvaniya-sos',
      throwError(() => new Error('offline'))
    );
    expect(text(el.querySelector('h1'))).toBe('Гласувания в Столичния общински съвет 2023–2027');
    expect(text(el.querySelector('.pg-lead'))).toBe('Как гласува всеки общински съветник: от протоколите на съвета, февруари 2024 – ноември 2026 г.');
    expect([...el.querySelectorAll('.votes-tile-number')].map(text)).toEqual(['3144', '570', '306', '64']);
    expect(text(el.querySelector('[role="alert"]'))).toBe('Данните не се заредиха. Опитайте отново.');
    expect(el.querySelector('app-votes-list')).toBeNull();
  });

  it('lists the votes once they load, and the numbers follow the file', async () => {
    const el = await open('/glasuvaniya-sos', of(FILE));
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.querySelectorAll('.vl-row').length).toBe(2);
    const rows = [...el.querySelectorAll('.vl-row')].map(text);
    // The newest first: v2, then v1, which is not verified and says why.
    expect(rows[0]).not.toContain('несверено');
    expect(rows[1]).toContain('несверено');
    expect(rows[1]).toContain('списъкът дава 2 „за“, 1 „против“, 0 „въздържали се“, а са обявени 2, 2, 0');
    expect([...el.querySelectorAll('.votes-tile-number')].map(text)).toEqual(['2', '1', '0', '1']);
  });

  it('opens the card of the vote the address names, with the place in the protocol', async () => {
    const el = await open('/glasuvaniya-sos?glasuvane=v2', of(FILE));
    const card = el.querySelector('app-votes-card');
    expect(text(card?.querySelector('.vc-counts') ?? null)).toBe('2 за · 1 против · 0 въздържали се · 0 не гласува');
    const link = card?.querySelector<HTMLAnchorElement>('.vc-ref-link');
    expect(link?.href).toBe('https://council.sofia.bg/documents/d/guest/protokol-15#page=130');
    expect(link?.target).toBe('_blank');
    expect(text(link ?? null)).toContain('Протокол № 15 от 11.07.2024 г., стр. 130');
  });

  it('opens with nothing chosen when the address names nobody and no vote', async () => {
    const el = await open('/glasuvaniya-sos?savetnik=nobody&glasuvane=nothing', of(FILE));
    expect(el.querySelector('app-votes-card')).toBeNull();
    expect(el.querySelector('.votes-member')).toBeNull();
    expect(el.querySelectorAll('.vl-row').length).toBe(2);
  });

  it('shows the votes of the councillor the address names, with their ballot on each row', async () => {
    const el = await open('/glasuvaniya-sos?savetnik=boris-bonev', of(FILE));
    expect(text(el.querySelector('.votes-member'))).toContain('Борис Бонев');
    expect([...el.querySelectorAll('.vl-mine strong')].map(text)).toEqual(['Против', 'Против']);
  });

  it('keeps the rows shown when a card opens and closes', async () => {
    const el = await open('/glasuvaniya-sos', of(manyVotes(60)));
    expect(el.querySelectorAll('.vl-row').length).toBe(50);
    el.querySelector<HTMLButtonElement>('.vl-more-button')?.click();
    await settle();
    expect(el.querySelectorAll('.vl-row').length).toBe(100);
    el.querySelectorAll<HTMLButtonElement>('.vl-row')[80].click();
    await settle();
    expect(el.querySelector('app-votes-card')).not.toBeNull();
    expect(el.querySelectorAll('.vl-row').length).toBe(100);
    expect(el.querySelectorAll('.vl-row')[80].getAttribute('aria-current')).toBe('true');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect(el.querySelector('app-votes-card')).toBeNull();
    expect(el.querySelectorAll('.vl-row').length).toBe(100);
  });

  it('follows the year the address names, in the numbers and in the list', async () => {
    const el = await open('/glasuvaniya-sos?period=2024', of(manyVotes(4)));
    expect(el.querySelector('.segmented-option[aria-pressed="true"]')?.textContent?.trim()).toBe('2024');
    // 4 votes, all contested, 2 failed, 1 sitting.
    expect([...el.querySelectorAll('.votes-tile-number')].map(text)).toEqual(['4', '4', '2', '1']);
    const rows = [...el.querySelectorAll('.vl-row')].map(text);
    expect(rows.length).toBe(4);
    expect(rows.every((row) => row.includes('Точка от 2024'))).toBeTrue();
  });

  it('heads the list „Всички гласувания“ only while nothing narrows it', async () => {
    const el = await open('/glasuvaniya-sos', of(FILE));
    expect(text(el.querySelector('#votes-list-title'))).toBe('Всички гласувания 2');
    el.querySelector<HTMLInputElement>('input[name="neprieti"]')?.click();
    await settle();
    expect(text(el.querySelector('#votes-list-title'))).toBe('Гласувания 0');
  });

  it('offers the councillors of the roster as links, before the votes are here', async () => {
    const el = await open('/glasuvaniya-sos', NEVER);
    expect(el.querySelector('#votes-councillor h2')?.textContent?.trim()).toBe('Изберете съветник');
    const links = [...el.querySelectorAll<HTMLAnchorElement>('a.vcp-person')];
    expect(links.map((a) => text(a.querySelector('.vcp-name')))).toEqual(['Анна Стойкова', 'Борис Бонев']);
    expect(links[1].getAttribute('href')).toBe('/glasuvaniya-sos?savetnik=boris-bonev');
  });

  it('names the chosen councillor and says the votes are coming, until they are here', async () => {
    const el = await open('/glasuvaniya-sos?savetnik=boris-bonev', NEVER);
    expect(text(el.querySelector('.votes-waiting h2'))).toBe('Борис Бонев');
    expect(text(el.querySelector('.votes-waiting .pg-empty'))).toBe('Гласуванията се зареждат…');
    expect(el.querySelector('app-votes-councillor-picker')).toBeNull();
  });

  it('opens the view of the councillor the address names, in place of the picker, and its buttons narrow the list', async () => {
    const el = await open('/glasuvaniya-sos?savetnik=anna-stoykova', of(FILE));
    expect(el.querySelector('app-votes-councillor-picker')).toBeNull();
    expect(text(el.querySelector('app-votes-councillor-view h2'))).toBe('Анна Стойкова');
    expect(text(el.querySelector('#votes-list-title'))).toBe('Гласуванията на Анна Стойкова 2');
    // Only the verified vote is counted: one „за“.
    const za = [...el.querySelectorAll<HTMLButtonElement>('.vcv-ballot')].find((b) => text(b) === 'За 1')!;
    za.click();
    await settle();
    expect(za.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector<HTMLSelectElement>('select[name="glas"]')?.value).toBe('for');
    // As many rows as the count: the unverified vote is in neither.
    expect(el.querySelectorAll('.vl-row').length).toBe(1);
    el.querySelector<HTMLButtonElement>('.vcv-ballot[aria-pressed="true"]')!.click();
    await settle();
    expect(el.querySelector<HTMLSelectElement>('select[name="glas"]')?.value).toBe('');
  });

  it('opens the view of a name pressed in a card, and closes the card', async () => {
    const el = await open('/glasuvaniya-sos?glasuvane=v2', of(FILE));
    const name = [...el.querySelectorAll<HTMLButtonElement>('.vc-name')].find((b) => text(b) === 'Борис Бонев')!;
    name.click();
    await settle();
    expect(el.querySelector('app-votes-card')).toBeNull();
    expect(text(el.querySelector('app-votes-councillor-view h2'))).toBe('Борис Бонев');
  });

  it("lets go of the councillor's filters when going back to all the councillors", async () => {
    const el = await open('/glasuvaniya-sos?savetnik=boris-bonev', of(FILE));
    const select = el.querySelector<HTMLSelectElement>('select[name="glas"]')!;
    select.value = 'against';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(el.querySelectorAll('.vl-row').length).toBe(1);
    el.querySelector<HTMLAnchorElement>('.vcv-back')!.click();
    await settle();
    expect(el.querySelector('app-votes-councillor-picker')).not.toBeNull();
    expect(el.querySelector('select[name="glas"]')).toBeNull();
    expect(text(el.querySelector('#votes-list-title'))).toBe('Всички гласувания 2');
  });

  it('marks „Не гласува*“ where a ballot declared after the roll call has a name nobody could read, and says what the mark means', async () => {
    const file: VotesFile = {
      ...FILE,
      votes: [
        FILE.votes[0],
        {
          ...FILE.votes[1],
          ballots: 'fa-',
          counted: [1, 1, 0],
          announced: [1, 1, 0],
          notes: ['Г-н В. Л. казва, че не е успял да гласува и гласът му да се зачете „За'],
        },
      ],
    };
    const el = await open('/glasuvaniya-sos?savetnik=vili-lilkov', of(file));
    expect([...el.querySelectorAll('.vl-mine strong')].map(text)).toEqual(['Не гласува*', 'За']);
    expect(text(el.querySelector('.vl-star'))).toBe(
      '* В протокола на това гласуване има заявен след гласуването глас, чието име не се чете. Вижте картончето.'
    );
    // Counted nowhere else: the view's „Не гласува“ is the roll call's.
    expect([...el.querySelectorAll('.vcv-ballot')].map(text)).toContain('Не гласува 1');
  });

  it("lets go of a committee chosen in the councillor's view when going back to all the councillors, and keeps one chosen in the list", async () => {
    const el = await open('/glasuvaniya-sos?savetnik=anna-stoykova', of(FILE));
    el.querySelector<HTMLButtonElement>('.vcv-committee')!.click();
    await settle();
    expect(TestBed.inject(Router).url).toContain('komisiya=economy');
    el.querySelector<HTMLAnchorElement>('.vcv-back')!.click();
    await settle();
    expect(TestBed.inject(Router).url).not.toContain('komisiya');

    await harness.navigateByUrl('/glasuvaniya-sos?savetnik=anna-stoykova');
    await settle();
    const select = el.querySelector<HTMLSelectElement>('select[name="komisiya"]')!;
    select.value = 'economy';
    select.dispatchEvent(new Event('change'));
    await settle();
    el.querySelector<HTMLAnchorElement>('.vcv-back')!.click();
    await settle();
    expect(TestBed.inject(Router).url).toContain('komisiya=economy');
  });

  it('offers „различно от своята група“ only to a councillor with a sure seat', async () => {
    const file: VotesFile = {
      ...FILE,
      members: [...FILE.members, { name: 'Антон Бранков', slug: 'anton-brankov' }],
      sessions: [{ ...FILE.sessions[0], seats: [...FILE.sessions[0].seats, [3, 1, 1]] }],
      votes: FILE.votes.map((v) => ({ ...v, ballots: v.ballots + 'f', counted: [v.counted[0] + 1, v.counted[1], v.counted[2]] })),
    };
    let el = await open('/glasuvaniya-sos?savetnik=anton-brankov', of(file));
    expect(el.querySelector('input[name="razlichno"]')).toBeNull();
    await harness.navigateByUrl('/glasuvaniya-sos?savetnik=anna-stoykova');
    await settle();
    el = harness.routeNativeElement as HTMLElement;
    expect(el.querySelector('input[name="razlichno"]')).not.toBeNull();
  });
});
