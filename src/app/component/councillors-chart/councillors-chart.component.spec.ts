import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { DataService } from '../../services/data.service';
import type { CouncillorsData } from '../../services/chart/councillors';
import { CouncillorsChartComponent } from './councillors-chart.component';

/* What a press on the page does to the pressed party while a question of
   „Познаваш ли СОС“ lights the chart. The chart itself is left out (the
   template is cut to the canvas the clicks are measured against): the
   builder's part is tested in councillors.spec.ts. */
describe('CouncillorsChartComponent and a question', () => {
  const data: CouncillorsData = {
    parties: [
      { id: 'a', name: 'A', color: '#111111' },
      { id: 'b', name: 'B', color: '#222222' },
    ],
    terms: [{ id: 't1', name: '2023 – 2027', election: '2023-10-29', value: ['2023-11-13', null] }],
    councillors: [
      { name: 'Анна', fullName: 'Анна Б В', party: 'a', list: 'A', term: 't1', value: ['2023-11-13', null] },
      { name: 'Борис', fullName: 'Борис Г Д', party: 'b', list: 'B', term: 't1', value: ['2023-11-13', null] },
    ],
  };
  const added: HTMLElement[] = [];
  afterEach(() => added.splice(0).forEach((el) => el.remove()));

  const create = () => {
    TestBed.configureTestingModule({
      imports: [CouncillorsChartComponent],
      providers: [{ provide: DataService, useValue: { getData: (name: string) => of(name === 'councillors.json' ? data : null) } }],
    });
    TestBed.overrideTemplate(CouncillorsChartComponent, '<div #canvas style="width: 400px; height: 100px"></div>');
    const fixture = TestBed.createComponent(CouncillorsChartComponent);
    fixture.detectChanges();
    const chart = fixture.componentInstance;
    const light = (fullName: string | null) => {
      fixture.componentRef.setInput('question', fullName ? { councillors: [{ fullName }] } : null);
      fixture.detectChanges();
    };
    return { chart, light };
  };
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

  it('keeps the pressed party through a question lit, a click elsewhere and the question let go', () => {
    const { chart, light } = create();
    chart['toggleParty']('a');
    /* The click on the question's link, before the chart hears of it. */
    press('app-council-questions');
    expect(chart.focusParty()).toBe('a');
    light('Борис Г Д');
    expect(chart.hasLit()).toBeTrue();
    press('div');
    expect(chart.focusParty()).toBe('a');
    light(null);
    expect(chart.focusParty()).toBe('a');
  });

  it('still lets go of the pressed party on a click outside while no question lights it', () => {
    const { chart, light } = create();
    chart['toggleParty']('a');
    /* A question that names no one here lights nothing, and changes nothing. */
    light('Никой');
    expect(chart.hasLit()).toBeFalse();
    press('div');
    expect(chart.focusParty()).toBeNull();
  });

  it('tells the page to let the question go when a chip is pressed, and only while it lights the chart', () => {
    const { chart, light } = create();
    let released = 0;
    chart.released.subscribe(() => released++);
    chart['toggleParty']('a');
    expect(released).toBe(0);
    light('Борис Г Д');
    chart['toggleParty']('b');
    expect(released).toBe(1);
    expect(chart.focusParty()).toBe('b');
  });

  it('tells the page to let the question go on „Изчисти“ after the picks, as the ✕ of one pick does, and only while it lights the chart', () => {
    const { chart, light } = create();
    let released = 0;
    chart.released.subscribe(() => released++);
    chart.pickedNames.set(['Анна Б В']);
    chart['clearPicks']();
    expect(released).toBe(0);
    chart.pickedNames.set(['Анна Б В']);
    light('Борис Г Д');
    chart['clearPicks']();
    expect(released).toBe(1);
    expect(chart.pickedNames()).toEqual([]);
  });
});
