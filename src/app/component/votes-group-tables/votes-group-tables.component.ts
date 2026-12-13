import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { GroupTables } from '../../services/council-votes/stats';
import { agreementTable, unityRows } from '../../services/council-votes/tables';

/**
 * „Групите в съвета“: which groups vote together (a table, a row and a
 * column a group) and how united each group is (a bar a group), over the
 * votes with a divided council of the chosen period. Drawn from what it is
 * given: the period's `groupTables` once the votes are in the browser, the
 * summary's whole term before that and in the prerendered page; `null` while
 * neither is to be had (a year asked for before the votes are here).
 */
@Component({
  selector: 'app-votes-group-tables',
  templateUrl: './votes-group-tables.component.html',
  styleUrl: './votes-group-tables.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VotesGroupTablesComponent {
  /** The file's groups: names and colours, by index. */
  readonly groups = input.required<readonly { name: string; color: string }[]>();
  readonly tables = input.required<GroupTables | null>();

  protected readonly agreement = computed(() => {
    const tables = this.tables();
    return tables ? agreementTable(this.groups(), tables) : null;
  });

  protected readonly unity = computed(() => {
    const tables = this.tables();
    return tables ? unityRows(this.groups(), tables.cohesion) : null;
  });
}
