import { ChangeDetectionStrategy, Component, booleanAttribute, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EventSummary } from '../../services/catalog';
import { eventLineColor } from '../../services/chart/event-style-presets';
import { humanDate, humanDayMonth } from '../../services/utils';
import { PATHS } from '../../site';

/**
 * A list of events, one line each: date and title, dotted in the colour its
 * line is drawn in on the chart. The Съдържание list
 * and the person pages draw their events with it. Styled by the global
 * `.pg-events` rules of `pages.scss`, with the rest of the pages.
 */
@Component({
  selector: 'app-event-rows',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="pg-events" [class.pg-events-no-year]="withoutYear()">
      @for (row of rows(); track row.event.slug) {
        <li class="pg-event">
          <time class="pg-event-date" [attr.datetime]="row.event.date">{{ row.dateText }}</time>
          <a class="pg-event-title" [routerLink]="[eventPath, row.event.slug]" [title]="row.event.title" [style.--pg-dot]="row.lineColor">{{
            row.event.title
          }}</a>
        </li>
      }
    </ul>
  `,
})
export class EventRowsComponent {
  readonly events = input.required<readonly EventSummary[]>();
  /** Day and month only: the Съдържание list heads each year itself. */
  readonly withoutYear = input(false, { transform: booleanAttribute });
  readonly eventPath = `/${PATHS.event}`;

  readonly rows = computed(() =>
    this.events().map((event) => ({
      event,
      dateText: this.withoutYear() ? humanDayMonth(event.date) : humanDate(event.date),
      lineColor: eventLineColor(event.style),
    }))
  );
}
