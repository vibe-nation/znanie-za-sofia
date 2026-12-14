import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { ECElementEvent, EChartsType } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { catchError, of } from 'rxjs';
import { ChartZoomNoteComponent } from '../chart-zoom-note/chart-zoom-note.component';
import { HoverDimSwitchComponent } from '../hover-dim-switch/hover-dim-switch.component';
import { DataService } from '../../services/data.service';
import { HoverDim } from '../../services/hover-dim';
import type { PersonPhoto } from '../../services/person-photo';
import type { MayorRole } from '../../services/chart/committees';
import { COMPANIES_SERIES_ID, NAMES_PX, companiesChart, companiesLayout, namesToggle } from '../../services/chart/companies';
import { readHiddenGroups, writeHiddenGroups } from '../../services/company-groups';
import { shownCompanies, type CompaniesData, type CompanyGroup } from '../../services/chart/companies-data';
import type { CompanyParties } from '../../services/chart/company-parties';
import type { GanttContent } from '../../services/chart/content';
import type { CouncillorsData, ZoomWindow } from '../../services/chart/councillors';
import { SIDE_PX } from '../../services/chart/councillors-layout';

/* As in the committees' chart, whose looks (the .scss) this one wears too. */
const NARROW_PX = 640;

/* The chart of /obshtinski-druzhestva: who ran each company the municipality
   owns, and who sat on its board, in the colour of the group of whoever was a
   councillor, under the mayors and the council's largest groups. A press on a
   company's name writes its people's names on their bars. The posts are
   public/data/companies.json; the groups, councillors.json; the two rows on
   top, roles.json. */
@Component({
  selector: 'app-companies-chart',
  templateUrl: './companies-chart.component.html',
  styleUrls: ['../committees-chart/committees-chart.component.scss', './companies-chart.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChartZoomNoteComponent, HoverDimSwitchComponent, NgxEchartsDirective],
  host: { '(document:pointerdown)': 'onPagePress($event)' },
})
export class CompaniesChartComponent {
  /** Portraits of whoever sat on the boards. */
  readonly people = input<readonly PersonPhoto[]>([]);
  /** The id of the bar whose card is open: its person's bars stay lit. */
  readonly selected = input<string | null>(null);
  /** A pressed bar's content, for the page's detail card. */
  readonly picked = output<GanttContent>();
  /** The ids of the companies no longer drawn, as the kinds chosen change: the page closes the card of one of them and leaves them out of its lists. */
  readonly hid = output<ReadonlySet<string>>();

  protected readonly SIDE_PX = SIDE_PX;
  /** The column of the companies' names, which a name may not run past (the .scss). */
  protected readonly NAMES_PX = NAMES_PX;

  private readonly dataService = inject(DataService);
  private readonly data = this.file<CompaniesData>('companies.json');
  private readonly council = this.file<CouncillorsData>('councillors.json');
  private readonly roles = this.file<MayorRole[]>('roles.json');
  private readonly parties = this.file<CompanyParties>('company-parties.json');

  protected readonly narrow = signal(false);
  /** The companies whose people are named, by id. */
  readonly open = signal<ReadonlySet<string>>(new Set());
  /** The row whose name is under the mouse. */
  protected readonly hoveredRow = signal<string | null>(null);
  /** Whether the hover dims the rest: the switch on the line of the names' button. */
  protected readonly hoverDim = inject(HoverDim).on;

  /** Set once the browser has drawn the page: the choice is read from storage then, never on the server. */
  private readonly browser = signal(false);
  /** Whether the filter's panel, the kinds of company to show, is open. */
  protected readonly filterOpen = signal(false);
  private readonly filter = viewChild<ElementRef<HTMLElement>>('filter');

  /** The kinds the reader hid; `null` until they press a box, when the stored ones stand. */
  private readonly chosen = signal<ReadonlySet<string> | null>(null);

  protected readonly groups = computed<CompanyGroup[]>(() => this.data()?.groups ?? []);

  protected readonly hiddenGroups = computed<ReadonlySet<string>>(
    () => this.chosen() ?? (this.browser() ? readHiddenGroups(this.groups().map((group) => group.id)) : new Set<string>())
  );

  /** How many of the kinds are hidden: the filter's button says how many of all are shown. */
  protected readonly hiddenCount = computed(() => this.groups().filter((group) => this.hiddenGroups().has(group.id)).length);
  protected readonly filterLabel = computed(() => {
    const all = this.groups().length;
    const hidden = this.hiddenCount();
    return hidden ? `Филтър: показани ${all - hidden} от ${all} вида дружества` : 'Филтър: показани всички видове дружества';
  });

  /** The kinds drawn; `null` where the data has no kinds, which draws every company. */
  private readonly shownGroups = computed(() => {
    const groups = this.groups();
    if (!groups.length) return null;
    const hidden = this.hiddenGroups();
    return new Set(groups.flatMap((group) => (hidden.has(group.id) ? [] : [group.id])));
  });

  protected readonly layout = computed(() => {
    const data = this.data();
    return data
      ? companiesLayout(data, { narrow: this.narrow(), roles: this.roles(), open: this.open(), groups: this.shownGroups() })
      : { rows: [], height: 0 };
  });

  /** What the names' button opens; with no kind ticked, nothing, and the button is off. */
  protected readonly names = computed(() => namesToggle(this.layout().rows, this.open()));
  protected readonly allOpen = computed(() => this.names().allOpen);

  private chart: EChartsType | null = null;
  /* Not signals: a drag of the slider must not rebuild the options. */
  private window: ZoomWindow | null = null;
  private windowNarrow = false;

  protected readonly options = computed(() => {
    const data = this.data();
    const council = this.council();
    if (!data || !council) return null;
    const narrow = this.narrow();
    this.keepWindow();
    if (this.windowNarrow !== narrow) this.window = null;
    this.windowNarrow = narrow;
    return companiesChart(data, council, {
      people: this.people(),
      window: this.window,
      narrow,
      roles: this.roles(),
      open: this.open(),
      groups: this.shownGroups(),
      selected: this.selected(),
      parties: this.parties(),
      hoverDim: this.hoverDim(),
    });
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    /* The ids of the companies out of the chart, which the page holds against its open card. */
    const hiddenCompanies = computed(() => {
      const data = this.data();
      const shown = new Set(data ? shownCompanies(data, this.shownGroups()).map((company) => company.id) : []);
      return new Set(data ? data.companies.flatMap((company) => (shown.has(company.id) ? [] : [company.id])) : []);
    });
    effect(() => this.hid.emit(hiddenCompanies()));
    afterNextRender(() => {
      this.browser.set(true);
      const observer = new ResizeObserver(() => this.narrow.set(host.clientWidth < NARROW_PX));
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  private file<T>(name: string) {
    return toSignal(this.dataService.getData<T>(name).pipe(catchError(() => of(null))), { initialValue: null });
  }

  /* The mouse alone: after a tap there is no leaving the name. */
  protected hoverRow(event: PointerEvent, id: string): void {
    if (event.pointerType !== 'mouse') return;
    const series = this.options()?.series.find((s: { id: string }) => s.id === COMPANIES_SERIES_ID);
    const dataIndex = series?.data.findIndex((item: { rowId?: string }) => item.rowId === id) ?? -1;
    if (dataIndex < 0) return;
    this.hoveredRow.set(id);
    /* A moment later: the canvas the mouse comes off is yet to light all its bars. */
    setTimeout(() => {
      if (this.hoveredRow() === id) this.chart?.dispatchAction({ type: 'highlight', seriesId: COMPANIES_SERIES_ID, dataIndex });
    });
  }

  protected leaveRow(): void {
    this.hoveredRow.set(null);
    this.chart?.dispatchAction({ type: 'downplay', seriesId: COMPANIES_SERIES_ID });
  }

  protected toggleRow(id: string): void {
    this.leaveRow();
    this.open.update((open) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** A row's name fades while another's is under the mouse, where the hover dims. */
  protected isDim(id: string): boolean {
    const hovered = this.hoverDim() ? this.hoveredRow() : null;
    return hovered !== null && hovered !== id;
  }

  protected toggleAll(): void {
    const { ids, allOpen } = this.names();
    this.open.set(new Set(allOpen ? [] : ids));
  }

  protected isShown(id: string): boolean {
    return !this.hiddenGroups().has(id);
  }

  protected toggleGroup(id: string): void {
    const next = new Set(this.hiddenGroups());
    if (!next.delete(id)) next.add(id);
    this.chosen.set(next);
    writeHiddenGroups(next);
  }

  protected toggleFilter(): void {
    this.filterOpen.update((open) => !open);
  }

  /* Escape closes the panel alone, not the page's side card as well (the
     page listens on the document), and gives the focus back to its button. */
  protected closeFilter(event: Event): void {
    if (!this.filterOpen()) return;
    event.stopPropagation();
    this.filterOpen.set(false);
    this.filter()?.nativeElement.querySelector('button')?.focus();
  }

  /* A press anywhere outside the filter closes its panel. */
  protected onPagePress(event: PointerEvent): void {
    if (!this.filterOpen()) return;
    const filter = this.filter()?.nativeElement;
    if (filter && event.target instanceof Node && !filter.contains(event.target)) this.filterOpen.set(false);
  }

  protected onChartInit(chart: EChartsType): void {
    this.chart = chart;
  }

  protected onChartClick(event: ECElementEvent): void {
    const content = (event?.data as { content?: GanttContent } | null | undefined)?.content;
    if (content) this.picked.emit(content);
  }

  /* The years in view, before a rebuild of the options would reset them. */
  private keepWindow(): void {
    const zoom = (this.chart?.getOption() as { dataZoom?: Partial<ZoomWindow>[] } | undefined)?.dataZoom?.[0];
    if (zoom?.start !== undefined && zoom.end !== undefined) this.window = { start: zoom.start, end: zoom.end };
  }
}
