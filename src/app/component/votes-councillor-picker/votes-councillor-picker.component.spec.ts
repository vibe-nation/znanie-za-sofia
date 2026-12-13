import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { VotesSummary } from '../../services/council-votes/stats';
import { indexPeople, type PersonIndex } from '../../services/person-photo';
import { VotesCouncillorPickerComponent } from './votes-councillor-picker.component';

const SUMMARY: VotesSummary = {
  from: { no: 2, date: '2024-02-08' },
  asOf: { no: 72, date: '2026-11-19' },
  protocols: 72,
  groups: [
    { name: 'ГЕРБ–СДС', color: '#2563eb' },
    { name: 'Спаси София', color: '#F4B42B' },
  ],
  audit: { votes: 0, verified: 0, reasons: {}, declared: 0, scanned: 0, checkedByHand: null },
  tiles: { votes: 0, verified: 0, contested: 0, failed: 0, sessions: 0 },
  roster: [
    {
      kind: 'group',
      heading: 'ГЕРБ–СДС',
      group: 0,
      members: [
        { name: 'Анна Стойкова', slug: 'anna-stoykova', fullName: 'Анна Петрова Стойкова' },
        { name: 'Антон Хекимян', slug: 'anton-hekimyan', fullName: 'Антон Хекимян Хекимян' },
      ],
    },
    { kind: 'group', heading: 'Спаси София', group: 1, members: [{ name: 'Борис Бонев', slug: 'boris-bonev', fullName: 'Борис Бориславов Бонев' }] },
    { kind: 'left', heading: 'Вече не са в съвета', members: [{ name: 'Иван Пешев', slug: 'ivan-peshev', fullName: 'Иван Иванов Пешев' }] },
    { kind: 'substitute', heading: 'Временно заместващ', members: [{ name: 'Антон Бранков', slug: 'anton-brankov' }] },
  ],
  shown: [],
  table: [],
  agreement: [],
  committees: [],
  independents: [],
};

/* Борис Бонев has a portrait under his three names; so does a namesake of Бранков's short name, which must not be taken. */
const PHOTOS: PersonIndex = indexPeople([
  { name: 'Борис Бориславов Бонев', photo: 'assets/councillors/boris-bonev.jpg', matcher: /x/ },
  { name: 'Антон Бранков', photo: 'assets/persons/someone-else.jpg', matcher: /x/ },
]);

describe('VotesCouncillorPickerComponent', () => {
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  async function render(photos: PersonIndex | null = PHOTOS) {
    TestBed.configureTestingModule({ imports: [VotesCouncillorPickerComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(VotesCouncillorPickerComponent);
    fixture.componentRef.setInput('summary', SUMMARY);
    fixture.componentRef.setInput('photos', photos);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const type = async (query: string) => {
      const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
      input.value = query;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      await fixture.whenStable();
    };
    return { el, type };
  }

  const headings = (el: HTMLElement) => [...el.querySelectorAll('.vcp-section-title')].map(text);
  const names = (el: HTMLElement) => [...el.querySelectorAll('.vcp-name')].map(text);

  it('lists the sections of the roster in its order, each with how many people it has', async () => {
    const { el } = await render();
    expect(text(el.querySelector('h2'))).toBe('Изберете съветник');
    expect(headings(el)).toEqual(['ГЕРБ–СДС · 2', 'Спаси София · 1', 'Вече не са в съвета · 1', 'Временно заместващ · 1']);
    expect(el.querySelectorAll('h3 .vcp-swatch').length).toBe(2);
    expect(names(el)).toEqual(['Анна Стойкова', 'Антон Хекимян', 'Борис Бонев', 'Иван Пешев', 'Антон Бранков']);
  });

  it('makes each person a link to their view', async () => {
    const { el } = await render();
    const link = [...el.querySelectorAll<HTMLAnchorElement>('a.vcp-person')].find((a) => text(a).includes('Борис Бонев'));
    expect(link?.getAttribute('href')).toBe('/?savetnik=boris-bonev');
  });

  it('takes a portrait by the three names only, and gives the substitute initials, „несигурно“ and the note', async () => {
    const { el } = await render();
    const people = [...el.querySelectorAll('a.vcp-person')];
    // The portrait lies over the initials, which stay under it.
    expect(people[2].querySelector('.vcp-photo img')?.getAttribute('src')).toBe('assets/councillors/boris-bonev.jpg');
    expect(text(people[2].querySelector('.vcp-photo'))).toBe('ББ');
    expect(people[0].querySelector('img')).toBeNull();
    expect(text(people[0].querySelector('.vcp-photo'))).toBe('АС');
    const substitute = people[4];
    expect(substitute.querySelector('img')).toBeNull();
    expect(text(substitute.querySelector('.vcp-photo'))).toBe('АБ');
    expect(text(substitute.querySelector('.vcp-unsure'))).toBe('несигурно');
    expect(text(el.querySelector('.vcp-note'))).toBe(
      'Че гласува на мястото на друг съветник, е извод от гласуванията, не от източник. Тези гласове не влизат в числата на групите.'
    );
  });

  it('shows the initials before the portraits are here: never an empty circle', async () => {
    const { el } = await render(null);
    expect(el.querySelector('img')).toBeNull();
    expect([...el.querySelectorAll('.vcp-photo')].map(text)).toEqual(['АС', 'АХ', 'ББ', 'ИП', 'АБ']);
  });

  it('narrows the sections as one types, and hides a section left with nobody', async () => {
    const { el, type } = await render();
    await type('бон');
    expect(names(el)).toEqual(['Борис Бонев']);
    expect(headings(el)).toEqual(['Спаси София · 1']);
    await type('АНТОН');
    expect(names(el)).toEqual(['Антон Хекимян', 'Антон Бранков']);
    expect(headings(el)).toEqual(['ГЕРБ–СДС · 2', 'Временно заместващ · 1']);
    await type('');
    expect(names(el).length).toBe(5);
  });

  it('says so when nobody has the name typed', async () => {
    const { el, type } = await render();
    await type('Зографски');
    expect(el.querySelectorAll('.vcp-section').length).toBe(0);
    expect(text(el.querySelector('.vcp-none'))).toBe('Няма съветник с такова име.');
  });
});
