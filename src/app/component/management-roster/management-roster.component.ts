import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { HumanDatePipe } from '../../pipes/human-date.pipe';
import { EMPTY_MANAGEMENT, ManagementRoster } from '../../services/management-roster';

/* The section under the chart of the timeline: who runs „Топлофикация
   София“, a column a body (a row of the chart) — on top who sits there
   today (portrait, name, since when and the logo of a party they are tied
   to), and under them who sat there before, latest first. Every
   person is a button: a press lights them on the chart, as a portrait of
   the band over the chart does, and the page brings the chart back into
   view, as it has scrolled away by then; a second press lets them go. The
   page keeps the picks, so „Изчисти“ and the link's address work as for any
   other pick. */
@Component({
  selector: 'app-management-roster',
  templateUrl: './management-roster.component.html',
  styleUrl: './management-roster.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HumanDatePipe, NgTemplateOutlet],
})
export class ManagementRosterComponent {
  /** Today's people and the former ones; empty until roles.json has loaded. */
  readonly roster = input<ManagementRoster>(EMPTY_MANAGEMENT);
  /** The people lit on the chart: the page's picks, which mark their buttons here. */
  readonly picked = input<ReadonlySet<string>>(new Set());
  /** A person pressed, for the page to light alone on the chart, or to let go. */
  readonly personPicked = output<string>();

  protected tipOf(name: string): string {
    return this.picked().has(name) ? 'Отмени избора' : 'Покажи в графиката';
  }
}
