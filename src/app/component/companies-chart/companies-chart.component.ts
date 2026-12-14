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
import { indexPeople, initialsOf, shortNameOf, type PersonPhoto } from '../../services/person-photo';
import { readRecentSearches, storeRecentSearches, withRecentSearch } from '../../services/recent-searches';
import { shuffled, teaserTurn } from '../../services/teaser';
import type { MayorRole } from '../../services/chart/committees';
import { COMPANIES_SERIES_ID, NAMES_PX, companiesChart, companiesLayout, namesToggle } from '../../services/chart/companies';
import { readHiddenGroups, writeHiddenGroups } from '../../services/company-groups';
import {
  allCompanyHits,
  calledBy,
  companyHits,
  companyPortrait,
  markOf,
  shownCompanies,
  type CompaniesData,
  type CompanyGroup,
  type CompanyHit,
} from '../../services/chart/companies-data';
import type { CompanyParties } from '../../services/chart/company-parties';
import type { GanttContent } from '../../services/chart/content';
import type { CouncillorsData, ZoomWindow } from '../../services/chart/councillors';
import { SIDE_PX } from '../../services/chart/councillors-layout';

/* As in the committees' chart, whose looks (the .scss) this one wears too. */
const NARROW_PX = 640;

/* As in the councillors' search. */
const MAX_SUGGESTIONS = 12;

/* The companies and the people last picked in the name search. */
const RECENT_STORAGE_KEY = 'znanie-za-sofia.recentCompanyPicks.v1';

/* The examples the teaser beside the field turns through, by `CompanyHit.key`:
   the company the site began with, and who runs it today. One the data no
   longer holds, or of a kind the filter hides, is skipped. */
const TEASER_KEYS: readonly string[] = ['company:toplofikacia', 'person:Петър Руменов Петров'];

/** A hit as its row of the list and its token show it: a company's logo, or its mark where it has none; a person's portrait,
    or their initials. */
interface ShownHit extends CompanyHit {
  photo?: string;
  logo?: string;
  initials: string;
  /** On a token: a company's label; a person's two names, as a councillor's token has them, or `short` where they do not fit. */
  token: string;
  short: string;
}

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
  /** The companies of what the name search picked, by id, which the page's lists narrow to; `null` with nothing picked. */
  readonly narrowed = output<ReadonlySet<string> | null>();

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
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly canvas = viewChild<ElementRef<HTMLElement>>('canvas');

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

  /* ---- The name search over the chart, as over the councillors' ---- */

  /** What is typed in the field. */
  protected readonly query = signal('');
  /** The list hangs under the field while it has focus and something to offer. */
  protected readonly listOpen = signal(false);
  /** The row the arrow keys and the pointer highlight, -1 for none. */
  protected readonly active = signal(-1);
  /** What was picked, by `CompanyHit.key`, in the order picked: their bars are lit and the rest faded. */
  readonly pickedKeys = signal<readonly string[]>([]);
  /** What was last picked, latest first, kept across visits. */
  private readonly recentKeys = signal<readonly string[]>(readRecentSearches(RECENT_STORAGE_KEY));

  /* Every hit there is, of the kinds shown, by key: the picks and the recent ones are looked up here. */
  private readonly hitsByKey = computed(() => {
    const data = this.data();
    return new Map(data ? allCompanyHits(data, this.shownGroups()).map((hit) => [hit.key, hit]) : []);
  });
  private readonly allHits = computed(() => {
    const data = this.data();
    return data ? companyHits(data, this.query(), this.shownGroups()) : [];
  });
  /** The field is empty: the list offers what was last picked. */
  protected readonly listsRecent = computed(() => !this.query().trim());
  protected readonly suggestions = computed(() => {
    const picked = new Set(this.pickedKeys());
    const hits = this.listsRecent() ? this.recentKeys().flatMap((key) => this.hitsByKey().get(key) ?? []) : this.allHits();
    return hits.slice(0, MAX_SUGGESTIONS).map((hit) => ({ ...this.show(hit), selected: picked.has(hit.key) }));
  });
  protected readonly overflow = computed(() => Math.max(0, this.allHits().length - MAX_SUGGESTIONS));
  protected readonly listShown = computed(() => this.listOpen() && this.suggestions().length > 0);
  /** The picks as tokens. One of a kind the filter now hides stays, though it lights nothing, until its ✕. */
  protected readonly pickedHits = computed(() => {
    const data = this.data();
    const byKey = new Map(data ? allCompanyHits(data).map((hit) => [hit.key, hit]) : []);
    return this.pickedKeys().flatMap((key) => {
      const hit = byKey.get(key);
      return hit ? [this.show(hit)] : [];
    });
  });

  /* The teaser beside the field (`services/teaser.ts`): one example at a time,
     while nothing is picked and nothing typed. */
  private readonly teaserButton = viewChild<ElementRef<HTMLElement>>('teaserButton');
  private readonly teaserIndex = teaserTurn(() => this.teaserButton()?.nativeElement);
  private readonly teaserPool = computed(() => shuffled(TEASER_KEYS.flatMap((key) => this.hitsByKey().get(key) ?? [])));
  protected readonly teaser = computed(() => {
    const pool = this.teaserPool();
    return pool.length ? this.show(pool[this.teaserIndex() % pool.length]) : null;
  });
  protected readonly teaserShown = computed(() => !!this.teaser() && !this.pickedKeys().length && !this.query());

  /** What the picks light, for the chart; `null` with nothing picked. */
  private readonly lit = computed(() => {
    const picked = this.pickedHits();
    if (!picked.length) return null;
    return {
      people: new Set(picked.flatMap((hit) => (hit.kind === 'person' ? [hit.name] : []))),
      companies: new Set(picked.flatMap((hit) => (hit.kind === 'company' ? hit.companies : []))),
    };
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
      lit: this.lit(),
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
    effect(() => {
      const picked = this.pickedHits();
      this.narrowed.emit(picked.length ? new Set(picked.flatMap((hit) => hit.companies)) : null);
    });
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

  /* A row of the list and a token: a company by its logo, or its mark; a
     person by their portrait, found as on the cards under the chart. */
  private show(hit: CompanyHit): ShownHit {
    if (hit.kind === 'company') {
      const company = this.data()?.companies.find((c) => c.id === hit.companies[0]);
      return { ...hit, ...(company?.logo ? { logo: company.logo } : {}), initials: markOf(hit.name), token: hit.name, short: hit.name };
    }
    const data = this.data();
    const name = data ? calledBy(data, hit.name) : hit.name;
    const photo = companyPortrait(this.photos(), hit.companies[0], { name, fullName: hit.name, councillor: hit.councillor }, !!hit.health);
    return { ...hit, ...(photo ? { photo } : {}), initials: initialsOf(name), token: name, short: shortNameOf(name) };
  }

  private readonly photos = computed(() => indexPeople(this.people()));

  protected setQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.listOpen.set(true);
    this.active.set(-1);
  }

  protected clearQuery(): void {
    this.query.set('');
    this.active.set(-1);
    this.searchInput()?.nativeElement.focus();
  }

  /** A press on a hit picks it, or lets it go if already picked. A person
      picked has their names written on the bars of their companies, and the
      page scrolls to the first of their rows, as to a councillor's. */
  protected togglePick(key: string): void {
    const adding = !this.pickedKeys().includes(key);
    this.keepWindow();
    this.pickedKeys.update((keys) => (adding ? [...keys, key] : keys.filter((k) => k !== key)));
    this.query.set('');
    this.listOpen.set(false);
    this.active.set(-1);
    if (!adding) return;
    this.setRecent(withRecentSearch(this.recentKeys(), key));
    const hit = this.hitsByKey().get(key);
    if (hit?.kind === 'person') this.open.update((open) => new Set([...open, ...hit.companies]));
    this.scrollTo(key);
  }

  /** „Изчисти“ after the picks: lets them all go. */
  protected clearPicks(): void {
    this.keepWindow();
    this.pickedKeys.set([]);
  }

  /** „Изчисти“ over the recent searches: forgets them. */
  protected clearRecent(): void {
    this.setRecent([]);
  }

  private setRecent(keys: readonly string[]): void {
    this.recentKeys.set(keys);
    storeRecentSearches(RECENT_STORAGE_KEY, keys);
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
      this.togglePick(target.key);
    } else if (event.key === 'Escape' && (this.listShown() || this.query())) {
      /* The page's own Escape closes its side card: not while the field has something to shut first. */
      event.stopPropagation();
      if (this.listShown()) this.listOpen.set(false);
      else this.clearQuery();
    }
  }

  /** Scrolls the page so the first row of the pick is in view: the chart is
      taller than a screen. Left alone when the row is already on screen. */
  protected scrollTo(key: string): void {
    const hit = this.hitsByKey().get(key) ?? this.pickedHits().find((h) => h.key === key);
    const row = this.layout().rows.find((r) => r.kind === 'company' && !!hit?.companies.includes(r.id));
    const el = this.canvas()?.nativeElement;
    if (!row || !el || typeof window === 'undefined') return;
    const y = el.getBoundingClientRect().top + row.top;
    if (y > 80 && y < window.innerHeight - 80) return;
    window.scrollTo({ top: window.scrollY + y - window.innerHeight / 3, behavior: 'smooth' });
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
