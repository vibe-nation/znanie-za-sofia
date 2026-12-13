import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CouncilBody, CurrentChair } from '../../services/chart/committees';
import type { CommitteeRow } from '../../services/council-votes/stats';
import { committeeTable, SHARE_STEPS } from '../../services/council-votes/tables';
import { type PersonIndex, councillorPhoto, initialsOf } from '../../services/person-photo';
import { type SegmentedOption, SegmentedComponent } from '../segmented/segmented.component';

/**
 * „По комисии“: for each committee that led a report of the period, how many
 * reports, how many adopted, and which share of them each shown group
 * supported. A committee's name is a button: it asks the page to show that
 * committee's votes in the list (`picked`), and the row of the committee the
 * list shows is marked (`selected`). The switch asks for the reports with a
 * divided council only (`contestedChange`); the page holds the value, and
 * offers it only once the votes are in the browser (`switchable`): the
 * summary the build prerenders has all the reports, and no other cut.
 */
interface ChairCell {
  name: string;
  initials: string;
  /** The group they sit for; of an independent, „Независим“ and the list they were elected on. */
  bodies: CouncilBody[];
  photo?: string;
  /** Their view on this page, where a roll call of the term is theirs. */
  slug?: string;
}

@Component({
  selector: 'app-votes-committee-table',
  imports: [RouterLink, SegmentedComponent],
  templateUrl: './votes-committee-table.component.html',
  styleUrl: './votes-committee-table.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VotesCommitteeTableComponent {
  /** The file's groups: names and colours, by index. */
  readonly groups = input.required<readonly { name: string; color: string }[]>();
  /** The groups of the period with a position (`tableGroups`, „Независими“ as a whole last): a column each, in this order. */
  readonly shown = input.required<readonly number[]>();
  /** `committeeRows` of the period; `null` while they are not to be had. */
  readonly rows = input.required<readonly CommitteeRow[] | null>();
  readonly contestedOnly = input(false);
  readonly switchable = input(false);
  /** The committee the list below shows now. */
  readonly selected = input<string | null>(null);
  /** Who chairs each committee today, by its id (`currentChairs`): the column „председател“. */
  readonly chairs = input<Record<string, CurrentChair> | null>(null);
  /** Portraits; `null` until they have loaded, the initials standing till then. */
  readonly photos = input<PersonIndex | null>(null);
  /** The councillors' slugs by their three names: a chair with one links to their view. */
  readonly slugs = input<ReadonlyMap<string, string>>(new Map());

  readonly picked = output<{ committee: string }>();
  readonly contestedChange = output<boolean>();

  /** The key of the cells' colours: the steps of the group tables' too. */
  protected readonly steps = SHARE_STEPS;

  protected readonly options = computed((): SegmentedOption<boolean>[] => {
    const disabled = !this.switchable();
    const title = disabled ? 'Зарежда се…' : undefined;
    return [
      { value: false, label: 'всички доклади', disabled, title },
      { value: true, label: 'само с разделен съвет', disabled, title },
    ];
  });

  /**
   * The chair of each committee as the column draws it. Today's chair,
   * whatever the period: who chaired a committee in an earlier year is in the
   * committees' chart of /obshtinski-savetnitsi, and a column that changed
   * with the period would need it here too.
   */
  protected readonly chairCells = computed(() => {
    const photos = this.photos();
    const slugs = this.slugs();
    const out = new Map<string, ChairCell>();
    for (const [id, chair] of Object.entries(this.chairs() ?? {})) {
      const photo = photos ? councillorPhoto(photos, chair) : undefined;
      const slug = slugs.get(chair.fullName);
      out.set(id, { name: chair.name, initials: initialsOf(chair.name), bodies: chair.bodies, ...(photo ? { photo } : {}), ...(slug ? { slug } : {}) });
    }
    return out;
  });

  protected readonly table = computed(() => {
    const rows = this.rows();
    return rows ? committeeTable(this.groups(), this.shown(), rows) : null;
  });

  protected setContested(contested: boolean): void {
    if (contested !== this.contestedOnly()) this.contestedChange.emit(contested);
  }
}
