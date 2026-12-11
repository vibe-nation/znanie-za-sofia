import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { ECElementEvent, EChartsType } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { catchError, of } from 'rxjs';
import { TipDirective } from '../../directives/tip.directive';
import { DataService } from '../../services/data.service';
import type { PersonPhoto } from '../../services/person-photo';
import {
  type CommitteeChip,
  type CommitteesData,
  type MayorRole,
  POSTS_SERIES_ID,
  committeeChips,
  committeesChart,
  committeesLayout,
} from '../../services/chart/committees';
import type { GanttContent } from '../../services/chart/content';
import type { CouncillorsData, ZoomWindow } from '../../services/chart/councillors';
import { SIDE_PX } from '../../services/chart/councillors-layout';

/* Narrower than this the committees' names go over their bars. The chart's
   own width, not the window's: the open card takes part of the page. */
const NARROW_PX = 640;

/* What a press may land on without letting go of the pressed group. */
const KEEPS_FOCUS = '.committees-legend button, .committees-all, .committees-canvas, .committees-name, .detail-panel';

/* The second chart of /obshtinski-savetnitsi: which group had the chair and
   the vice-chairs of each standing committee of the municipal council, under
   the mayors of those years; a press on a committee's name opens its members.
   The posts are public/data/committees.json; the
   groups, councillors.json; the mayors, roles.json. */
@Component({
  selector: 'app-committees-chart',
  templateUrl: './committees-chart.component.html',
  styleUrl: './committees-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgxEchartsDirective, TipDirective],
  host: { '(document:pointerdown)': 'onPagePress($event)', '(document:click)': 'onPageClick($event)' },
})
export class CommitteesChartComponent {
  /** Portraits, so a councillor with a photo gets it in the tooltip and card. */
  readonly people = input<readonly PersonPhoto[]>([]);
  /** The id of the bar whose card the page has open, here or in the
      councillors' chart: its person's bars stay lit and the rest are dimmed
      until the card closes. */
  readonly selected = input<string | null>(null);
  /** A pressed bar's content, for the page's detail card. */
  readonly picked = output<GanttContent>();

  protected readonly SIDE_PX = SIDE_PX;

  private readonly dataService = inject(DataService);
  private readonly data = toSignal(this.dataService.getData<CommitteesData>('committees.json').pipe(catchError(() => of(null))), { initialValue: null });
  private readonly council = toSignal(this.dataService.getData<CouncillorsData>('councillors.json').pipe(catchError(() => of(null))), {
    initialValue: null,
  });
  /** The timeline's offices, for the mayors' row; without them the chart has none. */
  private readonly roles = toSignal(this.dataService.getData<MayorRole[]>('roles.json').pipe(catchError(() => of(null))), { initialValue: null });

  /** The group whose bars stay lit, the rest faded; `null` shows all. */
  readonly focus = signal<string | null>(null);
  protected readonly narrow = signal(false);

  protected readonly chips = computed(() => {
    const data = this.data();
    const council = this.council();
    return data && council ? committeeChips(data, council) : [];
  });

  /** The committees whose members are shown, by id. */
  readonly open = signal<ReadonlySet<string>>(new Set());

  /** The row whose name is under the mouse: its bars stay, the rest dim. A
      person's own bars do the same under the pointer, within the chart. */
  protected readonly hoveredRow = signal<number | null>(null);

  /** The rows and the chart's height: the names are written over the canvas. */
  protected readonly layout = computed(() => {
    const data = this.data();
    const council = this.council();
    return data && council ? committeesLayout(data, council, { narrow: this.narrow(), roles: this.roles(), open: this.open() }) : { rows: [], height: 0 };
  });

  /** Every committee that has members is open. */
  protected readonly allOpen = computed(() => {
    const open = this.open();
    return this.layout().rows.every((row) => !row.id || !row.members || open.has(row.id));
  });

  private readonly canvas = viewChild<ElementRef<HTMLElement>>('canvas');
  private chart: EChartsType | null = null;
  /* The years in view when the options were last rebuilt, and whether the
     chart was narrow then: the two open on different years. Not a signal: a
     drag of the slider must not rebuild the options. */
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
    return committeesChart(data, council, {
      people: this.people(),
      focus: this.focus(),
      window: this.window,
      narrow,
      roles: this.roles(),
      open: this.open(),
      selected: this.selected(),
    });
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(() => this.narrow.set(host.clientWidth < NARROW_PX));
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected tipOf(chip: CommitteeChip): string {
    return `${chip.name}: председатели – ${chip.chairs}, зам.-председатели – ${chip.vices}`;
  }

  protected toggle(id: string): void {
    this.focus.update((current) => (current === id ? null : id));
  }

  /* The mouse alone: after a tap there is no leaving the name, and the rest
     would stay dim. */
  protected hoverRow(event: PointerEvent, row: number): void {
    if (event.pointerType !== 'mouse') return;
    const series = this.options()?.series.find((s: { id: string }) => s.id === POSTS_SERIES_ID);
    const dataIndex = series?.data.findIndex((item: { row?: number }) => item.row === row) ?? -1;
    if (dataIndex < 0) return;
    this.hoveredRow.set(row);
    /* A moment later: coming off the canvas, the mouse is yet to tell it so,
       and the chart then lights all its bars. */
    setTimeout(() => {
      if (this.hoveredRow() === row) this.chart?.dispatchAction({ type: 'highlight', seriesId: POSTS_SERIES_ID, dataIndex });
    });
  }

  protected leaveRow(): void {
    this.hoveredRow.set(null);
    this.chart?.dispatchAction({ type: 'downplay', seriesId: POSTS_SERIES_ID });
  }

  protected toggleMembers(id: string): void {
    this.leaveRow();
    this.open.update((open) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected toggleAll(): void {
    const all = this.layout().rows.flatMap((row) => (row.id && row.members ? [row.id] : []));
    this.open.set(new Set(this.allOpen() ? [] : all));
  }

  protected onChartInit(chart: EChartsType): void {
    this.chart = chart;
  }

  protected onChartClick(event: ECElementEvent): void {
    const content = (event?.data as { content?: GanttContent } | null | undefined)?.content;
    if (content) this.picked.emit(content);
  }

  /* A click outside the chart lets go of the pressed group. Both ends of the
     click have to be outside: a drag of the years let go past the chart's edge
     is a click on the page too. */
  private pressedOutside = false;

  protected onPagePress(event: Event): void {
    this.pressedOutside = this.isOutside(event);
  }

  protected onPageClick(event: Event): void {
    if (this.focus() !== null && this.pressedOutside && this.isOutside(event)) this.focus.set(null);
    this.pressedOutside = false;
  }

  private isOutside(event: Event): boolean {
    const target = event.target as Element | null;
    return !!this.canvas() && !target?.closest?.(KEEPS_FOCUS);
  }

  /* Reads the years in view off the chart, just before a change that rebuilds
     the options would put the chart back on its opening window. */
  private keepWindow(): void {
    const zoom = (this.chart?.getOption() as { dataZoom?: Partial<ZoomWindow>[] } | undefined)?.dataZoom?.[0];
    if (zoom?.start !== undefined && zoom.end !== undefined) this.window = { start: zoom.start, end: zoom.end };
  }
}
