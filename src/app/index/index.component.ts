import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  WritableSignal,
  computed,
  effect,
  inject,
  signal,
  viewChild,
  DestroyRef,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { NavigationComponent } from '../component/navigation/navigation.component';
import { TipDirective } from '../directives/tip.directive';
import { NgxEchartsDirective, provideEchartsCore } from 'ngx-echarts';
import * as echarts from 'echarts/core';
import { CustomChart, LineChart } from 'echarts/charts';
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapPiecewiseComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
/* `labelLayout.hideOverlap` on the lines' numbers. */
import { LabelLayout } from 'echarts/features';
import type { ECElementEvent, ECharts, EChartsCoreOption } from 'echarts/core';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import moment from 'moment';
import { DataService } from '../services/data.service';
import { SeoService } from '../services/seo.service';
import {
  TAG_HEADER_PREFIX,
  RelatedTenureRow,
  EventLinePaint,
  GanttSeriesData,
  dimGanttSeries,
  emphasisedLineNames,
  buildGanttCategories,
  buildSeries,
  groupsByTag,
  groupsOfPerson,
  highlightGanttSeries,
  latestTenureIn,
  lightGanttSeries,
  markLineHaloId,
  closedLine,
  echoLineData,
  paintEventLineData,
  personOf,
  relatedTenuresIn,
  rolesAxisLabels,
  sameMembers,
} from '../services/chart/utils';
import { assignBarColors } from '../services/chart/bar-colors';
import { DetailContent, GanttContent, GanttItem, V } from '../services/chart/content';
import { resizeKeepingHover, resnapLinesOnHoverEnd } from '../services/chart/hover-state';
import { FlashHandle, flashLine, mirrorEventLineHover, setLineHoverable } from '../services/chart/live-paint';
import { observeSettledSize } from '../services/chart/settled-resize';
import {
  EVENT_LINE_SERIES_ID,
  EVENT_LINE_ECHO_SERIES_ID,
  ROLES_MAX_VISIBLE_ROWS,
  ROLES_SERIES_ID,
  ROLES_SLIDER_ID,
  rolesWindowStart,
  timeline,
  XAXIS_ZOOM_ID,
  LineChart as ChartLine,
  linesBlockPx,
  XAXIS_LABELS_PX,
  LinePick,
  lineSeriesData,
  lineSeriesId,
  LitStretch,
  litLineData,
  litLineSeriesId,
  gridLeftFor,
  gridRightPx,
} from '../services/chart/chart';
import { timeWindow, valueAxes, valueAxisRanges } from '../services/chart/value-axes';
import { legendColumnWidth, legendRunsUnder, pointCard, pointCardId, splitLineName } from '../services/chart/lines-legend';
import {
  CURRENCIES,
  Currency,
  MoneyChoice,
  MoneyView,
  Magnitude,
  largestMagnitude,
  moneyInView,
  readStoredLabels,
  readStoredMoney,
  sameMoney,
  scaleOptions,
  storeLabels,
  storeMoney,
} from '../services/chart/money';
import { SegmentedComponent, SegmentedOption } from '../component/segmented/segmented.component';
import { LinesLegendComponent } from '../component/lines-legend/lines-legend.component';
import { DatedItem, adjustImpreciseOverlaps, civilDay } from '../services/utils';
import { ToplofikaciaGovernanceComponent } from '../component/toplofikacia-governance/toplofikacia-governance.component';
import { LastUpdatedComponent } from '../component/last-updated/last-updated.component';
import { ManagementRosterComponent } from '../component/management-roster/management-roster.component';
import { CompanyParties, tieRoleParties } from '../services/chart/company-parties';
import { EMPTY_MANAGEMENT, ManagementRoster, managementRoster } from '../services/management-roster';
import {
  GOVERNANCE_GROUPS,
  GoverningBody,
  OWNER_GROUP,
  OWNER_HIGHLIGHT,
  ToplofikaciaGovernance,
  seatedNames,
  toplofikaciaGovernance,
} from '../services/toplofikacia-governance';
import { latinSlug, nameKey } from '../services/translit';
import { readPersonsParam, writePersonsParam } from '../services/person-param';
import { GovernanceParts, readGovernanceParam, writeGovernanceParam } from '../services/governance-param';
import { findHighlight, Highlight, highlightMatcher, highlightRows, highlightStretches } from '../services/highlights';
import { DetailCardBodyComponent } from '../component/detail-card-body/detail-card-body.component';
import { PersonPillComponent } from '../component/person-pill/person-pill.component';
import { PERIOD_SERIES_PREFIX, periodSelectionUpdate } from '../services/chart/periods';
import { buildMarkLineItems, eventTooltipHtml } from '../services/chart/series';
import { TimelineEvent, PersonEntry, TimelinePeriod } from '../models';
import { EventLine, EventLineInput, buildEventLines, countGroupEvents, groupsOfPersons } from '../services/event-lines';
import { PersonRosterEntry, SearchScope, collectPersonRoster, searchRoster } from '../services/person-roster';
import { PersonPhoto, initialsOf, personByExactName, toPersonRoster } from '../services/person-photo';
import { PersonPill, eventPills, toPersonPills } from '../services/person-pill';
import { RoleGroup, RoleOrder, applyOrder, moveRole, moveSection, readStoredOrder, reconcileOrder, sectionKeyOf, storeOrder } from '../services/role-order';

/* Only what the timeline draws: `line` series carry the event mark lines and
   the now line, the `custom` series the bars; the grid brings the time axis and
   its pointer, and the two data zooms scroll it. */
echarts.use([
  GridComponent,
  CanvasRenderer,
  LineChart,
  CustomChart,
  DataZoomComponent,
  TooltipComponent,
  MarkLineComponent,
  MarkAreaComponent,
  LegendComponent,
  /* Shades the lines that cross zero green on their good side, red on the bad. */
  VisualMapPiecewiseComponent,
  LabelLayout,
]);

/* Hover colours for the clickable roles axis labels. Headers already render in
   blue, so they darken to ink instead. */
const AXIS_LABEL_HOVER = '#0b5fff';
const AXIS_LABEL_HEADER_HOVER = '#0f1115';

/* The opacity (%) of every bar that is not lit, and of every event line that
   is not: the whole chart at rest, and the fallback once something is lit — a
   person picked or clicked, a bar or an event selected. 10% all but clears the
   other event lines from behind the lit ones. */
/* The detail panel's least width beside the legend column. The reading
   panels' own is 580 (`--reading-panel-w`); this sits between it and the
   column's ~420, so the card fits its sources and notes and the grids keep
   most of their right end in sight. */
const DETAIL_PANEL_MIN_PX = 500;

const DIM_OPACITIES = { idle: 100, selected: 40 } as const;
const LINE_OPACITIES = { idle: 100, selected: 10 } as const;
/* Names of the role groups left visible in the roles grid, as a JSON array. */
const SELECTED_ROLES_STORAGE_KEY = 'znanie-za-sofia.selectedRoles';
const CHRONICLE_PANEL_STORAGE_KEY = 'znanie-za-sofia.chroniclePanel';
/* '1' while a part of the „Топлофикация“ band under the header is open: its
   chain of who runs the company, its table of whom a failure belongs to, its
   retrospective. */
const GOVERNANCE_OPEN_STORAGE_KEY = 'znanie-za-sofia.governanceOpen';
const GOVERNANCE_TABLE_OPEN_STORAGE_KEY = 'znanie-za-sofia.governanceTableOpen';
const GOVERNANCE_RETRO_OPEN_STORAGE_KEY = 'znanie-za-sofia.governanceRetroOpen';
/* The names last picked from a search, newest first, across visits — the
   list's first rows while the text is empty. One list per search: the
   header's people of the events under `events`, the institutions panel's
   office-holders under `roles`. */
const RECENT_SEARCHES_STORAGE_KEY = 'znanie-za-sofia.recentSearches.v3';
const MAX_RECENT_SEARCHES = 5;

type RecentSearches = Record<SearchScope, readonly string[]>;
const NO_RECENT_SEARCHES: RecentSearches = { roles: [], events: [] };
/* How far either side of an event a chronicle click zooms the time axis: a
   year each way is close enough to read the surrounding weeks and still shows
   the tenures the event falls in. */
const CHRONICLE_ZOOM_HALF_SPAN_MS = 365.25 * 24 * 60 * 60 * 1000;

/** The x window as ECharts holds it: percent of the time axis, start to end. */
interface XZoom {
  start: number;
  end: number;
}
/* How far inside the window's edges a picked person's events, or what a
   statement lights, must sit to count as in view, and the margin a widened
   window leaves around them — a
   share of the window's width, or of the events' span when widening. */
const PICK_ZOOM_MARGIN = 0.04;
/* The least margin a widened window keeps, in percent of the axis, so two
   events a few days apart are not framed edge to edge. */
const PICK_ZOOM_MIN_PAD_PCT = 0.5;
/* A fallback only: the opening window is set from dates in `loadChart`. */
const DEFAULT_X_ZOOM: XZoom = { start: 95, end: 100 };

/* What this component reads and writes of the chart's option. The option
   itself is built by services/chart, typed loosely there (eslint.config.js);
   these name only the parts touched here, and the rest passes through. */
interface SeriesOption {
  id?: string;
  data?: unknown;
  markLine?: { data?: unknown };
  [key: string]: unknown;
}
interface DataZoomOption {
  id?: string;
  type?: string;
  orient?: string;
  start?: number;
  end?: number;
  startValue?: number;
}
type ChartOption = EChartsCoreOption & {
  series?: SeriesOption[];
  dataZoom?: DataZoomOption[];
  xAxis?: { min?: string | number; max?: string | number }[];
  yAxis?: object[];
  grid?: { left?: number }[];
};

/* A data item of the chart as a click hands it back: a bar (`GanttItem`), a
   period's band or an event line. */
interface ChartItem {
  name?: string;
  content?: DetailContent & { date?: string };
}

/* The zrender text of a role's label on the y axis, recoloured on hover. */
interface AxisLabelText {
  style?: { fill?: unknown };
  setStyle?(style: { fill?: unknown }): void;
  /* Set while the element is on a canvas; a rebuild drops it. */
  __zr?: unknown;
}

/* The dated bars of a roles.json group: its tenures (`items`) or its terms (`mandate`). */
function barsOf(group: RoleGroup, key: 'items' | 'mandate'): DatedItem[] {
  const bars = group[key];
  return Array.isArray(bars) ? (bars as DatedItem[]) : [];
}
/* The event the governance band counts the time since the last
   arrests from, found by its title in events.json. */
const LAST_CASE_EVENT_TITLE = 'Арести в ръководството на „Топлофикация София“ за присвояване';
/* The legend group of charts.json (the part of a line's name before „: “)
   whose lines are left on when the page opens. */
const DEFAULT_LINE_GROUP = 'Топлопреносна мрежа на „Топлофикация София“';
/* The value axes follow the zoom once per this many ms, and after its last
   tick: each move of theirs is a full render of the chart. */
const VALUE_AXES_SETTLE_MS = 120;
/* The page opens on the recent decades: from here to the axis end. */
const OPENING_FROM = '2006-01-01';
/* The time axis begins this many years before the earliest date in the data,
   so the first bar has room on its left. */
const AXIS_START_MARGIN_YEARS = 5;
/* And it ends this many days after the last date still to come: the line of
   the last expected elections stands at the axis' end, as on the council's
   charts, but not on its very edge, where ECharts leaves a mark line out. */
const AXIS_END_MARGIN_DAYS = 14;

/* The open detail card, mirrored into the query string so a reload — or a link
   pasted to someone else — comes back to the same card. Two shapes:

     ?type=event  &date=2003-11-29&name=Ubiystvoto-na-Boris-Arsov  an event (events.json)
     ?type=role   &date=2013-06-14&name=Predsedatel-na-DANS        a bar on the roles grid

   Both need a name beside the date. Two events can fall on one day, so an
   event's `name` is its title; a link without one (written before titles went
   in) still opens the first event of that day. A gantt bar needs its row,
   because a change of government starts a whole cabinet on one day: `name` is
   the row's group — the institution — which is what makes (name, date) unique.

   `name` is written transliterated (`services/translit.ts`): in Cyrillic every
   letter costs six characters of percent-encoding, which buries a shareable
   link in noise. It is only ever *read* back through `nameKey`, never reversed
   — the Latin→Cyrillic direction is lossy, and comparing forward-folded keys is
   exact. That also means a Cyrillic `name` still resolves.

   Only reader-visible identity goes in: no data index, because the roles filter
   and the reader's own row order both move indices around between visits. */
const SEL_PARAM_TYPE = 'type';
const SEL_PARAM_DATE = 'date';
const SEL_PARAM_NAME = 'name';

/* The people picked in the search, mirrored the same way (`services/person-param.ts`). */
const PERSONS_PARAM = 'persons';
/* The opacity sliders' values, which links made before they went carry:
   dropped from the URL on arrival. */
const DIM_PARAM = 'dim';
const LINE_PARAM = 'line';
/* The open parts of the „Топлофикация“ band (`services/governance-param.ts`). */
const GOVERNANCE_PARAM = 'open';

const SEL_TYPE_EVENT = 'event';
const SEL_TYPE_ROLE = 'role';

type SelectionType = typeof SEL_TYPE_EVENT | typeof SEL_TYPE_ROLE;

interface UrlSelection {
  type: SelectionType;
  /** ISO `YYYY-MM-DD`: the event's day, or the bar's first day. */
  date: string;
  /** Row group for a bar; title for an event, optional there. */
  name?: string;
}

const SELECTION_TYPES: readonly SelectionType[] = [SEL_TYPE_EVENT, SEL_TYPE_ROLE];

function readUrlSelection(params: ParamMap): UrlSelection | null {
  const type = params.get(SEL_PARAM_TYPE) as SelectionType | null;
  const date = params.get(SEL_PARAM_DATE);
  if (!type || !date || !SELECTION_TYPES.includes(type)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const name = params.get(SEL_PARAM_NAME) ?? undefined;
  /* A bar without its row cannot be resolved — half a link is no link. */
  if (type === SEL_TYPE_ROLE && !name) return null;
  return { type, date, name };
}

/* Gantt bars carry their start as an epoch, parsed from an ISO date and so
   pinned to UTC midnight; formatting it back in local time would slide the day
   for readers west of Greenwich. */
function isoDay(timestamp: number): string {
  return moment.utc(timestamp).format('YYYY-MM-DD');
}

/* `null` means "nothing remembered" — distinct from a remembered empty array,
   which is the legitimate state of a user who unticked every institution. */
function readStoredRoles(): string[] | null {
  try {
    const raw = localStorage.getItem(SELECTED_ROLES_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((name): name is string => typeof name === 'string');
  } catch {
    return null; // unavailable storage, or a value some older build wrote
  }
}

function storeRoles(names: ReadonlySet<string>): void {
  try {
    localStorage.setItem(SELECTED_ROLES_STORAGE_KEY, JSON.stringify([...names]));
  } catch {
    /* Filter is lost on reload; nothing else depends on it. */
  }
}

function readStoredRecentSearches(): RecentSearches {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY) ?? '{}');
    const names = (scope: SearchScope): readonly string[] => {
      const list: unknown = (parsed as Record<string, unknown> | null)?.[scope];
      return Array.isArray(list) ? list.filter((name): name is string => typeof name === 'string').slice(0, MAX_RECENT_SEARCHES) : [];
    };
    return { roles: names('roles'), events: names('events') };
  } catch {
    return NO_RECENT_SEARCHES;
  }
}

function storeRecentSearches(names: RecentSearches): void {
  try {
    localStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(names));
  } catch {
    /* The list is lost on reload; nothing else depends on it. */
  }
}

function readStoredChroniclePanel(): boolean {
  try {
    const raw = localStorage.getItem(CHRONICLE_PANEL_STORAGE_KEY);
    if (raw === '1') return true;
    if (raw === '0') return false;
  } catch {
    /* fall through to the default */
  }
  /* A first visit starts with it closed; a remembered choice wins. */
  return false;
}

/* The band's parts as the reader last left them; each opens shut on a
   first visit. */
function readStoredGovernanceParts(): GovernanceParts {
  return {
    management: readStoredFlag(GOVERNANCE_OPEN_STORAGE_KEY),
    responsibility: readStoredFlag(GOVERNANCE_TABLE_OPEN_STORAGE_KEY),
    retrospective: readStoredFlag(GOVERNANCE_RETRO_OPEN_STORAGE_KEY),
  };
}

function readStoredFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function storeFlag(key: string, open: boolean): void {
  try {
    localStorage.setItem(key, open ? '1' : '0');
  } catch {
    /* The part opens shut on reload; nothing else depends on it. */
  }
}

function storeChroniclePanel(open: boolean): void {
  try {
    localStorage.setItem(CHRONICLE_PANEL_STORAGE_KEY, open ? '1' : '0');
  } catch {
    /* Preference is lost on reload; nothing else depends on it. */
  }
}

/* "Бойко Борисов" → "Б. Борисов". Used where a name has to fit beside others
   on one line — the chronicle's people, the divider tokens; the full name
   stays in the tooltip. A shared surname makes two short forms collide, so
   anywhere the short form has to identify someone, use the full name. */
function shortPersonName(full: string): string {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return full;
  return `${parts[0].charAt(0)}. ${parts[parts.length - 1]}`;
}

interface NormalisedEvent extends TimelineEvent {
  dayLabel: string;
  /** The people tagged on the event, as the card prints them — portrait and
   *  their age on the day — but under the short name („В. Горанов“), so a row
   *  seats three of them on one line. */
  personPills: PersonPill[];
  /** The card its line shows on the chart, built on hover over the headline —
   *  with the people under their full names, as the chart prints them. */
  tooltip: () => string;
}

/* The panels of the right edge, one open at a time (`showOnly`). The roles
   filter is on the left edge and keeps its own state. */
type ReadingPanel = 'card' | 'person' | 'chronicle';

interface YearGroup {
  year: number;
  events: NormalisedEvent[];
}

interface RoleDescriptor {
  name: string;
  description: string;
}

interface RoleSection {
  /** Drop-list identity and `@for` track key; '' is the untagged bucket. */
  key: string;
  tag: string | null;
  roles: RoleDescriptor[];
}

/* Every group is selected by default. A remembered
   selection is intersected with what roles.json actually offers today, so a
   renamed or removed group drops out silently; if that leaves nothing while
   something *was* remembered, the names all went stale and the default is
   safer than an empty grid. */
function restoreRoleSelection(descriptors: readonly RoleDescriptor[]): ReadonlySet<string> {
  const all = descriptors.map((r) => r.name);
  const defaults = new Set(all);
  const stored = readStoredRoles();
  if (stored === null) return defaults;
  const known = new Set(all);
  const restored = stored.filter((name) => known.has(name));
  if (!restored.length && stored.length) return defaults;
  return new Set(restored);
}

/** A row of the institutions panel's name search. */
interface RolesPersonSuggestion {
  name: string;
  tenures: number;
  photo?: string;
  initials: string;
  selected: boolean;
  /** One of the recent picks that lead the list while the text is empty. */
  recent: boolean;
  /** „Министър-председател · Министър на вътрешните работи“ */
  institutions: string;
}

const NO_NAMES: ReadonlySet<string> = new Set();

/** How many office-holders the institutions panel's search lists before it is cut off. */
const MAX_SUGGESTIONS = 40;

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

@Component({
  selector: 'app-index',
  imports: [
    NgTemplateOutlet,
    NavigationComponent,
    NgxEchartsDirective,
    DetailCardBodyComponent,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    PersonPillComponent,
    TipDirective,
    LinesLegendComponent,
    SegmentedComponent,
    ToplofikaciaGovernanceComponent,
    ManagementRosterComponent,
    LastUpdatedComponent,
  ],
  templateUrl: './index.component.html',
  providers: [provideEchartsCore({ echarts })],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IndexComponent implements OnInit, OnDestroy {
  private readonly dataService = inject(DataService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly seo = inject(SeoService);

  readonly chart = signal<ChartOption | null>(null);
  /* The option as the template hands it to ngx-echarts: null until the data
     has come, which is the directive's own default for its input, though the
     input's type leaves null out. */
  protected readonly chartOptions = computed(() => this.chart() as EChartsCoreOption);
  readonly content = signal<DetailContent | null>(null);
  /* The period whose card is open, its band lit. Read off the card itself, so
     every way a card opens, closes or gives way to another lights or puts out
     the band without each of them having to remember to. */
  private readonly selectedPeriodId = computed(() => {
    const id = this.content()?.id;
    if (id?.startsWith(PERIOD_SERIES_PREFIX)) return id;
    /* Or the span a lit statement over the chart speaks of. */
    const period = this.litHighlightEntry()?.periods?.[0];
    return period ? `${PERIOD_SERIES_PREFIX}${period}` : null;
  });
  private readonly paintPeriods = effect(() => {
    const selectedId = this.selectedPeriodId();
    if (!this.chartInstance || !this.periods.length) return;
    this.chartInstance.setOption({ series: periodSelectionUpdate(this.periods, this.lineCharts.length > 0, selectedId) });
  });
  readonly selectedSeriesId = signal<string | null>(null);
  readonly selectedDataIndex = signal<number | null>(null);
  readonly selectedMarkLineName = signal<string | null>(null);
  /** Every other bar of the selected bar's person, for the detail panel's role list. */
  readonly relatedTenures = signal<RelatedTenureRow[]>([]);
  readonly items = signal<YearGroup[]>([]);
  readonly itemsCount = signal(0);
  readonly people = signal<readonly PersonPhoto[]>([]);
  /* Who sits today at each link of the chain that answers for „Топлофикация
     София“ — the band above the chart. Empty until roles.json has loaded. */
  readonly governance = signal<ToplofikaciaGovernance>({
    supervisory: { seats: [] },
    management: { seats: [] },
    director: { seats: [] },
  });
  /* Who runs „Топлофикация София“ today and who did before: the section
     under the chart. Empty until roles.json has loaded. */
  readonly management = signal<ManagementRoster>(EMPTY_MANAGEMENT);
  /* The last arrests for embezzlement and money laundering at
     „Топлофикация София“: the event whose day the band counts the time
     from — the arrests, not the investigation, which began in June 2006
     and ran on for years after them. Null until events.json has loaded, or if the
     event is gone from it. */
  readonly lastCaseEvent = signal<{ date: string; title: string } | null>(null);
  /* The card of that band last pressed. Kept, not read off the picks: the
     director sits on the management board too, so a card whose people are
     all lit is not always the card the reader pressed. */
  private readonly governancePressed = signal<GoverningBody | null>(null);
  /* The pressed card, while everyone it lit is still lit: a portrait let go,
     a pick undone in the search or „Изчисти“ leaves it unpressed. */
  readonly pressedGovernanceBody = computed<GoverningBody | null>(() => {
    const body = this.governancePressed();
    if (!body) return null;
    const seated = seatedNames(this.governance()[body]);
    const picks = this.pickedPersons();
    return seated.length > 0 && seated.every((name) => picks.has(name)) ? body : null;
  });
  /* The row of the body whose card is pressed in the band above the chart,
     whose label is drawn bold — or the owner's, while the council's card
     holds it lit. */
  readonly strongRoleRows = computed<ReadonlySet<string>>(() => {
    const body = this.pressedGovernanceBody();
    if (body) return new Set([GOVERNANCE_GROUPS[body]]);
    return new Set(this.litHighlight() === OWNER_HIGHLIGHT.id ? [OWNER_GROUP] : []);
  });
  /* The bold rows the chart was last drawn with, so a commit re-bolds only on a change. */
  private strongRowsDrawn: ReadonlySet<string> = new Set();
  /* The statements over the chart (public/data/highlights.json), each a
     button that lights the bars it speaks of; empty until read, or if the
     file is missing. */
  readonly highlights = signal<readonly Highlight[]>([]);
  /* The statement whose bars are lit, by id; null for none. One at a time,
     and it gives way to any other selection: a bar clicked, an event opened. */
  readonly litHighlight = signal<string | null>(null);
  /* The stretches of the lines the chart was last drawn with, so a commit
     sends the lit series only when the statement lit changed. */
  private litStretchesDrawn: readonly LitStretch[] = [];
  /* The lines switched off before a statement showed its own alone; null
     while no statement holds the lines (`showOnlyLines`). */
  private linesBeforeHighlight: ReadonlySet<string> | null = null;
  readonly availableRoles = signal<RoleDescriptor[]>([]);
  readonly roleSections = signal<RoleSection[]>([]);
  readonly selectedRoles = signal<ReadonlySet<string>>(new Set());
  readonly rolesPanelOpen = signal(false);
  readonly chroniclePanelOpen = signal(readStoredChroniclePanel());
  /* Which parts of the „Топлофикация“ band under the header are open, as
     their buttons set them: remembered across visits, and written into the
     link, so a shared link opens the band as it stood. A link that names
     them wins over what the reader left open last time, and is not
     remembered: a link's parts are not the reader's own choice. */
  private readonly initialGovernanceParts = readGovernanceParam(this.route.snapshot.queryParamMap.get(GOVERNANCE_PARAM)) ?? readStoredGovernanceParts();
  readonly governanceOpen = signal(this.initialGovernanceParts.management);
  readonly governanceTableOpen = signal(this.initialGovernanceParts.responsibility);
  readonly governanceRetroOpen = signal(this.initialGovernanceParts.retrospective);
  readonly focusedRole = signal<string | null>(null);
  /* The people tagged on the selected event line. While it is selected,
     every other event that tags them is lit beside it, for as long as the
     selection stands. */
  private readonly selectedPersons = computed<ReadonlySet<string>>(() => {
    const title = this.selectedMarkLineName();
    if (!title) return NO_NAMES;
    const anchor = this.relatedAnchor();
    if (anchor?.titles.has(title)) return anchor.persons;
    const persons = this.pinnedEvents().find((event) => event.title === title)?.persons;
    return persons?.length ? new Set(persons) : NO_NAMES;
  });
  /* The lit group the prev/next arrows are walking, held so a step keeps it:
     the next event's own people could leave some of the group out. Holds
     while the selection stays in it. */
  private readonly relatedAnchor = signal<{ titles: ReadonlySet<string>; persons: ReadonlySet<string> } | null>(null);
  /* The chronicle lists every event. People picked from the search narrow it
     to their events alone. A pick no event tags has none, so the list says
     so rather than falling back to everything. */
  readonly visibleItems = computed<YearGroup[]>(() => {
    const picked = this.pickedPersons();
    return picked.size ? groupsOfPersons(this.items(), picked) : this.items();
  });
  /* The number on the chronicle switch: the rows the column lists right now. */
  readonly chronicleCount = computed(() => countGroupEvents(this.visibleItems()));
  /* The person column: a person's events in the chronicle's form, opened from
     their chip in the search. The name is kept past closing, so the column
     keeps its contents while it slides shut. */
  readonly personPanel = signal<string | null>(null);
  readonly personPanelOpen = signal(false);
  /* The column's head: portrait and name. */
  readonly personPanelHead = computed(() => {
    const name = this.personPanel();
    if (!name) return null;
    return {
      name,
      photo: personByExactName(name, this.people())?.photo,
      initials: initialsOf(name),
    };
  });
  /* The chronicle's years narrowed to the events that carry the person under
     `persons`. */
  readonly personPanelItems = computed<YearGroup[]>(() => {
    const name = this.personPanel();
    return name ? groupsOfPersons(this.items(), new Set([name])) : [];
  });
  readonly rolesLaneCount = signal(0);
  readonly rolesScrollStart = signal(0);
  readonly roleOrder = signal<RoleOrder>({ sections: [], roles: {} });
  /* Every person the chart can show. */
  private readonly personRoster = signal<readonly PersonRosterEntry[]>([]);
  /** Every name the chart can light — which card pills are pressable. */
  readonly rosterNames = computed<ReadonlySet<string>>(() => new Set(this.personRoster().map((entry) => entry.name)));
  /** The people lit on the chart: picked from a card, a pill, the institutions
      panel's search or a link. */
  readonly pickedPersons = signal<ReadonlySet<string>>(new Set());

  /* The events of the lit people thickened for as long as the pick stands,
     the way their bars stay lit, however the window is framed. */
  private readonly pickedEventNames = computed<ReadonlySet<string>>(() => {
    const lit = this.pickedPersons();
    if (!lit.size) return NO_NAMES;
    const names = new Set<string>();
    for (const event of this.pinnedEvents()) {
      if (event.persons?.some((name) => lit.has(name))) names.add(event.title);
    }
    return names;
  });
  /* The other events of the selected event's people, lit beside it. */
  private readonly relatedEventNames = computed<ReadonlySet<string>>(() => {
    const related = this.selectedPersons();
    if (!related.size) return NO_NAMES;
    const selected = this.selectedMarkLineName();
    const names = new Set<string>();
    for (const event of this.pinnedEvents()) {
      if (event.title !== selected && event.persons?.some((name) => related.has(name))) names.add(event.title);
    }
    return names;
  });
  /** Every event line lit by a pick or the selection's people — what `linesPaint` draws beside the selection. */
  private readonly litEventNames = computed<ReadonlySet<string>>(
    () => new Set([...this.pickedEventNames(), ...this.relatedEventNames(), ...(this.litHighlightEntry()?.events ?? [])])
  );

  /* The office-holders last picked in the institutions panel's search,
     newest first, kept across visits, under `roles`. Only names the roster
     still holds are listed. */
  private readonly recentSearches = signal<RecentSearches>(readStoredRecentSearches());

  /* The institutions panel's own name search: the office-holders only, its own
     text. While the field has
     focus or text its list takes the place of the institutions list; a pick
     lights the person as a header pick does, and the list comes back. */
  readonly rolesPersonQuery = signal('');
  private readonly rolesPersonQueryNorm = computed(() => this.rolesPersonQuery().trim().toLocaleLowerCase('bg'));
  readonly rolesPersonActive = signal(-1);
  /* Focus in the field: with no text, the office-holders last picked lead
     the list and every other one follows, as the header lists its people. */
  readonly rolesPersonOpen = signal(false);
  private readonly rolesRecentEntries = computed<readonly PersonRosterEntry[]>(() => {
    const roster = this.personRoster();
    return this.recentSearches().roles.flatMap((name) => roster.find((entry) => entry.name === name && entry.tenures > 0) ?? []);
  });
  /** How many recent picks lead the list — the index of the first other office-holder's row. */
  readonly rolesRecentCount = computed(() => (this.rolesPersonQueryNorm() ? 0 : this.rolesRecentEntries().length));
  /* The office-holders' answer to the text — all of them while it is empty,
     less the recent picks that lead the list then, so a name is listed once. */
  private readonly rolesScopeSuggestions = computed<readonly PersonRosterEntry[]>(() => {
    const q = this.rolesPersonQueryNorm();
    const hits = searchRoster(this.personRoster(), 'roles', q);
    if (q) return hits;
    const recent = new Set(this.rolesRecentEntries().map((entry) => entry.name));
    return hits.filter((entry) => !recent.has(entry.name));
  });
  /* One list, the header's shape: the recent picks first while the text is
     empty, then the office-holders, so the arrow keys walk both and every
     option's id is its index. Empty while the list is shut, so the rows are
     only dressed for a list that shows. */
  readonly rolesPersonSuggestions = computed<RolesPersonSuggestion[]>(() => {
    if (!this.rolesPersonQuery() && !this.rolesPersonOpen()) return [];
    const people = this.people();
    const picked = this.pickedPersons();
    const dress = (entry: PersonRosterEntry, recent: boolean): RolesPersonSuggestion => ({
      name: entry.name,
      tenures: entry.tenures,
      photo: personByExactName(entry.name, people)?.photo,
      initials: initialsOf(entry.name),
      selected: picked.has(entry.name),
      recent,
      /* Where they sat, so two namesakes read apart. */
      institutions: groupsOfPerson(this.roles, entry.name).join(' · '),
    });
    const recent = this.rolesPersonQueryNorm() ? [] : this.rolesRecentEntries().map((entry) => dress(entry, true));
    return [
      ...recent,
      ...this.rolesScopeSuggestions()
        .slice(0, MAX_SUGGESTIONS)
        .map((entry) => dress(entry, false)),
    ];
  });
  /** The list has taken the institutions list's place: text in the field (a
      miss says so in the list), or focus with someone to offer. */
  readonly rolesPersonListShown = computed(() => !!this.rolesPersonQuery() || this.rolesPersonSuggestions().length > 0);
  /* The picks the panel lists under its search: the office-holders among
     them, in pick order — someone picked who holds no office has no row here. */
  readonly rolesPanelPicks = computed(() => {
    const holders = new Set(
      this.personRoster()
        .filter((entry) => entry.tenures > 0)
        .map((entry) => entry.name)
    );
    return this.pickedPills().filter((pill) => holders.has(pill.name));
  });
  /* The institutions the panel's picks sat in; null with nobody picked. The
     list paints those rows in the pick colour, so the reader sees where the
     people they looked up served, the rest of the list left as it was. */
  readonly rolesOfPanelPicks = computed<ReadonlySet<string> | null>(() => {
    const picks = this.rolesPanelPicks();
    if (!picks.length) return null;
    return new Set(picks.flatMap((pill) => groupsOfPerson(this.roles, pill.name)));
  });
  readonly rolesPersonOverflow = computed(() => Math.max(0, this.rolesScopeSuggestions().length - MAX_SUGGESTIONS));

  /* The picked people, in the order they were picked — a Set keeps it. The
     institutions panel shows the office-holders among them (`rolesPanelPicks`). */
  readonly pickedPills = computed(() =>
    Array.from(this.pickedPersons()).map((name) => ({
      name,
      photo: personByExactName(name, this.people())?.photo,
      initials: initialsOf(name),
    }))
  );

  /* Whether anything on the chart is lit, which is what decides which of the
     two opacities (`DIM_OPACITIES`, `LINE_OPACITIES`) is in force. Two kinds of thing count, and they are the two
     kinds the reader would call a selection: an open card — a bar or an event
     line — and a lit person, however they were picked. */
  readonly selectionLit = computed(() => !!this.selectedSeriesId() || !!this.selectedMarkLineName() || !!this.litHighlight() || this.pickedPersons().size > 0);
  /** The opacity every un-lit bar is drawn at right now, as a percentage. */
  readonly dimOpacity = computed(() => (this.selectionLit() ? DIM_OPACITIES.selected : DIM_OPACITIES.idle));
  /** The opacity every un-lit event line is drawn at right now, as a percentage. */
  readonly lineOpacity = computed(() => (this.selectionLit() ? LINE_OPACITIES.selected : LINE_OPACITIES.idle));
  /** Whether the header's „Изчисти“ has anything left to do. */
  readonly canClearAll = computed(
    () =>
      this.pickedPersons().size > 0 ||
      !!this.content() ||
      !!this.selectedSeriesId() ||
      !!this.selectedMarkLineName() ||
      !!this.litHighlight() ||
      this.personPanelOpen() ||
      this.chroniclePanelOpen() ||
      (this.rolesPanelOpen() && this.rolesPanelDismissable())
  );
  readonly noRolesSelected = computed(() => this.selectedRoles().size === 0);
  /* The row labels are the only way back into this panel, so it must stay
     open while no institution is selected — otherwise there is nothing left
     to click and the filter becomes unreachable. */
  readonly rolesPanelDismissable = computed(() => !this.noRolesSelected());
  /* The rail ends where the roles' grid does: above the lines' grid when there is one. */
  /* The chart box's height when the option was last built: the roles' and the
     lines' grids split it in half, and the scroll rail ends where the roles do. */
  private readonly chartHeight = signal<number | null>(null);
  readonly railBottom = computed(() => (this.lines().length ? linesBlockPx(this.chartHeight()) : XAXIS_LABELS_PX));

  readonly showScrollRail = computed(() => this.rolesLaneCount() > ROLES_MAX_VISIBLE_ROWS);
  readonly rolesVisibleLabel = computed(() => {
    const total = this.rolesLaneCount();
    if (total <= ROLES_MAX_VISIBLE_ROWS) return '';
    const start = this.rolesScrollStart() + 1;
    const end = Math.min(total, start + ROLES_MAX_VISIBLE_ROWS - 1);
    return `${start}–${end} / ${total}`;
  });
  private readonly rolesPanelListRef = viewChild<ElementRef<HTMLElement>>('rolesPanelList');
  private readonly dossierCanvasRef = viewChild<ElementRef<HTMLElement>>('dossierCanvas');
  private readonly rolesPersonInputRef = viewChild<ElementRef<HTMLInputElement>>('rolesPersonInput');

  private chartInstance: ECharts | null = null;
  private roles: RoleGroup[] = [];
  /* The colour of each person's bars, worked out once at load from every row:
     the row filter and the reader's own row order then change which bars are
     drawn and where, never what colour they are. */
  private barColors: ReadonlyMap<string, string> = new Map();
  /* A signal rather than a field: the lit people's lines derive from it. */
  private readonly pinnedEvents = signal<readonly TimelineEvent[]>([]);
  /* The same events as the chart draws them, prepared once at load — see
     `buildEventLines`. */
  private eventLines: readonly EventLine[] = [];
  /* What the chart draws right now, kept here so an interaction can work out
     every change it needs and send one `setOption` (`commit`). Reading the
     option back out of ECharts is a deep clone of all of it, and ECharts
     re-runs `renderItem` for every visible bar on every `setOption`, so the
     number of calls per interaction is its cost: a click used to make three
     and a keystroke two. */
  private ganttSeries: GanttSeriesData[] = [];
  /* The event lines' data items as built; `content.lineStyle` is the base
     every repaint starts from. */
  private lineData: readonly unknown[] = [];
  /* The series the event lines are drawn in: among the bars, and with lines
     on, their copy down through the lines' grid. Set by `applyConfig`, as a
     setOption naming a series the chart lacks would add a broken one. */
  private eventLineSeriesIds: string[] = [];
  /* The selected people `lineData` was built for — see `linesPaint`. */
  private lineDataPersons: ReadonlySet<string> = NO_NAMES;
  /* The time axis's full range, which the zoom percentages are measured against. */
  private axisRange: { minTs: number; maxTs: number } | null = null;
  /* The value axes' ranges as drawn, and the grids' left edge, so an update
     goes out only when one has moved; the role labels that edge makes room for. */
  private rangesDrawn: string | null = null;
  private gridLeftDrawn: number | null = null;
  private roleLabels: string[] = [];
  private valueAxesTimer: ReturnType<typeof setTimeout> | null = null;
  /* A selection read off the query string, held until both the data and the
     chart instance exist — they arrive in either order. */
  private pendingSelection: UrlSelection | null = null;
  /* Picks read off the query string, whose events the window has yet to reach
     — lit from the first frame, but the window needs the chart. */
  private pendingPicks: readonly string[] = [];
  /* Set once the data has come and the link has been read: a write of the
     URL before then would drop the params the load has still to read. */
  private urlRead = false;
  /* The selection the URL carries, which `writeUrl` writes beside the picks. */
  private urlSelection: UrlSelection | null = null;
  private hoveredAxisLabel: { el: AxisLabelText; fill: unknown } | null = null;
  /* Ends the chart's resize watch — see `onChartInit`. */
  private stopResizeWatch: (() => void) | null = null;

  onChartInit(c: ECharts): void {
    this.chartInstance = c;
    /* The chart follows its box's size itself, once the box has settled:
       the panels slide open over 300 ms and ngx-echarts' own watch
       (`autoResize`, off in the template) resized the chart three times
       along the way, each a full render — now it is one, when the slide
       ends; a window drag is one per pause. */
    this.stopResizeWatch?.();
    this.stopResizeWatch = observeSettledSize(c.getDom(), () => {
      /* Past the threshold the legend moves beside or under the chart, and the
         grids' right edge with it: a rebuild, which sizes the chart itself. */
      resizeKeepingHover(c);
      const narrow = this.isLegendNarrow();
      /* A new height moves where the roles end and the lines begin. */
      const taller = this.lines().length > 0 && c.getDom().clientHeight !== this.chartHeight();
      if (narrow !== this.legendNarrow() || taller) {
        this.legendNarrow.set(narrow);
        this.reloadChartPreservingZoom();
      }
      /* The legend column moved, or went under the chart: the card's panel follows it. */
      this.measureDetailPanel();
      this.startPendingFlash();
    });
    c.getZr().on('click', (event) => {
      /* A click on the empty chart lets go of everything lit: the selection —
         an open card, or a bar or line left lit without one — every person
         picked from a search, and the search text that lights bars or lines. */
      if (event.target) return;
      this.clearHighlights();
    });
    c.getZr().on('globalout', () => this.clearAxisLabelHover());
    /* Only the axis labels need a hand on hover. An event line under the
       cursor is thickened by ECharts itself, through the markLine's emphasis
       state (`buildMarkLine`) — never through a setOption, which re-renders
       every series on the chart and froze the pointer for 50–70 ms on each
       line it crossed. */
    c.on('mouseover', (params: ECElementEvent) => {
      if (params?.componentType !== 'yAxis' || params['targetType'] !== 'axisLabel') return;
      const isHeader = typeof params.value === 'string' && params.value.startsWith(TAG_HEADER_PREFIX);
      this.setAxisLabelHover(params.event?.target as AxisLabelText | undefined, isHeader);
    });
    c.on('mouseout', (params: ECElementEvent) => {
      if (params?.componentType === 'yAxis' && params['targetType'] === 'axisLabel') this.clearAxisLabelHover();
    });
    resnapLinesOnHoverEnd(c);
    mirrorEventLineHover(c);

    /* Deferred: ngx-echarts emits chartInit *before* it pushes the option in,
       so the series a link has to be resolved against are one tick away. */
    if (this.pendingSelection || this.pendingPicks.length) setTimeout(() => this.restorePendingUrl());
  }

  /* Axis labels have no emphasis state in ECharts, so hover is applied by
     recolouring the zrender text element itself — cheaper than a setOption
     round-trip per mouse move, and nothing else competes for that style.
     The element's own `fill` wins over the `rich.tag` colour, so taxonomy
     headers — already blue — darken to ink instead of shifting hue. */
  private setAxisLabelHover(el: AxisLabelText | undefined, isHeader: boolean): void {
    if (!el?.setStyle || this.hoveredAxisLabel?.el === el) return;
    this.clearAxisLabelHover();
    this.hoveredAxisLabel = { el, fill: el.style?.fill };
    el.setStyle({ fill: isHeader ? AXIS_LABEL_HEADER_HOVER : AXIS_LABEL_HOVER });
  }

  private clearAxisLabelHover(): void {
    const hovered = this.hoveredAxisLabel;
    if (!hovered) return;
    this.hoveredAxisLabel = null;
    if (!hovered.el.__zr) return; // element was discarded by a chart rebuild
    hovered.el.setStyle?.({ fill: hovered.fill });
  }

  onChartClick(event: ECElementEvent): void {
    if (event.componentType === 'yAxis' && event['targetType'] === 'axisLabel') {
      this.onRoleLabelClick(event.value);
      return;
    }

    /* A point of a line under the roles opens its figure and source. */
    const line = this.lineCharts.find((l) => lineSeriesId(l.id) === event.seriesId);
    if (line && typeof event.dataIndex === 'number') {
      this.togglePoint(line, event.dataIndex);
      return;
    }

    /* Every item that opens a card carries its `content`: a bar, a period's
       band, an event line. */
    const item = event.data as ChartItem | null | undefined;
    if (!item?.content) return;
    const content = item.content;

    const seriesId: string | undefined = event.seriesId;

    /* A period's band opens its card; a second click on it closes it. */
    if (seriesId?.startsWith(PERIOD_SERIES_PREFIX)) {
      if (this.content()?.id === content.id) {
        this.onCloseDetails();
        return;
      }
      this.clearSelection();
      this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint() });
      this.openContent(content);
      return;
    }
    const dataIndex: number | undefined = event.dataIndex;

    if (seriesId?.startsWith('gantt-') && typeof dataIndex === 'number') {
      /* Ctrl-click (⌘ on a Mac) picks the bar's person, or lets them go, and opens no card. */
      const native = event.event?.event as MouseEvent | undefined;
      if (native?.ctrlKey || native?.metaKey) {
        this.togglePersonOfBar(item as GanttItem);
        return;
      }
      /* A second click on the open bar closes it; on a bar whose card was
         closed, it reopens the card. */
      if (this.selectedSeriesId() === seriesId && this.selectedDataIndex() === dataIndex && this.content()) {
        this.onCloseDetails();
        return;
      }
      this.selectGanttBar(seriesId, dataIndex, content as GanttContent);
      return;
    }

    if (seriesId?.startsWith('line-')) {
      const name: string | undefined = item.name ?? content.name;
      if (!name) return;
      /* A second click on the open line closes it; on a line the chronicle
         only focused, it opens the card the first click would have. */
      if (this.selectedMarkLineName() === name && this.content()) {
        this.onCloseDetails();
        return;
      }
      this.selectedMarkLineName.set(name);
      this.litHighlight.set(null);
      this.selectedSeriesId.set(null);
      this.selectedDataIndex.set(null);
      this.relatedTenures.set([]);
      this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint() });
      this.writeUrlSelection(this.eventSelection(name, content.date));
      this.openContent(content);
    }
  }

  /* Ctrl-click lights several bars: the bar's person joins the
     picks — all their bars lit, as a pick from the search lights them — or
     leaves them when already picked. The bar open in the card lets go;
     while nobody is picked yet its person stays lit, joining
     the picks first, so a ctrl-click after a plain click lights both people. A
     bar of no one — an institution's own mandate — picks nothing. */
  private togglePersonOfBar(item: GanttItem): void {
    const roster = this.rosterNames();
    const name = personOf(item);
    if (!roster.has(name)) return;
    const seriesId = this.selectedSeriesId();
    const index = this.selectedDataIndex();
    const open = seriesId && index !== null ? personOf(this.ganttSeries.find((s) => s.id === seriesId)?.data[index]) : '';
    if (seriesId) this.clearSelection();
    if (open && open !== name && roster.has(open) && !this.pickedPersons().size) this.togglePickedPerson(open, 'roles');
    this.togglePickedPerson(name, 'roles');
  }

  /** Re-selects a bar found in the detail panel's related-roles list — the same
   *  path as clicking it directly on the chart. */
  onSelectRelatedTenure(row: Pick<RelatedTenureRow, 'seriesId' | 'dataIndex'>): void {
    const item = this.ganttSeries.find((s) => s.id === row.seriesId)?.data[row.dataIndex];
    if (!item?.content) return;
    this.selectGanttBar(row.seriesId, row.dataIndex, item.content);
  }

  private selectGanttBar(seriesId: string, dataIndex: number, content: GanttContent): void {
    this.selectedSeriesId.set(seriesId);
    this.selectedDataIndex.set(dataIndex);
    this.selectedMarkLineName.set(null);
    this.litHighlight.set(null);
    this.writeUrlSelection(
      typeof content?.from === 'number' && content?.group ? { type: SEL_TYPE_ROLE, date: isoDay(content.from), name: latinSlug(content.group) } : null
    );
    /* One update for all of it: the highlight, the lines' fallback and the
       window shift — see `commit`. */
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint(), zoom: this.focusGanttBar(seriesId, dataIndex) });
    this.relatedTenures.set(relatedTenuresIn(this.ganttSeries, seriesId, dataIndex));
    this.openContent(content);
  }

  /* Brings a just-selected bar into the visible area: the roles slider when its
     lane is scrolled out of the window (moved here and now, as its own action),
     and the x window when its period is out of the time range, handed back for
     the caller's commit. Both move only when needed, so clicking a bar that is
     already on screen never shifts the view; `always` is the panel's locate
     button, which centres the window regardless. */
  private focusGanttBar(seriesId: string, dataIndex: number, always = false): XZoom | null {
    const bar = this.ganttSeries.find((s) => s.id === seriesId)?.data[dataIndex];
    if (!bar) return null;
    if (seriesId === ROLES_SERIES_ID) this.scrollRolesLaneIntoView(bar.value[V.lane]);
    return this.centerZoomOnRange(bar.content.from, bar.content.to, always);
  }

  /* The panel's „Покажи на графиката“ button. The reader has panned or zoomed
     away from what the card describes and wants it back in view: a bar's lane
     is scrolled to and the time window centred on its period, an event's on
     its date. Unlike the reveal on selection this always moves the window — the
     click is the request — and it keeps the zoom width, so no context is lost. */
  focusSelection(): void {
    const seriesId = this.selectedSeriesId();
    const dataIndex = this.selectedDataIndex();
    if (seriesId && dataIndex !== null) {
      this.commit({ zoom: this.focusGanttBar(seriesId, dataIndex, true) });
      return;
    }
    if (this.selectedMarkLineName() || this.linePick()) {
      this.commit({ zoom: this.centerZoomOnDate(this.content()?.date, true) });
      return;
    }
    /* A period's band: nothing else is selected while its card is open. */
    const period = this.content()?.period;
    if (period) this.commit({ zoom: this.centerZoomOnRange(period[0], period[1], true) });
  }

  /* Minimal scroll: a lane above the slider window lands at its top, one below
     at its bottom. `rolesScrollStart` is where the slider stands — kept in
     step by `scrollRolesTo` and the datazoom event. */
  private scrollRolesLaneIntoView(lane: number): void {
    const start = rolesWindowStart(lane, this.rolesScrollStart(), this.rolesLaneCount());
    if (start !== this.rolesScrollStart()) this.scrollRolesTo(start);
  }

  private openContent(content: DetailContent): void {
    this.showOnly('card');
    this.measureDetailPanel();
    this.content.set(content);
    /* Another card took the panel: the point lets go. */
    if (this.linePick() && content.id !== this.pickedPointCardId()) this.setLinePick(null);
  }

  /* A point clicked: its card opens, the point is marked on its line. A
     second click on the open point closes it, as on a bar or an event. */
  private togglePoint(line: ChartLine, index: number): void {
    const pick = this.linePick();
    if (pick?.lineId === line.id && pick.index === index && this.content()) {
      this.onCloseDetails();
      return;
    }
    const card = pointCard(line, index, this.money());
    if (!card) return;
    /* A bar or an event lets go, as when another of them is picked. */
    this.clearSelection();
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint() });
    this.setLinePick({ lineId: line.id, index });
    this.openContent(card);
  }

  private pickedPointCardId(): string | null {
    const pick = this.linePick();
    const line = pick && this.lineCharts.find((l) => l.id === pick.lineId);
    return line ? pointCardId(line, pick.index) : null;
  }

  /* Marks the picked point — and unmarks the one before — on their lines, in place. */
  private setLinePick(pick: LinePick | null): void {
    const before = this.linePick();
    if (before?.lineId === pick?.lineId && before?.index === pick?.index) return;
    this.linePick.set(pick);
    if (!this.chartInstance) return;
    const ids = new Set([before?.lineId, pick?.lineId].filter((id): id is string => !!id));
    const series = this.lineCharts.filter((l) => ids.has(l.id)).map((l) => ({ id: lineSeriesId(l.id), data: lineSeriesData(l, pick, this.money()) }));
    if (series.length) this.chartInstance.setOption({ series });
  }

  /* A legend row pressed: its line on or off. A hidden line's open point closes. */
  toggleLine(id: string): void {
    const line = this.lineCharts.find((l) => l.id === id);
    if (!line) return;
    /* The reader's own choice of lines from here on: no statement puts the old one back. */
    this.linesBeforeHighlight = null;
    const hidden = new Set(this.hiddenLines());
    if (!hidden.delete(id)) hidden.add(id);
    this.hiddenLines.set(hidden);
    /* Let go of the row's highlight first: ECharts clears the others' blur
       only through the lit series, which a hidden line no longer is. */
    this.hoverLine(null);
    this.chartInstance?.dispatchAction({ type: hidden.has(id) ? 'legendUnSelect' : 'legendSelect', name: line.name });
    if (hidden.has(id) && this.linePick()?.lineId === id) this.onCloseDetails();
    /* `auto`, or a line left alone, may state the money in another magnitude:
       a rebuild, which ranges the axes too. Otherwise they are re-ranged for the lines left on. */
    if (!sameMoney(this.money(), this.drawnMoney)) this.redrawMoney();
    else {
      const update = this.valueAxesUpdate(this.currentXZoom());
      if (update) this.chartInstance?.setOption(update);
    }
    /* The row keeps the pointer and the focus: its line stays lit while on, and
       a line switched off leaves the others unfaded. */
    this.hoverLine(hidden.has(id) ? null : id);
  }

  /* The legend's text button: every line off at once, in one update of the
     chart rather than a legend action per line. An open point's card closes
     with its line. */
  hideAllLines(): void {
    this.linesBeforeHighlight = null;
    if (this.lineCharts.every((line) => this.hiddenLines().has(line.id))) return;
    this.hiddenLines.set(new Set(this.lineCharts.map((line) => line.id)));
    this.hoverLine(null);
    if (this.linePick()) this.onCloseDetails();
    if (!sameMoney(this.money(), this.drawnMoney)) {
      this.redrawMoney();
      return;
    }
    const update = this.valueAxesUpdate(this.currentXZoom());
    this.chartInstance?.setOption({
      legend: { selected: Object.fromEntries(this.lineCharts.map((line) => [line.name, false])) },
      ...update,
    });
  }

  /* A legend row under the pointer lights its line and fades the others. */
  hoverLine(id: string | null): void {
    const chart = this.chartInstance;
    if (!chart) return;
    chart.dispatchAction({ type: 'downplay', seriesId: this.lineCharts.map((l) => lineSeriesId(l.id)) });
    if (id && !this.hiddenLines().has(id)) chart.dispatchAction({ type: 'highlight', seriesId: lineSeriesId(id) });
  }

  /* The chart box's height, kept for the rail; null until it is laid out. */
  private measureChartHeight(): number | null {
    const height = this.dossierCanvasRef()?.nativeElement.clientHeight || null;
    this.chartHeight.set(height);
    return height;
  }

  /* The chart's box, measured: under the threshold the legend runs under it. */
  private isLegendNarrow(): boolean {
    if (typeof document === 'undefined') return false;
    const width = document.querySelector('.dossier-canvas-wrap')?.clientWidth || window.innerWidth;
    return legendRunsUnder(width, this.lineCharts);
  }

  /* The right edge reads one thing at a time: whatever opens there shuts the
     other two, and a ✕ then leaves the edge empty rather than handing it back.
     A card shut this way is a card shut by its ✕: the selection stays lit. The
     chronicle's stored preference is untouched — only the reader's own switch
     and ✕ write it — so a reload still lands where they left it. */
  private showOnly(panel: ReadingPanel): void {
    if (panel !== 'card') this.content.set(null);
    if (panel !== 'person') this.personPanelOpen.set(false);
    if (panel !== 'chronicle') this.chroniclePanelOpen.set(false);
  }

  ngOnDestroy(): void {
    this.stopResizeWatch?.();
    this.stopResizeWatch = null;
    this.stopClosedFlash();
    if (this.valueAxesTimer) clearTimeout(this.valueAxesTimer);
    this.valueAxesTimer = null;
  }

  /* The zoom has already rendered the chart by the time this runs, so moving
     the value axes here would render it a second time on the same wheel tick.
     They follow once per `VALUE_AXES_SETTLE_MS` instead, and after the last tick. */
  onChartDataZoom(): void {
    this.syncRolesScrollStart();
    if (this.valueAxesTimer !== null) return;
    this.valueAxesTimer = setTimeout(() => {
      this.valueAxesTimer = null;
      const update = this.valueAxesUpdate(this.currentXZoom());
      if (update) this.chartInstance?.setOption(update);
    }, VALUE_AXES_SETTLE_MS);
  }

  /* The value axes ranged for the lines on in `zoom`, zero level across them, and
     the key their ranges are compared by; null with no lines or no axis yet. */
  private valueAxesAt(zoom: XZoom, extent = this.axisRange): { axes: object[]; key: string } | null {
    if (!this.lineCharts.length || !extent) return null;
    const window = timeWindow(zoom, { min: extent.minTs, max: extent.maxTs });
    const money = this.money();
    const hidden = this.hiddenLines();
    return {
      axes: valueAxes(this.lineCharts, money, hidden, window),
      key: JSON.stringify(valueAxisRanges(this.lineCharts, money, hidden, window)),
    };
  }

  /** What of the option the value axes and the grids' edge need for `zoom`
   *  and the lines on, or `null` while they stand as drawn. */
  private valueAxesUpdate(zoom: XZoom): Pick<ChartOption, 'yAxis' | 'grid'> | null {
    const update: Pick<ChartOption, 'yAxis' | 'grid'> = {};
    const ranged = this.valueAxesAt(zoom);
    if (ranged && ranged.key !== this.rangesDrawn) {
      this.rangesDrawn = ranged.key;
      update.yAxis = [{}, ...ranged.axes];
    }
    const left = gridLeftFor(this.roleLabels, this.lineCharts, { hidden: this.hiddenLines(), money: this.money() });
    if (left !== this.gridLeftDrawn) {
      this.gridLeftDrawn = left;
      update.grid = this.lineCharts.length ? [{ left }, { left }] : [{ left }];
    }
    return update.yAxis || update.grid ? update : null;
  }

  private syncRolesScrollStart(): void {
    if (!this.chartInstance) return;
    const option = this.chartInstance.getOption() as ChartOption;
    const slider = option.dataZoom?.find((dz) => dz?.id === ROLES_SLIDER_ID || (dz?.type === 'slider' && dz?.orient === 'vertical'));
    this.rolesScrollStart.set(slider?.startValue ?? 0);
  }

  scrollRoles(direction: -1 | 1): void {
    this.scrollRolesTo(this.rolesScrollStart() + direction * ROLES_MAX_VISIBLE_ROWS);
  }

  private scrollRolesTo(target: number): void {
    if (!this.chartInstance) return;
    const total = this.rolesLaneCount();
    if (total <= ROLES_MAX_VISIBLE_ROWS) return;
    const span = ROLES_MAX_VISIBLE_ROWS - 1;
    const maxStart = Math.max(0, total - 1 - span);
    const nextStart = Math.max(0, Math.min(maxStart, target));
    this.chartInstance.dispatchAction({
      type: 'dataZoom',
      dataZoomId: ROLES_SLIDER_ID,
      startValue: nextStart,
      endValue: nextStart + span,
    });
    this.rolesScrollStart.set(nextStart);
  }

  onScrollRailKey(event: KeyboardEvent): void {
    const total = this.rolesLaneCount();
    if (total <= ROLES_MAX_VISIBLE_ROWS) return;
    const span = ROLES_MAX_VISIBLE_ROWS - 1;
    switch (event.key) {
      case 'ArrowUp':
        event.preventDefault();
        this.scrollRolesTo(this.rolesScrollStart() - 1);
        return;
      case 'ArrowDown':
        event.preventDefault();
        this.scrollRolesTo(this.rolesScrollStart() + 1);
        return;
      case 'PageUp':
        event.preventDefault();
        this.scrollRoles(-1);
        return;
      case 'PageDown':
      case ' ':
        event.preventDefault();
        this.scrollRoles(1);
        return;
      case 'Home':
        event.preventDefault();
        this.scrollRolesTo(0);
        return;
      case 'End':
        event.preventDefault();
        this.scrollRolesTo(total - 1 - span);
        return;
    }
  }

  ngOnInit(): void {
    /* The site's own head again, after a page of an event or a person. */
    this.seo.set({ path: '' });
    /* The page is kept when the logo is pressed on it: the address loses its
       params, and the band would stay open under a link that no longer says
       so. Once the link has been read, every write of the page's own names
       the open parts, so an address without them while one is open comes
       from elsewhere — the logo, as a rule — and shuts them all, as a fresh
       start of the page asks. */
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((query) => {
      if (this.urlRead && !query.has(GOVERNANCE_PARAM) && writeGovernanceParam(this.governanceParts()) !== null) {
        this.collapseGovernance();
      }
    });
    forkJoin([
      this.dataService.getData<unknown[]>('roles.json'),
      this.dataService.getData<TimelineEvent[]>('events.json'),
      this.dataService.getData<PersonEntry[]>('persons.json'),
      this.dataService.getData<ChartLine[]>('charts.json').pipe(catchError(() => of([] as ChartLine[]))),
      this.dataService.getData<TimelinePeriod[]>('periods.json').pipe(catchError(() => of([] as TimelinePeriod[]))),
      this.dataService.getData<Highlight[]>('highlights.json').pipe(catchError(() => of([] as Highlight[]))),
      /* The parties of the people of „Топлофикация София“: without the file
         the bars and the section under the chart say nothing of a party. */
      this.dataService.getData<CompanyParties>('company-parties.json').pipe(catchError(() => of(null))),
    ]).subscribe(([roles, loadedEvents, persons, charts, periods, highlights, parties]) => {
      this.lineCharts = charts;
      this.highlights.set(highlights);
      this.periods = periods;
      this.lines.set(charts);
      /* The page opens on the lines of the heat network, the losses of heat
         and those from leaks; the rest wait in the legend. Set before the
         chart is built, so the axes are ranged for them alone from the first
         frame. A dataset without that group shows every line. */
      const isDefault = (line: ChartLine) => splitLineName(line.name).group === DEFAULT_LINE_GROUP;
      if (charts.some(isDefault)) {
        this.hiddenLines.set(new Set(charts.filter((line) => !isDefault(line)).map((line) => line.id)));
      }
      this.legendNarrow.set(this.isLegendNarrow());
      const events = loadedEvents;
      const people = toPersonRoster(persons);
      const lastCase = events.find((event) => event.title === LAST_CASE_EVENT_TITLE);
      this.lastCaseEvent.set(lastCase ? { date: lastCase.date, title: lastCase.title } : null);

      const normalised: NormalisedEvent[] = [...events]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .map((item) => ({
          ...item,
          dayLabel: moment(item.date).format('D MMM'),
          personPills: toPersonPills(item.persons ?? [], people, item.date).map((pill) => ({ ...pill, name: shortPersonName(pill.name) })),
          tooltip: () => eventTooltipHtml(item, eventPills(item.persons ?? [], people, item.date)),
        }));

      const byYear = new Map<number, NormalisedEvent[]>();
      normalised.forEach((item) => {
        const year = new Date(item.date).getFullYear();
        if (!byYear.has(year)) byYear.set(year, []);
        byYear.get(year)!.push(item);
      });

      this.items.set(
        Array.from(byYear.entries())
          .sort(([a], [b]) => b - a)
          .map(([year, events]) => ({ year, events }))
      );
      this.itemsCount.set(normalised.length);

      const groups = adjustImpreciseOverlaps(roles as (RoleGroup & { items?: DatedItem[] })[]);
      /* Before the bars are built from them: a bar's tooltip and card read
         the parties off its tenure. */
      tieRoleParties(groups, parties);
      /* Row order is the array's order from here on, so the array is arranged
         once at load: the reader's stored permutation if there is a usable one,
         the canonical default otherwise. */
      const order = reconcileOrder(groups, readStoredOrder());
      this.roleOrder.set(order);
      this.roles = applyOrder(groups, order);
      this.barColors = assignBarColors(groups);
      this.personRoster.set(collectPersonRoster(groups, events));
      this.people.set(people);
      this.governance.set(toplofikaciaGovernance(groups, people, civilDay(Date.now())));
      this.management.set(managementRoster(groups, people, civilDay(Date.now()), parties));
      this.pinnedEvents.set(events);
      this.eventLines = buildEventLines(events, people);

      /* Set before the chart is built, so it holds them from the first frame.
         Not `rememberSearch`ed: a link's picks are not the reader's own. */
      const query = this.route.snapshot.queryParamMap;
      const personsParam = query.get(PERSONS_PARAM);
      this.pendingPicks = readPersonsParam(
        personsParam,
        this.personRoster().map((entry) => entry.name)
      );
      this.pickedPersons.set(new Set(this.pendingPicks));

      this.initRoleFilter(this.roles);

      this.loadChart();

      this.pendingSelection = this.urlSelection = readUrlSelection(query);
      /* A name the dataset no longer holds leaves the link, as a dead selection
         does, and so do the old sliders' values. */
      /* The band's remembered parts go into the link at once, so it can be
         shared as it stands, as can a part opened before the data came. */
      const staleUrl =
        writePersonsParam(this.pendingPicks) !== personsParam ||
        writeGovernanceParam(this.governanceParts()) !== query.get(GOVERNANCE_PARAM) ||
        query.has(DIM_PARAM) ||
        query.has(LINE_PARAM);
      this.urlRead = true;
      if (staleUrl) this.writeUrl();
      this.restorePendingUrl();
    });
  }

  /* Ordered through the same `groupsByTag` the chart uses, so the panel lists
     institutions in the row order of the roles grid and under the same
     taxonomy headers. */
  private rebuildRoleSections(roles: RoleGroup[]): void {
    const { groups: sorted, tagAt } = groupsByTag(roles);

    const sections: RoleSection[] = [];
    const descriptors: RoleDescriptor[] = [];
    sorted.forEach((group: RoleGroup, index: number) => {
      const header = tagAt.get(index);
      const key = header ?? sectionKeyOf(group);
      if (!sections.length || sections[sections.length - 1].key !== key) {
        sections.push({ key, tag: header ?? null, roles: [] });
      }
      const descriptor: RoleDescriptor = {
        name: group.name,
        description: typeof group['description'] === 'string' ? group['description'] : group.name,
      };
      sections[sections.length - 1].roles.push(descriptor);
      descriptors.push(descriptor);
    });

    this.roleSections.set(sections);
    this.availableRoles.set(descriptors);
  }

  private initRoleFilter(roles: RoleGroup[]): void {
    this.rebuildRoleSections(roles);
    this.selectedRoles.set(restoreRoleSelection(this.availableRoles()));
    /* Same invariant as rolesPanelDismissable: with nothing selected the row
       labels are gone, so the panel has to be showing to stay reachable. */
    if (!this.selectedRoles().size) this.openRolesPanel(null);
  }

  /* The panel's ✕. An event's card takes its selection with it, as a click
     on the empty chart would (`onCloseDetails`) — the line lets go and glows
     as it fades back (`flashLine`). A bar's card goes alone: the bar stays lit
     on the chart, and in the URL, as a chronicle focus leaves it, until a
     click on the empty chart or a second click on the bar clears it. */
  closeCard(): void {
    if (!this.content()) return;
    if (this.selectedMarkLineName() || this.linePick()) {
      this.onCloseDetails();
      return;
    }
    this.content.set(null);
  }

  onCloseDetails(): void {
    this.clearSelection();
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint() });
  }

  /* The selection's state and its card, without the repaint: a caller that
     goes on to change more sends one update for all of it. */
  private clearSelection(): void {
    this.writeUrlSelection(null);
    this.content.set(null);
    this.selectedSeriesId.set(null);
    this.selectedDataIndex.set(null);
    this.selectedMarkLineName.set(null);
    this.litHighlight.set(null);
    this.relatedAnchor.set(null);
    this.relatedTenures.set([]);
    this.setLinePick(null);
  }

  navigateEvent(delta: -1 | 1): void {
    if (!this.chartInstance) return;
    const currentName = this.selectedMarkLineName();
    if (!currentName) return;

    /* With more than one event lit — the selected one counts — the arrows walk
       the lit ones only: the selection's people's events, a pick's, the
       search's. With the selected event lit alone, they walk every line. */
    const lit = this.litEventNames();
    const onChart = this.getMarkLineInput();
    const litOnChart = onChart.filter((e) => e.name === currentName || lit.has(e.name));
    const walkLit = litOnChart.length > 1;
    if (walkLit && this.selectedPersons().size) {
      this.relatedAnchor.set({ titles: new Set([currentName, ...this.relatedEventNames()]), persons: this.selectedPersons() });
    }
    const events = [...(walkLit ? litOnChart : onChart)].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    if (events.length < 2) return;

    const currentIdx = events.findIndex((e) => e.name === currentName);
    if (currentIdx === -1) return;

    const nextIdx = (currentIdx + delta + events.length) % events.length;
    const next = events[nextIdx];

    this.selectedMarkLineName.set(next.name);
    this.litHighlight.set(null);
    this.writeUrlSelection(this.eventSelection(next.name, next.date));
    this.openEventCard(next);
    /* The bars too: the next event's people are lit in place of this one's. */
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint(), zoom: this.centerZoomOnDate(next.date) });
  }

  private centerZoomOnDate(dateStr: string | undefined, always = false): XZoom | null {
    if (!dateStr) return null;
    const ts = new Date(dateStr).getTime();
    return this.centerZoomOnRange(ts, ts, always);
  }

  /* The x window centred on [fromTs, toTs], keeping the window's width, for
     the caller's commit — or null when nothing has to move: any overlap counts
     as in view, so the reader's framing is never adjusted while part of the
     bar already shows, unless `always` (see focusSelection). */
  private centerZoomOnRange(fromTs: number, toTs: number, always = false): XZoom | null {
    if (!this.axisRange || !Number.isFinite(fromTs) || !Number.isFinite(toTs)) return null;
    const { minTs, maxTs } = this.axisRange;
    const { start: curStart, end: curEnd } = this.currentXZoom();

    const pct = (ts: number) => ((ts - minTs) / (maxTs - minTs)) * 100;
    const lowPct = pct(Math.min(fromTs, toTs));
    const highPct = pct(Math.max(fromTs, toTs));
    if (!always && highPct >= curStart && lowPct <= curEnd) return null;

    const width = Math.max(0.5, curEnd - curStart);
    const centerPct = (lowPct + highPct) / 2;
    let start = centerPct - width / 2;
    let end = centerPct + width / 2;
    if (start < 0) {
      end -= start;
      start = 0;
    }
    if (end > 100) {
      start -= end - 100;
      end = 100;
    }
    start = Math.max(0, start);
    end = Math.min(100, end);

    return { start, end };
  }

  /* The x window set to exactly [fromTs, toTs], clamped to the axis — the
     zoom a chronicle click lands on. */
  private zoomXAxisTo(fromTs: number, toTs: number): XZoom | null {
    if (!this.axisRange || !Number.isFinite(fromTs) || !Number.isFinite(toTs)) return null;
    const { minTs, maxTs } = this.axisRange;
    const pct = (ts: number) => Math.max(0, Math.min(100, ((ts - minTs) / (maxTs - minTs)) * 100));
    return { start: pct(Math.min(fromTs, toTs)), end: pct(Math.max(fromTs, toTs)) };
  }

  /* The x window as the chart holds it, read back when a move needs it — a
     deep clone of the option, but one per click rather than one per wheel
     tick, and never out of step with the chart. */
  private currentXZoom(): XZoom {
    const option = this.chartInstance?.getOption() as ChartOption | undefined;
    const dz = option?.dataZoom?.find((d) => d?.id === XAXIS_ZOOM_ID) ?? option?.dataZoom?.[0];
    return { start: dz?.start ?? DEFAULT_X_ZOOM.start, end: dz?.end ?? DEFAULT_X_ZOOM.end };
  }

  /* The time axis's full range, which the zoom percentages are measured against. */
  private xAxisExtent(option: ChartOption): { minTs: number; maxTs: number } | null {
    const xAxis = option?.xAxis?.[0];
    const minTs = new Date(xAxis?.min ?? this.axisStart()).getTime();
    const maxTs = new Date(xAxis?.max ?? Date.now()).getTime();
    return maxTs > minTs ? { minTs, maxTs } : null;
  }

  private toggleInSet<T>(sig: WritableSignal<ReadonlySet<T>>, value: T): void {
    sig.update((current) => {
      const next = new Set(current);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  }

  /* The bars as the state wants them: the click highlight while a bar is
     selected — with the search's people kept lit through it, so a bar selected
     while someone is picked, or a pick made while a bar is selected, shows
     both — and the search's dimming otherwise. Both read the dim track's
     value for the state the chart is in. */
  private ganttPaint(): GanttSeriesData[] {
    const seriesId = this.selectedSeriesId();
    const dataIndex = this.selectedDataIndex();
    const dim = this.dimOpacity() / 100;
    if (seriesId && dataIndex !== null) return highlightGanttSeries(this.ganttSeries, seriesId, dataIndex, dim, this.pickedPersons());
    const lit = this.litHighlightEntry();
    if (lit) return lightGanttSeries(this.ganttSeries, highlightMatcher(lit), dim, this.pickedPersons());
    return dimGanttSeries(this.ganttSeries, this.litBarPersons(), dim);
  }

  private litHighlightEntry(): Highlight | null {
    const id = this.litHighlight();
    return id ? this.findLightable(id) : null;
  }

  /* A statement of the retrospective, or the owner's row the council's card
     lights, which the page lights the same way. */
  private findLightable(id: string): Highlight | null {
    return id === OWNER_HIGHLIGHT.id ? OWNER_HIGHLIGHT : findHighlight(this.highlights(), id);
  }

  /* The stretches of the lines the lit statement draws out; none without one. */
  private litStretches(): LitStretch[] {
    const entry = this.litHighlightEntry();
    return entry ? highlightStretches(entry) : [];
  }

  /* A statement over the chart pressed: its bars are lit, raised and ringed,
     and the rest dims, as under a click on a bar — but no card opens, since
     the statement says what the bars are. Whatever was selected lets go, and
     so do the picks: people lit beside the statement's bars would read as part
     of what it says. The rows the bars sit in are switched on if the
     filter has them off, the topmost bar's lane is scrolled into view, and the
     window moves, widening if it must, until all of them show. A second press
     lets go. */
  toggleHighlight(id: string): void {
    if (this.litHighlight() === id) {
      const litBefore = this.litEventNames();
      this.litHighlight.set(null);
      this.restoreLines();
      this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint() });
      this.flashUnlitLines(litBefore);
      return;
    }
    const entry = this.findLightable(id);
    if (!entry) return;
    const litBefore = this.litEventNames();
    const dropped = this.pickedPersons();
    this.clearSelection();
    this.governancePressed.set(null);
    this.pickedPersons.set(new Set());
    this.litHighlight.set(id);
    this.enableRows(highlightRows(entry));
    const lineIds = (entry.lines ?? []).map((line) => line.id);
    if (lineIds.length) this.showOnlyLines(lineIds);
    else this.restoreLines();
    const lit = highlightMatcher(entry);
    const bars = this.ganttSeries.flatMap((s) => s.data.filter((item) => item.content && lit(item.content)).map((item) => ({ seriesId: s.id, item })));
    /* The topmost lane: a statement over several rows reads down from its first. */
    const lanes = bars.filter(({ seriesId }) => seriesId === ROLES_SERIES_ID).map(({ item }) => item.value[V.lane]);
    if (lanes.length) this.scrollRolesLaneIntoView(Math.min(...lanes));
    /* The statement's own window, if it sets one; otherwise one that shows
       every bar, point and event it lights, widened past the reader's zoom
       when they do not fit in it. */
    const stretches = this.litStretches();
    const points = this.lineCharts.flatMap((line) => litLineData(line, stretches, this.money()).map(([date]: [string]) => new Date(date).getTime()));
    const days = [
      ...this.pinnedEvents()
        .filter((event) => entry.events?.includes(event.title))
        .map((event) => new Date(event.date).getTime()),
      ...this.periods.filter((period) => entry.periods?.includes(period.id)).map((period) => new Date(period.from).getTime()),
    ];
    const times = [...bars.flatMap(({ item }) => [item.content.from, item.content.to]), ...points, ...days];
    const zoom = entry.zoom ? this.zoomXAxisTo(new Date(entry.zoom.from).getTime(), new Date(entry.zoom.to).getTime()) : this.fitZoomToTimes(times);
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint(), zoom });
    if (dropped.size) {
      this.writeUrl();
      this.flashUnlitLines(litBefore);
      if (dropped.has(this.personPanel() ?? '')) this.closePersonPanel();
    }
  }

  /* A statement about some lines shows those lines alone, the rest switched
     off, so its stretch is not lost among them. The lines the reader had on
     before are kept, once — a press on another such statement does not
     overwrite them — to come back when the statement is let go by a second
     press, or gives way to one about the bars alone. */
  private showOnlyLines(ids: readonly string[]): void {
    this.linesBeforeHighlight ??= this.hiddenLines();
    this.setHiddenLines(new Set(this.lineCharts.map((line) => line.id).filter((id) => !ids.includes(id))));
  }

  /* The lines the reader had on before a statement took them over, back. */
  private restoreLines(): void {
    const before = this.linesBeforeHighlight;
    if (!before) return;
    this.linesBeforeHighlight = null;
    this.setHiddenLines(before);
  }

  /* The lines switched off become `hidden`, in one rebuild when they change:
     the money and the value axes are ranged anew for the lines on. */
  private setHiddenLines(hidden: ReadonlySet<string>): void {
    if (sameMembers(hidden, this.hiddenLines())) return;
    this.hiddenLines.set(hidden);
    this.redrawMoney();
  }

  /* The people whose bars stay lit while no bar is selected: the picks, and
     the people tagged on the open event, so the offices of whoever the event
     is about stand out of the dimmed grid as a pick's would. The selected
     event's people are the walked group's while the arrows walk one
     (`selectedPersons`), so a step does not drop part of the group. */
  private litBarPersons(): ReadonlySet<string> {
    const picked = this.pickedPersons();
    const tagged = this.selectedPersons();
    if (!tagged.size) return picked;
    if (!picked.size) return tagged;
    return new Set([...picked, ...tagged]);
  }

  /* The one `setOption` an interaction sends: the gantt series whose data
     changed (`===` against what the chart holds), the event lines and their
     rims, and the x window — whichever of them the caller worked out. */
  private commit(parts: { gantt?: GanttSeriesData[]; lines?: EventLinePaint | null; zoom?: XZoom | null }): void {
    if (!this.chartInstance) return;
    const series: SeriesOption[] = [];
    if (parts.gantt) {
      parts.gantt.forEach((next, i) => {
        if (next.data !== this.ganttSeries[i]?.data) series.push({ id: next.id, data: next.data });
      });
      this.ganttSeries = parts.gantt;
    }
    if (parts.lines) {
      for (const id of this.eventLineSeriesIds) {
        series.push({ id, markLine: { data: id === EVENT_LINE_ECHO_SERIES_ID ? echoLineData(parts.lines.lines) : parts.lines.lines } });
        series.push({ id: markLineHaloId(id), markLine: { data: parts.lines.rims } });
      }
    }
    /* A statement lit or let go: the stretches it draws out on the lines. */
    const stretches = this.litStretches();
    if (JSON.stringify(stretches) !== JSON.stringify(this.litStretchesDrawn)) {
      this.litStretchesDrawn = stretches;
      for (const line of this.lineCharts) series.push({ id: litLineSeriesId(line.id), data: litLineData(line, stretches, this.drawnMoney) });
    }
    const option: ChartOption = {};
    if (series.length) option.series = series;
    if (parts.zoom) {
      option.dataZoom = [{ id: XAXIS_ZOOM_ID, start: parts.zoom.start, end: parts.zoom.end }];
      /* A zoom set here fires no datazoom event: the value axes follow in the same update. */
      Object.assign(option, this.valueAxesUpdate(parts.zoom));
    }
    /* A card pressed or let go above the chart, or a pick that completes or
       breaks a board: its row label turns bold or back. In place, through the
       roles axis — the first y axis, which a zoom's update leaves as `{}`. */
    const strong = this.strongRoleRows();
    if (!sameMembers(strong, this.strongRowsDrawn)) {
      this.strongRowsDrawn = strong;
      option.yAxis = [rolesAxisLabels(strong), ...(option.yAxis?.slice(1) ?? [])];
    }
    if (!option.series && !option.dataZoom && !option.yAxis) return;
    if (parts.lines) this.settleClosedFlash();
    this.chartInstance.setOption(option);
    /* Every commit, not just the ones that repaint the lines: the first one
       after a link's picks land carries only the zoom, and the loop is a
       fraction of a millisecond beside the setOption. */
    this.syncLineHoverability();
    this.startPendingFlash();
  }

  /* While picked people have lines lit, only the lit lines — theirs, the
     selected one and the search hits — answer the pointer; the faded rest
     let it through to the bars. With no pick lighting a line, every line
     answers, so an open card alone never stops the reader from moving on to
     another line. */
  private syncLineHoverability(): void {
    if (!this.chartInstance) return;
    const hoverable = this.pickedEventNames().size ? emphasisedLineNames(this.selectedMarkLineName(), this.litEventNames()) : null;
    setLineHoverable(this.chartInstance, hoverable);
  }

  /* Picking is a toggle, so the same control is the way back out. */
  /* @param scope The search the pick came from, whose recents remember it;
   *   none for a pick no search made — a header chip, a card pill of someone
   *   who holds no office. */
  togglePickedPerson(name: string, scope: SearchScope | null = null): void {
    const litBefore = this.litEventNames();
    this.toggleInSet(this.pickedPersons, name);
    const picked = this.pickedPersons().has(name);
    /* Dropping the pick drops the event it was made from: a line selected for
       someone goes with them rather than staying lit on its own. */
    if (!picked && this.selectedEventInvolves([name])) this.clearSelection();
    this.afterPicksChanged(picked ? this.zoomToPersonEvents([name]) : null);
    if (!picked) this.flashUnlitLines(litBefore);
    if (picked) {
      if (scope) this.rememberSearch(name, scope);
      return;
    }
    /* The column is the pick's: dropping the pick shuts it. */
    if (this.personPanel() === name) this.closePersonPanel();
  }

  /* A pick brings its people's events — the lines it lights — into view, all
     of them, for the caller's commit (see fitZoomToTimes). Null for people
     with no events: an office-holder's pick lights bars. */
  private zoomToPersonEvents(names: readonly string[]): XZoom | null {
    const events = this.personRoster()
      .filter((entry) => names.includes(entry.name))
      .flatMap((entry) => entry.events);
    return this.fitZoomToTimes(events.map((event) => new Date(event.date).getTime()));
  }

  /* The x window that shows every one of `times`, for the caller's commit.
     Nothing moves while all of them already show clear of the window's edges
     (an edge at the axis's own end needs no margin: nothing lies past it); a
     stretch narrower than the window is centred in it at the reader's zoom,
     and a wider one widens the window to span it, with a margin so the
     outermost marks do not sit on the edge. Null when there is nothing to fit
     or nothing has to move. */
  private fitZoomToTimes(times: readonly number[]): XZoom | null {
    const finite = times.filter(Number.isFinite);
    if (!this.axisRange || !finite.length) return null;
    const { minTs, maxTs } = this.axisRange;
    const pct = (ts: number) => Math.max(0, Math.min(100, ((ts - minTs) / (maxTs - minTs)) * 100));
    const fromTs = Math.min(...finite);
    const toTs = Math.max(...finite);
    const low = pct(fromTs);
    const high = pct(toTs);
    const { start, end } = this.currentXZoom();
    const width = end - start;
    const margin = width * PICK_ZOOM_MARGIN;
    if ((start <= 0 || low >= start + margin) && (end >= 100 || high <= end - margin)) return null;
    if (high - low <= width - 2 * margin) return this.centerZoomOnRange(fromTs, toTs, true);
    const pad = Math.max((high - low) * PICK_ZOOM_MARGIN, PICK_ZOOM_MIN_PAD_PCT);
    return { start: Math.max(0, low - pad), end: Math.min(100, high + pad) };
  }

  /* Whether the selected event line tags any of `names` — the pills its card draws. */
  private selectedEventInvolves(names: readonly string[]): boolean {
    const selected = this.selectedMarkLineName();
    if (!selected || !names.length) return false;
    const event = this.eventLines.find((line) => line.input.name === selected)?.event;
    if (!event) return false;
    return names.some((name) => event.persons?.includes(name));
  }

  /* A person pill on the card was pressed: the person joins the picks — but
     is never taken back, since the reader asked to see them, not to toggle
     them. An office-holder is remembered among the institutions panel's
     recents, the search that would find them. */
  pickPersonFromCard(name: string): void {
    const entry = this.personRoster().find((candidate) => candidate.name === name);
    if (!entry) return;
    if (this.pickedPersons().has(name)) return;
    this.togglePickedPerson(name, entry.tenures > 0 ? 'roles' : null);
  }

  /* A pick goes to the head of its scope's recent list; a name already there
     moves up rather than doubling. */
  private rememberSearch(name: string, scope: SearchScope): void {
    const names = [name, ...this.recentSearches()[scope].filter((other) => other !== name)].slice(0, MAX_RECENT_SEARCHES);
    this.setRecentSearches({ ...this.recentSearches(), [scope]: names });
  }

  private setRecentSearches(names: RecentSearches): void {
    this.recentSearches.set(names);
    storeRecentSearches(names);
  }

  /* The title of the band's chain, which opens and shuts it. */
  setGovernanceOpen(open: boolean): void {
    this.governanceOpen.set(open);
    storeFlag(GOVERNANCE_OPEN_STORAGE_KEY, open);
    if (this.urlRead) this.writeUrl();
  }

  /* The button of the band's table of whom a failure belongs to. */
  setGovernanceTableOpen(open: boolean): void {
    this.governanceTableOpen.set(open);
    storeFlag(GOVERNANCE_TABLE_OPEN_STORAGE_KEY, open);
    if (this.urlRead) this.writeUrl();
  }

  /* The heading of the band's retrospective. */
  setGovernanceRetroOpen(open: boolean): void {
    this.governanceRetroOpen.set(open);
    storeFlag(GOVERNANCE_RETRO_OPEN_STORAGE_KEY, open);
    if (this.urlRead) this.writeUrl();
  }

  /* Every part of the band shut, and remembered shut. */
  private collapseGovernance(): void {
    this.governanceOpen.set(false);
    storeFlag(GOVERNANCE_OPEN_STORAGE_KEY, false);
    this.governanceTableOpen.set(false);
    storeFlag(GOVERNANCE_TABLE_OPEN_STORAGE_KEY, false);
    this.governanceRetroOpen.set(false);
    storeFlag(GOVERNANCE_RETRO_OPEN_STORAGE_KEY, false);
  }

  private governanceParts(): GovernanceParts {
    return { management: this.governanceOpen(), responsibility: this.governanceTableOpen(), retrospective: this.governanceRetroOpen() };
  }

  /* A card of the band under the header — a board of „Топлофикация София“,
     or its director, or its name in the table: the people who sit there
     today, and they alone, are lit. Every other pick lets go — another
     card's, a portrait's, the reader's own from the search — so the chart
     shows that one body. A toggle: a second press on the card already
     pressed lets it go, and everyone lit with it (`releasePicks`), as the
     empty chart and „Изчисти“ do. */
  pickGovernanceBody(body: GoverningBody): void {
    if (this.pressedGovernanceBody() === body) {
      this.releasePicks();
      return;
    }
    const names = seatedNames(this.governance()[body]);
    if (!names.length) return;
    this.dropSelectionForBand();
    this.governancePressed.set(body);
    this.pickOnly(names, true);
  }

  /* A portrait in the band under the header: that one person alone is lit,
     in place of everyone lit before, as with a card. A second press, on the
     person already lit alone, opens them as a chip does (`focusPickedPerson`):
     the card of their latest tenure at the side, or their events' column. A
     third press is a first again: the card shuts, the person stays lit. */
  pickGovernancePerson(name: string): void {
    const picks = this.pickedPersons();
    const opened = !!this.content() || this.personPanelOpen();
    if (!this.governancePressed() && picks.size === 1 && picks.has(name) && !opened) {
      this.focusPickedPerson(name);
      return;
    }
    this.dropSelectionForBand();
    if (this.personPanel() === name) this.closePersonPanel();
    this.governancePressed.set(null);
    this.pickOnly([name], true);
  }

  /* A person of the section under the chart: that one person alone is lit,
     as by a portrait of the band, and the chart, which has scrolled away
     above the section by then, comes back into view, or the press would
     seem to do nothing. A second press, on the person already lit alone,
     lets them go and leaves the page where the reader is. */
  pickManagementPerson(name: string): void {
    const picks = this.pickedPersons();
    if (picks.size === 1 && picks.has(name)) {
      this.releasePicks();
      return;
    }
    this.dropSelectionForBand();
    if (this.personPanel() === name) this.closePersonPanel();
    this.governancePressed.set(null);
    this.pickOnly([name], true);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.dossierCanvasRef()?.nativeElement.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
  }

  /* A card or a portrait of the band stands alone on the chart: whatever was
     selected before — an open card, a bar, an event, a lit statement and the
     lines it took over — lets go with the other picks, so nothing lit is left
     over from before the press. The repaint is `pickOnly`'s. */
  private dropSelectionForBand(): void {
    this.clearSelection();
    this.restoreLines();
  }

  /* The pressed card let go by a second press: every pick lets go with it.
     Only a selection that was one of theirs goes too — an event line of the
     dropped people — and a person column opened for one of them; anything
     else selected stays, as it does when a card's picks give way to
     another's. */
  private releasePicks(): void {
    this.governancePressed.set(null);
    const dropped = [...this.pickedPersons()];
    if (!dropped.length) return;
    const litBefore = this.litEventNames();
    if (this.selectedEventInvolves(dropped)) this.clearSelection();
    this.pickedPersons.set(new Set());
    this.afterPicksChanged();
    this.flashUnlitLines(litBefore);
    if (dropped.includes(this.personPanel() ?? '')) this.closePersonPanel();
  }

  /* The picks become `names` and nothing else: their rows switched on first
     if the filter has them off, or there would be no bar to light, and the
     lines of those let go glowing as they fade back. A selection that was
     one of theirs goes with them, as does a column opened for one of them.
     Not remembered among the recent searches: the reader looked nobody up. */
  private pickOnly(names: readonly string[], repaint = false): void {
    const picks = this.pickedPersons();
    /* Same picks: nothing to change, unless the caller cleared the selection
       around them, which still wants its repaint. */
    if (picks.size === names.length && names.every((name) => picks.has(name))) {
      if (repaint) this.afterPicksChanged();
      return;
    }
    const litBefore = this.litEventNames();
    const dropped = [...picks].filter((held) => !names.includes(held));
    if (this.selectedEventInvolves(dropped)) this.clearSelection();
    this.enableRowsOf(names);
    this.pickedPersons.set(new Set(names));
    this.afterPicksChanged(this.zoomToPersonEvents(names));
    if (dropped.length) {
      this.flashUnlitLines(litBefore);
      if (dropped.includes(this.personPanel() ?? '')) this.closePersonPanel();
    }
  }

  /* A click on the empty chart: every pick lets go, with the selection, in
     one update, and the lines they lit glow as they fade back. Unlike „Изчисти“
     the panels stay as they are, but a person panel opened for one of the
     dropped picks closes with it. Nothing lit, nothing to repaint. */
  private clearHighlights(): void {
    const dropped = this.pickedPersons();
    const hasSelection = !!this.content() || !!this.selectedMarkLineName() || !!this.selectedSeriesId() || !!this.litHighlight();
    if (!dropped.size && !hasSelection) return;
    const litBefore = this.litEventNames();
    this.pickedPersons.set(new Set());
    this.clearSelection();
    this.afterPicksChanged();
    this.flashUnlitLines(litBefore);
    if (dropped.has(this.personPanel() ?? '')) this.closePersonPanel();
  }

  /* The header's „Изчисти“: back to the bare chart — the picks and the
     selection gone, every side panel shut — in one update. The
     chart's window stays, and so does the roles filter, whose panel stays
     open while nothing is selected (`rolesPanelDismissable`). */
  clearAll(): void {
    this.pickedPersons.set(new Set());
    this.clearSelection();
    this.forgetClosedLine();
    this.closePersonPanel();
    this.closeRolesPanel();
    this.closeChroniclePanel();
    this.afterPicksChanged();
  }

  /* The lit people changed: the bars and the lines are repainted, in the one
     update that also moves the window, when a new pick brings its events into
     view. */
  private afterPicksChanged(zoom: XZoom | null = null): void {
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint(), zoom });
    this.writeUrl();
  }

  /* The body of a chip. Opening an office-holder means what clicking their
     bar means — the career lit, the card open, the lane and the time window
     brought into view — so it ends in `selectGanttBar`. Their institutions
     come first: the roles filter can have every row they sat in switched off,
     and then there is no bar to open. Any row missing from the filter is
     switched on through the same commit a panel toggle takes, which stores the
     filter and keeps the reader's zoom. The bar opened is the latest tenure,
     the one most likely already in the window. A name with no bar at all is
     someone the roles grid never held, and opening them opens the person
     column: their events, in the chronicle's form. */
  focusPickedPerson(name: string): void {
    if (!this.chartInstance) return;
    this.enableRowsOf([name]);
    const bar = latestTenureIn(this.ganttSeries, name);
    if (bar) {
      this.selectGanttBar(bar.seriesId, bar.dataIndex, bar.content);
      return;
    }
    const events = this.personRoster().find((entry) => entry.name === name)?.events ?? [];
    if (events.length) this.openPersonPanel(name);
  }

  /* The person column takes the edge at the width of what it replaces, so the
     chart narrows only when nothing was open — and follows its box on its own
     (`observeSettledSize`), as for every panel. */
  openPersonPanel(name: string): void {
    this.personPanel.set(name);
    this.showOnly('person');
    this.personPanelOpen.set(true);
  }

  closePersonPanel(): void {
    if (!this.personPanelOpen()) return;
    this.personPanelOpen.set(false);
  }

  /* Switches on every roles.json group holding a tenure of any of `persons`
     that the filter has off — through the same commit a panel toggle takes,
     which stores the filter and keeps the reader's zoom. */
  private enableRowsOf(persons: readonly string[]): void {
    this.enableRows(persons.flatMap((person) => groupsOfPerson(this.roles, person)));
  }

  /* Switches on the roles.json groups of `groups` that the filter has off, as `enableRowsOf` does. */
  private enableRows(groups: readonly string[]): void {
    const selected = this.selectedRoles();
    const missing = [...new Set(groups)].filter((group) => !selected.has(group));
    if (!missing.length) return;
    this.selectedRoles.set(new Set([...selected, ...missing]));
    this.commitRoleSelection();
  }

  /* The event lines as the state wants them: the selected one, the ones the
     search lists while the reader types, and the lit people's — and every
     other line at the lines track's value for the state the chart is in
     (`paintEventLineData`). Every path that lights or clears a line goes
     through here, so a search hit or a pick survives a card closing. The
     hover is not a state of the page: ECharts paints it on its own. */
  private linesPaint(): EventLinePaint {
    /* A new selection's lines are rebuilt for it before they are painted. */
    if (this.selectedPersons() !== this.lineDataPersons) this.refreshMarkLines();
    this.trackClosedLine();
    return paintEventLineData(this.lineData, this.selectedMarkLineName(), this.litEventNames(), this.lineOpacity() / 100);
  }

  /* The just-closed line: when an event closes and no other opens in its
     place, its line glows in its own colour for about two seconds and fades back
     to rest (`flashLine`), so the reader sees where it went. Worked out here
     because every path that changes the selection repaints the lines through
     `linesPaint`, so comparing the selection this paint draws with the one
     the last paint drew catches every way of clearing it — a second click on
     the line, a click on empty chart, the card's ✕ (`closeCard`), a role bar
     opened instead. „Изчисти“ skips the glow (`forgetClosedLine`). */
  private paintedSelection: string | null = null;
  /* The line whose glow waits for the repaint that lands the close, and the
     glows running — one per line, several when a dropped pick unlights its. */
  private pendingFlash: string[] = [];
  private runningFlash: { name: string; flash: FlashHandle }[] = [];

  private trackClosedLine(): void {
    const selection = this.selectedMarkLineName();
    const closed = closedLine(this.paintedSelection, selection);
    this.pendingFlash = closed !== null && !prefersReducedMotion() ? [closed] : [];
    this.paintedSelection = selection;
  }

  /* A pick dropped with its ✕: once the repaint has put them at rest, the
     lines it alone lit glow and fade back, as a closed event's line does, so
     the reader sees where they went. Beside any glow already running — the
     line of an event the drop closed. */
  private flashUnlitLines(before: ReadonlySet<string>): void {
    if (!this.chartInstance || prefersReducedMotion()) return;
    const after = this.litEventNames();
    const selected = this.selectedMarkLineName();
    const names = [...before].filter((name) => !after.has(name) && name !== selected);
    for (const running of this.runningFlash) if (names.includes(running.name)) running.flash.stop();
    this.runningFlash = this.runningFlash.filter((running) => !names.includes(running.name));
    for (const name of names) {
      for (const id of this.eventLineSeriesIds) {
        const flash = flashLine(this.chartInstance, name, id);
        if (flash) this.runningFlash.push({ name, flash });
      }
    }
  }

  /* Before a repaint of the lines: once an event is open again the glow is
     cut, so the repaint draws the lines for the new selection rather than
     the glow fading to the old rest. Otherwise it runs on through it. */
  private settleClosedFlash(): void {
    if (this.selectedMarkLineName() !== null) this.stopClosedFlash();
  }

  /* After a render — a repaint, a rebuild, a resize: the glow animates the
     element that render drew. A render can also stop a glow already running:
     the side panel a close shuts resizes the chart once it has slid away, and
     that resize cuts the glow. A cut glow is lit again, on the chart as the
     reader will see it. */
  private startPendingFlash(): void {
    if (!this.chartInstance) return;
    const cut = this.runningFlash.filter((running) => running.flash.cut()).map((running) => running.name);
    const names = [...new Set([...this.pendingFlash, ...cut])];
    if (!names.length) return;
    this.pendingFlash = [];
    /* The relit lines' old glows go; the others' run on. */
    for (const running of this.runningFlash) if (names.includes(running.name)) running.flash.stop();
    this.runningFlash = this.runningFlash.filter((running) => !names.includes(running.name));
    for (const name of names) {
      for (const id of this.eventLineSeriesIds) {
        const flash = flashLine(this.chartInstance, name, id);
        if (flash) this.runningFlash.push({ name, flash });
      }
    }
  }

  /* No glow: for a reset that means to leave the bare chart. */
  private forgetClosedLine(): void {
    this.stopClosedFlash();
    this.paintedSelection = null;
    this.pendingFlash = [];
  }

  private stopClosedFlash(): void {
    for (const running of this.runningFlash) running.flash.stop();
    this.runningFlash = [];
  }

  /* The event lines rebuilt for the selection in force — what the
     next `linesPaint` draws from, and it will draw: with nothing selected the
     halo series' rims would otherwise survive the rebuild of the lines they
     back. */
  private refreshMarkLines(): void {
    this.lineDataPersons = this.selectedPersons();
    this.lineData = buildMarkLineItems(this.getMarkLineInput(), false, 'Публикации');
  }

  /* The events on the chart: the prepared lines of every event, in the data's order. */
  private getMarkLineInput(): EventLineInput[] {
    return this.eventLines.map((line) => line.input);
  }

  /* The lines of charts.json, drawn in the grid under the roles. */
  private lineCharts: ChartLine[] = [];
  /* The shaded spans of periods.json — COVID and the like. */
  private periods: TimelinePeriod[] = [];
  /** The same lines, for the legend beside the chart. */
  readonly lines = signal<readonly ChartLine[]>([]);
  /** The lines the legend switched off, by id. */
  readonly hiddenLines = signal<ReadonlySet<string>>(new Set());
  /** The point whose card is open. */
  readonly linePick = signal<LinePick | null>(null);

  /* The lines' money: what the reader picked, and
     what the chart draws in — which `auto`, or a lone line too small for the
     magnitude picked, works out from the lines on. */
  readonly currencies = CURRENCIES;
  /* One option: lit while the numbers show, a click switches them. */
  readonly labelOptions: readonly SegmentedOption<boolean>[] = [{ value: true, label: 'Покажи числата' }];
  readonly lineLabels = signal(readStoredLabels());
  private readonly moneyChoice = signal<MoneyChoice>(readStoredMoney());
  readonly money = computed<MoneyView>(() => moneyInView(this.moneyChoice(), this.lines(), this.hiddenLines()), { equal: sameMoney });
  /* A lone small line greys out the magnitudes it would read „0“ in. */
  readonly scales = computed(() => scaleOptions(largestMagnitude(this.moneyChoice().currency, this.lines(), this.hiddenLines())));
  /* The magnitude drawn in: the one `auto` fitted, or the one picked, which a
     lone small line may have stepped down to. */
  readonly scaleShown = computed<Magnitude>(() => this.money().magnitude);
  /* The money the chart was last built in. */
  private drawnMoney: MoneyView = this.money();

  toggleLineLabels(): void {
    this.lineLabels.update((shown) => !shown);
    storeLabels(this.lineLabels());
    this.reloadChartPreservingZoom();
  }

  setCurrency(currency: Currency): void {
    this.setMoney({ ...this.moneyChoice(), currency });
  }

  setMagnitude(magnitude: Magnitude): void {
    this.setMoney({ ...this.moneyChoice(), magnitude });
  }

  private setMoney(next: MoneyChoice): void {
    const { currency, magnitude } = this.moneyChoice();
    if (next.currency === currency && next.magnitude === magnitude) return;
    this.moneyChoice.set(next);
    storeMoney(next);
    if (!sameMoney(this.money(), this.drawnMoney)) this.redrawMoney();
  }

  /* The lines in the money in force, and the open point's card with them. */
  private redrawMoney(): void {
    this.reloadChartPreservingZoom();
    const pick = this.linePick();
    const line = pick && this.lineCharts.find((l) => l.id === pick.lineId);
    const card = line && pointCard(line, pick.index, this.money());
    if (card && this.content()?.id === card.id) this.content.set(card);
  }
  /** The legend runs under the chart, not beside it: the chart is too narrow for the column. */
  readonly legendNarrow = signal(false);
  /** The legend column's width beside the chart; 0 while it runs under it. */
  readonly legendRight = computed(() => (this.legendNarrow() || !this.lines().length ? 0 : legendColumnWidth(this.lines())));
  /** The detail panel's width while it covers the legend column, from the
   *  window's right edge to the grids' right edge, and no less than
   *  `DETAIL_PANEL_MIN_PX`; null where there is no column beside the chart,
   *  and the panel keeps its own width. */
  readonly detailPanelPx = signal<number | null>(null);

  /* Measured, not worked out: the page's margins and the chronicle's push lie
     between the chart's box and the window's edge. */
  private measureDetailPanel(): void {
    const legendRight = this.legendRight();
    const box = this.dossierCanvasRef()?.nativeElement;
    if (!legendRight || !box || typeof document === 'undefined') {
      this.detailPanelPx.set(null);
      return;
    }
    const viewport = document.documentElement.clientWidth;
    const beyondChart = viewport - box.getBoundingClientRect().right;
    const column = beyondChart + gridRightPx(legendRight, this.showScrollRail());
    /* The legend's column alone left the card about 420px, too narrow for its
       sources and notes: under DETAIL_PANEL_MIN_PX it reaches on over the
       grids' right end, as far as the reading panels' own cap allows. */
    const floor = Math.min(DETAIL_PANEL_MIN_PX, viewport * 0.92);
    this.detailPanelPx.set(Math.round(Math.max(column, floor)));
  }

  private filteredRoles(): RoleGroup[] {
    const selected = this.selectedRoles();
    if (!selected.size) return [];
    return this.roles.filter((g) => selected.has(g.name));
  }

  /* @param keepId The selected bar's id, when a selection is carried across
   *   the rebuild: the slider moves only as far as it must to keep that bar in
   *   view, and otherwise stays where the reader left it. */
  private buildChartConfig(zoom: XZoom, keepId: string | null = null): ChartOption {
    const markLines = this.getMarkLineInput();
    const roles = this.filteredRoles();
    const rolesCategories = buildGanttCategories(roles);
    this.rolesLaneCount.set(rolesCategories.labels.length);
    this.roleLabels = rolesCategories.labels;
    const series: SeriesOption[] = buildSeries(
      [{ data: roles, index: 0, id: ROLES_SERIES_ID, z: 10, people: this.people(), colors: this.barColors }],
      [{ id: 'Публикации', items: markLines, axisIndex: 0 }]
    );
    const kept: GanttItem | undefined = keepId
      ? (series.find((s) => s.id === ROLES_SERIES_ID)?.data as GanttItem[] | undefined)?.find((item) => item.content.id === keepId)
      : undefined;
    const rolesStart = rolesWindowStart(kept ? kept.value[V.lane] : null, this.rolesScrollStart(), rolesCategories.labels.length);
    this.rolesScrollStart.set(rolesStart);
    const labelTitles: Record<string, string> = {};
    for (const role of roles) if (typeof role['fullTitle'] === 'string' && role['fullTitle']) labelTitles[role.name] = role['fullTitle'];
    return timeline(
      series,
      rolesCategories,
      this.axisEnd(),
      true,
      zoom.start,
      zoom.end,
      rolesStart,
      this.axisStart(),
      labelTitles,
      this.lineCharts,
      {
        hidden: this.hiddenLines(),
        pick: this.linePick(),
        legendRight: this.legendRight(),
        money: (this.drawnMoney = this.money()),
        labels: this.lineLabels(),
        height: this.measureChartHeight(),
        lit: (this.litStretchesDrawn = this.litStretches()),
      },
      this.periods,
      this.selectedPeriodId(),
      (this.strongRowsDrawn = this.strongRoleRows())
    );
  }

  /* Where the time axis ends, an ISO day: a year past today, or just past the
     end of the longest fixed term still running (the striped bars past the
     now line) and the last event still to come (the expected elections), with
     `AXIS_END_MARGIN_DAYS` to spare. Taken from every office and event, not
     just the shown ones, so toggling an office never moves the axis end — the
     zoom is kept in percent of the axis, and a moving end would shift the
     view. */
  private axisEnd(): string {
    const now = Date.now();
    const dayMs = 24 * 3600 * 1000;
    const lastEnd = this.roles
      .flatMap((g) => barsOf(g, 'mandate'))
      .map((m) => (m.value[1] ? new Date(m.value[1]).getTime() : 0))
      .concat(this.pinnedEvents().map((event) => new Date(event.date).getTime()))
      .filter(Number.isFinite)
      .reduce((a: number, b: number) => Math.max(a, b), now);
    return civilDay(Math.max(now + 365 * dayMs, lastEnd + AXIS_END_MARGIN_DAYS * dayMs));
  }

  /* Where the time axis begins: a few years before the earliest date in the
     data, so the first bar has room on its left. Taken from every office and
     event, not just the shown ones, for the same reason as `axisEnd`. */
  private axisStart(): string {
    const years = this.roles
      .flatMap((g) => [...barsOf(g, 'items'), ...barsOf(g, 'mandate')])
      .map((item) => item?.value?.[0])
      .concat(this.pinnedEvents().map((event) => event.date))
      .filter((day): day is string => typeof day === 'string')
      .map((day) => Number(day.slice(0, 4)))
      .filter(Number.isFinite);
    const earliest = years.length ? Math.min(...years) : Number(OPENING_FROM.slice(0, 4));
    return `${earliest - AXIS_START_MARGIN_YEARS}-01-01`;
  }

  toggleRole(name: string): void {
    this.toggleInSet(this.selectedRoles, name);
    this.commitRoleSelection();
  }

  private commitRoleSelection(): void {
    storeRoles(this.selectedRoles());
    this.reloadChartPreservingZoom();
  }

  onRoleDrop(sectionKey: string, event: CdkDragDrop<unknown>): void {
    this.commitRoleOrder(moveRole(this.roleOrder(), sectionKey, event.previousIndex, event.currentIndex));
  }

  onSectionDrop(event: CdkDragDrop<unknown>): void {
    this.commitRoleOrder(moveSection(this.roleOrder(), event.previousIndex, event.currentIndex));
  }

  /* The single path every reorder takes. The array is re-sorted rather than
     mutated in place so `applyOrder` stays the only thing that knows how an
     order becomes row positions. */
  private commitRoleOrder(next: RoleOrder): void {
    if (next === this.roleOrder()) return; // a no-op move (dropped where it started)
    this.roleOrder.set(next);
    storeOrder(next);
    this.roles = applyOrder(this.roles, next);
    this.rebuildRoleSections(this.roles);
    this.reloadChartPreservingZoom();
  }

  /* A click on a roles y-axis label. `raw` is the category string as authored
     by buildGanttCategories, so it still carries the sentinels: `\0` marks an
     extra lane of the row above (same institution), TAG_HEADER_PREFIX marks a
     taxonomy header, which belongs to no single institution. */
  private onRoleLabelClick(raw: unknown): void {
    if (typeof raw !== 'string' || !raw) return;
    if (raw.startsWith(TAG_HEADER_PREFIX)) {
      this.openRolesPanel(null);
      return;
    }
    const name = raw.startsWith('\0') ? raw.slice(1) : raw;
    this.openRolesPanel(name);
  }

  private openRolesPanel(focus: string | null): void {
    this.focusedRole.set(focus);
    this.rolesPanelOpen.set(true);
    if (focus) setTimeout(() => this.scrollFocusedRoleIntoView());
  }

  private scrollFocusedRoleIntoView(): void {
    const name = this.focusedRole();
    const list = this.rolesPanelListRef()?.nativeElement;
    if (!name || !list) return;
    const row = list.querySelector<HTMLElement>(`[data-role="${CSS.escape(name)}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }

  setRolesPersonQuery(event: Event): void {
    this.rolesPersonQuery.set((event.target as HTMLInputElement).value);
    this.rolesPersonOpen.set(true);
    this.rolesPersonActive.set(-1);
  }

  /* On focus, and on a press on the field — focusing a field that already
     has focus fires nothing, and after a pick it still has it. */
  openRolesPersonSearch(): void {
    this.rolesPersonOpen.set(true);
  }

  /* A press in the list holds focus here (the list's mousedown is held back),
     so a blur is focus going elsewhere: the list shuts and the institutions
     are back. Focus reaching one of its rows some other way keeps it. */
  onRolesPersonBlur(event: FocusEvent): void {
    const next = event.relatedTarget as HTMLElement | null;
    if (next?.closest('.roles-person-results')) return;
    this.rolesPersonOpen.set(false);
    this.rolesPersonActive.set(-1);
  }

  /* „Изчисти“ by the recents: forgets the office-holders' list (the header
     keeps its own), and focus goes back to the field. */
  clearRolesRecentSearches(): void {
    this.setRecentSearches({ ...this.recentSearches(), roles: [] });
    this.rolesPersonActive.set(-1);
    this.rolesPersonInputRef()?.nativeElement.focus();
  }

  clearRolesPersonQuery(): void {
    this.rolesPersonQuery.set('');
    this.rolesPersonActive.set(-1);
  }

  /* The pick is the header's — same toggle, same lit bars, remembered among
     the office-holders' recents — and the text goes, so the institutions list
     is back under it. */
  pickRolesPerson(name: string): void {
    this.togglePickedPerson(name, 'roles');
    this.clearRolesPersonQuery();
    this.rolesPersonOpen.set(false);
  }

  onRolesPersonKeydown(event: KeyboardEvent): void {
    /* A pick shuts the list with focus still in the field: an arrow opens it
       again, as in the header. */
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') this.rolesPersonOpen.set(true);
    const options = this.rolesPersonSuggestions();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!options.length) return;
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const from = this.rolesPersonActive();
      const next = from === -1 ? (delta === 1 ? 0 : options.length - 1) : (from + delta + options.length) % options.length;
      this.rolesPersonActive.set(next);
      document.getElementById('roles-person-option-' + next)?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (event.key === 'Enter') {
      const active = this.rolesPersonActive();
      const target = active >= 0 ? options[active] : options.length === 1 ? options[0] : null;
      if (!target) return;
      event.preventDefault();
      this.pickRolesPerson(target.name);
      return;
    }
    if (event.key === 'Escape' && this.rolesPersonListShown()) {
      /* The text, or the list, go first; the next Escape closes the panel. */
      event.stopPropagation();
      if (this.rolesPersonQuery()) this.clearRolesPersonQuery();
      else this.rolesPersonOpen.set(false);
    }
  }

  closeRolesPanel(): void {
    if (!this.rolesPanelOpen() || !this.rolesPanelDismissable()) return;
    this.rolesPanelOpen.set(false);
    this.focusedRole.set(null);
  }

  /* The chronicle column sits in flow beside the chart, so either move
     changes the canvas width; the chart resizes once the slide has settled
     (`observeSettledSize`), as for the side panels. */
  closeChroniclePanel(): void {
    this.setChroniclePanel(false);
  }

  /* The card's way to the list: the chronicle takes its place, with the row of
     the card's event in view. The event stays selected. */
  showChronicle(): void {
    this.setChroniclePanel(true);
    setTimeout(() => this.centreSelectedChronicleRow());
  }

  /* By hand, not `scrollIntoView`: that scrolls sideways too, and the panel,
     overflow hidden and mid-slide, would stay a pixel off. */
  private centreSelectedChronicleRow(): void {
    const list = document.querySelector('.chronicle-panel-body');
    const row = list?.querySelector('.chronicle-row.is-selected')?.getBoundingClientRect();
    if (!list || !row) return;
    list.scrollTop += row.top - list.getBoundingClientRect().top - (list.clientHeight - row.height) / 2;
  }

  private setChroniclePanel(open: boolean): void {
    if (this.chroniclePanelOpen() === open) return;
    if (open) this.showOnly('chronicle');
    this.chroniclePanelOpen.set(open);
    storeChroniclePanel(open);
  }

  /* One Escape, one dismissal: the person column first, then the roles filter. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.personPanelOpen()) {
      this.closePersonPanel();
      return;
    }
    this.closeRolesPanel();
  }

  /* Rebuilds the chart for a changed filter, order or colouring, keeping the
     reader's x window, the slider's place and the selection: the roles grid's
     indices shift with its rows, so the selected bar is found again by its id
     (`applyConfig`), and only a bar whose row is gone loses its card. */
  private reloadChartPreservingZoom(): void {
    const keepId = this.selectedBarId();
    this.applyConfig(this.buildChartConfig(this.currentXZoom(), keepId), keepId);
  }

  /* The selected bar's identity, which survives a rebuild where its index does not. */
  private selectedBarId(): string | null {
    const seriesId = this.selectedSeriesId();
    const dataIndex = this.selectedDataIndex();
    if (!seriesId || dataIndex === null) return null;
    return this.ganttSeries.find((s) => s.id === seriesId)?.data[dataIndex]?.content.id ?? null;
  }

  /* The chart opens on the recent decades, `OPENING_FROM` to the axis end —
     worked out from the dates, so the window stays put as the axis end moves
     on with the years and its start with the data. */
  loadChart(): void {
    const config = this.buildChartConfig(DEFAULT_X_ZOOM);
    const extent = this.xAxisExtent(config);
    const dz = config.dataZoom?.find((d) => d?.id === XAXIS_ZOOM_ID);
    if (extent && dz) {
      dz.start = Math.max(0, Math.min(100, ((new Date(OPENING_FROM).getTime() - extent.minTs) / (extent.maxTs - extent.minTs)) * 100));
      dz.end = 100;
      /* Built for the fallback window: ranged again for the one it opens on. */
      const ranged = this.valueAxesAt({ start: dz.start, end: dz.end }, extent);
      if (ranged) config.yAxis = [config.yAxis?.[0] ?? {}, ...ranged.axes];
    }
    this.applyConfig(config);
  }

  /* A fresh config, with everything the state asks for baked in before it is
     applied — the dimming, a selected bar's highlight, the lit lines — so the
     chart holds it from the first frame, in one render. Baked rather than
     painted afterwards because the config is published twice when the chart
     is created: by the `[options]` binding, and again when ngx-echarts
     re-applies it (notMerge) on the next change detection, which would wipe a
     sparse update made in between. Once the instance exists it is updated
     directly and the signal is left alone. */
  private applyConfig(config: ChartOption, keepId: string | null = null): void {
    this.hoveredAxisLabel = null; // its text element does not survive notMerge
    const series = config.series ?? [];
    /* A series the build made, which `applyConfig` paints in place. */
    const built = (id: string) => series.find((s) => s.id === id)!;

    this.ganttSeries = series.filter((s) => s.id?.startsWith('gantt-')).map((s) => ({ id: s.id!, data: s.data as GanttItem[] }));
    /* A selection carried across the rebuild is found again by id — its
       index is whatever the fresh data gave it — and cleared when its row is
       gone. */
    const selectedSeriesId = this.selectedSeriesId();
    if (selectedSeriesId && this.selectedDataIndex() !== null) {
      const index =
        keepId === null ? -1 : (this.ganttSeries.find((s) => s.id === selectedSeriesId)?.data.findIndex((item) => item.content.id === keepId) ?? -1);
      if (index === -1) this.clearSelection();
      else this.selectedDataIndex.set(index);
    }
    this.ganttSeries = this.ganttPaint();
    for (const painted of this.ganttSeries) built(painted.id).data = painted.data;

    this.lineData = (series.find((s) => s.id === EVENT_LINE_SERIES_ID)?.markLine?.data as unknown[] | undefined) ?? [];
    /* The copy under the lines is there only while there are lines. */
    this.eventLineSeriesIds = [EVENT_LINE_SERIES_ID, EVENT_LINE_ECHO_SERIES_ID].filter(
      (id) => series.some((s) => s.id === id) && series.some((s) => s.id === markLineHaloId(id))
    );
    const lines = this.linesPaint();
    for (const id of this.eventLineSeriesIds) {
      built(id).markLine!.data = id === EVENT_LINE_ECHO_SERIES_ID ? echoLineData(lines.lines) : lines.lines;
      built(markLineHaloId(id)).markLine!.data = lines.rims;
    }

    this.axisRange = this.xAxisExtent(config);
    const dz = config.dataZoom?.find((d) => d?.id === XAXIS_ZOOM_ID);
    this.rangesDrawn = dz ? (this.valueAxesAt({ start: dz.start ?? DEFAULT_X_ZOOM.start, end: dz.end ?? DEFAULT_X_ZOOM.end })?.key ?? null) : null;
    this.gridLeftDrawn = config.grid?.[0]?.left ?? null;

    if (!this.chartInstance) this.chart.set(config);
    else {
      this.settleClosedFlash();
      this.chartInstance.setOption(config, { notMerge: true });
      this.syncLineHoverability();
      this.startPendingFlash();
    }

    /* The roles grid can be filtered by the panel this rebuild came from, which
       shifts its data indices — the related-roles list has to be recomputed
       against the fresh data, not carried over from before the rebuild. */
    const seriesId = this.selectedSeriesId();
    const dataIndex = this.selectedDataIndex();
    if (seriesId && dataIndex !== null) this.relatedTenures.set(relatedTenuresIn(this.ganttSeries, seriesId, dataIndex));
  }

  private writeUrlSelection(selection: UrlSelection | null): void {
    this.urlSelection = selection;
    this.writeUrl();
  }

  /* `replaceUrl` because a click is a reading move, not a navigation: the back
     button should leave the page, not walk back through every card that was
     opened on the way. Merging keeps any unrelated param a future feature adds;
     the ones that are ours are always written, as nulls when nothing is open,
     so a closed card cannot leave a stale link behind — and always all of them:
     a merge starts from the URL as it stood before any navigation still under
     way, so a write of the picks alone would bring back a selection cleared in
     the same tick. `scroll: 'manual'` for the same reason: the router
     scrolls to the top on every navigation (`withInMemoryScrolling`), and a
     press down the page — a name in the band's table of whom a failure
     belongs to — would throw the reader back up, away from what they
     pressed. */
  private writeUrl(): void {
    const selection = this.urlSelection;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        [SEL_PARAM_TYPE]: selection?.type ?? null,
        [SEL_PARAM_DATE]: selection?.date ?? null,
        [SEL_PARAM_NAME]: selection?.name ?? null,
        [PERSONS_PARAM]: writePersonsParam(this.pickedPersons()),
        [GOVERNANCE_PARAM]: writeGovernanceParam(this.governanceParts()),
        [DIM_PARAM]: null,
        [LINE_PARAM]: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
      scroll: 'manual',
    });
  }

  private eventSelection(name: string, date: unknown): UrlSelection | null {
    if (typeof date !== 'string' || !date) return null;
    return { type: SEL_TYPE_EVENT, date, name: latinSlug(name) };
  }

  /* Runs from both ends of the load — the data subscription and chartInit,
     which race — and does nothing until both have landed. */
  private restorePendingUrl(): void {
    if (!this.chartInstance) return;
    const picks = this.pendingPicks;
    this.pendingPicks = [];
    if (picks.length) this.commit({ zoom: this.zoomToPersonEvents(picks) });
    /* The selection second: its card's line is the one the link is about. */
    const target = this.pendingSelection;
    if (!target) return;
    this.pendingSelection = null;
    const restored = target.type === SEL_TYPE_ROLE ? this.restoreBarSelection(target) : this.restoreEventSelection(target);
    /* A link to a row or an event the dataset no longer holds: drop the params
       rather than leave a URL claiming a selection the page cannot show. */
    if (!restored) this.writeUrlSelection(null);
  }

  private restoreBarSelection(target: UrlSelection): boolean {
    const seriesId = ROLES_SERIES_ID;
    const data = this.ganttSeries.find((s) => s.id === seriesId)?.data ?? [];
    const wanted = nameKey(target.name!);
    const index = data.findIndex((bar) => bar.content.group && nameKey(bar.content.group) === wanted && isoDay(bar.content.from) === target.date);
    if (index === -1) return false;
    /* selectGanttBar focuses the bar itself — x window and roles slider both. */
    this.selectGanttBar(seriesId, index, data[index].content);
    return true;
  }

  /* The title picks between events sharing the day; a link without one, or
     with a title since renamed, falls back to the first event of that day. */
  private restoreEventSelection(target: UrlSelection): boolean {
    const sameDay = this.pinnedEvents().filter((item) => item.date === target.date);
    const wanted = target.name ? nameKey(target.name) : null;
    const found = (wanted && sameDay.find((item) => nameKey(item.title) === wanted)) || sameDay[0];
    if (!found) return false;
    return this.selectEvent(found);
  }

  /* A searched event was picked, or a person's latest event: the event is
     selected the way a click on its line selects it — card open, line lit.
     Then the time axis zooms in on the day, a year each way, so the reader
     lands on the event rather than on a window it happens to fall in. A
     chronicle row does the same without the card (`focusChronicleEvent`). */
  selectChronicleEvent(event: TimelineEvent, openCard = true): void {
    if (!this.chartInstance || !this.selectEvent(event, openCard, 'year')) return;
    this.writeUrlSelection(this.eventSelection(event.title, event.date));
  }

  /* A chronicle row was clicked: its line is lit and the day zoomed in on,
     but the card stays shut — it would take the chronicle's place, and the
     reader is going down the list. The headline's hover shows what the card would lead
     with; a click on the line itself opens it. The row's button is the date,
     stretched over the whole row, headline included. */
  focusChronicleEvent(event: TimelineEvent): void {
    this.selectChronicleEvent(event, false);
  }

  /* A row's „Детайли“: the card a click on its line would open. Another row's
     event is selected on the way, as a search pick is; on the selected row the
     line is lit already, so the window stays where the reader left it. */
  openChronicleCard(event: TimelineEvent): void {
    if (this.selectedMarkLineName() !== event.title) {
      this.selectChronicleEvent(event);
      return;
    }
    const item = this.lineInputOf(event);
    if (item) this.openEventCard(item);
  }

  private lineInputOf(event: TimelineEvent): EventLineInput | undefined {
    return this.getMarkLineInput().find((entry) => entry.name === event.title && entry.date === event.date);
  }

  /* Built through the same helper the chart uses, so the card is the one a
     click on the line would have opened, down to the portrait pills. */
  private openEventCard(item: EventLineInput): void {
    this.openContent(buildMarkLineItems([item], false, 'Публикации')[0].content);
  }

  /* Selects an event's line: lights it, opens the card unless told not to, and brings the day into
     view — centred in the window as it is (a restored link), or with the
     window set to a year each way (a chronicle click, `'year'`). Shared by a
     restored link, a search pick and a chronicle click. */
  private selectEvent(found: TimelineEvent, openCard = true, window: 'center' | 'year' = 'center'): boolean {
    const item = this.lineInputOf(found);
    if (!item) {
      this.commit({ lines: this.linesPaint() });
      return false;
    }

    this.selectedMarkLineName.set(found.title);
    this.litHighlight.set(null);
    this.selectedSeriesId.set(null);
    this.selectedDataIndex.set(null);
    this.relatedTenures.set([]);
    const ts = new Date(found.date).getTime();
    const zoom = window === 'year' ? this.zoomXAxisTo(ts - CHRONICLE_ZOOM_HALF_SPAN_MS, ts + CHRONICLE_ZOOM_HALF_SPAN_MS) : this.centerZoomOnRange(ts, ts);
    /* The bars fall back to their lit opacity, exactly as they do
       when the line itself is clicked — this is the same selection, reached
       from the chronicle or from a link. One update for the bars, the lines
       and the window. */
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint(), zoom });
    if (openCard) this.openEventCard(item);
    return true;
  }
}
