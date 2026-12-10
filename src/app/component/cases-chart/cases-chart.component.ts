import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgxEchartsDirective } from 'ngx-echarts';
import { catchError, of } from 'rxjs';
import { DataService } from '../../services/data.service';
import type { PersonPhoto } from '../../services/person-photo';
import type { GanttContent } from '../../services/chart/content';
import { CasesData, UNKNOWN_END_TEXT, casesChart, casesChartHeight } from '../../services/chart/cases';

/* The page /afera-toplofikacia: the office-holders of „Топлофикация София“
   accused in the 2006 affair — under each a row for the offices, one for the
   time in custody and in prison, and one a case. A bar's tooltip is the
   timeline's; a press hands its content to the page, which opens it in the
   detail card. The data is public/data/toplofikacia-cases.json. */
@Component({
  selector: 'app-cases-chart',
  templateUrl: './cases-chart.component.html',
  styleUrl: './cases-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgxEchartsDirective],
})
export class CasesChartComponent {
  /** Portraits, so an accused with a photo gets it in the tooltip and card. */
  readonly people = input<readonly PersonPhoto[]>([]);
  /** A pressed bar's content, for the page's detail card. */
  readonly picked = output<GanttContent>();

  private readonly data = toSignal(
    inject(DataService)
      .getData<CasesData>('toplofikacia-cases.json')
      .pipe(catchError(() => of(null))),
    { initialValue: null }
  );

  protected readonly UNKNOWN_END_TEXT = UNKNOWN_END_TEXT;
  protected readonly phases = computed(() => this.data()?.phases ?? []);
  protected readonly height = computed(() => {
    const data = this.data();
    return data ? casesChartHeight(data) : 0;
  });
  protected readonly options = computed(() => {
    const data = this.data();
    return data ? casesChart(data, this.people()) : null;
  });

  protected onChartClick(event: any): void {
    const content: GanttContent | undefined = event?.data?.content;
    if (content) this.picked.emit(content);
  }
}
