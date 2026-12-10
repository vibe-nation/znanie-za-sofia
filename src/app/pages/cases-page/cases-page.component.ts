import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { provideEchartsCore } from 'ngx-echarts';
import * as echarts from 'echarts/core';
import { CustomChart } from 'echarts/charts';
import { DataZoomComponent, GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { catchError, map, of } from 'rxjs';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { CasesChartComponent } from '../../component/cases-chart/cases-chart.component';
import { DetailCardBodyComponent } from '../../component/detail-card-body/detail-card-body.component';
import type { PersonEntry } from '../../models';
import type { GanttContent } from '../../services/chart/content';
import { DataService } from '../../services/data.service';
import { RosterAccused, casesLine } from '../../services/page-rosters';
import { toPersonRoster } from '../../services/person-photo';
import { SeoService } from '../../services/seo.service';
import { PATHS, absoluteUrl } from '../../site';
import { breadcrumbs } from '../event-page/event-page.component';

/* What the cases' chart draws: its bars, row separators and outcomes (custom
   series), the tooltip and the drag to pan. */
echarts.use([CustomChart, GridComponent, TooltipComponent, DataZoomComponent, CanvasRenderer]);

const TITLE = 'Делата по аферата „Топлофикация София“';

const DESCRIPTION =
  'Делата по аферата „Топлофикация София“ („Вальо Топлото“): кой от ръководството е обвинен, кога е разследван и съден, кога е в ареста и в затвора.';

/**
 * `/afera-toplofikacia`: the criminal cases around the 2006 affair of
 * „Топлофикация София“, the chart of `CasesChartComponent`. As on the
 * councillors' page, the build writes the heading to HTML and the chart is
 * drawn in the browser only (`@defer`); a pressed bar opens its card in the
 * same side panel as on the timeline. Under the chart, the accused and their
 * cases in text, which the build writes into the HTML.
 */
@Component({
  selector: 'app-cases-page',
  imports: [RouterLink, NavigationComponent, CasesChartComponent, DetailCardBodyComponent],
  providers: [provideEchartsCore({ echarts })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close()' },
  template: `
    <app-navigation />
    <main class="pg pg--wide">
      <h1 class="pg-title">{{ title }}</h1>
      @defer (on idle) {
        <app-cases-chart [people]="people()" (picked)="open($event)" />
      } @placeholder {
        <p class="pg-lead">Делата срещу ръководството на „Топлофикация София“ от 2006 г. насам.</p>
      }

      @if (roster().length) {
        <section class="pg-roster" aria-labelledby="accused-title">
          <h2 class="pg-h2" id="accused-title">Обвинените и делата им</h2>
          <ul class="pg-roster-accused">
            @for (person of roster(); track person.name) {
              <li>
                <span class="pg-roster-name">
                  @if (person.slug) {
                    <a [routerLink]="[personPath, person.slug]">{{ person.name }}</a>
                  } @else {
                    {{ person.name }}
                  }
                </span>
                <span class="pg-roster-names">{{ casesLine(person.cases) }}</span>
              </li>
            }
          </ul>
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
export class CasesPageComponent {
  protected readonly title = TITLE;
  protected readonly personPath = `/${PATHS.person}`;
  protected readonly casesLine = casesLine;

  /** From the route's resolver: the accused and their cases. */
  readonly roster = input<RosterAccused[]>([]);

  /** Portraits, for the accused who have one in persons.json. */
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

  constructor() {
    inject(SeoService).set({
      title: TITLE,
      description: DESCRIPTION,
      path: PATHS.cases,
      jsonLd: {
        '@graph': [
          { '@type': 'CollectionPage', name: TITLE, description: DESCRIPTION, url: absoluteUrl(PATHS.cases), inLanguage: 'bg' },
          breadcrumbs([[TITLE, PATHS.cases]]),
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
