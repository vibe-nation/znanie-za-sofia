import { TestBed } from '@angular/core/testing';
import type { GroupTables } from '../../services/council-votes/stats';
import { VotesGroupTablesComponent } from './votes-group-tables.component';

const GROUPS = [
  { name: 'ГЕРБ–СДС', color: '#2563eb' },
  { name: 'ПП–ДБ', color: '#6d28d9' },
  { name: 'БСП', color: '#dc2626' },
  { name: 'Независими', color: '#6b7280' },
  { name: 'ПП–ДБ–Спаси София', color: '#6d28d9' },
];

/* A period in which ПП–ДБ–Спаси София (4) no longer sits, nor is shown. */
const TABLES: GroupTables = {
  shown: [0, 1, 2],
  cohesion: [
    { group: 2, share: 0.97, ballots: 1834 },
    { group: 0, share: 0.93, ballots: 2400 },
    { group: 1, share: 0.88, ballots: 1200 },
  ],
  agreement: [
    { a: 0, b: 2, share: 0.61, votes: 120 },
    { a: 1, b: 2, share: 0.41, votes: 37 },
  ],
};

describe('VotesGroupTablesComponent', () => {
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  function render(tables: GroupTables | null): HTMLElement {
    TestBed.configureTestingModule({ imports: [VotesGroupTablesComponent] });
    const fixture = TestBed.createComponent(VotesGroupTablesComponent);
    fixture.componentRef.setInput('groups', GROUPS);
    fixture.componentRef.setInput('tables', tables);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('heads the section and each table, the sections in order', () => {
    const el = render(TABLES);
    expect(text(el.querySelector('h2'))).toBe('Групите в съвета');
    expect([...el.querySelectorAll('h3')].map(text)).toEqual(['Кои групи гласуват заедно', 'Колко единна е всяка група']);
  });

  it('draws „Кои групи гласуват заедно“ as a table with a caption and headers, a row and a column for each shown group only', () => {
    const el = render(TABLES);
    const table = el.querySelector('table')!;
    expect(text(table.querySelector('caption'))).toBe('Дял на гласуванията с разделен съвет, в които мнозинствата на двете групи гласуват еднакво.');
    const cols = [...table.querySelectorAll('thead th[scope="col"]')].map(text);
    const rows = [...table.querySelectorAll('tbody th[scope="row"]')].map(text);
    expect(cols).toEqual(['ГЕРБ–СДС', 'ПП–ДБ', 'БСП']);
    expect(rows).toEqual(cols);
    expect(text(table)).not.toContain('ПП–ДБ–Спаси София');
    expect(text(table)).not.toContain('Независими');
  });

  it('gives a cell the share and, under it, the votes it is of', () => {
    const el = render(TABLES);
    const gerb = el.querySelectorAll('tbody tr')[0];
    const cells = [...gerb.querySelectorAll('td')];
    expect(cells.map(text)).toEqual(['', '–', '61% от 120']);
    expect(cells[2].style.background).not.toBe('');
  });

  it('marks a pair of fewer than ten votes in common „–“, with the reason in its title', () => {
    const el = render(TABLES);
    const dash = el.querySelectorAll('tbody tr')[0].querySelectorAll('td')[1];
    expect(dash.getAttribute('title')).toBe('под 10 общи гласувания');
    // Said in a line too: a title reaches neither a finger nor every screen reader.
    expect(text(el.querySelector('.vgt-dash'))).toBe('„–“: двете групи имат под 10 общи гласувания.');
  });

  it('leaves the line on „–“ out where no pair has one', () => {
    const el = render({ ...TABLES, shown: [0, 2] });
    expect(el.querySelector('.vgt-dash')).toBeNull();
  });

  it('lists the groups by how united they are, with the share and the ballots it is of', () => {
    const el = render(TABLES);
    expect([...el.querySelectorAll('.vgt-unity-row')].map(text)).toEqual(['БСП 97% от 1834 гласа', 'ГЕРБ–СДС 93% от 2400 гласа', 'ПП–ДБ 88% от 1200 гласа']);
    expect(text(el.querySelector('.vgt-unity-text'))).toBe(
      'Дял на гласовете на членовете, които съвпадат с мнозинството на групата, в гласуванията с разделен съвет.'
    );
  });

  it('says why „Независими“ and a group of one councillor are not in the tables', () => {
    const el = render(TABLES);
    expect(text(el.querySelector('.vgt-note'))).toBe(
      '„Независими“ не са група и нямат обща позиция, а група с един съветник няма с кого да я образува. Затова не са в таблиците.'
    );
  });

  it('says the tables are coming until they are here', () => {
    const el = render(null);
    expect(el.querySelector('table')).toBeNull();
    expect(text(el.querySelector('.pg-empty'))).toBe('Таблиците се зареждат…');
  });

  it('says so when a period has too few votes to compare', () => {
    const el = render({ shown: [0], cohesion: [], agreement: [] });
    expect(el.querySelector('table')).toBeNull();
    expect([...el.querySelectorAll('.pg-empty')].map(text)).toEqual([
      'В този период няма две групи за сравнение.',
      'В този период няма гласувания с разделен съвет, в които да гласуват поне двама членове на група.',
    ]);
  });
});
