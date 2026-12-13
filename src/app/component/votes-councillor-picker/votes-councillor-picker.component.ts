import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { nameMatches } from '../../services/council-votes/councillor';
import type { RosterSection, VotesSummary } from '../../services/council-votes/stats';
import { type PersonIndex, councillorPhoto, initialsOf } from '../../services/person-photo';

/** Said of the substitute, in their section and in their view. */
export const SUBSTITUTE_NOTE = 'Че гласува на мястото на друг съветник, е извод от гласуванията, не от източник. Тези гласове не влизат в числата на групите.';

interface Person {
  name: string;
  slug: string;
  /** `undefined` until the portraits have loaded, or where there is none: the initials stay. */
  photo?: string;
  initials: string;
}

interface Section {
  kind: RosterSection['kind'];
  heading: string;
  /** The group's colour, for a section of a group. */
  color: string | null;
  /** All the people of the section, however many the search leaves. */
  count: number;
  people: Person[];
}

/**
 * The councillors to choose from, as the summary's roster gives them: a
 * section a group (by the group of the last sitting, the largest first), then
 * those no longer in the council, then the substitute, who carries
 * „несигурно“ and no portrait. Each person is a link to their view
 * (`?savetnik=`), a real one, so that the build writes the names as links
 * into the page and a middle click opens a tab. The search narrows the
 * sections as one types (`nameMatches`); a section left with nobody is not
 * shown.
 */
@Component({
  selector: 'app-votes-councillor-picker',
  imports: [RouterLink],
  templateUrl: './votes-councillor-picker.component.html',
  styleUrl: './votes-councillor-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VotesCouncillorPickerComponent {
  readonly summary = input.required<VotesSummary>();
  /** The portraits by name (`indexPeople`); `null` until they have loaded. */
  readonly photos = input<PersonIndex | null>(null);

  protected readonly query = signal('');
  protected readonly substituteNote = SUBSTITUTE_NOTE;

  /** Every section with its people, the portraits looked up once a load, not once a keystroke. */
  private readonly all = computed(() => {
    const summary = this.summary();
    const photos = this.photos();
    return summary.roster.map((section) => ({
      section,
      people: section.members.map((m): Person & { member: typeof m } => {
        /* The substitute has no three names, and so no portrait: the short
           name alone could be anyone's (`councillorPhoto`). */
        const photo = photos && m.fullName ? councillorPhoto(photos, { name: m.name, fullName: m.fullName }) : undefined;
        return { name: m.name, slug: m.slug, initials: initialsOf(m.name), member: m, ...(photo ? { photo } : {}) };
      }),
    }));
  });

  protected readonly sections = computed((): Section[] => {
    const summary = this.summary();
    const query = this.query();
    return this.all().flatMap(({ section, people }) => {
      const kept = people.filter((p) => nameMatches(p.member, query));
      if (kept.length === 0) return [];
      return [
        {
          kind: section.kind,
          heading: section.heading,
          color: section.group !== undefined ? (summary.groups[section.group]?.color ?? null) : null,
          count: people.length,
          people: kept.map(({ name, slug, photo, initials }) => ({ name, slug, initials, ...(photo ? { photo } : {}) })),
        },
      ];
    });
  });
}
