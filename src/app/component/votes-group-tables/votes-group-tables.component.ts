import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { GroupTables } from '../../services/council-votes/stats';
import { AGREEMENT_STEPS, agreementTable, type Independents } from '../../services/council-votes/tables';

/**
 * „Групите в съвета“: which groups vote together, a table with a row and a
 * column a group, „Независими“ as a whole last, over the votes with a divided
 * council of the chosen period; under the groups, the independents one by
 * one, each over the time they are independent, with no column of their own. Drawn from what it is given: the
 * period's `groupTables` and `independentsWithGroups` once the votes are in
 * the browser, the summary's whole term before that and in the prerendered
 * page; `null` while neither is to be had (a year asked for before the votes
 * are here).
 */
@Component({
  selector: 'app-votes-group-tables',
  imports: [NgTemplateOutlet, RouterLink],
  templateUrl: './votes-group-tables.component.html',
  styleUrl: './votes-group-tables.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VotesGroupTablesComponent {
  /** The file's groups: names and colours, by index. */
  readonly groups = input.required<readonly { name: string; color: string }[]>();
  readonly tables = input.required<GroupTables | null>();
  /** The independents of the same period; none drawn while `null`. */
  readonly independents = input<Independents | null>(null);

  /** The key under the table: the cells' own steps. */
  protected readonly steps = AGREEMENT_STEPS;

  protected readonly agreement = computed(() => {
    const tables = this.tables();
    return tables ? agreementTable(this.groups(), tables, this.independents()) : null;
  });
}
