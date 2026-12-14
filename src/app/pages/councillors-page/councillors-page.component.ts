import { ChangeDetectionStrategy, Component, computed, inject, input, signal, viewChild } from '@angular/core';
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
import { type CardTarget, type CouncilQuestion, findLights, questionOf } from '../../services/council-questions';
import { DataService } from '../../services/data.service';
import { upcomingElections } from '../../services/expected-election';
import { civilDay } from '../../services/utils';
import { toPersonRoster } from '../../services/person-photo';
import { SeoService } from '../../services/seo.service';
import { PATHS, absoluteUrl } from '../../site';
import { breadcrumbs } from '../event-page/event-page.component';

/* What the councillors' chart draws: its bars and stripes (custom series), the
   councils' first sittings (markLine), the tooltip and the drag to pan. */
echarts.use([CustomChart, GridComponent, TooltipComponent, MarkLineComponent, DataZoomComponent, CanvasRenderer]);

/* No voter is marked: one set for every card, so the card's input does not
   change while nothing is marked. */
const NO_VOTERS: ReadonlySet<string> = new Set();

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
          [question]="lights()"
          (picked)="open($event)"
          (released)="lit.set(null)"
        />
        <app-committees-chart
          #committeesChart
          [people]="people()"
          [elections]="elections()"
          [selected]="content()?.id ?? null"
          [question]="lights()"
          (picked)="open($event)"
          (released)="lit.set(null)"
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
          <app-detail-card-body [content]="c" [people]="people()" [markedVoters]="markedVoters()" />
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
  /** The voters the lit question speaks of, marked in the „Избор“ of the open
      card while that card is of the very decision; none otherwise. */
  protected readonly markedVoters = computed(() => {
    const ballots = this.litBallots();
    return ballots && this.content()?.election?.key === ballots.election ? ballots.names : NO_VOTERS;
  });

  constructor() {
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
