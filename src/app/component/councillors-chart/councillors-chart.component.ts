import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  signal,
  untracked,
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
import { type PersonPhoto, councillorPhoto, indexPeople, initialsOf, shortNameOf } from '../../services/person-photo';
import { readRecentSearches, storeRecentSearches, withRecentSearch } from '../../services/recent-searches';
import { shuffled, teaserTurn } from '../../services/teaser';
import type { DetailContent, GanttContent } from '../../services/chart/content';
import type { RelatedTenureRow } from '../../services/chart/utils';
import type { TimelineEvent } from '../../models';
import { MAYOR, type CommitteesData, type MayorRole } from '../../services/chart/committees';
import {
  type CouncilMayors,
  CouncillorHit,
  CouncillorsData,
  councillorHits,
  councillorMandateRows,
  councillorRowTop,
  yearsInCouncil,
  GROUP_FOCUS_PREFIX,
  INDEPENDENT_FOCUS,
  councillorsChart,
  councillorsChartHeight,
  legendChips,
  pinChip,
  type ZoomWindow,
} from '../../services/chart/councillors';
import { SIDE_PX } from '../../services/chart/councillors-layout';
import { mandateMatcher } from '../../services/chart/question-lights';
import { readCouncillorParam } from '../../services/person-param';
import { type DayWindow, zoomedDays } from '../../services/chart/zoom-window';
import type { QuestionLights } from '../../services/council-questions';

/* The most hits the name search lists; past it, „…и още N“. */
const MAX_SUGGESTIONS = 12;

/* The councillors last picked in the search, by `fullName`. */
const RECENT_STORAGE_KEY = 'znanie-za-sofia.recentCouncillors.v1';

/* The examples the teaser beside the field turns through: these, by their
   three names in councillors.json (one the file no longer holds is skipped), and
   whoever sat on the council for this many years or more, all mandates
   together and rounded as the slider of the years counts them
   (`yearsInCouncil`), so the list follows the data. */
const TEASER_NAMES: readonly string[] = ['Орлин Иванов Алексиев', 'Иван Янчов Таков', 'Иван Михайлов Алексиев', 'Карлос Арналдо Контрера'];
const TEASER_MIN_YEARS = 19;
/* Left out of the teaser, whatever their years. */
const TEASER_LEFT_OUT: ReadonlySet<string> = new Set(['Борислав Иванов Бориславов']);

/* What a press may land on without letting go of the pressed party, besides the
   chart itself: the controls that work beside it, the card of a pressed bar,
   and the questions of „Познаваш ли СОС“ with their strip, whose lights take
   over from the party without erasing it. The click that lights a question
   reaches this chart before the question does, so it has to be told apart
   by where it lands. */
const KEEPS_PARTY = '.councillors-legend-bar button, .name-search-box, .councillors-years, .hover-dim-switch, .detail-panel, app-council-questions';

/* The page /obshtinski-savetnitsi: everyone who sat on the Sofia municipal council since
   2007, a bar a mandate in the colour of the list it was won on, a row a seat.
   A bar's tooltip is the timeline's; a press hands its content to the page,
   which opens it in the detail card. The data is public/data/councillors.json. */
@Component({
  selector: 'app-councillors-chart',
  templateUrl: './councillors-chart.component.html',
  styleUrl: './councillors-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChartZoomNoteComponent, HoverDimSwitchComponent, NgxEchartsDirective],
  host: { '(document:pointerdown)': 'onPagePress($event)', '(document:click)': 'onPageClick($event)' },
})
export class CouncillorsChartComponent {
  /** Portraits, so a councillor with a photo gets it in the tooltip and card. */
  readonly people = input<readonly PersonPhoto[]>([]);
  /** A pressed bar's content, or the expected elections' line's, for the
      page's detail card. */
  readonly picked = output<DetailContent>();
  /** The local elections events.json expects, dashed lines past today. */
  readonly elections = input<readonly TimelineEvent[]>([]);
  /** The councillor whose card the page has open (`fullName`): their bars
      stay lit and the rest fade, as for a pick in the name search, until the
      card closes. */
  readonly open = input<string | null>(null);
  /** The id of the bar whose card the page has open: drawn as the timeline
      draws the pressed bar. */
  readonly selected = input<string | null>(null);
  /** What the question of „Познаваш ли СОС“ shown on the page lights. While
      it holds any bar here, its bars alone stay lit, over the pressed party,
      the picks, the years and the open card, none of which it clears. */
  readonly question = input<QuestionLights | null>(null);
  /** A chip pressed or a person picked while the question lights this chart:
      the reader takes over, and the page lets the question go. */
  readonly released = output<void>();
  /** The years the chart opens on, kept by the page from a link or the
      reader's last visit; its own opening window without them. Read once,
      when the chart is first drawn: from then on the chart keeps its own. */
  readonly zoom = input<DayWindow | null>(null);
  /** The years in view, once the reader has moved them, for the page to keep. */
  readonly zoomed = output<DayWindow>();

  private readonly dataService = inject(DataService);
  private readonly data = this.file<CouncillorsData>('councillors.json');
  /* The mayors' row: who and when from the timeline's offices, whose candidate
     from the committees' file, which the committees' chart under this one
     reads too. Without either the chart has no such row. */
  private readonly roles = this.file<MayorRole[]>('roles.json');
  private readonly committees = this.file<CommitteesData>('committees.json');
  /* What the question lights here, and whether that is any bar at all: a
     question that names nothing in this chart leaves it as it is, and is not
     let go by what the reader does in it. */
  private readonly matcher = computed(() => mandateMatcher(this.question()));
  /** Whether the question lights any bar of this chart. */
  readonly hasLit = computed(() => {
    const matcher = this.matcher();
    return !!matcher && !!this.data()?.councillors.some(matcher);
  });

  private readonly mayors = computed<CouncilMayors | null>(() => {
    const role = this.roles()?.find((r) => r.name === MAYOR);
    const parties = this.committees()?.mayorParties;
    return role && parties ? { items: role.items, mandate: role.mandate, parties } : null;
  });

  private file<T>(name: string) {
    return toSignal(this.dataService.getData<T>(name).pipe(catchError(() => of(null))), { initialValue: null });
  }

  /** The party whose bars stay lit, the rest faded — or `INDEPENDENT_FOCUS`
      for the councillors who moved to the independents; `null` shows all. */
  readonly focusParty = signal<string | null>(null);
  protected readonly INDEPENDENT_FOCUS = INDEPENDENT_FOCUS;
  protected readonly GROUP_FOCUS_PREFIX = GROUP_FOCUS_PREFIX;
  protected readonly SIDE_PX = SIDE_PX;

  /* ---- The legend ---- */

  /** Every chip of the legend: the parties, the council groups, the independents. */
  private readonly allChips = computed(() => {
    const data = this.data();
    return data ? legendChips(data) : [];
  });
  /** The legend opens folded to one row: thirty-odd chips are three rows on a
      wide screen and a dozen on a phone, all of them above the chart. */
  protected readonly legendOpen = signal(false);
  /** How many chips the first row holds, as last measured off the page;
      infinite until then, so nothing is hidden on a guess. */
  protected readonly fit = signal(Number.POSITIVE_INFINITY);
  /** The chips in the order drawn: the legend's, but folded, a pressed chip the
      row would hide comes first. */
  protected readonly chips = computed(() => (this.legendOpen() ? this.allChips() : pinChip(this.allChips(), this.fit(), this.focusParty())));
  private readonly legendList = viewChild<ElementRef<HTMLElement>>('legendList');
  private readonly legendMore = viewChild<ElementRef<HTMLElement>>('legendMore');

  constructor() {
    /* The first row is counted off the page: the list wraps as it always
       did, folded only by a height that cuts it after one row, so the chips
       on the first line are the ones in sight. Counted again whenever the
       list or a chip changes size (the window, the web font arriving, a
       pressed chip in bold), after a change of order, and when the button
       comes or goes, which takes room from the first row without resizing
       anything: a fresh observer reports once on its own. */
    afterRenderEffect((onCleanup) => {
      const list = this.legendList()?.nativeElement;
      this.chips();
      this.legendMore();
      if (!list || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => {
        const items = Array.from(list.children) as HTMLElement[];
        const top = items[0]?.offsetTop;
        const wrapped = items.findIndex((item) => item.offsetTop !== top);
        this.fit.set(wrapped < 0 ? Number.POSITIVE_INFINITY : wrapped);
      });
      observer.observe(list);
      for (const item of Array.from(list.children)) observer.observe(item);
      onCleanup(() => observer.disconnect());
    });
  }

  protected readonly height = computed(() => {
    const data = this.data();
    return data ? councillorsChartHeight(data, this.mayors()) : 0;
  });

  private chart: EChartsType | null = null;
  /* The part of the years in view when the options were last rebuilt. Not a
     signal on purpose: the options read it, but a drag of the slider must not
     rebuild them — ECharts moves the window itself. It is read off the chart
     only when the options are about to be rebuilt, which, set anew, would
     otherwise put the chart back on its opening window. Until the chart is
     drawn, the days the page kept (`zoom`), or `null`: the chart opens on
     the councils. */
  private window: ZoomWindow | DayWindow | null = null;
  private readonly zoomTimer = zoomedDays(inject(DestroyRef), (days) => this.zoomed.emit(days));

  /* ---- The name search over the chart ---- */

  /** What is typed in the field. */
  protected readonly query = signal('');
  /** The list hangs under the field while it has focus and someone to offer. */
  protected readonly listOpen = signal(false);
  /** The row the arrow keys and the pointer highlight, -1 for none. */
  protected readonly active = signal(-1);
  /** The people picked, by `fullName`, in the order they were picked; their
      bars are lit and the rest faded. */
  readonly pickedNames = signal<readonly string[]>([]);

  private readonly allHits = computed(() => {
    const data = this.data();
    return data ? councillorHits(data, this.query()) : [];
  });
  /** The people last picked, latest first, kept across visits. */
  private readonly recentNames = signal<readonly string[]>(readRecentSearches(RECENT_STORAGE_KEY));
  /* Those the file still holds. */
  private readonly recentHits = computed<CouncillorHit[]>(() => {
    const data = this.data();
    return data ? this.recentNames().flatMap((name) => councillorHits(data, name).find((hit) => hit.fullName === name) ?? []) : [];
  });
  /** The field is empty: the list offers the people last picked. */
  protected readonly listsRecent = computed(() => !this.query().trim());
  protected readonly suggestions = computed(() => {
    const photos = indexPeople(this.people());
    const picked = new Set(this.pickedNames());
    return (this.listsRecent() ? this.recentHits() : this.allHits()).slice(0, MAX_SUGGESTIONS).map((hit) => ({
      ...hit,
      photo: councillorPhoto(photos, hit),
      initials: initialsOf(hit.name),
      selected: picked.has(hit.fullName),
    }));
  });
  protected readonly overflow = computed(() => Math.max(0, this.allHits().length - MAX_SUGGESTIONS));
  protected readonly listShown = computed(() => this.listOpen() && this.suggestions().length > 0);
  protected readonly pickedPeople = computed(() => {
    const data = this.data();
    if (!data) return [];
    const photos = indexPeople(this.people());
    return this.pickedNames().map((fullName) => {
      const name = data.councillors.find((m) => m.fullName === fullName)?.name ?? fullName;
      return { fullName, name, short: shortNameOf(name), photo: councillorPhoto(photos, { name, fullName }), initials: initialsOf(name) };
    });
  });

  /* ---- The years in the council ---- */

  /** Each person's whole years on the council. */
  private readonly yearsOf = computed(() => {
    const data = this.data();
    return data ? yearsInCouncil(data) : new Map<string, number>();
  });
  /** The slider's far end: the longest time anyone sat. */
  protected readonly yearsMax = computed(() => Math.max(1, ...this.yearsOf().values()));

  /* The teaser beside the field (`services/teaser.ts`): one example at a time,
     while nothing is picked and nothing typed. */
  private readonly teaserButton = viewChild<ElementRef<HTMLElement>>('teaserButton');
  private readonly teaserIndex = teaserTurn(() => this.teaserButton()?.nativeElement);
  private readonly teaserPool = computed(() => {
    const data = this.data();
    if (!data) return [];
    const longest = [...this.yearsOf()].flatMap(([fullName, years]) => (years >= TEASER_MIN_YEARS ? [fullName] : []));
    const names = [...new Set([...TEASER_NAMES, ...longest])].filter((name) => !TEASER_LEFT_OUT.has(name));
    return shuffled(names.flatMap((name) => councillorHits(data, name).find((hit) => hit.fullName === name) ?? []));
  });
  protected readonly teaser = computed(() => {
    const pool = this.teaserPool();
    if (!pool.length) return null;
    const hit = pool[this.teaserIndex() % pool.length];
    return { ...hit, photo: councillorPhoto(indexPeople(this.people()), hit), initials: initialsOf(hit.name) };
  });
  protected readonly teaserShown = computed(() => !!this.teaser() && !this.pickedNames().length && !this.query());
  /** Where the slider's two handles stand. They are not held in order: either
      can pass the other, and the range is whatever lies between them, so a
      handle caught where the two meet moves both ways. The second is `null`
      at the far end, so it keeps up when the data grows. */
  protected readonly yearsA = signal(0);
  private readonly yearsBSet = signal<number | null>(null);
  protected readonly yearsB = computed(() => Math.min(this.yearsBSet() ?? this.yearsMax(), this.yearsMax()));
  protected readonly yearsFrom = computed(() => Math.min(this.yearsA(), this.yearsB()));
  protected readonly yearsTo = computed(() => Math.max(this.yearsA(), this.yearsB()));
  /** The range the chart filters by; `null` while the slider spans everything. */
  protected readonly yearsRange = computed(() =>
    this.yearsFrom() > 0 || this.yearsTo() < this.yearsMax() ? { min: this.yearsFrom(), max: this.yearsTo() } : null
  );

  protected setYearsA(event: Event): void {
    this.yearsA.set(Number((event.target as HTMLInputElement).value));
  }

  protected setYearsB(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.yearsBSet.set(value >= this.yearsMax() ? null : value);
  }

  protected resetYears(): void {
    this.yearsA.set(0);
    this.yearsBSet.set(null);
  }

  private readonly canvas = viewChild<ElementRef<HTMLElement>>('canvas');
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  /** Whether the hover dims the rest: the switch on the line of the search. */
  private readonly hoverDim = inject(HoverDim).on;

  protected readonly options = computed(() => {
    const data = this.data();
    if (!data) return null;
    /* Every rebuild would put the whole stretch of years back in view; the
       window is read off the chart first, whatever the change. */
    this.keepWindow();
    if (!this.chart && this.window === null) this.window = untracked(() => this.zoom());
    /* While the question lights the chart, a bar pressed opens its card and
       lights nothing more. The window is widened to the question's bars by
       the builder, on top of the one read off the chart: the next rebuild
       reads the widened one back, so it stays. */
    const open = this.hasLit() ? null : this.open();
    const lit = open && !this.pickedNames().includes(open) ? [...this.pickedNames(), open] : this.pickedNames();
    return councillorsChart(
      data,
      this.people(),
      this.focusParty(),
      this.window,
      lit,
      this.yearsRange(),
      this.hoverDim(),
      this.mayors(),
      this.matcher(),
      this.elections(),
      this.selected()
    );
  });

  protected setQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.listOpen.set(true);
    this.active.set(-1);
  }

  protected clearQuery(): void {
    this.query.set('');
    this.active.set(-1);
    this.input()?.nativeElement.focus();
  }

  /** A press on a hit picks the person, or lets them go if already picked.
      A pick takes over from a party pressed in the legend: the chart lights
      one or the other, never both. */
  protected togglePick(fullName: string): void {
    if (this.hasLit()) this.released.emit();
    const adding = !this.pickedNames().includes(fullName);
    this.keepWindow();
    this.focusParty.set(null);
    this.pickedNames.update((names) => (adding ? [...names, fullName] : names.filter((n) => n !== fullName)));
    this.query.set('');
    this.listOpen.set(false);
    this.active.set(-1);
    if (adding) {
      this.setRecent(withRecentSearch(this.recentNames(), fullName));
      this.scrollTo(fullName);
    }
  }

  /** „Изчисти“ after the people picked: lets them all go, and a question lit here, as the ✕ of one pick does. */
  protected clearPicks(): void {
    if (this.hasLit()) this.released.emit();
    this.pickedNames.set([]);
  }

  /** „Изчисти“ over the recent searches: forgets them. */
  protected clearRecent(): void {
    this.setRecent([]);
  }

  private setRecent(names: readonly string[]): void {
    this.recentNames.set(names);
    storeRecentSearches(RECENT_STORAGE_KEY, names);
  }

  protected onSearchKeydown(event: KeyboardEvent): void {
    const options = this.suggestions();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!options.length) return;
      event.preventDefault();
      this.listOpen.set(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.active.set((this.active() + step + options.length) % options.length);
    } else if (event.key === 'Enter') {
      /* Enter with nothing highlighted takes the first hit, so a name typed
         in full needs no arrow. In an empty field it answers nothing. */
      const target = options[this.active()] ?? (this.listsRecent() ? undefined : options[0]);
      if (!target) return;
      event.preventDefault();
      this.togglePick(target.fullName);
    } else if (event.key === 'Escape' && (this.listShown() || this.query())) {
      event.stopPropagation();
      if (this.listShown()) this.listOpen.set(false);
      else this.clearQuery();
    }
  }

  /** Whether councillors.json has loaded, or failed to: until then nobody
      can be found by name. */
  readonly loaded = computed(() => this.data() !== null);

  /** The councillor a link's param names (`?councillor=`, the three names or
      a short one only one person has), by the three names; null for none. */
  councillorOf(param: string | null): string | null {
    const data = this.data();
    return data ? readCouncillorParam(param, data.councillors) : null;
  }

  /** The councillor's mandates, for the card's list of offices. */
  mandatesOf(fullName: string, selected: string | null): RelatedTenureRow[] {
    const data = this.data();
    return data ? councillorMandateRows(data, fullName, selected) : [];
  }

  /** The card of the councillor's latest mandate, as a press on its bar
      hands it out; none before the chart is drawn. */
  latestCard(fullName: string): GanttContent | null {
    const last = this.mandatesOf(fullName, null).at(-1);
    return last?.id ? this.cardById(last.id) : null;
  }

  /** The card of a bar, by its content's id. */
  cardById(id: string): GanttContent | null {
    for (const series of (this.options()?.series ?? []) as { data?: unknown }[]) {
      if (!Array.isArray(series.data)) continue;
      const item = (series.data as { content?: GanttContent }[]).find((d) => d?.content?.id === id);
      if (item?.content) return item.content;
    }
    return null;
  }

  /** Scrolls the page so the highest row of the councillor is in view: the
      chart is taller than a screen, and a pick far down it would light bars
      no one sees. Left alone when the row is already on screen. */
  scrollTo(fullName: string): void {
    this.scrollToRows([fullName]);
  }

  /** Brings the question's bars into view, as a pick's are, and says whether
      it lights any: the page shows the way down to the charts only then. */
  reveal(): boolean {
    const data = this.data();
    const matcher = this.matcher();
    if (!data || !matcher || !this.hasLit()) return false;
    this.scrollToRows(data.councillors.filter(matcher).map((m) => m.fullName));
    return true;
  }

  private scrollToRows(fullNames: readonly string[]): void {
    const data = this.data();
    const el = this.canvas()?.nativeElement;
    const top = data ? councillorRowTop(data, fullNames, this.mayors()) : null;
    if (!el || top === null || typeof window === 'undefined') return;
    const y = el.getBoundingClientRect().top + top;
    if (y > 80 && y < window.innerHeight - 80) return;
    window.scrollTo({ top: window.scrollY + y - window.innerHeight / 3, behavior: 'smooth' });
  }

  protected onChartInit(chart: EChartsType): void {
    this.chart = chart;
  }

  protected toggleParty(id: string): void {
    if (this.hasLit()) this.released.emit();
    this.keepWindow();
    this.pickedNames.set([]);
    this.focusParty.update((current) => (current === id ? null : id));
  }

  /* A click outside the chart lets go of the pressed party. Both ends of the
     click have to be outside: a drag of the years let go past the chart's edge
     is a click on the page too, and a card's ✕ is no longer in the card by the
     time its click gets here. */
  private pressedOutside = false;

  protected onPagePress(event: Event): void {
    this.pressedOutside = this.isOutside(event);
  }

  /* Not while a question lights the chart: the party is out of sight under
     it, and is to be back as it was once the question is let go. */
  protected onPageClick(event: Event): void {
    if (this.focusParty() !== null && !this.hasLit() && this.pressedOutside && this.isOutside(event)) this.focusParty.set(null);
    this.pressedOutside = false;
  }

  /* The canvas is wider than the bars, by the empty margin at its two sides,
     which to the reader is already outside the chart. */
  private isOutside(event: Event): boolean {
    const target = event.target as Element | null;
    const canvas = this.canvas()?.nativeElement;
    if (!canvas || target?.closest?.(KEEPS_PARTY)) return false;
    if (!target || !canvas.contains(target)) return true;
    const { left, right } = canvas.getBoundingClientRect();
    const x = (event as MouseEvent).clientX;
    return x < left + SIDE_PX || x > right - SIDE_PX;
  }

  /* Reads the part of the years in view off the chart, just before a change
     that rebuilds the options would put the whole stretch back. */
  private keepWindow(): void {
    const zoom = (this.chart?.getOption() as { dataZoom?: Partial<ZoomWindow>[] } | undefined)?.dataZoom?.[0];
    if (zoom?.start !== undefined && zoom.end !== undefined) this.window = { start: zoom.start, end: zoom.end };
  }

  /* The reader moved the years, by the slider, the wheel or a drag (a window
     the options set fires no such event): handed to the page once the
     moving stops. */
  protected onDataZoom(): void {
    this.zoomTimer(this.chart, this.options()?.xAxis);
  }

  protected onChartClick(event: ECElementEvent): void {
    const content = (event?.data as { content?: DetailContent } | null | undefined)?.content;
    if (content) this.picked.emit(content);
  }
}
