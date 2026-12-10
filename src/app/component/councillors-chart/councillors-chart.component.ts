import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { ECElementEvent } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { catchError, of } from 'rxjs';
import { DataService } from '../../services/data.service';
import type { PersonPhoto } from '../../services/person-photo';
import type { GanttContent } from '../../services/chart/content';
import {
  CouncillorsData,
  GROUP_FOCUS_PREFIX,
  INDEPENDENT_FOCUS,
  councillorsChart,
  councillorsChartHeight,
  groupLegend,
  independentCount,
  partyLegend,
  peopleCount,
} from '../../services/chart/councillors';

/* The page /obshtinski-savetnitsi: everyone who sat on the Sofia municipal council since
   2007, a bar a mandate in the colour of the list it was won on, a row a seat.
   A bar's tooltip is the timeline's; a press hands its content to the page,
   which opens it in the detail card. The data is public/data/councillors.json. */
@Component({
  selector: 'app-councillors-chart',
  templateUrl: './councillors-chart.component.html',
  styleUrl: './councillors-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgxEchartsDirective],
})
export class CouncillorsChartComponent {
  /** Portraits, so a councillor with a photo gets it in the tooltip and card. */
  readonly people = input<readonly PersonPhoto[]>([]);
  /** A pressed bar's content, for the page's detail card. */
  readonly picked = output<GanttContent>();

  private readonly data = toSignal(
    inject(DataService)
      .getData<CouncillorsData>('councillors.json')
      .pipe(catchError(() => of(null))),
    { initialValue: null }
  );

  /** The party whose bars stay lit, the rest faded — or `INDEPENDENT_FOCUS`
      for the councillors who moved to the independents; `null` shows all. */
  readonly focusParty = signal<string | null>(null);
  protected readonly INDEPENDENT_FOCUS = INDEPENDENT_FOCUS;
  protected readonly GROUP_FOCUS_PREFIX = GROUP_FOCUS_PREFIX;

  protected readonly legend = computed(() => {
    const data = this.data();
    return data ? partyLegend(data) : [];
  });
  protected readonly councilGroups = computed(() => {
    const data = this.data();
    return data ? groupLegend(data) : [];
  });
  protected readonly independents = computed(() => {
    const data = this.data();
    return data ? independentCount(data) : 0;
  });
  protected readonly peopleTotal = computed(() => {
    const data = this.data();
    return data ? peopleCount(data) : 0;
  });
  protected readonly firstYear = computed(
    () =>
      this.data()
        ?.terms.map((t) => t.value[0])
        .sort()[0]
        ?.slice(0, 4) ?? ''
  );
  protected readonly height = computed(() => {
    const data = this.data();
    return data ? councillorsChartHeight(data) : 0;
  });

  protected readonly options = computed(() => {
    const data = this.data();
    if (!data) return null;
    return councillorsChart(data, this.people(), this.focusParty());
  });

  protected toggleParty(id: string): void {
    this.focusParty.update((current) => (current === id ? null : id));
  }

  protected onChartClick(event: ECElementEvent): void {
    const content = (event?.data as { content?: GanttContent } | null | undefined)?.content;
    if (content) this.picked.emit(content);
  }
}
