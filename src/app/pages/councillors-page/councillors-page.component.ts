import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  type WritableSignal,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { provideEchartsCore } from 'ngx-echarts';
import * as echarts from 'echarts/core';
import { CustomChart } from 'echarts/charts';
import { DataZoomComponent, GridComponent, MarkLineComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { catchError, forkJoin, map, of } from 'rxjs';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { CouncillorsChartComponent } from '../../component/councillors-chart/councillors-chart.component';
import { CommitteesChartComponent } from '../../component/committees-chart/committees-chart.component';
import { CouncilQuestionsComponent } from '../../component/council-questions/council-questions.component';
import { LastUpdatedComponent } from '../../component/last-updated/last-updated.component';
import { DetailCardBodyComponent } from '../../component/detail-card-body/detail-card-body.component';
import type { PersonEntry, TimelineEvent } from '../../models';
import { councillorOfBar } from '../../services/chart/bar-person';
import type { DetailContent } from '../../services/chart/content';
import type { RelatedTenureRow } from '../../services/chart/utils';
import { type CardTarget, type CouncilQuestion, findLights, questionOf } from '../../services/council-questions';
import { DataService } from '../../services/data.service';
import { upcomingElections } from '../../services/expected-election';
import { civilDay } from '../../services/utils';
import { toPersonRoster } from '../../services/person-photo';
import { isPostParam, readMandateParam, writeCouncillorParam, writeMandateParam } from '../../services/person-param';
import { type DayWindow, formatDayWindow, parseDayWindow, readStoredWindow, storeWindow } from '../../services/chart/zoom-window';
import { SeoService } from '../../services/seo.service';
import { PATHS, absoluteUrl } from '../../site';
import { breadcrumbs } from '../event-page/event-page.component';

/* What the councillors' chart draws: its bars and stripes (custom series), the
   councils' first sittings (markLine), the tooltip and the drag to pan. */
echarts.use([CustomChart, GridComponent, TooltipComponent, MarkLineComponent, DataZoomComponent, CanvasRenderer]);

/* No voter is marked: one set for every card, so the card's input does not
   change while nothing is marked. */
const NO_VOTERS: ReadonlySet<string> = new Set();

/* The query param of the open councillor's card (`services/person-param.ts`). */
const COUNCILLOR_PARAM = 'councillor';
/* And of the mandate or the post whose card it is. */
const MANDATE_PARAM = 'mandate';
/* The years in view on the councillors' chart and on the committees',
   `from..to` (`services/chart/zoom-window.ts`), once the reader has moved
   them: in the URL, so a link opens on them, and in the browser, so the
   next visit does. A link's win over the browser's. */
const ZOOM_PARAM = 'zoom';
const COMMITTEES_ZOOM_PARAM = 'committeesZoom';
const ZOOM_STORAGE_KEY = 'znanie-za-sofia.councillorsZoom';
const COMMITTEES_ZOOM_STORAGE_KEY = 'znanie-za-sofia.committeesZoom';
/* The day before the council's first sitting (`councillors.json`, checked by
   the spec), where the councillors' chart opens. The years of the last visit
   open it no earlier: one who had gone back to the mayors before the councils
   would otherwise be met by that empty stretch on every visit. */
const COUNCILS_FROM = '1995-11-18';

const DESCRIPTION =
  'Всички общински съветници в Столичния общински съвет от 1995 г. насам: по един ред за всяко място в съвета, в цвета на листата, от която е избран съветникът. Ръководствата и членовете на постоянните комисии от 2011 г. насам.';

/**
 * `/obshtinski-savetnitsi`: everyone who sat on the Sofia municipal council,
 * the chart of `CouncillorsChartComponent`, and under it who chaired the
 * council's committees, `CommitteesChartComponent`. The build writes the
 * headings to HTML; the charts are drawn in the browser only (`@defer`), which
 * also keeps the charts' own code, their components and the builders of their
 * options, out of the page's first download. ECharts itself is not kept out:
 * the page registers its core and the parts the charts draw with (above), so
 * they come with the page. A pressed bar opens its card in the same side
 * panel as on the timeline.
 *
 * Over the charts, „Познаваш ли СОС“ (`CouncilQuestionsComponent`), whose
 * questions the build writes into the HTML too (`councilQuestionsResolver`),
 * when it is shown (`showQuestions`): it is hidden for now, and kept whole.
 * The page holds which question or clause is lit and hands what it lights to
 * both charts; either chart lets it go when the reader takes over there.
 */
@Component({
  selector: 'app-councillors-page',
  imports: [NavigationComponent, CouncilQuestionsComponent, CouncillorsChartComponent, CommitteesChartComponent, DetailCardBodyComponent, LastUpdatedComponent],
  providers: [provideEchartsCore({ echarts })],
  styleUrl: './councillors-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'onEscape()' },
  template: `
    <app-navigation />
    <main class="pg pg--full">
      <!-- In from the page's edge as far as the bars are, so the headings
           stand over them, the legend and the search. -->
      <div class="council-text">
        <h1 class="pg-title">Столичен общински съвет</h1>
        <!-- Outside the @defer, so the build writes the first question into
             the HTML; hidden, or without questions, there is no section at all. -->
        @if (showQuestions() && questions().length) {
          <app-council-questions
            [questions]="questions()"
            [lit]="lit()"
            [canReveal]="canReveal()"
            (litChange)="lit.set($event)"
            (reveal)="reveal()"
            (card)="openCard($event)"
          />
        }
        <h2 class="pg-section">Общински съветници 1995–2026</h2>
      </div>
      @defer (on idle) {
        <app-councillors-chart
          #councillorsChart
          [people]="people()"
          [elections]="elections()"
          [open]="openCouncillor()"
          [selected]="content()?.id ?? null"
          [question]="lights()"
          [zoom]="councillorsZoom()"
          (picked)="open($event)"
          (released)="lit.set(null)"
          (zoomed)="keepZoom(councillorsZoom, ZOOM_STORAGE_KEY, $event)"
        />
        <app-committees-chart
          #committeesChart
          [people]="people()"
          [elections]="elections()"
          [selected]="content()?.id ?? null"
          [question]="lights()"
          [zoom]="committeesZoom()"
          (picked)="open($event)"
          (released)="lit.set(null)"
          (zoomed)="keepZoom(committeesZoom, COMMITTEES_ZOOM_STORAGE_KEY, $event)"
        />
      } @placeholder {
        <p class="council-text pg-lead">Столичен общински съвет от 1995 г. насам.</p>
      }
      <app-last-updated />
    </main>

    <div class="detail-panel" [class.open]="!!content()">
      @if (content(); as c) {
        <button class="side-panel-close side-panel-close--floating" (click)="close()" aria-label="Затвори">✕</button>
        <div class="detail-panel-body">
          <app-detail-card-body
            [content]="c"
            [people]="people()"
            [markedVoters]="markedVoters()"
            [relatedTenures]="tenures()"
            tenuresTitle="Мандати"
            (selectTenure)="openTenure($event)"
          />
        </div>
      }
    </div>
  `,
})
export class CouncillorsPageComponent {
  private readonly dataService = inject(DataService);

  /** Portraits: the council's own, by the councillor's three names, then those
      of persons.json. */
  readonly people = toSignal(
    forkJoin([this.portraits('councillor-photos.json'), this.portraits('persons.json')]).pipe(map((lists) => toPersonRoster(lists.flat()))),
    { initialValue: [] }
  );

  /** The local elections events.json expects, which both charts draw past
      today as the timeline does; none if the file does not load. */
  readonly elections = toSignal(
    this.dataService.getData<TimelineEvent[]>('events.json').pipe(
      map((events) => upcomingElections(events, civilDay(Date.now()))),
      catchError(() => of<TimelineEvent[]>([]))
    ),
    { initialValue: [] as TimelineEvent[] }
  );

  /**
   * Whether „Познаваш ли СОС“ is on the page. Hidden since 14 December 2026,
   * by the owner's decision, with everything behind it kept: the questions,
   * their resolver, the component and the lights of the charts. To show it
   * again, give the route `data: { showQuestions: true }` (`app.routes.ts`).
   * Hidden, nothing can light a question, so the charts are as without one.
   */
  readonly showQuestions = input(false);
  /** The questions of „Познаваш ли СОС“, from the route (`councilQuestionsResolver`). */
  readonly questions = input<CouncilQuestion[]>([]);
  /** The id lit, a question's or a clause's; null for none. */
  readonly lit = signal<string | null>(null);
  /** What it lights, for both charts: each lights what of it is its own and
      leaves itself as it is where there is nothing. */
  protected readonly lights = computed(() => findLights(this.questions(), this.lit()));

  /* Undefined until the charts are loaded (`@defer`), and so is all they say.
     Found by their names in the template, not by class: a class named here,
     outside the @defer block, would put the charts and their builders back
     into the page's first download. */
  private readonly councillorsChart = viewChild<CouncillorsChartComponent>('councillorsChart');
  private readonly committeesChart = viewChild<CommitteesChartComponent>('committeesChart');
  /** Whether either chart has a bar lit: the way down to them is offered only then. */
  protected readonly canReveal = computed(() => !!this.councillorsChart()?.hasLit() || !!this.committeesChart()?.hasLit());

  /* The names of the lit question's roll call, by its decision; made anew
     only when what is lit changes, so the card's input stays the same set
     while it does not. */
  private readonly litBallots = computed(() => {
    const ballots = questionOf(this.questions(), this.lit())?.ballots;
    return ballots ? { election: ballots.election, names: new Set(ballots.names) as ReadonlySet<string> } : null;
  });

  /** The pressed bar's card, or the expected elections'; `null` while the
      panel is closed. */
  readonly content = signal<DetailContent | null>(null);
  /** Whose card is open, by the three names, for the councillors' chart to
      light all their bars, whichever chart the card was opened from. */
  readonly openCouncillor = computed(() => councillorOfBar(this.content()?.id));
  /** The open councillor's mandates in the council and posts in its
      committees, for the card's list, as the timeline lists a person's
      offices: whichever chart the card was opened from, the rows of both. */
  protected readonly tenures = computed<RelatedTenureRow[]>(() => {
    const fullName = this.openCouncillor();
    if (!fullName) return [];
    const selected = this.content()?.id ?? null;
    return [...(this.councillorsChart()?.mandatesOf(fullName, selected) ?? []), ...(this.committeesChart()?.postsOf(fullName, selected) ?? [])];
  });

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  /* The councillor a link names, until the chart is loaded and their card
     opened; while it waits, the URL is left as the link gave it. */
  private readonly linkedCouncillor = signal(this.route.snapshot.queryParamMap.get(COUNCILLOR_PARAM));
  /* The mandate or post of theirs it names, whose card opens; without it, or
     with one they do not have, the latest mandate's. */
  private readonly linkedMandate = this.route.snapshot.queryParamMap.get(MANDATE_PARAM);
  /** The years each chart opens on and last showed: the link's, else the
      last visit's, until the reader moves them; null for the chart's own. */
  protected readonly councillorsZoom = signal(this.linkedZoom(ZOOM_PARAM, ZOOM_STORAGE_KEY, COUNCILS_FROM));
  protected readonly committeesZoom = signal(this.linkedZoom(COMMITTEES_ZOOM_PARAM, COMMITTEES_ZOOM_STORAGE_KEY));
  protected readonly ZOOM_STORAGE_KEY = ZOOM_STORAGE_KEY;
  protected readonly COMMITTEES_ZOOM_STORAGE_KEY = COMMITTEES_ZOOM_STORAGE_KEY;
  /* The params as last written, so that they are written only when they change. */
  private writtenParams = this.paramsKey(
    this.linkedCouncillor(),
    this.linkedMandate,
    this.route.snapshot.queryParamMap.get(ZOOM_PARAM),
    this.route.snapshot.queryParamMap.get(COMMITTEES_ZOOM_PARAM)
  );

  /** The voters the lit question speaks of, marked in the „Избор“ of the open
      card while that card is of the very decision; none otherwise. */
  protected readonly markedVoters = computed(() => {
    const ballots = this.litBallots();
    return ballots && this.content()?.election?.key === ballots.election ? ballots.names : NO_VOTERS;
  });

  constructor() {
    /* A link with `?councillor=` opens the card of that councillor's mandate
       or post its `&mandate=` names, else of their latest mandate, once the
       charts have the data, and brings their row into view. A name the data
       does not hold opens nothing, and the params go. */
    effect(() => {
      const param = this.linkedCouncillor();
      const chart = this.councillorsChart();
      const committees = this.committeesChart();
      if (param === null || !chart?.loaded()) return;
      const mandate = this.linkedMandate;
      if (mandate && isPostParam(mandate) && !committees?.loaded()) return;
      const fullName = chart.councillorOf(param);
      const rows = fullName ? [...chart.mandatesOf(fullName, null), ...(committees?.postsOf(fullName, null) ?? [])] : [];
      const row = readMandateParam(mandate, rows);
      const card = (row && untracked(() => this.cardOfRow(row))) ?? (fullName ? chart.latestCard(fullName) : null);
      untracked(() => {
        this.linkedCouncillor.set(null);
        if (!fullName || !card) return;
        this.content.set(card);
        afterNextRender(() => chart.scrollTo(fullName), { injector: this.injector });
      });
    });
    /* The open councillor's name in the URL, and the mandate or post whose
       card it is, so the link opens that card; and the years in view on
       each chart, once moved or brought from the last visit.
       `replaceUrl` as on the timeline: opening a card is reading, not a
       step for the back button to walk back through; `scroll: 'manual'`, so
       the router does not throw the reader back to the top. */
    effect(() => {
      const param = writeCouncillorParam(this.openCouncillor());
      const mandate = param ? writeMandateParam(this.tenures().find((row) => row.isCurrent)) : null;
      const zoom = this.zoomParam(this.councillorsZoom());
      const committeesZoom = this.zoomParam(this.committeesZoom());
      const key = this.paramsKey(param, mandate, zoom, committeesZoom);
      if (this.linkedCouncillor() !== null || key === this.writtenParams) return;
      this.writtenParams = key;
      untracked(() =>
        this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { [COUNCILLOR_PARAM]: param, [MANDATE_PARAM]: mandate, [ZOOM_PARAM]: zoom, [COMMITTEES_ZOOM_PARAM]: committeesZoom },
          queryParamsHandling: 'merge',
          replaceUrl: true,
          scroll: 'manual',
        })
      );
    });
    inject(SeoService).set({
      title: 'Общински съветници',
      description: DESCRIPTION,
      path: PATHS.councillors,
      jsonLd: {
        '@graph': [
          {
            '@type': 'CollectionPage',
            name: 'Общински съветници',
            description: DESCRIPTION,
            url: absoluteUrl(PATHS.councillors),
            inLanguage: 'bg',
            about: { '@type': 'GovernmentOrganization', name: 'Столичен общински съвет', url: 'https://council.sofia.bg/' },
          },
          breadcrumbs([['Общински съветници', PATHS.councillors]]),
        ],
      },
    });
  }

  /* The years a link names for a chart, else (and for a param that is not
     two days) those the browser kept from the last visit, these from `earliest` on
     at the earliest; null for neither. */
  private linkedZoom(param: string, storageKey: string, earliest?: string): DayWindow | null {
    return parseDayWindow(this.route.snapshot.queryParamMap.get(param)) ?? readStoredWindow(storageKey, earliest);
  }

  private zoomParam(window: DayWindow | null): string | null {
    return window ? formatDayWindow(window) : null;
  }

  private paramsKey(...params: (string | null)[]): string {
    return params.join('|');
  }

  /** The years the reader moved a chart to: kept for the URL and for the next visit. */
  protected keepZoom(target: WritableSignal<DayWindow | null>, storageKey: string, window: DayWindow): void {
    target.set(window);
    storeWindow(storageKey, window);
  }

  /* A list that does not load leaves its people without a portrait, no more. */
  private portraits(file: string) {
    return this.dataService.getData<PersonEntry[]>(file).pipe(catchError(() => of<PersonEntry[]>([])));
  }

  /** A second press on the open bar closes its card, as on the timeline. */
  open(content: DetailContent): void {
    this.content.update((current) => (current?.id === content.id ? null : content));
  }

  close(): void {
    this.content.set(null);
  }

  /* A row of the card's list opens that mandate's or that post's card, as a
     press on its bar does; a member's post shows its committee's members
     first, where they are shut. */
  protected openTenure(row: RelatedTenureRow): void {
    const content = this.cardOfRow(row);
    if (content) this.content.set(content);
  }

  /* The card of a row, from the chart its bar is in. */
  private cardOfRow(row: RelatedTenureRow): DetailContent | null {
    if (!row.id) return null;
    return (row.id.startsWith('council|') ? this.councillorsChart()?.cardById(row.id) : this.committeesChart()?.cardById(row.id)) ?? null;
  }

  /* Escape takes back the last thing over the page: the open card first, then
     the lit question. The name search of the councillors' chart keeps its own
     Escape (it stops it there) while it has a list or a query to clear. */
  protected onEscape(): void {
    if (this.content()) this.close();
    else this.lit.set(null);
  }

  /* To the first chart with a lit bar, from the top: the councillors', then
     the committees'. The section asks once the charts have the question (a
     clause's lights a render after it is pressed). */
  protected reveal(): void {
    if (!this.councillorsChart()?.reveal()) this.committeesChart()?.reveal();
  }

  /* A clause's card opens as its bar's would, but is not shut by a second
     press: the clause says „open“. Before the charts are loaded there is no
     card to open. */
  protected openCard(target: CardTarget): void {
    const content = this.committeesChart()?.cardOf(target);
    if (content) this.content.set(content);
  }
}
