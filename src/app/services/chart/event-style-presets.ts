import type { EventStyleName } from '../../models';

/* The event mark lines draw from a fixed set of presets rather than carrying a
   lineStyle of their own: an entry in `events.json` names one in its `style`
   field and this file holds what the name means, so re-hueing a whole class of
   events is one edit here instead of a pass over every entry that belongs to it.

   The registry is keyed by `EventStyleName` (`models/timeline-event.ts`), so
   the vocabulary the data may use and the presets that back it cannot drift:
   a name in one without the other does not compile. */

export interface EventLineStyle {
  color: string;
  type: string;
  width: number;
}

/* `plain` is the fallback: the black hairline of an event that names no style. */
export const EVENT_LINE_STYLES: Record<EventStyleName, EventLineStyle> = {
  plain: { color: '#000', type: 'solid', width: 1 },
  default: { color: '#990000', type: 'solid', width: 1 },
  dashed: { color: '#990000', type: 'dashed', width: 1 },
  muted: { color: '#6b7280', type: 'solid', width: 1 },
  alert: { color: '#ff0000', type: 'solid', width: 3 },
  accent: { color: '#0000FF', type: 'solid', width: 2 },
  warning: { color: '#d97706', type: 'solid', width: 2 },
};

export const DEFAULT_EVENT_STYLE: EventStyleName = 'plain';

/** The colour an event's line is drawn in: the Съдържание list dots its row with it. */
export function eventLineColor(name?: EventStyleName): string {
  return name && EVENT_LINE_STYLES[name] ? EVENT_LINE_STYLES[name].color : EVENT_LINE_STYLES[DEFAULT_EVENT_STYLE].color;
}
