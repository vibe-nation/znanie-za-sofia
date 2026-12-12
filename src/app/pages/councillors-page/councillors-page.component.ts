import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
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
import { DetailCardBodyComponent } from '../../component/detail-card-body/detail-card-body.component';
import type { PersonEntry } from '../../models';
import { councillorOfBar } from '../../services/chart/bar-person';
import type { GanttContent } from '../../services/chart/content';
import { DataService } from '../../services/data.service';
import { toPersonRoster } from '../../services/person-photo';
import { SeoService } from '../../services/seo.service';
import { PATHS, absoluteUrl } from '../../site';
import { breadcrumbs } from '../event-page/event-page.component';

/* What the councillors' chart draws: its bars and stripes (custom series), the
   councils' first sittings (markLine), the tooltip and the drag to pan. */
echarts.use([CustomChart, GridComponent, TooltipComponent, MarkLineComponent, DataZoomComponent, CanvasRenderer]);

const DESCRIPTION =
  'Всички общински съветници в Столичния общински съвет от 1995 г. насам: по един ред за всяко място в съвета, в цвета на листата, от която е избран съветникът. Ръководствата и членовете на постоянните комисии от 2011 г. насам.';

/**
 * `/obshtinski-savetnitsi`: everyone who sat on the Sofia municipal council,
 * the chart of `CouncillorsChartComponent`, and under it who chaired the
 * council's committees, `CommitteesChartComponent`. The build writes the
 * headings to HTML; the charts are drawn in the browser only (`@defer`), which
 * also keeps ECharts out of the page's first download. A pressed bar opens its card in the same side
 * panel as on the timeline.
 */
@Component({
  selector: 'app-councillors-page',
  imports: [NavigationComponent, CouncillorsChartComponent, CommitteesChartComponent, DetailCardBodyComponent],
  providers: [provideEchartsCore({ echarts })],
  styleUrl: './councillors-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close()' },
  template: `
    <app-navigation />
    <main class="pg pg--full">
      <!-- In from the page's edge as far as the bars are, so the headings
           stand over them, the legend and the search. -->
      <div class="council-text">
        <h1 class="pg-title">Столичен общински съвет</h1>
        <h2 class="pg-section">Общински съветници 1995–2026</h2>
      </div>
      @defer (on idle) {
        <app-councillors-chart [people]="people()" [open]="openCouncillor()" (picked)="open($event)" />
        <app-committees-chart [people]="people()" [selected]="content()?.id ?? null" (picked)="open($event)" />
      } @placeholder {
        <p class="council-text pg-lead">Столичен общински съвет от 1995 г. насам.</p>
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
  private readonly dataService = inject(DataService);

  /** Portraits: the council's own, by the councillor's three names, then those
      of persons.json. */
  readonly people = toSignal(
    forkJoin([this.portraits('councillor-photos.json'), this.portraits('persons.json')]).pipe(map((lists) => toPersonRoster(lists.flat()))),
    { initialValue: [] }
  );

  /** The pressed bar's card; `null` while the panel is closed. */
  readonly content = signal<GanttContent | null>(null);
  /** Whose card is open, by the three names, for the councillors' chart to
      light all their bars, whichever chart the card was opened from. */
  readonly openCouncillor = computed(() => councillorOfBar(this.content()?.id));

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
  open(content: GanttContent): void {
    this.content.update((current) => (current?.id === content.id ? null : content));
  }

  close(): void {
    this.content.set(null);
  }
}
