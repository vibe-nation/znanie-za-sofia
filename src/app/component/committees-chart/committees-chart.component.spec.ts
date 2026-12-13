import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { DataService } from '../../services/data.service';
import type { CommitteesData } from '../../services/chart/committees';
import type { CouncillorsData } from '../../services/chart/councillors';
import type { QuestionLights } from '../../services/council-questions';
import { CommitteesChartComponent } from './committees-chart.component';

/* What a question of „Познаваш ли СОС“ does to the committees' chart beside
   the chart itself: the reader's pressed group and card, the members it
   opens, the card it hands the page and the way down to its bars. The chart
   is left out (the template is cut to the canvas the clicks are measured
   against): the builder's part is tested in committees.spec.ts. */
describe('CommitteesChartComponent and a question', () => {
  const T: [string, null] = ['2023-11-13', null];
  const council: CouncillorsData = {
    parties: [
      { id: 'gerb', name: 'ГЕРБ', color: '#2563eb' },
      { id: 'ppdb', name: 'ПП–ДБ', color: '#6d28d9' },
    ],
    terms: [{ id: '2023', name: '2023 – 2027', election: '2023-10-29', value: T }],
    councillors: [
      { name: 'Анна В', fullName: 'Анна Б В', party: 'gerb', list: 'ГЕРБ', term: '2023', value: T },
      { name: 'Борис Д', fullName: 'Борис Г Д', party: 'ppdb', list: 'ПП–ДБ', term: '2023', value: T },
    ],
  };
  const committees: CommitteesData = {
    committees: [
      { id: 'fin', label: 'Финанси', names: [{ name: 'Комисия по финанси', from: '2023-11-13', to: null }] },
      { id: 'arch', label: 'Архитектура', names: [{ name: 'Комисия по архитектура', from: '2023-11-13', to: null }] },
    ],
    posts: [
      { committee: 'fin', role: 'chair', fullName: 'Анна Б В', value: ['2024-02-08', '2025-01-30'] },
      { committee: 'fin', role: 'chair', fullName: 'Анна Б В', value: ['2025-01-30', null] },
      { committee: 'fin', role: 'vice', fullName: 'Борис Г Д', value: ['2024-02-08', null] },
      { committee: 'arch', role: 'member', fullName: 'Борис Г Д', value: ['2024-02-08', null] },
    ],
  };
  const added: HTMLElement[] = [];
  afterEach(() => added.splice(0).forEach((el) => el.remove()));

  const create = () => {
    const files: Record<string, unknown> = { 'committees.json': committees, 'councillors.json': council };
    TestBed.configureTestingModule({
      imports: [CommitteesChartComponent],
      providers: [{ provide: DataService, useValue: { getData: (name: string) => of(files[name] ?? null) } }],
    });
    TestBed.overrideTemplate(CommitteesChartComponent, '<div #canvas style="width: 400px; height: 100px"></div>');
    const fixture = TestBed.createComponent(CommitteesChartComponent);
    fixture.detectChanges();
    const chart = fixture.componentInstance;
    const light = (lights: QuestionLights | null) => {
      fixture.componentRef.setInput('question', lights);
      fixture.detectChanges();
    };
    return { chart, light };
  };
  const ANNA: QuestionLights = { posts: [{ committee: 'fin', fullName: 'Анна Б В' }] };
  const MEMBERS: QuestionLights = { posts: [{ committee: 'arch', role: 'member' }] };
  const NOBODY: QuestionLights = { posts: [{ fullName: 'Никой Никой' }] };

  /* A press and its click on an element of the page, outside the chart. */
  const press = (host: string) => {
    const outer = document.createElement(host);
    const button = document.createElement('button');
    outer.append(button);
    document.body.append(outer);
    added.push(outer);
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  };
  const pickedCard = (chart: CommitteesChartComponent) => chart['pickedCard']();
  const openRows = (chart: CommitteesChartComponent) => chart['layout']().rows.flatMap((row) => (row.open && row.id ? [row.id] : []));

  it('keeps the pressed group and card through a question lit, a click elsewhere and the question let go', () => {
    const { chart, light } = create();
    chart['toggle']('gerb');
    chart['pickCard']('fin');
    /* The click on the question's link, before the chart hears of it. */
    press('app-council-questions');
    expect(chart.focus()).toBe('gerb');
    light(ANNA);
    expect(chart.hasLit()).toBeTrue();
    press('div');
    expect(chart.focus()).toBe('gerb');
    expect(pickedCard(chart)).toBe('fin');
    light(null);
    expect(chart.focus()).toBe('gerb');
    expect(pickedCard(chart)).toBe('fin');
  });

  it('still lets go of the pressed group and card on a click outside while no question lights it', () => {
    const { chart, light } = create();
    chart['toggle']('gerb');
    chart['pickCard']('fin');
    /* A question that names no post here lights nothing, and changes nothing. */
    light(NOBODY);
    expect(chart.hasLit()).toBeFalse();
    press('div');
    expect(chart.focus()).toBeNull();
    expect(pickedCard(chart)).toBeNull();
  });

  it('tells the page to let the question go when a group or a card is pressed, and only while it lights the chart', () => {
    const { chart, light } = create();
    let released = 0;
    chart.released.subscribe(() => released++);
    chart['toggle']('gerb');
    light(NOBODY);
    chart['pickCard']('fin');
    expect(released).toBe(0);
    light(ANNA);
    chart['toggle']('ppdb');
    chart['pickCard']('arch');
    expect(released).toBe(2);
    expect(chart.focus()).toBe('ppdb');
    expect(pickedCard(chart)).toBe('arch');
  });

  it('shows the members of a committee a lit member sits in, while it is lit, without opening it for the reader', () => {
    const { chart, light } = create();
    light(MEMBERS);
    expect(chart.hasLit()).toBeTrue();
    expect(openRows(chart)).toEqual(['arch']);
    expect([...chart.open()]).toEqual([]);
    light(null);
    expect(openRows(chart)).toEqual([]);
  });

  it('lets the question go on a press on the name of a committee it holds open, which ends shut', () => {
    const { chart, light } = create();
    let released = 0;
    chart.released.subscribe(() => released++);
    light(MEMBERS);
    expect(chart['shownOpen']().has('arch')).toBeTrue();
    chart['toggleMembers']('arch');
    expect(released).toBe(1);
    expect([...chart.open()]).toEqual([]);
    /* One the question does not hold open opens for the reader, as before. */
    chart['toggleMembers']('fin');
    expect(released).toBe(1);
    expect([...chart.open()]).toEqual(['fin']);
  });

  it('opens no members for a question that lights nothing here', () => {
    const { chart, light } = create();
    light({ posts: [{ committee: 'arch', role: 'member', fullName: 'Никой Никой' }] });
    expect(chart.hasLit()).toBeFalse();
    expect(openRows(chart)).toEqual([]);
  });

  it('hands out the card of the last bar of a chair or a vice-chair, and none of a post that is not there', () => {
    const { chart } = create();
    const anna = chart.cardOf({ committee: 'fin', role: 'chair', fullName: 'Анна Б В' });
    expect(anna?.id).toBe(`committee|fin|chair|Анна Б В|${Date.parse('2025-01-30')}`);
    expect(chart.cardOf({ committee: 'fin', role: 'vice', fullName: 'Борис Г Д' })?.title).toBe('Борис Г Д');
    expect(chart.cardOf({ committee: 'arch', role: 'chair', fullName: 'Анна Б В' })).toBeNull();
    expect(chart.cardOf({ committee: 'fin', role: 'vice', fullName: 'Анна Б В' })).toBeNull();
  });

  it('brings the lit bars into view only where there are any', () => {
    const { chart, light } = create();
    const scroll = spyOn(window, 'scrollTo');
    expect(chart.reveal()).toBeFalse();
    light(NOBODY);
    expect(chart.reveal()).toBeFalse();
    light(ANNA);
    expect(chart.reveal()).toBeTrue();
    expect(scroll.calls.count()).toBeLessThanOrEqual(1);
  });
});
