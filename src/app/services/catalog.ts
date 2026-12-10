import { EventStyleName, TimelineEvent, PersonEntry } from '../models';
import { PersonPhoto, personByExactName, toPersonRoster } from './person-photo';
import { PersonPill, eventPills } from './person-pill';
import { RoleGroup, listsPeople } from './role-order';
import { eventSlug, personSlug } from './slugs';
import { SourceRow, toSourceRow } from './source-row';
import { latinSlug } from './translit';

/* The event and person pages read the same three files as the timeline —
   `events.json`, `persons.json`, `roles.json` — through this module, which
   turns them into what each page prints. Pure, so the build (reading the files
   from disk) and the browser (fetching them) get the same pages. */

/** The raw files, as `public/data/` holds them. */
export interface RawData {
  events: readonly TimelineEvent[];
  persons: readonly PersonEntry[];
  roles: readonly RoleGroup[];
}

/** An event in a list: enough to name it and link to it. */
export interface EventSummary {
  slug: string;
  title: string;
  date: string;
  subtitle?: string;
  /** The preset its line on the chart is drawn with, when the data names one. */
  style?: EventStyleName;
}

/** A person in a list. */
export interface PersonSummary {
  slug: string;
  name: string;
  photo?: string;
  /** The offices they held, latest first, each once. */
  offices: string[];
  /** How many events they are tagged on. */
  eventCount: number;
}

/** A pill on a page, with the person's own page when they have one. */
export interface LinkedPill {
  pill: PersonPill;
  slug?: string;
}

export interface EventPageData extends EventSummary {
  description?: string;
  comment?: string;
  sources: SourceRow[];
  /** The office-holders it is tagged with. */
  persons: LinkedPill[];
  previous: EventSummary | null;
  next: EventSummary | null;
  /** The query that opens the event on the timeline (`/`). */
  timeline: Record<string, string>;
}

/** One tenure on a person page. */
export interface Tenure {
  office: string;
  from: string;
  /** Null while it lasts. */
  to: string | null;
}

export interface PersonPageData extends PersonSummary {
  fullName?: string;
  photoSource?: string;
  /** Oldest first. */
  tenures: Tenure[];
  /** The events they are tagged on, oldest first. */
  events: EventSummary[];
  /** The query that lights them on the timeline (`/`). */
  timeline: Record<string, string>;
}

export interface Catalog {
  events: readonly EventPageData[];
  persons: readonly PersonPageData[];
  eventBySlug: ReadonlyMap<string, EventPageData>;
  personBySlug: ReadonlyMap<string, PersonPageData>;
}

/* How the timeline's query reads them — see `readUrlSelection` and
   `PERSONS_PARAM` in `index.component.ts`. */
function eventTimelineQuery(event: TimelineEvent): Record<string, string> {
  return { type: 'event', date: event.date, name: latinSlug(event.title) };
}

function personTimelineQuery(name: string): Record<string, string> {
  return { persons: latinSlug(name) };
}

function summaryOf(event: TimelineEvent): EventSummary {
  return {
    slug: eventSlug(event),
    title: event.title,
    date: event.date,
    ...(event.subtitle ? { subtitle: event.subtitle } : {}),
    ...(event.style ? { style: event.style } : {}),
  };
}

interface RoleItem {
  name?: string;
  value?: [string, string | null];
}

/* The office-holders' tenures by name. A group marked `"people": false`
   (`listsPeople`) is left out: its rows are bodies, not people. */
function tenuresByName(roles: readonly RoleGroup[]): Map<string, Tenure[]> {
  const byName = new Map<string, Tenure[]>();
  for (const group of roles) {
    if (!listsPeople(group)) continue;
    const items = group['items'];
    if (!Array.isArray(items)) continue;
    for (const item of items as RoleItem[]) {
      if (!item?.name || !item.value?.[0]) continue;
      const list = byName.get(item.name) ?? [];
      list.push({ office: group.name, from: item.value[0], to: item.value[1] ?? null });
      byName.set(item.name, list);
    }
  }
  for (const list of byName.values()) list.sort((a, b) => a.from.localeCompare(b.from));
  return byName;
}

function uniqueBySlug<T extends { slug: string }>(items: readonly T[], what: string): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    /* Two entries on one address would leave one of them without a page:
       fail the build rather than publish that. */
    if (map.has(item.slug)) throw new Error(`Two ${what} share the address "${item.slug}"`);
    map.set(item.slug, item);
  }
  return map;
}

export function buildCatalog(data: RawData): Catalog {
  const people: PersonPhoto[] = toPersonRoster([...data.persons]);
  const entries = new Map(data.persons.map((entry) => [entry.name, entry]));
  const tenures = tenuresByName(data.roles);
  const events = [...data.events].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'bg'));
  const summaries = events.map(summaryOf);

  /* Everyone with a page: the office-holders and the people tagged on events. */
  const names = new Set<string>([...tenures.keys()]);
  for (const event of events) for (const name of event.persons ?? []) names.add(name);
  const slugOf = (name: string) => (names.has(name) ? personSlug(name) : undefined);

  const linked = (pills: PersonPill[]): LinkedPill[] => pills.map((pill) => ({ pill, slug: slugOf(pill.name) }));

  const eventPages: EventPageData[] = events.map((event, i) => ({
    ...summaries[i],
    ...(event.description ? { description: event.description } : {}),
    ...(event.comment ? { comment: event.comment } : {}),
    sources: (event.sources ?? []).map(toSourceRow),
    persons: linked(eventPills(event.persons ?? [], people, event.date)),
    previous: summaries[i - 1] ?? null,
    next: summaries[i + 1] ?? null,
    timeline: eventTimelineQuery(event),
  }));

  const personPages: PersonPageData[] = [...names]
    .sort((a, b) => a.localeCompare(b, 'bg'))
    .map((name) => {
      const own = tenures.get(name) ?? [];
      const tagged = events.flatMap((event, i) => ((event.persons ?? []).includes(name) ? [summaries[i]] : []));
      const entry = entries.get(name);
      const photo = personByExactName(name, people)?.photo;
      return {
        slug: personSlug(name),
        name,
        ...(photo ? { photo } : {}),
        ...(entry?.fullName && entry.fullName !== name ? { fullName: entry.fullName } : {}),
        ...(photo && entry?.photoSource ? { photoSource: entry.photoSource } : {}),
        offices: [...new Set([...own].reverse().map((tenure) => tenure.office))],
        eventCount: tagged.length,
        tenures: own,
        events: tagged,
        timeline: personTimelineQuery(name),
      };
    });

  return {
    events: eventPages,
    persons: personPages,
    eventBySlug: uniqueBySlug(eventPages, 'events'),
    personBySlug: uniqueBySlug(personPages, 'people'),
  };
}

/** A person page's list entry, without the lists of the page itself. */
export function personSummary(page: PersonPageData): PersonSummary {
  const { slug, name, photo, offices, eventCount } = page;
  return { slug, name, ...(photo ? { photo } : {}), offices, eventCount };
}

/** An event page's list entry. */
export function eventSummary(page: EventPageData): EventSummary {
  const { slug, title, date, subtitle, style } = page;
  return { slug, title, date, ...(subtitle ? { subtitle } : {}), ...(style ? { style } : {}) };
}
