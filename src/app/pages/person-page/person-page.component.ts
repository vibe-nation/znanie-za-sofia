import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EventRowsComponent } from '../../component/event-rows/event-rows.component';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { HumanDatePipe } from '../../pipes/human-date.pipe';
import { PersonPageData } from '../../services/catalog';
import { initialsOf } from '../../services/person-photo';
import { SeoService } from '../../services/seo.service';
import { durationParts, fullDuration } from '../../services/utils';
import { describePerson, titleOf } from '../../services/person-seo';
import { PATHS, absoluteUrl, fileUrl } from '../../site';
import { breadcrumbs } from '../event-page/event-page.component';
import { NotFoundComponent } from '../not-found/not-found.component';

/** `/lichnost/<slug>`: an office-holder — their tenures and the events they are tagged on. */
@Component({
  selector: 'app-person-page',
  imports: [RouterLink, NavigationComponent, HumanDatePipe, NotFoundComponent, EventRowsComponent],
  templateUrl: './person-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonPageComponent {
  /** From the route's resolver; null for an address no person has. */
  readonly person = input<PersonPageData | null>(null);

  readonly personsPath = `/${PATHS.persons}`;

  readonly initials = computed(() => initialsOf(this.person()?.name ?? ''));

  /* Latest first, as a career is read. */
  readonly tenures = computed(() =>
    [...(this.person()?.tenures ?? [])].reverse().map((tenure) => ({ ...tenure, duration: fullDuration(durationParts(tenure.from, tenure.to)) }))
  );

  /* Latest first, like the tenures. */
  readonly events = computed(() => [...(this.person()?.events ?? [])].reverse());

  constructor() {
    const seo = inject(SeoService);
    effect(() => {
      const person = this.person();
      if (!person) {
        seo.set({ title: 'Няма такава личност', path: `${PATHS.person}/`, noindex: true });
        return;
      }
      const path = `${PATHS.person}/${person.slug}`;
      seo.set({
        title: titleOf(person),
        description: describePerson(person),
        path,
        type: 'profile',
        ...(person.photo ? { image: fileUrl(person.photo) } : {}),
        jsonLd: {
          '@graph': [
            {
              '@type': 'ProfilePage',
              url: absoluteUrl(path),
              inLanguage: 'bg',
              mainEntity: {
                '@type': 'Person',
                name: person.name,
                ...(person.fullName ? { alternateName: person.fullName } : {}),
                ...(person.photo ? { image: fileUrl(person.photo) } : {}),
                ...(person.offices.length ? { jobTitle: person.offices } : {}),
              },
            },
            breadcrumbs([
              ['Хора', PATHS.persons],
              [person.name, path],
            ]),
          ],
        },
      });
    });
  }
}
