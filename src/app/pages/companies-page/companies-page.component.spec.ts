import { Component, input, output } from '@angular/core';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { CompaniesChartComponent } from '../../component/companies-chart/companies-chart.component';
import { DetailCardBodyComponent } from '../../component/detail-card-body/detail-card-body.component';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import type { CompanyTable } from '../../services/chart/companies-data';
import type { GanttContent } from '../../services/chart/content';
import { DataService } from '../../services/data.service';
import { CompaniesPageComponent } from './companies-page.component';

/* The page's own part: the two lists, what the note under a table says, the
   portraits, the companies the chart's filter hides and the card it closes
   when its company leaves the chart. The
   chart, the card and the navigation are stand-ins: what they do is their own
   specs'. */
@Component({ selector: 'app-companies-chart', template: '' })
class CompaniesChartStub {
  readonly people = input<unknown>();
  readonly selected = input<unknown>();
  readonly picked = output<GanttContent>();
  readonly hid = output<ReadonlySet<string>>();
  readonly narrowed = output<ReadonlySet<string> | null>();
}

@Component({ selector: 'app-detail-card-body', template: '' })
class DetailCardBodyStub {
  readonly content = input<unknown>();
  readonly people = input<unknown>();
}

@Component({ selector: 'app-navigation', template: '' })
class NavigationStub {}

const table = (company: string, more: Partial<CompanyTable> = {}): CompanyTable => ({
  company,
  name: `„${company}“ ЕАД`,
  mark: company,
  now: [],
  rows: [{ name: 'А Б В', role: 'Управител', from: '1 юни 2009 г.*', to: 'днес', decision: '' }],
  ...more,
});

describe('CompaniesPageComponent', () => {
  const create = (tables: CompanyTable[], photos: Record<string, unknown[]> = {}) => {
    TestBed.configureTestingModule({
      imports: [CompaniesPageComponent],
      providers: [provideRouter([]), { provide: DataService, useValue: { getData: (file: string) => of(photos[file] ?? []) } }],
    });
    TestBed.overrideComponent(CompaniesPageComponent, {
      remove: { imports: [CompaniesChartComponent, DetailCardBodyComponent, NavigationComponent] },
      add: { imports: [CompaniesChartStub, DetailCardBodyStub, NavigationStub] },
    });
    const fixture = TestBed.createComponent(CompaniesPageComponent);
    fixture.componentRef.setInput('tables', tables);
    fixture.detectChanges();
    return fixture;
  };
  const note = (el: HTMLElement, company: string) => el.querySelector(`#companies-${company} .companies-note`)?.textContent?.trim() ?? null;

  it('lists the healthcare companies under a heading of their own, after the rest', () => {
    const el: HTMLElement = create([table('metro'), table('dkc-7', { health: true })]).nativeElement;
    const headings = [...el.querySelectorAll('.companies-list h2')].map((h) => h.textContent?.trim());
    expect(headings).toEqual(['Дружества', 'Лечебни заведения']);
  });

  it('says under a healthcare company’s table where its data begin, and what was not looked for', () => {
    const el: HTMLElement = create([table('metro'), table('dkc-7', { health: true }), table('dkc-8', { health: true, starred: true })]).nativeElement;
    const start =
      'Данните започват от първото вписване на ръководството в Търговския регистър; кой е управлявал дружеството от 19 ноември 2007 г. дотогава, не е търсено.';
    expect(note(el, 'metro')).toBeNull();
    expect(note(el, 'dkc-7')).toBe(start);
    expect(note(el, 'dkc-8')).toContain('със звезда – на вписването в Търговския регистър.');
    expect(note(el, 'dkc-8')).toContain(start);
  });

  it('shows on a healthcare company no portrait found by the name alone', async () => {
    const photos = { 'councillor-photos.json': [{ name: 'А Б Иванов', photo: 'assets/councillors/a.jpg' }] };
    const person = { name: 'А Иванов', fullName: 'А Б Иванов' };
    const fixture = create([table('metro'), table('dkc-7', { health: true })], photos);
    await fixture.whenStable();
    const page = fixture.componentInstance as unknown as { photoOf: (t: CompanyTable, p: typeof person) => string | undefined };
    expect(page.photoOf(table('metro'), person)).toBe('assets/councillors/a.jpg');
    expect(page.photoOf(table('dkc-7', { health: true }), person)).toBeUndefined();
  });

  it('leaves out of the lists the companies the chart’s filter hides, and a list with none left under its heading', () => {
    const fixture = create([table('metro'), table('toplo'), table('dkc-7', { health: true })]);
    const el: HTMLElement = fixture.nativeElement;
    const names = () => [...el.querySelectorAll('.companies-company')].map((row) => row.querySelector('.companies-table')?.id);
    const headings = () => [...el.querySelectorAll('.companies-list h2')].map((h) => h.textContent?.trim());
    fixture.componentInstance.hide(new Set(['toplo', 'dkc-7']));
    fixture.detectChanges();
    expect(names()).toEqual(['companies-metro']);
    expect(headings()).toEqual(['Дружества']);
    fixture.componentInstance.hide(new Set());
    fixture.detectChanges();
    expect(names()).toEqual(['companies-metro', 'companies-toplo', 'companies-dkc-7']);
  });

  it('narrows the lists to the companies the chart’s name search picked, and says when the filter hides them all', async () => {
    const fixture = create([table('metro'), table('toplo'), table('dkc-7', { health: true })]);
    const el: HTMLElement = fixture.nativeElement;
    const names = () => [...el.querySelectorAll('.companies-company')].map((row) => row.querySelector('.companies-table')?.id);
    const empty = () => el.querySelector('.pg-empty')?.textContent?.trim() ?? null;
    /* The chart waits for the browser to idle. */
    const [chartBlock] = await fixture.getDeferBlocks();
    await chartBlock.render(DeferBlockState.Complete);
    const chart = fixture.debugElement.query((d) => d.componentInstance instanceof CompaniesChartStub).componentInstance as CompaniesChartStub;
    const emit = (narrowed: ReadonlySet<string> | null) => {
      chart.narrowed.emit(narrowed);
      fixture.detectChanges();
    };

    emit(new Set(['metro', 'dkc-7']));
    expect(names()).toEqual(['companies-metro', 'companies-dkc-7']);
    expect(empty()).toBeNull();

    fixture.componentInstance.hide(new Set(['metro', 'dkc-7']));
    fixture.detectChanges();
    expect(names()).toEqual([]);
    expect(empty()).toBe('Избраното в търсенето е сред видовете дружества, скрити с филтъра над графиката.');

    fixture.componentInstance.hide(new Set());
    emit(null);
    expect(names()).toEqual(['companies-metro', 'companies-toplo', 'companies-dkc-7']);
    expect(empty()).toBeNull();
  });

  it('keeps the card open whatever the search picks, as the chart keeps every row', () => {
    const page = create([table('metro'), table('toplo')]).componentInstance;
    page.open({ id: 'company|toplo|executive|А Б В|1' } as GanttContent);
    page.narrowed.set(new Set(['metro']));
    expect(page.content()).not.toBeNull();
  });

  it('closes the card of a company the chart no longer draws, and no other', () => {
    const page = create([table('metro')]).componentInstance;
    page.open({ id: 'company|dkc-7|executive|А Б В|1215043200000' } as GanttContent);
    page.hide(new Set(['metro']));
    expect(page.content()).not.toBeNull();
    page.hide(new Set(['dkc-7']));
    expect(page.content()).toBeNull();
    /* The mayors' row is no company: its cards stay whatever is hidden. */
    page.open({ id: 'company|mayor|mayor|А Б В|1' } as GanttContent);
    page.hide(new Set(['dkc-7', 'metro']));
    expect(page.content()).not.toBeNull();
  });
});
