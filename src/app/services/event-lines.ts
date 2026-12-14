import { EventStyleName, TimelineEvent, Source } from '../models';
import { EXPECTED_ELECTIONS_TITLE, electionLabel } from './expected-election';
import { eventLineColor } from './chart/event-style-presets';
import { PersonPhoto } from './person-photo';
import { PersonPill, eventPills } from './person-pill';

/** One event as `buildMarkLine` (chart/series.ts) takes it. */
export interface EventLineInput {
  name: string;
  subtitle?: string;
  date: string;
  style?: EventStyleName;
  /** The tagged people — what a pick in the header search lights. */
  persons: string[];
  /** Portraits for the tooltip pills, each with the person's age on the day. */
  personPills: PersonPill[];
  description?: string;
  comment?: string;
  sources: Source[];
  /** The word over the line, for the expected elections alone (`electionLabel`). */
  label?: ReturnType<typeof electionLabel>;
}

/** An event beside its line input, so the chart can filter by the one and draw the other. */
export interface EventLine {
  event: TimelineEvent;
  input: EventLineInput;
}

/** The years narrowed to the events that carry one of `names` under `persons`;
    a year left with none goes. */
export function groupsOfPersons<Year, Event extends { persons?: readonly string[] }>(
  groups: readonly { year: Year; events: Event[] }[],
  names: ReadonlySet<string>
): { year: Year; events: Event[] }[] {
  return groups
    .map((group) => ({ year: group.year, events: group.events.filter((event) => event.persons?.some((name) => names.has(name))) }))
    .filter((group) => group.events.length > 0);
}

/** How many events the years hold between them. */
export function countGroupEvents(groups: readonly { events: readonly unknown[] }[]): number {
  return groups.reduce((total, group) => total + group.events.length, 0);
}

/**
 * Every event as the chart draws it, computed once at load, with its pills
 * resolved against the roster. Neither changes after load, while the chart
 * asks for this list on every pick and chronicle click.
 */
export function buildEventLines(events: readonly TimelineEvent[], people: readonly PersonPhoto[]): EventLine[] {
  return events.map((event) => ({
    event,
    input: {
      name: event.title,
      subtitle: event.subtitle,
      date: event.date,
      style: event.style,
      persons: event.persons ?? [],
      personPills: eventPills(event.persons ?? [], people, event.date),
      description: event.description,
      comment: event.comment,
      sources: event.sources,
      ...(event.title === EXPECTED_ELECTIONS_TITLE ? { label: electionLabel(eventLineColor(event.style)) } : {}),
    },
  }));
}
