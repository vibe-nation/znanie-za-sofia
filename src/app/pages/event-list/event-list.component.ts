import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { EventRowsComponent } from '../../component/event-rows/event-rows.component';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { EventSummary } from '../../services/catalog';
import { SeoService } from '../../services/seo.service';
import { PATHS, absoluteUrl } from '../../site';
import { breadcrumbs } from '../event-page/event-page.component';

/** `/content`: every event of the chronicle, by year — the way in for a reader without the chart, and for search engines. */
@Component({
  selector: 'app-event-list',
  imports: [EventRowsComponent, NavigationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-navigation />
    <main class="pg">
      <h1 class="pg-title">Съдържание</h1>
      @for (year of years(); track year.year) {
        <section class="pg-year" [attr.aria-labelledby]="'y' + year.year">
          <h2 class="pg-h2" [id]="'y' + year.year">{{ year.year }}</h2>
          <app-event-rows [events]="year.events" withoutYear />
        </section>
      }
    </main>
  `,
})
export class EventListComponent {
  readonly events = input<EventSummary[]>([]);

  /* Latest first, the years and the events in each: the reader comes for the
     recent ones as often as for the nineties. The catalog lists them oldest
     first, so the walk goes backwards. */
  readonly years = computed(() => {
    const byYear = new Map<string, EventSummary[]>();
    for (const event of [...this.events()].reverse()) {
      const year = event.date.slice(0, 4);
      byYear.set(year, [...(byYear.get(year) ?? []), event]);
    }
    return [...byYear].sort(([a], [b]) => b.localeCompare(a)).map(([year, events]) => ({ year, events }));
  });

  constructor() {
    inject(SeoService).set({
      title: 'Съдържание',
      description: 'Всички събития на времевата линия: „Топлофикация София“, Столичната община и общинският съвет, с източници.',
      path: PATHS.events,
      jsonLd: {
        '@graph': [
          { '@type': 'CollectionPage', name: 'Съдържание', url: absoluteUrl(PATHS.events), inLanguage: 'bg' },
          breadcrumbs([['Съдържание', PATHS.events]]),
        ],
      },
    });
  }
}
