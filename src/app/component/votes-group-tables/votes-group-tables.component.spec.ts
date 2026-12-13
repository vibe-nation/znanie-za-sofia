import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { GroupTables } from '../../services/council-votes/stats';
import type { Independents } from '../../services/council-votes/tables';
import { VotesGroupTablesComponent } from './votes-group-tables.component';

const GROUPS = [
  { name: 'ГЕРБ–СДС', color: '#2563eb' },
  { name: 'ПП–ДБ', color: '#6d28d9' },
  { name: 'БСП', color: '#dc2626' },
  { name: 'Независими', color: '#6b7280' },
  { name: 'ПП–ДБ–Спаси София', color: '#6d28d9' },
];

/* A period in which ПП–ДБ–Спаси София (4) no longer sits, nor is shown, and no independent voted. */
const TABLES: GroupTables = {
  shown: [0, 1, 2],
  table: [0, 1, 2],
  agreement: [
    { a: 0, b: 2, share: 0.61, votes: 120 },
    { a: 1, b: 2, share: 0.41, votes: 37 },
  ],
};

describe('VotesGroupTablesComponent', () => {
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  function render(tables: GroupTables | null, independents: Independents | null = null): HTMLElement {
    TestBed.configureTestingModule({ imports: [VotesGroupTablesComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(VotesGroupTablesComponent);
    fixture.componentRef.setInput('groups', GROUPS);
    fixture.componentRef.setInput('tables', tables);
    fixture.componentRef.setInput('independents', independents);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('heads the section and its one table: the unity of each group is no longer shown', () => {
    const el = render(TABLES);
    expect(text(el.querySelector('h2'))).toBe('Групите в съвета');
    expect([...el.querySelectorAll('h3')].map(text)).toEqual(['Кои групи гласуват заедно']);
    expect(text(el)).not.toMatch(/единн|единств/i);
    expect(el.querySelector('.vgt-unity, .vgt-bar')).toBeNull();
  });

  it('draws „Кои групи гласуват заедно“ as a table with a caption and headers, a row and a column for each shown group only, those who vote together side by side', () => {
    const el = render(TABLES);
    const table = el.querySelector('table')!;
    expect(text(table.querySelector('caption'))).toBe(
      'Дял на гласуванията с разделен съвет, в които мнозинствата на двете групи гласуват еднакво. ' +
        'За независимите съветници: дял на гласуванията, в които гласът на съветника съвпада с мнозинството на групата.'
    );
    const cols = [...table.querySelectorAll('thead th[scope="col"]')].map(text);
    const rows = [...table.querySelectorAll('tbody th[scope="row"]')].map(text);
    // БСП beside both: it shares a vote with each, ПП–ДБ none with ГЕРБ–СДС
    expect(cols).toEqual(['ГЕРБ–СДС', 'БСП', 'ПП–ДБ']);
    expect(rows).toEqual(cols);
    expect(text(table)).not.toContain('ПП–ДБ–Спаси София');
    expect(text(table)).not.toContain('Независими');
  });

  it('gives a cell the share and, under it, the votes it is of', () => {
    const el = render(TABLES);
    const gerb = el.querySelectorAll('tbody tr')[0];
    const cells = [...gerb.querySelectorAll('td')];
    expect(cells.map(text)).toEqual(['', '61% от 120', '–']);
    expect(cells[1].style.background).not.toBe('');
  });

  it('marks a pair of fewer than ten votes in common „–“, with the reason in its title', () => {
    const el = render(TABLES);
    const dash = el.querySelectorAll('tbody tr')[0].querySelectorAll('td')[2];
    expect(dash.getAttribute('title')).toBe('под 10 общи гласувания');
    // Said in a line too: a title reaches neither a finger nor every screen reader.
    expect(text(el.querySelector('.vgt-dash'))).toBe('„–“: под 10 общи гласувания.');
  });

  it('leaves the line on „–“ out where no pair has one', () => {
    const el = render({ ...TABLES, shown: [0, 2], table: [0, 2] });
    expect(el.querySelector('.vgt-dash')).toBeNull();
  });

  it('says what the row „Независими“ is and why they stand one by one too, and nothing of a group of one councillor', () => {
    const el = render(TABLES);
    expect(text(el.querySelector('.vgt-note'))).toBe(
      '„Независими“ не са група: редът и колоната „Независими“ показват как гласува мнозинството от независимите съветници във всяко ' +
        'гласуване, а под тях са един по един, само за времето, в което са независими.'
    );
    expect(text(el)).not.toMatch(/двама|един съветник/);
  });

  it('draws „Независими“ as a whole last among the groups, its cells as a pair’s', () => {
    const el = render({
      shown: [0, 1, 2],
      table: [0, 1, 2, 3],
      agreement: [...TABLES.agreement, { a: 0, b: 3, share: 0.3, votes: 50 }],
    });
    const table = el.querySelector('table')!;
    const cols = [...table.querySelectorAll('thead th[scope="col"]')].map(text);
    expect(cols).toEqual(['ГЕРБ–СДС', 'БСП', 'ПП–ДБ', 'Независими']);
    expect([...table.querySelectorAll('tbody th[scope="row"]')].map(text)).toEqual(cols);
    const last = [...table.querySelectorAll('tbody tr')][3];
    expect([...last.querySelectorAll('td')].map(text)).toEqual(['30% от 50', '–', '–', '']);
  });

  it('says the tables are coming until they are here', () => {
    const el = render(null);
    expect(el.querySelector('table')).toBeNull();
    expect(text(el.querySelector('.pg-empty'))).toBe('Таблиците се зареждат…');
  });

  it('says so when a period has too few votes to compare', () => {
    const el = render({ shown: [0], table: [0], agreement: [] });
    expect(el.querySelector('table')).toBeNull();
    expect([...el.querySelectorAll('.pg-empty')].map(text)).toEqual(['В този период няма две групи за сравнение.']);
  });
  describe('with the independents', () => {
    const INDEPENDENTS: Independents = {
      last: '2026-11-19',
      rows: [
        {
          member: 7,
          name: 'Ваня Григорова',
          slug: 'vanya-grigorova',
          from: '2025-06-12',
          to: '2026-11-19',
          groups: [
            { group: 0, together: 40, apart: 60 },
            { group: 1, together: 30, apart: 10 },
            { group: 2, together: 4, apart: 1 },
          ],
        },
        {
          member: 3,
          name: 'Васил Драганов',
          slug: 'vasil-draganov',
          from: '2024-02-08',
          to: '2024-09-12',
          groups: [{ group: 0, together: 10, apart: 0 }],
        },
      ],
    };

    it('puts them in a second body of the same table, under a heading that spans it', () => {
      const el = render(TABLES, INDEPENDENTS);
      expect(el.querySelectorAll('table').length).toBe(1);
      const bodies = el.querySelectorAll('table tbody');
      expect(bodies.length).toBe(2);
      const head = bodies[1].querySelector('tr:first-child th')!;
      expect(head.getAttribute('scope')).toBe('rowgroup');
      expect(head.getAttribute('colspan')).toBe('4');
      expect(text(head.querySelector('.vgt-group-title'))).toBe('Независими съветници, един по един');
      expect(text(head.querySelector('.vgt-group-note'))).toBe(
        'Само гласуванията от времето, в което са независими; гласовете отпреди това са в числата на тогавашната група.'
      );
    });

    it('heads each row with the name as a link to their view, and the days under it', () => {
      const el = render(TABLES, INDEPENDENTS);
      const heads = [...el.querySelectorAll('tbody:last-child th[scope="row"]')];
      expect(heads.map((h) => text(h.querySelector('a')))).toEqual(['Ваня Григорова', 'Васил Драганов']);
      expect(heads[0].querySelector('a')!.getAttribute('href')).toBe('/?savetnik=vanya-grigorova');
      expect(heads.map((h) => text(h.querySelector('.vgt-when')))).toEqual(['от 12.06.2025', '08.02.2024 – 12.09.2024']);
    });

    it('gives a cell for each group column and no column for a person', () => {
      const el = render(TABLES, INDEPENDENTS);
      expect([...el.querySelectorAll('thead th[scope="col"]')].map(text)).toEqual(['ГЕРБ–СДС', 'БСП', 'ПП–ДБ']);
      const rows = [...el.querySelectorAll('tbody:last-child tr')].slice(1);
      expect(rows.map((r) => [...r.querySelectorAll('td')].map(text))).toEqual([
        ['40% от 100', '–', '75% от 40'],
        ['100% от 10', '–', '–'],
      ]);
      expect(rows[0].querySelector('td')!.style.background).not.toBe('');
    });

    it('leaves a person’s cell under „Независими“ as a whole empty, as the diagonal', () => {
      const el = render({ shown: [0, 1, 2], table: [0, 1, 2, 3], agreement: TABLES.agreement }, INDEPENDENTS);
      const rows = [...el.querySelectorAll('tbody:last-child tr')].slice(1);
      expect(rows.map((r) => [...r.querySelectorAll('td')].map(text))).toEqual([
        ['40% от 100', '–', '75% от 40', ''],
        ['100% от 10', '–', '–', ''],
      ]);
      expect(rows[0].querySelectorAll('td')[3].classList).toContain('is-diagonal');
      expect(el.querySelector('tbody:last-child tr:first-child th')!.getAttribute('colspan')).toBe('5');
    });

    it('says what „–“ means in words that fit a person as well as a group', () => {
      const el = render({ ...TABLES, shown: [0, 2], table: [0, 2] }, INDEPENDENTS);
      expect(text(el.querySelector('.vgt-dash'))).toBe('„–“: под 10 общи гласувания.');
    });

    it('has no second body without independents', () => {
      const el = render(TABLES, { last: '2026-11-19', rows: [] });
      expect(el.querySelectorAll('table tbody').length).toBe(1);
    });
  });
});
