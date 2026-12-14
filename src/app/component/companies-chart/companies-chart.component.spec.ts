import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import type { CompaniesData } from '../../services/chart/companies-data';
import { DataService } from '../../services/data.service';
import { CompaniesChartComponent } from './companies-chart.component';

const RECENT = 'znanie-za-sofia.recentCompanyPicks.v1';

/* The name search over the chart, which does what the councillors' does:
   hits as one types, a pick by the arrows, Enter or the pointer, the picks
   as tokens, the last ones offered over an empty field. The chart itself is
   left out (the template is cut to the canvas and the field): what the picks
   light is the builder's, tested in companies.spec.ts. */
describe('CompaniesChartComponent’s name search', () => {
  const data: CompaniesData = {
    companies: [
      { id: 'metro', label: 'Метрополитен', names: [{ name: '„Метрополитен“ ЕАД', from: '2008-01-01', to: null }] },
      { id: 'pazar', label: 'Пазари Юг', names: [{ name: '„Пазари Юг“ ЕАД', from: '2008-01-01', to: null }] },
    ],
    posts: [
      { company: 'metro', role: 'executive', fullName: 'Иван Петров Иванов', value: ['2012-01-01', null] },
      { company: 'pazar', role: 'member', fullName: 'Мария Георгиева Колева', value: ['2012-01-01', null] },
      { company: 'metro', role: 'member', fullName: 'Мария Георгиева Колева', value: ['2014-01-01', null] },
    ],
    decisions: {},
    votes: {},
    voteColors: {},
    councillors: {},
    sources: {},
  };

  afterEach(() => localStorage.removeItem(RECENT));

  const create = () => {
    TestBed.configureTestingModule({
      imports: [CompaniesChartComponent],
      providers: [{ provide: DataService, useValue: { getData: (name: string) => of(name === 'companies.json' ? data : null) } }],
    });
    TestBed.overrideTemplate(CompaniesChartComponent, '<div #canvas></div><input #searchInput />');
    const fixture = TestBed.createComponent(CompaniesChartComponent);
    const narrowed: (ReadonlySet<string> | null)[] = [];
    fixture.componentInstance.narrowed.subscribe((set) => narrowed.push(set));
    fixture.detectChanges();
    /* The protected parts the template binds to, as the councillors' spec reaches them. */
    const chart = fixture.componentInstance;
    const type = (text: string) => {
      chart['setQuery']({ target: { value: text } } as unknown as Event);
      fixture.detectChanges();
    };
    const key = (name: string) => {
      const event = new KeyboardEvent('keydown', { key: name, cancelable: true });
      spyOn(event, 'stopPropagation').and.callThrough();
      chart['onSearchKeydown'](event);
      fixture.detectChanges();
      return event;
    };
    const hits = () => chart['suggestions']().map((s) => s.key);
    const tokens = () => chart['pickedHits']().map((p) => p.token);
    return { fixture, chart, type, key, hits, tokens, narrowed };
  };

  it('lists the companies and the people a query finds, a line under each', () => {
    const { chart, type, hits } = create();
    type('мария');
    expect(hits()).toEqual(['person:Мария Георгиева Колева']);
    expect(chart['suggestions']()[0].sub).toBe('Метрополитен, Пазари Юг · 2012 – днес');
    type('метро');
    expect(hits()).toEqual(['company:metro']);
  });

  it('picks the first hit on Enter, or the one the arrows reach, and empties the field', () => {
    const { chart, type, key, tokens } = create();
    type('пазари');
    key('Enter');
    expect(tokens()).toEqual(['Пазари Юг']);
    expect(chart['query']()).toBe('');
    type('ива');
    key('ArrowDown');
    key('Enter');
    /* A person's token has the two names they go by, as a councillor's. */
    expect(tokens()).toEqual(['Пазари Юг', 'Иван Иванов']);
  });

  it('lets a pick go on a second press, and all of them on „Изчисти“', () => {
    const { chart, tokens } = create();
    chart['togglePick']('company:metro');
    chart['togglePick']('company:pazar');
    chart['togglePick']('company:metro');
    expect(tokens()).toEqual(['Пазари Юг']);
    chart['togglePick']('company:metro');
    chart['clearPicks']();
    expect(tokens()).toEqual([]);
  });

  it('tells the page which companies the picks stand for, and when there are none', () => {
    const { fixture, chart, narrowed } = create();
    chart['togglePick']('person:Мария Георгиева Колева');
    fixture.detectChanges();
    expect(narrowed.at(-1)).toEqual(new Set(['metro', 'pazar']));
    chart['clearPicks']();
    fixture.detectChanges();
    expect(narrowed.at(-1)).toBeNull();
  });

  it('writes the names on the bars of a person’s companies, and not of a company’s', () => {
    const { chart } = create();
    chart['togglePick']('company:pazar');
    expect([...chart.open()]).toEqual([]);
    chart['togglePick']('person:Мария Георгиева Колева');
    expect([...chart.open()]).toEqual(['metro', 'pazar']);
  });

  it('offers the last picks over an empty field, latest first, kept across visits, until „Изчисти“', () => {
    const first = create();
    first.chart['togglePick']('company:metro');
    first.chart['togglePick']('person:Иван Петров Иванов');
    first.chart['listOpen'].set(true);
    expect(first.chart['listsRecent']()).toBeTrue();
    expect(first.hits()).toEqual(['person:Иван Петров Иванов', 'company:metro']);
    expect(JSON.parse(localStorage.getItem(RECENT)!)).toEqual(['person:Иван Петров Иванов', 'company:metro']);
    first.chart['clearRecent']();
    expect(first.hits()).toEqual([]);
    expect(JSON.parse(localStorage.getItem(RECENT)!)).toEqual([]);
  });

  it('on Escape shuts the list, then empties the field, and only then lets the page have it', () => {
    const { chart, type, key } = create();
    type('метро');
    expect(chart['listShown']()).toBeTrue();
    expect(key('Escape').stopPropagation).toHaveBeenCalled();
    expect([chart['listShown'](), chart['query']()]).toEqual([false, 'метро']);
    expect(key('Escape').stopPropagation).toHaveBeenCalled();
    expect(chart['query']()).toBe('');
    expect(key('Escape').stopPropagation).not.toHaveBeenCalled();
  });

  it('offers „Топлофикация София“ and Петър Петров beside the field, while nothing is picked and nothing typed', () => {
    TestBed.configureTestingModule({
      imports: [CompaniesChartComponent],
      providers: [
        {
          provide: DataService,
          useValue: {
            getData: (name: string) =>
              of(
                name === 'companies.json'
                  ? {
                      ...data,
                      companies: [
                        ...data.companies,
                        { id: 'toplofikacia', label: 'Топлофикация София', names: [{ name: '„Топлофикация София“ ЕАД', from: '2008-01-01', to: null }] },
                      ],
                      posts: [...data.posts, { company: 'toplofikacia', role: 'executive', fullName: 'Петър Руменов Петров', value: ['2024-08-02', null] }],
                    }
                  : null
              ),
          },
        },
      ],
    });
    TestBed.overrideTemplate(CompaniesChartComponent, '<div #canvas></div><input #searchInput />');
    const fixture = TestBed.createComponent(CompaniesChartComponent);
    fixture.detectChanges();
    const chart = fixture.componentInstance;
    expect(
      chart['teaserPool']()
        .map((hit) => hit.key)
        .sort()
    ).toEqual(['company:toplofikacia', 'person:Петър Руменов Петров']);
    expect(['Топлофикация София', 'Петър Петров']).toContain(chart['teaser']()!.token);
    expect(chart['teaserShown']()).toBeTrue();
    chart['query'].set('м');
    expect(chart['teaserShown']()).toBeFalse();
    chart['query'].set('');
    chart['togglePick']('company:toplofikacia');
    expect(chart['teaserShown']()).toBeFalse();
  });
});
