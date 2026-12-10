import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { LucideDynamicIcon, LucideEyeOff, provideLucideIcons } from '@lucide/angular';
import { legendGroups } from '../../services/chart/lines-legend';
import type { LineChart } from '../../services/chart/chart';

/* The lines grid's legend, in HTML beside the chart rather than drawn by
   ECharts: one row a line, under the heading its name starts with
   („Приходи и разходи на „Топлофикация София“: …“), scrolling once the lines
   outnumber the height. A row switches its line on and off and lights it
   while hovered; an icon at the end of the first heading turns every line
   off. It holds no state of its own — the page owns which lines are on. Under the chart on a narrow
   screen, the rows side by side. */
@Component({
  selector: 'app-lines-legend',
  templateUrl: './lines-legend.component.html',
  styleUrl: './lines-legend.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideDynamicIcon],
  providers: [provideLucideIcons(LucideEyeOff)],
  host: { '[class.is-narrow]': 'narrow()' },
})
export class LinesLegendComponent {
  readonly lines = input.required<readonly LineChart[]>();
  /** Line id → shown; a line missing from it is shown. */
  readonly hidden = input<ReadonlySet<string>>(new Set());
  readonly narrow = input(false);

  readonly toggled = output<string>();
  /** The row under the pointer, or `null` once it has left. */
  readonly hovered = output<string | null>();
  /** The first heading's icon pressed: every line off. */
  readonly cleared = output<void>();

  protected readonly groups = computed(() => legendGroups(this.lines(), this.hidden()));
  /** The lines on: none leaves nothing to clear, and the icon is dimmed. */
  protected readonly shownCount = computed(() => this.lines().filter((line) => !this.hidden().has(line.id)).length);
}
