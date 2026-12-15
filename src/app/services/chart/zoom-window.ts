import type { ZoomWindow } from './councillors';

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/* Between the two days in the query param: `1995-11-18..2027-11-14`. */
const SEPARATOR = '..';

/** The part of a time axis in view, by its first and last day (ISO), as the
    council's charts keep it in the URL and in the browser's storage: in per
    cent it would move whenever the axis grows (a new council, the elections
    still to come, today), and the reader's years with it. */
export interface DayWindow {
  from: string;
  to: string;
}

function dayMs(day: string): number {
  return ISO_DAY.test(day) ? Date.parse(`${day}T00:00:00Z`) : NaN;
}

/* The day a moment on the axis falls nearest to: its bars start and end at
   midnight UTC, so the window is read back to the day it was set to. */
function dayOf(t: number): string {
  return new Date(Math.round(t / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
}

/** The window a query param or a stored value gives, `from..to`; null for
    none, for one that is not two days, or for one that ends before it starts. */
export function parseDayWindow(value: string | null | undefined): DayWindow | null {
  const [from, to, ...rest] = (value ?? '').split(SEPARATOR);
  if (rest.length || from === undefined || to === undefined) return null;
  const a = dayMs(from);
  const b = dayMs(to);
  /* `Date.parse` rolls 2025-02-30 over into March; such a day is not one. */
  if (!(a < b) || dayOf(a) !== from || dayOf(b) !== to) return null;
  return { from, to };
}

export function formatDayWindow(window: DayWindow): string {
  return `${window.from}${SEPARATOR}${window.to}`;
}

/** The days of a window given in per cent of an axis from `min` to `max` (ms). */
export function dayWindowOf(window: ZoomWindow, min: number, max: number): DayWindow {
  const at = (percent: number) => min + ((max - min) * percent) / 100;
  return { from: dayOf(at(window.start)), to: dayOf(at(window.end)) };
}

/** A window in per cent of an axis from `min` to `max` (ms), from one in per
    cent already or in days. Days past the axis' ends are held at them; null
    where nothing of the axis is left between them, which opens the chart on
    its own window. */
export function percentWindow(window: ZoomWindow | DayWindow, min: number, max: number): ZoomWindow | null {
  if (!('from' in window)) return window;
  const span = max - min;
  if (!(span > 0)) return null;
  const percent = (day: string) => Math.min(100, Math.max(0, ((dayMs(day) - min) / span) * 100));
  const start = percent(window.from);
  const end = percent(window.to);
  return end > start ? { start, end } : null;
}

/* localStorage throws rather than returning null when it is unavailable
   (blocked storage, the server's prerender), which only loses the window. */
/** The window kept from the last visit, starting no earlier than `earliest`
    (ISO) where one is given; null for none, or for one that ends by then. */
export function readStoredWindow(key: string, earliest?: string): DayWindow | null {
  try {
    const window = parseDayWindow(localStorage.getItem(key));
    /* ISO days compare as strings. */
    if (!window || earliest === undefined || window.from >= earliest) return window;
    return window.to > earliest ? { from: earliest, to: window.to } : null;
  } catch {
    return null;
  }
}

export function storeWindow(key: string, window: DayWindow): void {
  try {
    localStorage.setItem(key, formatDayWindow(window));
  } catch {
    /* Kept for this visit only. */
  }
}

/* How long the years have to stand still before the window is handed on: a
   drag of the slider fires an event at every step. */
const SETTLE_MS = 300;

interface ZoomedChart {
  getOption(): unknown;
}

/** What a chart's datazoom event calls: once the years stop moving, the
    window read off the chart, in days of its axis (`xAxis`, the options'
    with their `min` and `max`), goes to `emit`. Nothing is handed on after
    the component is gone. */
export function zoomedDays(destroyRef: { onDestroy(fn: () => void): unknown }, emit: (days: DayWindow) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  destroyRef.onDestroy(() => clearTimeout(timer));
  return (chart: ZoomedChart | null, xAxis: unknown): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const zoom = (chart?.getOption() as { dataZoom?: Partial<ZoomWindow>[] } | undefined)?.dataZoom?.[0];
      const axis = (Array.isArray(xAxis) ? xAxis[0] : xAxis) as { min?: unknown; max?: unknown } | undefined;
      const min = axis?.min instanceof Date ? axis.min.getTime() : axis?.min;
      const max = axis?.max instanceof Date ? axis.max.getTime() : axis?.max;
      if (zoom?.start === undefined || zoom.end === undefined || typeof min !== 'number' || typeof max !== 'number') return;
      emit(dayWindowOf({ start: zoom.start, end: zoom.end }, min, max));
    }, SETTLE_MS);
  };
}
