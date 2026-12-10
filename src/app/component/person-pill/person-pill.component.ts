import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PersonPill } from '../../services/person-pill';

/**
 * One person name pill — portrait plus name. Styled by the global `.person-pill` rules
 * (not a component stylesheet) because the echarts event tooltip renders the same pill
 * from an html string via `personPillsHtml()` and needs the same look.
 */
@Component({
  selector: 'app-person-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'person-pill', '[class.person-pill--compact]': 'compact()' },
  template: `
    @if (pill().photo) {
      <img class="person-pill-avatar" [src]="pill().photo" alt="" loading="lazy" aria-hidden="true" />
    } @else {
      <span class="person-pill-avatar person-pill-avatar--initials" aria-hidden="true">{{ pill().initials }}</span>
    }
    <span class="person-pill-name">{{ pill().name }}</span>
    @if (pill().age !== undefined) {
      <span class="person-pill-age">{{ pill().age }} г.</span>
    }
  `,
})
export class PersonPillComponent {
  readonly pill = input.required<PersonPill>();
  /** The register size — smaller portrait and type — for rows that have to seat several people on one line. */
  readonly compact = input(false);
}
