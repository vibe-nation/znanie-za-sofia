import { Component, input, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import councillorsJson from '../../../../public/data/councillors.json';
import { CommitteesChartComponent } from '../../component/committees-chart/committees-chart.component';
import { CouncillorsChartComponent } from '../../component/councillors-chart/councillors-chart.component';
import { DetailCardBodyComponent } from '../../component/detail-card-body/detail-card-body.component';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import type { GanttContent } from '../../services/chart/content';
import type { CouncilQuestion } from '../../services/council-questions';
import { DataService } from '../../services/data.service';
import { CouncillorsPageComponent } from './councillors-page.component';

/* The page's own part of „Познаваш ли СОС“: the section there or not, and
   Escape over a card and a lit question. The charts, the card and the
   navigation are stand-ins: what they do is their own specs'. */
@Component({ selector: 'app-councillors-chart', template: '' })
class CouncillorsChartStub {
  readonly people = input<unknown>();
  readonly open = input<unknown>();
  readonly question = input<unknown>();
  readonly picked = output<GanttContent>();
  readonly released = output<void>();
  readonly hasLit = signal(false);
}

@Component({ selector: 'app-committees-chart', template: '' })
class CommitteesChartStub {
  readonly people = input<unknown>();
  readonly selected = input<unknown>();
  readonly question = input<unknown>();
  readonly picked = output<GanttContent>();
  readonly released = output<void>();
  readonly hasLit = signal(false);
}

@Component({ selector: 'app-detail-card-body', template: '' })
class DetailCardBodyStub {
  readonly content = input<unknown>();
  readonly people = input<unknown>();
  readonly markedVoters = input<unknown>();
}

@Component({ selector: 'app-navigation', template: '' })
class NavigationStub {}

describe('CouncillorsPageComponent and „Познаваш ли СОС“', () => {
  const QUESTION: CouncilQuestion = {
    id: 'q',
    question: 'Знаеш ли кой?',
    text: 'Той.',
    councillors: [{ fullName: 'Анна Б В' }],
    sources: [{ name: 'Съветът', link: ['https://council.sofia.bg/'], quote: 'Той.' }],
  };
  const CARD = { id: 'committee|fin|chair|Анна Б В|1', title: 'Анна Б В' } as GanttContent;

  const create = (questions: CouncilQuestion[], showQuestions = true) => {
    TestBed.configureTestingModule({
      imports: [CouncillorsPageComponent],
      providers: [provideRouter([]), { provide: DataService, useValue: { getData: () => of([]) } }],
    });
    TestBed.overrideComponent(CouncillorsPageComponent, {
      remove: { imports: [CouncillorsChartComponent, CommitteesChartComponent, DetailCardBodyComponent, NavigationComponent] },
      add: { imports: [CouncillorsChartStub, CommitteesChartStub, DetailCardBodyStub, NavigationStub] },
    });
    const fixture = TestBed.createComponent(CouncillorsPageComponent);
    fixture.componentRef.setInput('questions', questions);
    fixture.componentRef.setInput('showQuestions', showQuestions);
    fixture.detectChanges();
    return fixture;
  };
  const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

  it('closes an open card on the first Escape, keeping the question lit, and lets the question go on the second', () => {
    const fixture = create([QUESTION]);
    const page = fixture.componentInstance;
    page.lit.set('q');
    page.open(CARD);
    escape();
    expect(page.content()).toBeNull();
    expect(page.lit()).toBe('q');
    escape();
    expect(page.lit()).toBeNull();
  });

  it('lets the question go on Escape when no card is open', () => {
    const page = create([QUESTION]).componentInstance;
    page.lit.set('q');
    escape();
    expect(page.lit()).toBeNull();
  });

  it('marks the voters of the lit question in a card of its decision alone', () => {
    const page = create([{ ...QUESTION, ballots: { election: '2024-004', vote: 'За', names: ['Анна В'] } }]).componentInstance;
    const marked = () => page['markedVoters']();
    const none = marked();
    expect(none.size).toBe(0);
    page.open({ ...CARD, election: { key: '2024-004' } } as GanttContent);
    expect(marked().size).toBe(0);
    page.lit.set('q');
    expect([...marked()]).toEqual(['Анна В']);
    page.open({ ...CARD, id: 'other', election: { key: '2024-006' } } as GanttContent);
    expect(marked()).toBe(none);
  });

  it('shows the first question with its section, and no section without questions', () => {
    const shown = create([QUESTION]).nativeElement as HTMLElement;
    expect(shown.querySelector('app-council-questions')?.textContent).toContain('Знаеш ли кой?');
    TestBed.resetTestingModule();
    const empty = create([]).nativeElement as HTMLElement;
    expect(empty.querySelector('app-council-questions')).toBeNull();
    expect(empty.querySelector('h2')?.textContent).toContain('Общински съветници');
  });

  it('keeps the section hidden unless the route asks for it, with the questions there', () => {
    TestBed.configureTestingModule({
      imports: [CouncillorsPageComponent],
      providers: [provideRouter([]), { provide: DataService, useValue: { getData: () => of([]) } }],
    });
    TestBed.overrideComponent(CouncillorsPageComponent, {
      remove: { imports: [CouncillorsChartComponent, CommitteesChartComponent, DetailCardBodyComponent, NavigationComponent] },
      add: { imports: [CouncillorsChartStub, CommitteesChartStub, DetailCardBodyStub, NavigationStub] },
    });
    const fixture = TestBed.createComponent(CouncillorsPageComponent);
    fixture.componentRef.setInput('questions', [QUESTION]);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('app-council-questions')).toBeNull();
    expect(page.querySelector('h2')?.textContent).toContain('Общински съветници');
  });
});

describe('CouncillorsPageComponent and the years its charts open on', () => {
  const KEY = 'znanie-za-sofia.councillorsZoom';
  const MAYORS_IN_VIEW = '1990-10-08..2024-01-06';
  let kept: string | null;

  beforeEach(() => (kept = localStorage.getItem(KEY)));
  afterEach(() => (kept === null ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, kept)));

  const zoomWith = (queryParams: Record<string, string>) => {
    TestBed.configureTestingModule({
      imports: [CouncillorsPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } } },
        { provide: DataService, useValue: { getData: () => of([]) } },
      ],
    });
    return TestBed.createComponent(CouncillorsPageComponent).componentInstance['councillorsZoom']();
  };

  it('opens on the first council, not on the mayors before it, whatever the last visit showed', () => {
    localStorage.setItem(KEY, MAYORS_IN_VIEW);
    /* The day before the first sitting, as the chart's own opening window. */
    const firstSitting = councillorsJson.terms.map((t) => t.value[0] as string).sort()[0];
    const from = new Date(Date.parse(firstSitting) - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    expect(zoomWith({})).toEqual({ from, to: '2024-01-06' });
  });

  it('opens on the years a link names, the mayors before the councils too', () => {
    expect(zoomWith({ zoom: MAYORS_IN_VIEW })).toEqual({ from: '1990-10-08', to: '2024-01-06' });
  });
});
