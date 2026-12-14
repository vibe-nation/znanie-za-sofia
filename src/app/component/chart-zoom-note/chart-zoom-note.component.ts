import { ChangeDetectionStrategy, Component, Injectable, NgZone, afterNextRender, afterRenderEffect, inject, input, signal } from '@angular/core';
import { watchWheel, zoomKey } from '../../services/chart/ctrl-wheel';

/* How long the hint stays after the last turn of the wheel. */
const HINT_MS = 1500;

/* Whoever has zoomed one chart is not told again how, over any of them. */
@Injectable({ providedIn: 'root' })
export class ZoomKnown {
  yes = false;
}

/* What zooms a chart: a line under its right end and, when the wheel is turned
   over the chart without Ctrl, the same at the foot of the window. It is also
   what keeps such a turn from the chart (`ctrl-wheel.ts`), so a chart whose
   ECharts option zooms by the wheel needs one under it, unless the wheel alone
   is meant to zoom it: the timeline's chart, which fills the window under the
   toolbar, so a reader scrolling the page is not caught in it. */
@Component({
  selector: 'app-chart-zoom-note',
  templateUrl: './chart-zoom-note.component.html',
  styleUrl: './chart-zoom-note.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChartZoomNoteComponent {
  /** The element the chart is drawn in. */
  readonly canvas = input.required<HTMLElement>();

  /** The key to hold: a Mac's is known only in the browser. */
  protected readonly key = signal('Ctrl');
  protected readonly hint = signal(false);

  private readonly known = inject(ZoomKnown);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const zone = inject(NgZone);
    afterNextRender(() => this.key.set(zoomKey(navigator.platform)));
    afterRenderEffect((onCleanup) => {
      const canvas = this.canvas();
      /* Outside the zone: a scroll over the chart is many turns, and only the
         hint is the page's business. */
      const stop = zone.runOutsideAngular(() => watchWheel(canvas, { zoomed: () => this.zoomed(), locked: () => this.locked() }));
      onCleanup(() => {
        stop();
        clearTimeout(this.timer);
      });
    });
  }

  private zoomed(): void {
    this.known.yes = true;
    clearTimeout(this.timer);
    this.hint.set(false);
  }

  private locked(): void {
    if (this.known.yes) return;
    this.hint.set(true);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.hint.set(false), HINT_MS);
  }
}
