import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LAST_UPDATED } from '../../site';
import { humanDate } from '../../services/utils';

/** When the site's data was last brought up to date, at the end of the content of the timeline, of the council's page and of the companies' page. */
@Component({
  selector: 'app-last-updated',
  template: `<p>
    Последна актуализация: <time [attr.datetime]="day">{{ label }}</time>
  </p>`,
  styleUrl: './last-updated.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LastUpdatedComponent {
  readonly day = LAST_UPDATED;
  readonly label = humanDate(LAST_UPDATED);
}
