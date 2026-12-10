import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { provideEchartsCore } from 'ngx-echarts';
import * as echarts from 'echarts/core';
import { CustomChart } from 'echarts/charts';
import { DataZoomComponent, GridComponent, MarkLineComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { catchError, map, of } from 'rxjs';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { CouncillorsChartComponent } from '../../component/councillors-chart/councillors-chart.component';
import { DetailCardBodyComponent } from '../../component/detail-card-body/detail-card-body.component';
import type { PersonEntry } from '../../models';
import type { GanttContent } from '../../services/chart/content';
import { DataService } from '../../services/data.service';
import type { RosterTerm } from '../../services/page-rosters';
import { toPersonRoster } from '../../services/person-photo';
import { SeoService } from '../../services/seo.service';
import { PATHS, absoluteUrl } from '../../site';
import { breadcrumbs } from '../event-page/event-page.component';

/* What the councillors' chart draws: its bars and stripes (custom series), the
   councils' first sittings (markLine), the tooltip and the drag to pan. */
echarts.use([CustomChart, GridComponent, TooltipComponent, MarkLineComponent, DataZoomComponent, CanvasRenderer]);

const DESCRIPTION =
  'Всички общински съветници в Столичния общински съвет от 1995 г. насам: по един ред за всяко място в съвета, в цвета на листата, от която е избран съветникът.';

/**
 * `/obshtinski-savetnitsi`: everyone who sat on the Sofia municipal council,
 * the chart of `CouncillorsChartComponent`. The build writes the heading to
 * HTML; the chart is drawn in the browser only (`@defer`), which also keeps
 * ECharts out of the page's first download. A pressed bar opens its card in
 * the same side panel as on the timeline. Under the chart, the councillors by
 * council and list, in text: the names the build writes into the HTML.
 */
@Component({
  selector: 'app-councillors-page',
  imports: [NavigationComponent, CouncillorsChartComponent, DetailCardBodyComponent],
  providers: [provideEchartsCore({ echarts })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close()' },
  template: `
    <app-navigation />
    <main class="pg pg--full">
      <h1 class="pg-title">Общински съветници</h1>
      @defer (on idle) {
        <app-councillors-chart [people]="people()" [open]="openCouncillor()" (picked)="open($event)" />
      } @placeholder {
        <p class="pg-lead">Столичен общински съвет от 1995 г. насам.</p>
      }

      @if (roster().length) {
        <section class="pg-roster" aria-labelledby="roster-title">
          <h2 class="pg-h2" id="roster-title">Съветниците по мандати</h2>
          @for (term of roster(); track term.id) {
            <details class="pg-roster-term" [open]="$first">
              <summary>
                Общински съвет {{ term.name }} <span class="pg-roster-count">{{ term.count }} съветници</span>
              </summary>
              @for (list of term.lists; track list.name) {
                <h3 class="pg-roster-list">
                  <span class="pg-roster-swatch" [style.background]="list.color" aria-hidden="true"></span>{{ list.name }}
                  <span class="pg-roster-count">{{ list.members.length }}</span>
                </h3>
                <p class="pg-roster-names">{{ list.members.join(', ') }}</p>
              }
            </details>
          }
        </section>
      }
    </main>

    <div class="detail-panel" [class.open]="!!content()">
      @if (content(); as c) {
        <button class="side-panel-close side-panel-close--floating" (click)="close()" aria-label="Затвори">✕</button>
        <div class="detail-panel-body">
          <app-detail-card-body [content]="c" [people]="people()" />
        </div>
      }
    </div>
  `,
})
export class CouncillorsPageComponent {
  /** From the route's resolver: the councillors by council, latest first. */
  readonly roster = input<RosterTerm[]>([]);

  /** Portraits, for the councillors who have one in persons.json. */
  readonly people = toSignal(
    inject(DataService)
      .getData<PersonEntry[]>('persons.json')
      .pipe(
        map((persons) => toPersonRoster(persons)),
        catchError(() => of([]))
      ),
    { initialValue: [] }
  );

  /** The pressed bar's card; `null` while the panel is closed. */
  readonly content = signal<GanttContent | null>(null);
  /** Whose card is open: the `fullName` in the bar's id (`council|<fullName>|<start>`),
      for the chart to light all their bars. */
  readonly openCouncillor = computed(() => this.content()?.id.match(/^council\|(.+)\|[^|]+$/)?.[1] ?? null);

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

  /** A second press on the open bar closes its card, as on the timeline. */
  open(content: GanttContent): void {
    this.content.update((current) => (current?.id === content.id ? null : content));
  }

  close(): void {
    this.content.set(null);
  }
}
