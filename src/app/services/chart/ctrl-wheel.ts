/* The wheel over a chart, as over a map in a page: alone it
   scrolls the page, with Ctrl (or ⌘, on a Mac) it zooms the chart.
   Not by ECharts' own `zoomOnMouseWheel: 'ctrl'`: its zoom stops every turn of
   the wheel over the grid, the ones it then does nothing with too, and the page
   stands still. So the chart zooms on any turn it hears of, and hears only of
   those with the key down. */

export interface WheelWatcher {
  /** The wheel zoomed the chart. */
  zoomed: () => void;
  /** The wheel was turned over the chart without the key, and scrolled the page. */
  locked: () => void;
}

/**
 * Keeps the wheel without Ctrl from the chart drawn in `canvas`.
 *
 * @returns Stops the watching.
 */
export function watchWheel(canvas: HTMLElement, watcher: WheelWatcher): () => void {
  const onWheel = (event: WheelEvent): void => {
    if (event.ctrlKey || event.metaKey) {
      watcher.zoomed();
      return;
    }
    event.stopPropagation();
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) watcher.locked();
  };
  /* On the way down, before ECharts' own listener, on a box inside; passive, as the page's
     scroll need not wait for it. */
  canvas.addEventListener('wheel', onWheel, { capture: true, passive: true });
  return () => canvas.removeEventListener('wheel', onWheel, { capture: true });
}

/** The key that lets the wheel zoom, as it is written on the reader's keyboard. */
export function zoomKey(platform: string): string {
  return /^(Mac|iPhone|iPad)/.test(platform) ? '⌘' : 'Ctrl';
}
