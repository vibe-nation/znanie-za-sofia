import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { PersonPillComponent } from '../../component/person-pill/person-pill.component';
import { HumanDateDiff, HumanDatePipe } from '../../pipes/human-date.pipe';
import { EventPageData } from '../../services/catalog';
import { SeoService } from '../../services/seo.service';
import { PATHS, SITE_IMAGE, SITE_NAME, SITE_URL, absoluteUrl, fileUrl } from '../../site';
import { NotFoundComponent } from '../not-found/not-found.component';
import { SourceEntriesComponent } from '../../component/source-entries/source-entries.component';

/** `/sabitie/<slug>`: one event of the chronicle as a page of its own. */
@Component({
  selector: 'app-event-page',
  imports: [RouterLink, NavigationComponent, PersonPillComponent, HumanDatePipe, HumanDateDiff, SourceEntriesComponent, NotFoundComponent],
  templateUrl: './event-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventPageComponent {
  /** From the route's resolver; null for an address no event has. */
  readonly event = input<EventPageData | null>(null);

  readonly eventsPath = `/${PATHS.events}`;
  readonly eventPath = `/${PATHS.event}`;
  readonly personPath = `/${PATHS.person}`;

  /* One pill row, as the side panel has it: the office-holders tagged on it. */
  readonly people = computed(() => this.event()?.persons ?? []);

  constructor() {
    const seo = inject(SeoService);
    effect(() => {
      const event = this.event();
      if (!event) {
        seo.set({ title: 'Няма такова събитие', path: `${PATHS.event}/`, noindex: true });
        return;
      }
      const path = `${PATHS.event}/${event.slug}`;
      const description = event.description ?? [event.subtitle, event.title].filter(Boolean).join('. ');
      const people = event.persons;
      /* The first tagged person's portrait, if there is one, is what a link to the page shows. */
      const portrait = people.find(({ pill }) => pill.photo)?.pill.photo;
      const image = portrait ? fileUrl(portrait) : undefined;
      seo.set({
        /* With the year, unless the title names one: two events can share a
           title (the elections of 2027 and 2031), and a search result should
           say when it happened. */
        title: /\b(19|20)\d\d\b/.test(event.title) ? event.title : `${event.title} (${event.date.slice(0, 4)})`,
        description,
        path,
        image,
        type: 'article',
        jsonLd: {
          '@graph': [
            {
              '@type': 'Article',
              headline: event.title,
              description,
              datePublished: event.date,
              inLanguage: 'bg',
              url: absoluteUrl(path),
              mainEntityOfPage: absoluteUrl(path),
              image: image ?? SITE_IMAGE,
              isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${SITE_URL}/` },
              about: people.map(({ pill, slug }) => ({
                '@type': 'Person',
                name: pill.name,
                ...(slug ? { url: absoluteUrl(`${PATHS.person}/${slug}`) } : {}),
              })),
              citation: event.sources.filter((source) => source.url).map((source) => source.url),
            },
            breadcrumbs([
              ['Съдържание', PATHS.events],
              [event.title, path],
            ]),
          ],
        },
      });
    });
  }
}

/** schema.org's trail from the timeline to a page. */
export function breadcrumbs(trail: [name: string, path: string][]): object {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [[SITE_NAME, ''] as const, ...trail].map(([name, path], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: absoluteUrl(path),
    })),
  };
}
