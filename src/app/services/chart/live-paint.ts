import { graphic } from 'echarts/core';
import type { ECharts } from 'echarts/core';
import type { SeriesModel } from 'echarts/types/dist/shared';
import MarkerModel from 'echarts/lib/component/marker/MarkerModel.js';
import { EVENT_LINE_ECHO_SERIES_ID, EVENT_LINE_SERIES_ID } from './chart';

/* Paint applied to the zrender elements ECharts has already built, where a
   `setOption` — 25 ms, re-rendering every series — would be too slow or
   cannot reach: the event lines' hover deafness and the closed line's flash. */

/* What zrender hands back for an element: a group with named children, or a
   lone shape with a style of its own. */
interface Painted {
  childOfName?(name: string): Painted | null;
}

/* `getModel` is private on the typed instance; it is how ECharts' own views
   reach the series models, and the only way to the elements by data index. */
function seriesById(chart: ECharts, id: string): SeriesModel | undefined {
  const model = (chart as unknown as { getModel(): { getSeries(): SeriesModel[] } }).getModel();
  return model.getSeries().find((series) => series.id === id);
}

/** Makes the event lines outside `hoverable` deaf to the pointer — no hover,
    no tooltip, no click; the cursor passes through to the bars beneath — and
    every line hearing again for `null`. Both stretches of a line, among the
    bars and under the lines, hear alike. ECharts has no per-item `silent` for
    a markLine, so it is set on the zrender elements, and since ECharts reuses
    those across a `setOption` without resetting the flag, the page calls this
    after every one that can touch the lines. Returns the number of silenced
    lines among the bars. */
export function setLineHoverable(chart: ECharts, hoverable: ReadonlySet<string> | null): number {
  const silence = (id: string): number => {
    const series = seriesById(chart, id);
    const data = series && MarkerModel.getMarkerModelFromSeries(series, 'markLine')?.getData();
    if (!data) return 0;
    let silenced = 0;
    for (let i = 0; i < data.count(); i++) {
      const el = data.getItemGraphicEl(i) as { silent?: boolean } | undefined;
      if (!el) continue;
      const silent = hoverable !== null && !hoverable.has(data.getName(i));
      el.silent = silent;
      if (silent) silenced++;
    }
    return silenced;
  };
  silence(EVENT_LINE_ECHO_SERIES_ID);
  return silence(EVENT_LINE_SERIES_ID);
}

/* A markLine's item as zrender holds it: the group ECharts' `Line` builds,
   with the state switches ECharts' own hover uses. */
interface HighDownLine {
  highlight(): void;
  downplay(): void;
  childOfName(name: string): HighDownPath | null;
}
interface HighDownPath {
  useState(name: string, keepCurrentStates?: boolean): void;
  removeState(name: string): void;
  dirtyShape(): void;
}

/** The other stretch of the event line at `dataIndex` of series `fromId` —
    its copy under the lines for a line among the bars, and back: the one of
    the same name, and among namesakes the one nearest across, as both grids
    share their left and right edges and their zoom. ECharts can leave a line
    out of one grid's markLine data and not the other's, so the indices of the
    two need not agree. */
export function twinOfEventLine(chart: ECharts, fromId: string, dataIndex: number): HighDownLine | null {
  const toId = fromId === EVENT_LINE_SERIES_ID ? EVENT_LINE_ECHO_SERIES_ID : EVENT_LINE_SERIES_ID;
  const source = seriesById(chart, fromId);
  const target = seriesById(chart, toId);
  if (!source || !target) return null;
  const from = MarkerModel.getMarkerModelFromSeries(source, 'markLine')?.getData();
  const to = MarkerModel.getMarkerModelFromSeries(target, 'markLine')?.getData();
  if (!from || !to || dataIndex >= from.count()) return null;
  const name = from.getName(dataIndex);
  const xOf = (data: typeof from, i: number) => (data.getItemLayout(i) as number[][] | undefined)?.[0]?.[0] ?? NaN;
  const x = xOf(from, dataIndex);
  let best: HighDownLine | null = null;
  let bestGap = Infinity;
  for (let i = 0; i < to.count(); i++) {
    if (to.getName(i) !== name) continue;
    const el = to.getItemGraphicEl(i) as unknown as HighDownLine | undefined;
    const gap = Math.abs(xOf(to, i) - x);
    if (el?.highlight && (best === null || gap < bestGap)) {
      best = el;
      bestGap = gap;
    }
  }
  return best;
}

/** The copy, under the lines, of the event line at `dataIndex` among the bars. */
export function echoOfEventLine(chart: ECharts, dataIndex: number): HighDownLine | null {
  return twinOfEventLine(chart, EVENT_LINE_SERIES_ID, dataIndex);
}

/** Puts an event line's copy into the hover's emphasis, or takes it out.
    `highlight` only sets ECharts' flag, which ECharts applies on a frame after
    something marks the chart's states changed — its own hover does, but
    nothing promises the order — so the state is also put on the path here, as
    ECharts would put it: the flag and the look always agree. */
export function setEchoLit(echo: HighDownLine, lit: boolean): void {
  const path = echo.childOfName('line');
  if (lit) {
    echo.highlight();
    path?.useState('emphasis', true);
    return;
  }
  echo.downplay();
  path?.removeState('emphasis');
  /* The width goes back without the path being snapped again: see
     `resnapLinesOnHoverEnd` in hover-state.ts. */
  path?.dirtyShape();
}

/** Lights the other stretch of an event line while the reader hovers one —
    the copy under the lines for the line among the bars, the line among the
    bars for the copy — so the day reads as one line through both grids.
    ECharts lights the hovered stretch itself; its twin's emphasis is switched
    on here, with no `setOption`. */
export function mirrorEventLineHover(chart: ECharts): void {
  const ids = [EVENT_LINE_SERIES_ID, EVENT_LINE_ECHO_SERIES_ID];
  let lit: HighDownLine | null = null;
  const leave = () => {
    if (lit) setEchoLit(lit, false);
    lit = null;
  };
  chart.on('mouseover', (params) => {
    if (params.componentType !== 'markLine' || !ids.includes(params.seriesId ?? '')) return;
    leave();
    lit = twinOfEventLine(chart, params.seriesId!, params.dataIndex);
    if (lit) setEchoLit(lit, true);
  });
  chart.on('mouseout', (params) => {
    if (params.componentType === 'markLine' && ids.includes(params.seriesId ?? '')) leave();
  });
  chart.getZr().on('globalout', leave);
}

/* The just-closed line's glow: a wide, soft band in the line's own colour
   under the line, lit at once, held, then faded out while the line returns
   to its resting opacity — about two seconds in all. A canvas shadow alone
   cannot do it: around a 1 px line it spreads to a few percent alpha. */
const FLASH_HALO_NAME = 'closed-flash-halo';
const FLASH_HALO_WIDTH = 10;
const FLASH_HALO_OPACITY = 0.45;
const FLASH_HALO_BLUR = 8;
const FLASH_HOLD_MS = 400;
const FLASH_MS = 2200;
const FLASH_SCOPE = 'closed-flash';

/* The parts of a zrender path the glow drives, through the element's own
   animator. */
interface FlashAnimator {
  scope?: string;
  when(time: number, props: { opacity: number }): FlashAnimator;
  start(easing?: string): FlashAnimator;
  done(cb: () => void): FlashAnimator;
  aborted(cb: () => void): FlashAnimator;
}
interface FlashLineEl {
  style: { stroke?: string; opacity?: number };
  shape: { x1: number; y1: number; x2: number; y2: number };
  z: number;
  z2: number;
  parent?: { add(el: unknown): void; remove(el: unknown): void } | null;
  animate(key: string, loop?: boolean): FlashAnimator;
  stopAnimation(scope?: string): void;
  setStyle(style: { opacity: number }): void;
}

export interface FlashHandle {
  /** Cuts the glow short and puts the line back at rest. */
  stop(): void;
  /** Whether something other than `stop` ended the glow while it would still
      be fading — a render, such as the resize a closing side panel sets off,
      stops every animation on the line. Past the glow's own length it is no
      longer cut, so a late replay never flashes an old close. */
  cut(): boolean;
}

/** Lights the event line named `name` — the one the reader just closed — at
    full opacity with a soft band in its own colour beneath it, and fades both
    back to the line's resting look, on the zrender elements alone: no frame
    costs a `setOption`. The band lives in the line's own group, so it sits
    where the line does; the line's animator is what any ECharts render
    stops, and the band goes with it rather than stand where the line was.
    Returns the glow's handle, or `null` when no such line is drawn.
    `seriesId` names the series the line is in: the line among the bars, or
    its copy under the lines, each glowing on its own handle. */
export function flashLine(chart: ECharts, name: string, seriesId = EVENT_LINE_SERIES_ID): FlashHandle | null {
  const series = seriesById(chart, seriesId);
  if (!series) return null;
  const data = MarkerModel.getMarkerModelFromSeries(series, 'markLine')?.getData();
  if (!data) return null;
  for (let i = 0; i < data.count(); i++) {
    if (data.getName(i) !== name) continue;
    const el = data.getItemGraphicEl(i) as Painted | undefined;
    const line = el?.childOfName?.('line') as unknown as FlashLineEl | null | undefined;
    const group = line?.parent;
    if (!line || !group) return null;
    const rest = line.style.opacity ?? 1;
    const color = line.style.stroke ?? '#000';
    const halo = new graphic.Line({
      name: FLASH_HALO_NAME,
      shape: { ...line.shape },
      style: { stroke: color, lineWidth: FLASH_HALO_WIDTH, opacity: FLASH_HALO_OPACITY, shadowBlur: FLASH_HALO_BLUR, shadowColor: color, lineCap: 'round' },
      silent: true,
      z: line.z,
      z2: line.z2 - 1,
    });
    group.add(halo);
    halo.animate('style', false).when(FLASH_HOLD_MS, { opacity: FLASH_HALO_OPACITY }).when(FLASH_MS, { opacity: 0 }).start('cubicOut');
    const dropHalo = () => {
      halo.stopAnimation();
      group.remove(halo);
    };

    line.setStyle({ opacity: 1 });
    const animator = line.animate('style', false);
    /* `animate` leaves the scope unset, and `stopAnimation` stops by scope:
       named, the stop cuts this glow and nothing ECharts runs on the line. */
    animator.scope = FLASH_SCOPE;
    animator.when(FLASH_HOLD_MS, { opacity: 1 }).when(FLASH_MS, { opacity: rest });
    const startedAt = Date.now();
    let aborted = false;
    let stopped = false;
    let done = false;
    animator.done(() => {
      done = true;
      dropHalo();
    });
    animator.aborted(() => {
      aborted = true;
      dropHalo();
    });
    animator.start('cubicOut');
    return {
      /* A glow that already ran out leaves the line to whatever painted it
         since: putting back its old rest would undo that paint. */
      stop: () => {
        if (done || aborted || stopped) return;
        stopped = true;
        line.stopAnimation(FLASH_SCOPE);
        dropHalo();
        line.setStyle({ opacity: rest });
      },
      cut: () => aborted && !stopped && Date.now() - startedAt < FLASH_MS,
    };
  }
  return null;
}
