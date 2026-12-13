import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CurrentChair } from '../../services/chart/committees';
import type { CommitteeRow } from '../../services/council-votes/stats';
import { SHARE_STEPS, shareTint } from '../../services/council-votes/tables';
import { indexPeople } from '../../services/person-photo';
import { VotesCommitteeTableComponent } from './votes-committee-table.component';

const GROUPS = [
  { name: 'ГЕРБ–СДС', color: '#2563eb' },
  { name: 'ПП–ДБ', color: '#6d28d9' },
  { name: 'БСП', color: '#dc2626' },
  { name: 'ПП–ДБ–Спаси София', color: '#6d28d9' },
];

const ROWS: CommitteeRow[] = [
  {
    id: 'economy',
    label: 'Икономика и собственост',
    reports: 962,
    passed: 904,
    groups: [
      { group: 0, supported: 880, of: 950 },
      { group: 2, supported: 3, of: 4 },
    ],
  },
  {
    id: 'territory',
    label: 'Устройство на територията',
    reports: 330,
    passed: 314,
    groups: [
      { group: 0, supported: 300, of: 320 },
      { group: 2, supported: 200, of: 250 },
    ],
  },
];

interface Inputs {
  rows?: CommitteeRow[] | null;
  shown?: number[];
  contestedOnly?: boolean;
  switchable?: boolean;
  selected?: string | null;
  chairs?: Record<string, CurrentChair> | null;
  slugs?: Map<string, string>;
  photos?: { name: string; fullName: string; photo: string }[];
}

const CHAIRS: Record<string, CurrentChair> = {
  economy: { name: 'Прошко Прошков', fullName: 'Прошко Иванов Прошков', bodies: [{ id: 'gerb', name: 'ГЕРБ', color: '#2563eb' }] },
  territory: {
    name: 'Севделина Петрова',
    fullName: 'Севделина Иванова Петрова',
    bodies: [
      { id: 'independent', name: 'Независима', color: '#6b7280' },
      { id: 'vazrazhdane', name: 'Възраждане', color: '#3f6212' },
    ],
  },
};

describe('VotesCommitteeTableComponent', () => {
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  function render(inputs: Inputs = {}) {
    TestBed.configureTestingModule({ imports: [VotesCommitteeTableComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(VotesCommitteeTableComponent);
    fixture.componentRef.setInput('groups', GROUPS);
    fixture.componentRef.setInput('shown', inputs.shown ?? [0, 2]);
    fixture.componentRef.setInput('rows', inputs.rows === undefined ? ROWS : inputs.rows);
    fixture.componentRef.setInput('contestedOnly', inputs.contestedOnly ?? false);
    fixture.componentRef.setInput('switchable', inputs.switchable ?? true);
    fixture.componentRef.setInput('selected', inputs.selected ?? null);
    fixture.componentRef.setInput('chairs', inputs.chairs === undefined ? CHAIRS : inputs.chairs);
    fixture.componentRef.setInput('slugs', inputs.slugs ?? new Map());
    fixture.componentRef.setInput('photos', inputs.photos ? indexPeople(inputs.photos.map((p) => ({ ...p, matcher: /x/ }))) : null);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('heads the section and says what a report is and when a group supports one', () => {
    const { el } = render();
    expect(text(el.querySelector('h2'))).toBe('По комисии');
    const said = [...el.querySelectorAll('.vct-text')].map(text);
    expect(said).toContain(
      'Доклад е точка от дневния ред с водеща комисия. Брои се решаващото му гласуване: последното по основния въпрос, или прегласуването след него, ако има такова.'
    );
    expect(said).toContain('Група подкрепя доклад, когато „за“ са повече от половината от гласувалите нейни членове.');
    expect(said).toContain(
      'Натиснете комисия, за да останат в списъка по-долу само гласуванията по нейните доклади; по един доклад може да има няколко гласувания, а в списъка са и несверените.'
    );
    expect(text(el.querySelector('caption'))).toBe(
      'В клетката на група: делът на докладите, които групата е подкрепила, от всички доклади на комисията. Доклад, по който не е гласувал никой от групата, не е подкрепен от нея.'
    );
  });

  it('draws a table with the committee, the chair, the reports, and a column for each shown group only', () => {
    const { el } = render();
    expect([...el.querySelectorAll('thead th[scope="col"]')].map(text)).toEqual(['Комисия', 'председател днес', 'доклади', 'ГЕРБ–СДС', 'БСП']);
    expect(text(el.querySelector('table'))).not.toContain('ПП–ДБ–Спаси София');
    const first = el.querySelector('tbody tr')!;
    expect(text(first.querySelector('th[scope="row"]'))).toBe('Икономика и собственост');
    expect([...first.querySelectorAll('td.vct-num, td.vct-cell')].map(text)).toEqual(['962', '91% 880 от 962', '0% 3 от 962']);
  });

  it('pales the cells of a committee under five reports, with the counts and no share', () => {
    const rows: CommitteeRow[] = [{ id: 'health', label: 'Здравеопазване', reports: 3, passed: 3, groups: [{ group: 0, supported: 2, of: 3 }] }];
    const { el } = render({ rows });
    const pale = el.querySelector('tbody tr')!.querySelectorAll('td.vct-cell')[0];
    expect(pale.classList).toContain('is-pale');
    expect(text(pale)).toBe('2 от 3');
    expect(pale.getAttribute('title')).toBe('гласувал член на групата: по 3 доклада от 3; под 5 доклада на комисията');
  });

  it('tints a cell by the steps of the group tables, and keys them under the table', () => {
    const { el } = render();
    const cell = el.querySelector<HTMLElement>('tbody tr td.vct-cell')!;
    const probe = document.createElement('i');
    probe.style.background = shareTint(880 / 962);
    expect(cell.style.background).toBe(probe.style.background);
    const key = el.querySelector('.vct-key');
    expect([...(key?.querySelectorAll('.vct-key-step') ?? [])].map(text)).toEqual(SHARE_STEPS.map((s) => s.label));
    expect([...(key?.querySelectorAll('.vct-key-end') ?? [])].map(text)).toEqual(['подкрепя по-рядко', 'подкрепя по-често']);
  });

  it("gives today's chair of each committee: the initials, the name, the group, and of an independent the list too", () => {
    const { el } = render();
    const [economy, territory] = [...el.querySelectorAll('tbody tr td.vct-chair')];
    expect(text(economy.querySelector('.vct-photo'))).toBe('ПП');
    expect(text(economy.querySelector('.vct-chair-name'))).toBe('Прошко Прошков');
    expect([...territory.querySelectorAll('.vct-chair-body')].map(text)).toEqual(['Независима', 'Възраждане']);
    expect(economy.querySelector('img')).toBeNull();
    expect(economy.querySelector('a')).toBeNull();
  });

  it('puts the portrait over the initials, and links a chair with a roll call to their view', () => {
    const { el } = render({
      slugs: new Map([['Прошко Иванов Прошков', 'proshko-proshkov']]),
      photos: [{ name: 'Прошко Иванов Прошков', fullName: 'Прошко Иванов Прошков', photo: 'assets/councillors/proshkov.jpg' }],
    });
    const economy = el.querySelector('tbody tr td.vct-chair')!;
    expect(economy.querySelector('img')?.getAttribute('src')).toBe('assets/councillors/proshkov.jpg');
    expect(economy.querySelector('a.vct-chair-name')?.getAttribute('href')).toContain('savetnik=proshko-proshkov');
  });

  it('leaves the cell empty for a committee without a chair', () => {
    const { el } = render({ chairs: null });
    expect([...el.querySelectorAll('tbody td.vct-chair')].map(text)).toEqual(['', '']);
  });

  it("emits a committee pressed through its row's button, and marks the row the list shows", () => {
    const { fixture, el } = render({ selected: 'territory' });
    const picked: { committee: string }[] = [];
    fixture.componentInstance.picked.subscribe((p) => picked.push(p));
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('tbody th[scope="row"] button')];
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    expect(el.querySelectorAll('tbody tr')[1].classList).toContain('is-picked');
    buttons[0].click();
    expect(picked).toEqual([{ committee: 'economy' }]);
  });

  it('switches between all reports and those with a divided council', () => {
    const { fixture, el } = render();
    const asked: boolean[] = [];
    fixture.componentInstance.contestedChange.subscribe((c) => asked.push(c));
    const options = [...el.querySelectorAll<HTMLButtonElement>('.segmented-option')];
    expect(options.map(text)).toEqual(['всички доклади', 'само с разделен съвет']);
    expect(options[0].getAttribute('aria-pressed')).toBe('true');
    options[1].click();
    expect(asked).toEqual([true]);
  });

  it('shows the switch disabled until the votes are here', () => {
    const { el } = render({ switchable: false });
    const options = [...el.querySelectorAll<HTMLButtonElement>('.segmented-option')];
    expect(options.every((o) => o.disabled)).toBeTrue();
  });

  it('says the table is coming until it is here, and when a period has no report', () => {
    expect(text(render({ rows: null }).el.querySelector('.pg-empty'))).toBe('Таблицата се зарежда…');
    TestBed.resetTestingModule();
    expect(text(render({ rows: [], contestedOnly: true }).el.querySelector('.pg-empty'))).toBe('В този период няма доклади с разделен съвет.');
  });
});
