import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { PartyTie } from '../../services/chart/company-parties';
import { toSourceRow } from '../../services/source-row';
import { SourceEntriesComponent } from '../source-entries/source-entries.component';

/** The parties of someone who ran a municipal company, each with its sources
 *  right under it: a person may have been in more than one. */
@Component({
  selector: 'app-party-ties',
  imports: [SourceEntriesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './party-ties.component.scss',
  template: `
    <section>
      <h4 class="dcb-section-title">
        <span class="dcb-section-title-text">Партийни връзки</span>
        <span class="dcb-section-title-rule"></span>
      </h4>
      @for (tie of rows(); track tie.party) {
        <div class="pt-tie">
          <p class="pt-party">{{ tie.party }}</p>
          <ul class="pt-roles">
            @for (role of tie.roles; track role) {
              <li>{{ role }}</li>
            }
          </ul>
          <app-source-entries [sources]="tie.sources" [bare]="true" />
        </div>
      }
    </section>
  `,
})
export class PartyTiesComponent {
  readonly ties = input.required<readonly PartyTie[]>();

  protected readonly rows = computed(() => this.ties().map((tie) => ({ ...tie, sources: tie.sources.map(toSourceRow) })));
}
