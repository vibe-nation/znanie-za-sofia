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
  shown: [0, 1],
  table: [0, 1],
  agreement: [{ a: 0, b: 1, share: 0.5, votes: 20 }],
  committees: [
    {
      id: 'economy',
      label: 'Икономика и собственост',
      reports: 12,
      passed: 10,
      groups: [
        { group: 0, supported: 9, of: 12 },
        { group: 1, supported: 2, of: 3 },
      ],
    },
  ],
  independents: [
    {
      member: 2,
      name: 'Вили Лилков',
      slug: 'vili-lilkov',
      from: '2025-06-12',
      to: '2026-11-19',
      groups: [
        { group: 0, together: 15, apart: 5 },
        { group: 1, together: 2, apart: 1 },
      ],
    },
  ],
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

  it('prints the chairman’s words in the card, whole and in quotes, above the place in the protocol', async () => {
    const long = 'Г-н Б. Бонев казва, че не е успял да гласува и гласът му да се зачете „За“. '.repeat(6) + 'Ие се приема предложението.';
    const el = await open('/glasuvaniya-sos?glasuvane=v2', of({ ...FILE, votes: [FILE.votes[0], { ...FILE.votes[1], outcome: long }] }));
    const card = el.querySelector('app-votes-card')!;
    const block = card.querySelector('.vc-words')!;
    expect(text(block.querySelector('h3'))).toBe('Думите на председателя');
    expect(text(block.querySelector('.vc-quote'))).toBe(`„${long.trim()}“`);
    const blocks = [...card.querySelectorAll('.vc-block')];
    expect(blocks.indexOf(block)).toBe(blocks.indexOf(card.querySelector('.vc-ref')!) - 1);
  });

  it('opens a vote from a link whose page is the vote’s, and writes the page into the address of a vote opened', async () => {
    const el = await open('/glasuvaniya-sos?glasuvane=v2&str=130', of(FILE));
    expect(el.querySelector('app-votes-card')).not.toBeNull();
    expect(el.querySelector('.votes-stale')).toBeNull();
    el.querySelectorAll<HTMLButtonElement>('.vl-row')[1].click();
    await settle();
    expect(TestBed.inject(Router).url).toContain('glasuvane=v1&str=129');
  });

  it('opens no vote from a link made from older data, and says so over the list', async () => {
    const stale = 'Връзката е към гласуване от по-стара версия на данните. Потърсете го в списъка по тема.';
    // v2 is now on page 130: a link to it with page 129 was made before the votes were renumbered
    let el = await open('/glasuvaniya-sos?glasuvane=v2&str=129', of(FILE));
    expect(el.querySelector('app-votes-card')).toBeNull();
    expect(text(el.querySelector('.votes-stale'))).toBe(stale);
    expect(el.querySelectorAll('.vl-row').length).toBe(2);
    TestBed.resetTestingModule();
    el = await open('/glasuvaniya-sos?glasuvane=v7&str=130', of(FILE));
    expect(el.querySelector('app-votes-card')).toBeNull();
    expect(text(el.querySelector('.votes-stale'))).toBe(stale);
  });

  it('moves the focus to the card’s heading when a row opens it, and back to the row when it closes', async () => {
    const el = await open('/glasuvaniya-sos', of(FILE));
    const row = () => el.querySelectorAll<HTMLButtonElement>('.vl-row')[1];
    row().focus();
    row().click();
    await settle();
    await settle();
    const heading = el.querySelector<HTMLElement>('app-votes-card h2')!;
    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(heading);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    await settle();
    expect(el.querySelector('app-votes-card')).toBeNull();
    expect(document.activeElement).toBe(row());
    // The same with the panel's close button.
    row().click();
    await settle();
    await settle();
    el.querySelector<HTMLButtonElement>('.side-panel-close')!.click();
    await settle();
    await settle();
    expect(document.activeElement).toBe(row());
  });

  it('explains the „?“ after a name in a line under the sides, only where some name has it', async () => {
    let el = await open('/glasuvaniya-sos?glasuvane=v2', of(FILE));
    expect(el.querySelector('.vc-unsure-note')).toBeNull();
    TestBed.resetTestingModule();
    const file: VotesFile = {
      ...FILE,
      sessions: [
        {
          ...FILE.sessions[0],
          seats: [
            [0, 0],
            [1, 1, 1],
            [2, 0],
          ],
        },
      ],
    };
    el = await open('/glasuvaniya-sos?glasuvane=v2', of(file));
    expect(text(el.querySelector('app-votes-card .vc-unsure-note'))).toBe('? Групата на това място не е потвърдена с датиран източник.');
  });

  it('counts in the last tile the sittings with a vote on the page', async () => {
    const el = await open('/glasuvaniya-sos', NEVER);
    expect([...el.querySelectorAll('.votes-tile dt')].map(text)[3]).toBe('заседания с гласувания на страницата');
  });

  it('labels a vote on the committee’s opinion so in its row and its card, in the quiet style of an unread outcome', async () => {
    const file: VotesFile = {
      ...FILE,
      votes: [FILE.votes[0], { ...FILE.votes[1], result: 'unread', reasons: ['opinion-vote'], outcome: 'Не се приема становището на водещата комисия.' }],
    };
    const el = await open('/glasuvaniya-sos?glasuvane=v2', of(file));
    const label = 'ГЛАСУВАНО Е СТАНОВИЩЕ НА КОМИСИЯ';
    const row = el.querySelector('.vl-row .vl-result')!;
    expect(text(row)).toBe(label);
    expect(row.classList).not.toContain('is-passed');
    expect(row.classList).not.toContain('is-failed');
    const card = el.querySelector('app-votes-card .vc-result')!;
    expect(text(card)).toBe(label);
    expect(card.classList).not.toContain('is-passed');
    expect(card.classList).not.toContain('is-failed');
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

  it('opens the view of the councillor the address names, in place of the picker, and the ballots over the list narrow it', async () => {
    const el = await open('/glasuvaniya-sos?savetnik=anna-stoykova', of(FILE));
    expect(el.querySelector('app-votes-councillor-picker')).toBeNull();
    expect(text(el.querySelector('app-votes-councillor-view h2'))).toBe('Анна Стойкова');
    expect(text(el.querySelector('#votes-list-title'))).toBe('Гласуванията на Анна Стойкова 2');
    // Only the verified vote is counted: one „за“.
    // The buttons are in the list's section, not in the view above it.
    expect(el.querySelector('app-votes-councillor-view .vbf-ballot')).toBeNull();
    const za = [...el.querySelectorAll<HTMLButtonElement>('#votes-list .vbf-ballot')].find((b) => text(b) === 'За 1')!;
    const part = text(el.querySelector('.vcv-part'));
    za.click();
    await settle();
    expect(za.getAttribute('aria-pressed')).toBe('true');
    // As many rows as the count: the unverified vote is in neither.
    expect(el.querySelectorAll('.vl-row').length).toBe(1);
    // The view's numbers stay over all the ballots.
    expect(text(el.querySelector('.vcv-part'))).toBe(part);
    za.click();
    await settle();
    expect(za.getAttribute('aria-pressed')).toBe('false');
    expect(el.querySelectorAll('.vl-row').length).toBe(2);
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
    [...el.querySelectorAll<HTMLButtonElement>('.vbf-ballot')].find((b) => text(b).startsWith('Против'))!.click();
    await settle();
    expect(el.querySelectorAll('.vl-row').length).toBe(1);
    el.querySelector<HTMLAnchorElement>('.vcv-back')!.click();
    await settle();
    expect(el.querySelector('app-votes-councillor-picker')).not.toBeNull();
    expect(el.querySelector('.vbf-ballot')).toBeNull();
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
    // Counted nowhere else: the list's „Не гласува“ is the roll call's.
    expect([...el.querySelectorAll('.vbf-ballot')].map(text)).toContain('Не гласува 1');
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

  it('draws the group tables, the committees and the way the numbers were counted from the summary, before the votes are here', async () => {
    const el = await open('/glasuvaniya-sos', NEVER);
    const cells = [...el.querySelectorAll('app-votes-group-tables tbody:first-of-type td')].map(text);
    expect(cells).toEqual(['', '50% от 20', '50% от 20', '']);
    // The independents of the whole term, from the summary: the build writes them into the table.
    const person = el.querySelectorAll('app-votes-group-tables .vgt-people tr')[1];
    expect(text(person.querySelector('th'))).toBe('Вили Лилков от 12.06.2025');
    expect([...person.querySelectorAll('td')].map(text)).toEqual(['75% от 20', '–']);
    expect(el.querySelector('.vgt-unity-row')).toBeNull();
    const row = el.querySelector('app-votes-committee-table tbody tr');
    expect([...(row?.querySelectorAll('th, td') ?? [])].map(text)).toEqual(['Икономика и собственост', '12', '10 · 83%', '75% от 12', '3 доклада']);
    // The cut by a divided council needs the votes themselves.
    expect([...el.querySelectorAll<HTMLButtonElement>('app-votes-committee-table .segmented-option')].every((b) => b.disabled)).toBeTrue();
    const method = el.querySelector('app-fold-text');
    expect(text(method?.querySelector('h2') ?? null)).toBe('Как са изчислени числата');
    // The fold's word joiner, which keeps a source's chip on the last line, is no text.
    const paragraphs = [...(method?.querySelectorAll('.fold-text') ?? [])].map((p) => text(p).replace(/\u2060/g, ''));
    expect(paragraphs[0]).toContain('Гласуванията са взети от протоколите');
    expect(paragraphs[paragraphs.length - 1]).toBe('Данни до протокол № 72 от 19.11.2026 г.');
  });

  it('draws the tables of the period from the votes once they are here, and leaves out a year the summary does not cover until then', async () => {
    let el = await open('/glasuvaniya-sos?period=2024', NEVER);
    expect(text(el.querySelector('app-votes-group-tables .pg-empty'))).toBe('Таблиците се зареждат…');
    expect(text(el.querySelector('app-votes-committee-table .pg-empty'))).toBe('Таблицата се зарежда…');
    TestBed.resetTestingModule();
    el = await open('/glasuvaniya-sos?period=2024', of(FILE));
    // One sitting, a group of two members and one of one: both are groups, headed alike, with one vote in common.
    expect(el.querySelector('app-votes-group-tables .pg-empty')).toBeNull();
    expect([...el.querySelectorAll('app-votes-group-tables thead th')].map(text)).toEqual(['ГЕРБ–СДС', 'БСП']);
    expect([...el.querySelectorAll('app-votes-group-tables tbody td')].map(text)).toEqual(['', '–', '–', '']);
    expect([...el.querySelectorAll('app-votes-committee-table thead th')].map(text)).toEqual(['Комисия', 'доклади', 'приети', 'ГЕРБ–СДС', 'БСП']);
    // The revote decides the point, and it is verified: one report, adopted; Борис alone of БСП voted on it.
    const row = el.querySelector('app-votes-committee-table tbody tr');
    expect([...(row?.querySelectorAll('td') ?? [])].map(text)).toEqual(['1', '1 · 100%', '1 доклад', '1 доклад']);
  });

  it('compares the independents of the period, from the votes, and opens the view of one pressed', async () => {
    const file: VotesFile = {
      ...FILE,
      groups: [...SUMMARY.groups, { name: 'Независими', color: '#6b7280' }],
      members: [...FILE.members, { name: 'Галя Георгиева', slug: 'galya-georgieva' }, { name: 'Дамян Дамянов', slug: 'damyan-damyanov' }],
      sessions: [
        {
          ...FILE.sessions[0],
          seats: [
            [0, 0],
            [1, 1],
            [2, 0],
            [3, 1],
            [4, 2],
          ],
        },
      ],
      // ГЕРБ–СДС for, БСП against, Дамян for: a divided council, ten times
      votes: Array.from({ length: 10 }, (_, i) => ({
        ...FILE.votes[1],
        id: `i${i}`,
        result: 'failed',
        announced: [3, 2, 0],
        counted: [3, 2, 0],
        ballots: 'fafaf',
      })),
    };
    const el = await open('/glasuvaniya-sos?period=2024', of(file));
    const people = [...el.querySelectorAll('app-votes-group-tables .vgt-people tr')];
    expect(people.length).toBe(2);
    expect(text(people[1].querySelector('th'))).toBe('Дамян Дамянов от 11.07.2024');
    expect([...people[1].querySelectorAll('td')].map(text)).toEqual(['100% от 10', '0% от 10', '']);
    // „Независими“ as a whole, last among the groups: Дамян's majority, with ГЕРБ–СДС in all ten
    const groupRows = [...el.querySelectorAll('app-votes-group-tables tbody:first-of-type tr')];
    expect(groupRows.map((r) => text(r.querySelector('th')))).toEqual(['ГЕРБ–СДС', 'БСП', 'Независими']);
    expect([...groupRows[2].querySelectorAll('td')].map(text)).toEqual(['100% от 10', '0% от 10', '']);
    people[1].querySelector<HTMLAnchorElement>('th a')!.click();
    await settle();
    expect(TestBed.inject(Router).url).toContain('savetnik=damyan-damyanov');
    expect(TestBed.inject(Router).url).toContain('period=2024');
    expect(el.querySelector('app-votes-councillor-view')).not.toBeNull();
  });

  it('shows the votes of a committee pressed in its table, marks its row, and lets go on a second press', async () => {
    const el = await open(
      '/glasuvaniya-sos',
      of({
        ...FILE,
        points: [{ ...FILE.points[0] }, { session: 0, no: 17, subject: 'Друго' }],
        votes: [...FILE.votes, { ...FILE.votes[1], id: 'v3', point: 1 }],
      })
    );
    expect(el.querySelectorAll('.vl-row').length).toBe(3);
    const list = el.querySelector('#votes-list')!;
    const scrolled = spyOn(list, 'scrollIntoView');
    const button = () => el.querySelector<HTMLButtonElement>('app-votes-committee-table tbody th button')!;
    button().click();
    await settle();
    // The page goes to the list the press narrowed.
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(Router).url).toContain('komisiya=economy');
    expect(el.querySelector<HTMLSelectElement>('select[name="komisiya"]')?.value).toBe('economy');
    expect(el.querySelectorAll('.vl-row').length).toBe(2);
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('app-votes-committee-table tbody tr')?.classList).toContain('is-picked');
    button().click();
    await settle();
    expect(TestBed.inject(Router).url).not.toContain('komisiya');
    expect(el.querySelectorAll('.vl-row').length).toBe(3);
  });

  it('cuts the committees to the reports with a divided council once the votes are here', async () => {
    const el = await open('/glasuvaniya-sos', of(FILE));
    const options = () => [...el.querySelectorAll<HTMLButtonElement>('app-votes-committee-table .segmented-option')];
    expect(options().some((b) => b.disabled)).toBeFalse();
    // 2 за, 1 против: a third did not support it, a divided council.
    options()[1].click();
    await settle();
    expect(options()[1].getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelectorAll('app-votes-committee-table tbody tr').length).toBe(1);
  });

  it("turns on the list's „само с разделен съвет“ when a committee is pressed while the table shows only those reports", async () => {
    const el = await open('/glasuvaniya-sos', of(FILE));
    const check = () => el.querySelector<HTMLInputElement>('input[name="razdelen"]')!;
    // With all the reports, the list is left as it is.
    el.querySelector<HTMLButtonElement>('app-votes-committee-table tbody th button')!.click();
    await settle();
    expect(check().checked).toBeFalse();
    el.querySelector<HTMLButtonElement>('app-votes-committee-table tbody th button')!.click();
    await settle();
    el.querySelectorAll<HTMLButtonElement>('app-votes-committee-table .segmented-option')[1].click();
    await settle();
    el.querySelector<HTMLButtonElement>('app-votes-committee-table tbody th button')!.click();
    await settle();
    expect(check().checked).toBeTrue();
    // v1 is not verified, and so not with a divided council: v2 alone.
    expect(el.querySelectorAll('.vl-row').length).toBe(1);
  });

  it('says nothing is coming when the votes failed to load and a year is asked for, and leaves the error to the list', async () => {
    const el = await open(
      '/glasuvaniya-sos?period=2024',
      throwError(() => new Error('offline'))
    );
    expect(text(el.querySelector('app-votes-group-tables'))).not.toContain('зареждат');
    expect(text(el.querySelector('app-votes-committee-table'))).not.toContain('зарежда');
    expect(text(el.querySelector('[role="alert"]'))).toBe('Данните не се заредиха. Опитайте отново.');
  });

  it("leaves the tables of the groups and the committees out of a councillor's view", async () => {
    const el = await open('/glasuvaniya-sos?savetnik=anna-stoykova', of(FILE));
    expect(el.querySelector('app-votes-group-tables')).toBeNull();
    expect(el.querySelector('app-votes-committee-table')).toBeNull();
    expect(el.querySelector('app-fold-text')).not.toBeNull();
  });

  /* The file of two sittings, sorted: the point of 2024 is a sale of property, that of 2025 is sport. */
  function sorted(perSession: number): VotesFile {
    const file = manyVotes(perSession);
    file.categories = [
      { id: 'predmet', label: 'По предмет' },
      { id: 'predmet-imoti', label: 'Имоти и собственост', parent: 0 },
      { id: 'predmet-imoti-prodazhba', label: 'Продажба', parent: 1 },
      { id: 'predmet-sport', label: 'Спорт', parent: 0 },
    ];
    file.points[0].tags = [2];
    file.points[1].tags = [3];
    return file;
  }

  const subjects = (el: HTMLElement) => new Set([...el.querySelectorAll('.vl-row')].map((row) => (text(row).includes('Точка от 2024') ? 2024 : 2025)));

  it('has no dropdown of categories for a file that sorts its points into none', async () => {
    const el = await open('/glasuvaniya-sos', of(FILE));
    expect(el.querySelector('app-votes-category-tree')).toBeNull();
    // and an address that names a category then names nothing
    TestBed.resetTestingModule();
    const named = await open('/glasuvaniya-sos?kategoriya=predmet-sport', of(FILE));
    expect(named.querySelectorAll('.vl-row').length).toBe(2);
  });

  it('lists only the votes of the category the address names, and names it on the dropdown', async () => {
    const el = await open('/glasuvaniya-sos?kategoriya=predmet-imoti-prodazhba', of(sorted(4)));
    expect(text(el.querySelector('#votes-list-title'))).toBe('Гласувания 4');
    expect(subjects(el)).toEqual(new Set([2024]));
    expect(text(el.querySelector('.vcat-button'))).toBe('По предмет › Имоти и собственост › Продажба ▾');
  });

  it('opens with every category for an address that names none of the file', async () => {
    const el = await open('/glasuvaniya-sos?kategoriya=predmet-nyama', of(sorted(4)));
    expect(text(el.querySelector('#votes-list-title'))).toBe('Всички гласувания 8');
    expect(text(el.querySelector('.vcat-button'))).toBe('всички категории ▾');
  });

  it('keeps a category chosen in the tree in the address, with as many rows as the tree said, and lets go with „всички категории“', async () => {
    const el = await open('/glasuvaniya-sos', of(sorted(4)));
    const press = async (target: Element | undefined | null) => {
      (target as HTMLElement).click();
      await settle();
    };
    const pick = (label: string) => [...el.querySelectorAll('.vcat-pick')].find((b) => text(b).startsWith(label)) ?? null;
    await press(el.querySelector('.vcat-button'));
    await press(el.querySelector('.vcat-root'));
    expect(text(pick('Спорт'))).toBe('Спорт 4');
    await press(pick('Спорт'));
    expect(TestBed.inject(Router).url).toContain('kategoriya=predmet-sport');
    expect(text(el.querySelector('#votes-list-title'))).toBe('Гласувания 4');
    expect(subjects(el)).toEqual(new Set([2025]));
    await press(el.querySelector('.vcat-button'));
    await press(el.querySelector('.vcat-all'));
    expect(TestBed.inject(Router).url).not.toContain('kategoriya');
    expect(el.querySelectorAll('.vl-row').length).toBe(8);
  });

  it('counts in the tree under the other filters of the list', async () => {
    const el = await open('/glasuvaniya-sos', of(sorted(4)));
    // „само неприетите“: every second vote of each point
    const failed = el.querySelector<HTMLInputElement>('input[name="neprieti"]')!;
    failed.click();
    await settle();
    el.querySelector<HTMLElement>('.vcat-button')!.click();
    await settle();
    el.querySelector<HTMLElement>('.vcat-root')!.click();
    await settle();
    expect([...el.querySelectorAll('.vcat-pick')].map(text)).toEqual(['Имоти и собственост 2', 'Спорт 2']);
  });

  it('keeps a chosen category on the dropdown and in its tree when a year has no vote in it', async () => {
    const el = await open('/glasuvaniya-sos?kategoriya=predmet-sport&period=2024', of(sorted(4)));
    expect(el.querySelectorAll('.vl-row').length).toBe(0);
    expect(text(el.querySelector('.vcat-button'))).toBe('По предмет › Спорт ▾');
    el.querySelector<HTMLElement>('.vcat-button')!.click();
    await settle();
    expect([...el.querySelectorAll('.vcat-pick')].map(text)).toEqual(['Имоти и собственост 4', 'Спорт 0']);
  });

  it("counts a councillor's ballots within the chosen category, and says so", async () => {
    const all = await open('/glasuvaniya-sos?savetnik=anna-stoykova', of(sorted(4)));
    expect([...all.querySelectorAll('.vbf-ballot')].map(text)).toContain('За 8');
    expect(all.querySelector('.vbf-category')).toBeNull();
    TestBed.resetTestingModule();
    const el = await open('/glasuvaniya-sos?savetnik=anna-stoykova&kategoriya=predmet-sport', of(sorted(4)));
    expect([...el.querySelectorAll('.vbf-ballot')].map(text)).toContain('За 4');
    expect(text(el.querySelector('.vbf-category'))).toBe('Броят се гласуванията от избраната категория.');
    expect(text(el.querySelector('#votes-list-title'))).toBe('Гласуванията на Анна Стойкова 4');
  });
});
