import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { CommitteeRow } from '../../services/council-votes/stats';
import { committeeTable } from '../../services/council-votes/tables';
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
@Component({
  selector: 'app-votes-committee-table',
  imports: [SegmentedComponent],
  templateUrl: './votes-committee-table.component.html',
  styleUrl: './votes-committee-table.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VotesCommitteeTableComponent {
  /** The file's groups: names and colours, by index. */
  readonly groups = input.required<readonly { name: string; color: string }[]>();
  /** The groups of the period with a position (`shownGroups`): a column each, in this order. */
  readonly shown = input.required<readonly number[]>();
  /** `committeeRows` of the period; `null` while they are not to be had. */
  readonly rows = input.required<readonly CommitteeRow[] | null>();
  readonly contestedOnly = input(false);
  readonly switchable = input(false);
  /** The committee the list below shows now. */
  readonly selected = input<string | null>(null);

  readonly picked = output<{ committee: string }>();
  readonly contestedChange = output<boolean>();

  protected readonly options = computed((): SegmentedOption<boolean>[] => {
    const disabled = !this.switchable();
    const title = disabled ? 'Зарежда се…' : undefined;
    return [
      { value: false, label: 'всички доклади', disabled, title },
      { value: true, label: 'само с разделен съвет', disabled, title },
    ];
  });

  protected readonly table = computed(() => {
    const rows = this.rows();
    return rows ? committeeTable(this.groups(), this.shown(), rows) : null;
  });

  protected setContested(contested: boolean): void {
    if (contested !== this.contestedOnly()) this.contestedChange.emit(contested);
  }
}
