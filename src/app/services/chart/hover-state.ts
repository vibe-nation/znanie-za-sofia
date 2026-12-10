import type { ECharts } from 'echarts/core';

/* Two places where zrender's hover bookkeeping and the chart part ways, both
   of which leave an event line looking hovered with the cursor long gone. */

/* zrender builds a line's path snapped to the pixel grid by the line's width —
   an odd width on the half pixel, an even one on the whole — and rebuilds it
   only when the shape changes, never for a new width. A render with the cursor
   on a line, as the click that closes it, builds the path in the hover's
   width; when the hover ends the width goes back and the path stays, so a
   line whose width is of the other parity straddles two pixel columns, blurred
   and wider. The path is rebuilt once as the cursor leaves. */
export function resnapLinesOnHoverEnd(chart: ECharts): void {
  chart.on('mouseout', (params) => {
    if (params.componentType !== 'markLine') return;
    (params.event?.target as { dirtyShape?(): void } | undefined)?.dirtyShape?.();
  });
}

/* `resize` makes zrender forget what is under the cursor, without the mouseout
   that would end its hover. The next move finds nothing to leave, so a line a
   few pixels wide, which that move has already left, stays hovered for good —
   no later mouse move, click or render touches it again. The record is put
   back, and the next move leaves the line the normal way. A target the resize
   removed is one zrender already copes with. */
export function resizeKeepingHover(chart: ECharts): void {
  const handler = chart.getZr().handler as unknown as { _hovered: unknown };
  const hovered = handler._hovered;
  chart.resize();
  handler._hovered = hovered;
}
