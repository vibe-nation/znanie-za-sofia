import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { SearchFieldComponent } from '../../component/search-field/search-field.component';
import { PersonSummary } from '../../services/catalog';
import { textMatchesQuery } from '../../services/name-query';
import { initialsOf } from '../../services/person-photo';
import { latinToCyrillic } from '../../services/translit';
import { SeoService } from '../../services/seo.service';
import { PATHS, absoluteUrl } from '../../site';
import { breadcrumbs } from '../event-page/event-page.component';

/** `/lichnosti`: everyone with a page, alphabetically. */
@Component({
  selector: 'app-person-list',
  imports: [RouterLink, NavigationComponent, SearchFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-navigation />
    <main class="pg pg--wide">
      <div class="pg-title-row">
        <h1 class="pg-title">
          Хора
          <span class="pg-count" aria-live="polite">
            @if (query()) {
              {{ shown().length }} от {{ persons().length }}
            } @else {
              {{ persons().length }}
            }
          </span>
        </h1>
        <app-search-field
          placeholder="Търси по име или длъжност…"
          label="Търсене сред хората"
          recentKey="znanie-za-sofia.recentPeopleSearches.v1"
          [miss]="!shown().length"
          [(query)]="query"
        />
      </div>

      @if (!shown().length) {
        <p class="pg-empty">Няма човек, който да отговаря на „{{ query().trim() }}“.</p>
      }

      <ul class="pg-people-grid">
        @for (person of shown(); track person.slug) {
          <li>
            <a class="pg-person-card" [routerLink]="[personPath, person.slug]">
              @if (person.photo) {
                <img class="pg-person-card-photo" [src]="person.photo" alt="" width="44" height="44" loading="lazy" />
              } @else {
                <span class="pg-person-card-photo pg-portrait--initials" aria-hidden="true">{{ initials(person.name) }}</span>
              }
              <span class="pg-person-card-text">
                <span class="pg-person-card-name">{{ person.name }}</span>
                @if (person.offices.length) {
                  <span class="pg-person-card-role"
                    >{{ person.offices[0] }}
                    @if (person.offices.length > 1) {
                      и др.
                    }
                  </span>
                }
              </span>
            </a>
          </li>
        }
      </ul>
    </main>
  `,
})
export class PersonListComponent {
  readonly persons = input<PersonSummary[]>([]);
  readonly personPath = `/${PATHS.person}`;

  readonly query = signal('');

  /* Every word of the query, in any order, against the name and the offices; Latin typing is read as Cyrillic, so „petrov“ finds Петров. */
  readonly shown = computed(() => {
    const raw = this.query().trim();
    if (!raw) return this.persons();
    const q = latinToCyrillic(raw).toLocaleLowerCase('bg');
    return this.persons().filter((person) => textMatchesQuery([person.name, ...person.offices].join(' '), q));
  });

  readonly initials = initialsOf;

  constructor() {
    inject(SeoService).set({
      title: 'Хора',
      description: 'Кметовете на София, ръководството на „Топлофикация София“ и останалите хора с длъжности на времевата линия.',
      path: PATHS.persons,
      jsonLd: {
        '@graph': [{ '@type': 'CollectionPage', name: 'Хора', url: absoluteUrl(PATHS.persons), inLanguage: 'bg' }, breadcrumbs([['Хора', PATHS.persons]])],
      },
    });
  }
}
