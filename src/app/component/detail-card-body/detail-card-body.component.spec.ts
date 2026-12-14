import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { DetailContent } from '../../services/chart/content';
import type { RelatedTenureRow } from '../../services/chart/utils';
import { DetailCardBodyComponent } from './detail-card-body.component';

describe('DetailCardBodyComponent: what a line measures', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DetailCardBodyComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  /** The card for `content`, after the description file was answered by `answer`. */
  async function render(content: DetailContent, answer?: (req: ReturnType<HttpTestingController['expectOne']>) => void): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(DetailCardBodyComponent);
    fixture.componentRef.setInput('content', content);
    fixture.detectChanges();
    if (answer && content.metric) answer(http.expectOne(`data/metrics/${content.metric}.md`));
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const buttons = (el: HTMLElement) => [...el.querySelectorAll('.dcb-metric-button')].map((a) => a.textContent?.trim());

  it('prints the description of the line under its name', async () => {
    const el = await render({ id: 'x', name: 'Финансов отчет на „Топлофикация София“: приходи', metric: 'toplofikacia-revenue' }, (req) =>
      req.flush('Абзац с **важна** дума.\n\n- едно\n')
    );
    const section = el.querySelector('.dcb-metric');
    expect(section?.querySelector('.dcb-section-title-text')?.textContent).toBe('Финансов отчет на „Топлофикация София“: приходи');
    expect(section?.querySelector('strong')?.textContent).toBe('важна');
    expect(section?.querySelector('li')?.textContent).toBe('едно');
    expect(buttons(el)).toEqual(['Данни', 'Предложи текст']);
  });

  it('shows no section for a line with no file, and keeps the link to the data', async () => {
    const el = await render({ id: 'x', name: 'Финансов отчет на „Топлофикация София“: заеми', metric: 'toplofikacia-loans' }, (req) =>
      req.flush('Not found', { status: 404, statusText: 'Not Found' })
    );
    expect(el.querySelector('.dcb-metric')).toBeNull();
    expect(buttons(el)).toEqual(['Данни']);
  });

  it('asks for no file when the card is not a line', async () => {
    const el = await render({ id: 'x', name: 'Събитие', date: '2001-01-01' });
    expect(el.querySelector('.dcb-metric-actions')).toBeNull();
  });
});

describe('DetailCardBodyComponent: the council behind its largest group', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DetailCardBodyComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  function render(content: DetailContent): HTMLElement {
    const fixture = TestBed.createComponent(DetailCardBodyComponent);
    fixture.componentRef.setInput('content', content);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const bar: DetailContent = {
    id: 'x',
    chart: 'gantt',
    group: 'Най-голяма група в Столичния общински съвет',
    name: 'ГЕРБ · 33 от 61',
    seats: [
      { name: 'ГЕРБ', count: 33, color: '#2563eb' },
      { name: 'БСП', count: 12, color: '#dc2626' },
      { name: 'Алианс за София', count: 11, color: '#1e3a8a' },
      { name: 'Атака', count: 3, color: '#7c2d12' },
      { name: 'НДСВ', count: 2, color: '#ca8a04' },
    ],
  };

  it('lists every group with its seats, and the council under them', () => {
    const el = render(bar);
    const rows = [...el.querySelectorAll('.dcb-seat-table tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim()));
    expect(rows).toEqual([
      ['ГЕРБ', '33'],
      ['БСП', '12'],
      ['Алианс за София', '11'],
      ['Атака', '3'],
      ['НДСВ', '2'],
    ]);
    expect(el.querySelector('.dcb-seat-table tfoot .dcb-seat-num')?.textContent).toBe('61');
    expect(el.querySelector('.dcb-seats-majority')?.textContent).toBe('мнозинство 31');
  });

  it('draws a block a group, as wide as its share of the council', () => {
    const blocks = [...render(bar).querySelectorAll<HTMLElement>('.dcb-seat')];
    expect(blocks.length).toBe(5);
    expect(parseFloat(blocks[0].style.width)).toBeCloseTo((33 / 61) * 100, 3);
  });

  it('shows no groups on a bar that carries none', () => {
    expect(render({ id: 'x', chart: 'gantt', group: 'Кмет на София', name: 'Васил Терзиев' }).querySelector('.dcb-seats')).toBeNull();
  });
});

describe('DetailCardBodyComponent: the office under the name', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DetailCardBodyComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  function roles(content: DetailContent): (string | undefined)[] {
    const fixture = TestBed.createComponent(DetailCardBodyComponent);
    fixture.componentRef.setInput('content', content);
    fixture.detectChanges();
    return [...(fixture.nativeElement as HTMLElement).querySelectorAll('.dcb-role')].map((p) => p.textContent?.trim());
  }

  it('sets a post in a committee in two lines, the post over the committee', () => {
    expect(
      roles({
        name: 'Севделина Петрова',
        chart: 'gantt',
        group: 'Председател на Комисия по финанси и бюджет',
        groupRows: ['Председател', 'Комисия по финанси и бюджет'],
      })
    ).toEqual(['Председател', 'Комисия по финанси и бюджет']);
  });

  it('keeps any other office in one', () => {
    expect(roles({ name: 'Васил Терзиев', chart: 'gantt', group: 'Кмет на София' })).toEqual(['Кмет на София']);
  });

  it('sets the later names of a company under the one it had when the post began, a line each', () => {
    expect(
      roles({
        name: 'А Петров',
        chart: 'gantt',
        group: 'Управител · „Център 7 – София“ ООД',
        groupRenamed: ['от 9 април 2009 г. – „Център 7 – София“ ЕООД', 'от 13 април 2009 г. – „Център VII – София“ ЕООД'],
      })
    ).toEqual(['Управител · „Център 7 – София“ ООД', 'от 9 април 2009 г. – „Център 7 – София“ ЕООД', 'от 13 април 2009 г. – „Център VII – София“ ЕООД']);
  });
});

describe('DetailCardBodyComponent: the roll call marks the voters a question speaks of', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DetailCardBodyComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  const content: DetailContent = {
    id: 'x',
    name: 'Избор',
    election: {
      decision: 'Решение № 340',
      notes: [],
      sides: [
        {
          vote: 'За',
          count: 2,
          parties: [
            {
              party: 'ГЕРБ',
              color: '#0054a6',
              of: 2,
              people: [
                { name: 'Иван Алексиев', initials: 'ИА' },
                { name: 'Мария Петрова', initials: 'МП' },
              ],
            },
          ],
        },
      ],
    },
  };

  function render(marked?: ReadonlySet<string>): HTMLElement {
    const fixture = TestBed.createComponent(DetailCardBodyComponent);
    fixture.componentRef.setInput('content', content);
    if (marked) fixture.componentRef.setInput('markedVoters', marked);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('gives the class to exactly the voter named', () => {
    const el = render(new Set(['Иван Алексиев']));
    const marked = [...el.querySelectorAll('.dcb-election-marked')];
    expect(marked.map((m) => m.textContent?.trim())).toEqual(['Иван Алексиев']);
    expect(marked[0].tagName).toBe('STRONG');
  });

  it('marks nobody, and reads the run as before, when no name is given', () => {
    const el = render();
    expect(el.querySelectorAll('.dcb-election-marked').length).toBe(0);
    expect(el.querySelector('.dcb-election-names')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Иван Алексиев, Мария Петрова');
  });
});

describe('DetailCardBodyComponent: the list of offices', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DetailCardBodyComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  /* A row of a year, from 1 January of `year`. */
  const row = (role: string, year: number, more: Partial<RelatedTenureRow> = {}): RelatedTenureRow => ({
    seriesId: 's',
    dataIndex: -1,
    role,
    from: Date.UTC(year, 0, 1),
    to: Date.UTC(year + 1, 0, 1),
    color: '#111111',
    isCurrent: false,
    ...more,
  });

  it('heads each part of the list, latest first within it, and counts only the counted rows in the total', () => {
    const fixture = TestBed.createComponent(DetailCardBodyComponent);
    fixture.componentRef.setInput('content', { id: 'x', name: 'Анна', chart: 'gantt' });
    fixture.componentRef.setInput('tenuresTitle', 'Мандати');
    fixture.componentRef.setInput('relatedTenures', [
      row('СОС 1', 2019, { id: 'a', heading: 'Общински съвет' }),
      row('СОС 2', 2021, { id: 'b', heading: 'Общински съвет' }),
      row('Член', 2019, { id: 'c', heading: 'Постоянни комисии', uncounted: true }),
    ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.dcb-tenures .dcb-section-title-text')?.textContent).toBe('Мандати');
    expect(el.querySelector('.dcb-tenures-total')?.textContent).toContain('2 години');
    (el.querySelector('.dcb-tenures-toggle') as HTMLButtonElement).click();
    fixture.detectChanges();
    const items = [...el.querySelectorAll('.dcb-tenure-list > li')].map((li) => li.querySelector('.dcb-tenure-role')?.textContent ?? li.textContent?.trim());
    expect(items).toEqual(['Общински съвет', 'СОС 2', 'СОС 1', 'Постоянни комисии', 'Член']);
  });

  it('hands the pressed row back whole', () => {
    const fixture = TestBed.createComponent(DetailCardBodyComponent);
    const pressed: RelatedTenureRow[] = [];
    fixture.componentInstance.selectTenure.subscribe((r) => pressed.push(r));
    fixture.componentInstance.onTenureClick(row('СОС 1', 2019, { id: 'a' }));
    expect(pressed.map((r) => r.id)).toEqual(['a']);
  });
});
