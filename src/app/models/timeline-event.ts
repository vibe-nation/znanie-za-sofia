import { Source } from './source';

/* The vocabulary an event may name in its `style` field; what each name draws
   lives in `services/chart/event-style-presets.ts`, whose registry is keyed by this
   union, so a name here without a preset there is a compile error.

   The names describe the appearance, not the event — `alert`, not `sanctions` —
   so tagging an entry stays a typographic decision and never reads as a claim
   about what the entry is. */
export type EventStyleName = 'plain' | 'default' | 'dashed' | 'muted' | 'alert' | 'accent' | 'warning';

export interface TimelineEvent {
  title: string;
  /* A line under the title in the chart's hover card. */
  subtitle?: string;
  date: string;
  /* The office-holders the event is about. A name here is an entry the reader
     can pick in the header search, and picking it lights every event that
     carries it; the detail card and the chart tooltip draw them as portrait
     pills. */
  persons?: string[];
  /* Absent means `plain`, the black hairline. */
  style?: EventStyleName;
  sources: Source[];
  description?: string;
  comment?: string;
}
