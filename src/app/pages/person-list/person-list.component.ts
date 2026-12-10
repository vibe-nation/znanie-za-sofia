import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NavigationComponent } from '../../component/navigation/navigation.component';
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
  imports: [RouterLink, NavigationComponent],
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
        <label class="pg-search">
          <svg class="pg-search-icon" viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
            <circle cx="7" cy="7" r="4.25" fill="none" stroke="currentColor" stroke-width="1.5" />
            <path d="M10.2 10.2 L13.5 13.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
          </svg>
          <input
            #searchInput
            type="search"
            class="pg-search-input"
            placeholder="Търси по име или длъжност"
            aria-label="Търсене сред хората"
            autocomplete="off"
            spellcheck="false"
            [value]="query()"
            (input)="query.set($any($event.target).value)"
            (keydown.escape)="query.set('')"
          />
          @if (query()) {
            <button type="button" class="pg-search-clear" aria-label="Изчисти търсенето" (click)="query.set(''); searchInput.focus()">
              <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
                <path d="M2.5 2.5 L9.5 9.5 M9.5 2.5 L2.5 9.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
              </svg>
            </button>
          }
        </label>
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
