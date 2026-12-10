/* How long the chart's box has to hold one size before the chart is resized
   to it. The side panels slide over 300 ms, laying the box out every frame;
   ngx-echarts' own observer resized the chart three times along the way and
   once more at the end — each a full render. Waiting for the box to settle
   makes a panel one resize, and a window drag one per pause. */
export const RESIZE_QUIET_MS = 80;

/** Calls `onSettled` once `el` has kept one size for `quietMs`. The observer's
    first delivery, on insertion, is not a change and is skipped. Returns the
    function that stops observing. */
export function observeSettledSize(el: Element, onSettled: () => void, quietMs = RESIZE_QUIET_MS): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let seenInsertion = false;
  const observer = new ResizeObserver(() => {
    if (!seenInsertion) {
      seenInsertion = true;
      return;
    }
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onSettled();
    }, quietMs);
  });
  observer.observe(el);
  return () => {
    observer.disconnect();
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
}
