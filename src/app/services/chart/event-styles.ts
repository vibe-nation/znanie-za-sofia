import { color as echartsColor } from 'echarts/core';
import { EventStyleName } from '../../models';
import { DEFAULT_EVENT_STYLE, EVENT_LINE_STYLES, EventLineStyle } from './event-style-presets';

/* The presets themselves live in `event-style-presets.ts`, which the pages
   read too and which brings no chart code along. */
export { DEFAULT_EVENT_STYLE, EVENT_LINE_STYLES } from './event-style-presets';
export type { EventLineStyle } from './event-style-presets';

/* How far a selected line's colour moves from its preset. The saturation goes
   up by a step, not a factor, so that a near-grey like `muted` comes alive
   too; the lightness has a floor, so that a dark preset comes up as far as a
   mid-toned one does. */
const SELECTED_SATURATION_STEP = 0.45;
const SELECTED_LIGHTNESS_STEP = 0.1;
const SELECTED_LIGHTNESS_FLOOR = 0.55;

/* A brighter version of a line's colour, in the same hue, for the selected
   line. Black stays black: it has no hue to brighten, and a lighter grey would
   only stand out less. */
export function selectedEventColor(color: string): string {
  return echartsColor.modifyHSL(
    color,
    undefined,
    (saturation) => (saturation ? Math.min(saturation + SELECTED_SATURATION_STEP, 1) : 0),
    (lightness) => (lightness ? Math.max(lightness + SELECTED_LIGHTNESS_STEP, SELECTED_LIGHTNESS_FLOOR) : 0)
  );
}

/* A fresh object every call: the result is handed to ECharts as an event's
   `lineStyle`, and `highlightMarkLine` widens that object in place. */
export function eventLineStyle(name?: string): EventLineStyle {
  const preset = (name && EVENT_LINE_STYLES[name as EventStyleName]) || EVENT_LINE_STYLES[DEFAULT_EVENT_STYLE];
  return { ...preset };
}
