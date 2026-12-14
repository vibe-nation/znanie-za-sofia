import moment from 'moment/moment';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The civil day a date stands for, ISO `YYYY-MM-DD`. Dates reach the helpers
 * here in three shapes, and this is the one place that tells them apart:
 *
 * - the `YYYY-MM-DD` strings the data is written in — already a civil day;
 * - the epochs the chart makes of them with `new Date(iso)` — UTC midnight of
 *   that day, read back in UTC so the day never shifts with the viewer's
 *   timezone (in local time that midnight is the evening *before* for anyone
 *   west of Greenwich, and a tenure starting on the 14th would print as the
 *   13th);
 * - a real instant — the `Date.now()` an ongoing bar carries as its end — read
 *   in the viewer's local time, so "today" is the viewer's today whatever the
 *   hour, and a reader in Sofia at half past midnight is not shown yesterday.
 *
 * An instant is told from a civil epoch by not sitting on a UTC midnight.
 */
export function civilDay(date: string | number): string {
  if (typeof date === 'string') return moment.utc(date).format('YYYY-MM-DD');
  return date % DAY_MS === 0 ? moment.utc(date).format('YYYY-MM-DD') : moment(date).format('YYYY-MM-DD');
}

export function humanDate(date?: string | number) {
  return moment.utc(civilDay(date ?? Date.now())).format('D MMMM YYYY г.');
}

/** Day and month without the year, for a list that heads each year itself. */
export function humanDayMonth(date: string | number) {
  return moment.utc(civilDay(date)).format('D MMMM');
}

/** Full years elapsed between a birth date and a later date, e.g. the person's age at an event. */
export function ageAt(dateOfBirth: string, atDate: string): number {
  return moment.utc(civilDay(atDate)).diff(moment.utc(civilDay(dateOfBirth)), 'years');
}

/* The end of a range that is still running. An ongoing tenure is `null` on disk but
   reaches "now" once the chart resolves it (`chart/series.ts` swaps `null` for
   `Date.now()`), and printing today's date there would read as a real end date —
   both forms render as "до днес". Single source of the wording for the tooltip and
   the detail card, which must not disagree about the same bar. */
export function humanRangeEnd(date?: string | number | null): string {
  if (date === null || date === undefined) return 'до днес';

  return civilDay(date) === civilDay(Date.now()) ? 'до днес' : humanDate(date);
}

const OVERLAP_THRESHOLD_DAYS = 31;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

interface SourceBound {
  date?: unknown;
  [key: string]: unknown;
}

/** A dated bar of a roles.json group, as far as the overlap rule reads it. */
export interface DatedItem {
  /** `[from, to]`, `to` `null` while it runs. */
  value: (string | null)[];
  /** A bound with no `date` is known only to the month (`dateYear`, `dateMonth`). */
  sources?: { from?: SourceBound; to?: SourceBound }[];
}

export function adjustImpreciseOverlaps<G extends { items?: DatedItem[] }>(groups: G[]): G[] {
  groups.forEach((group) => {
    const items = group?.items ?? [];
    if (items.length < 2) return;

    const order = items.map((_, i) => i).sort((a, b) => +new Date(items[a].value[0] ?? NaN) - +new Date(items[b].value[0] ?? NaN));

    for (let k = 0; k < order.length - 1; k++) {
      const a = items[order[k]];
      const b = items[order[k + 1]];
      const [, aEndDay] = a.value;
      const [bStartDay] = b.value;

      if (aEndDay == null || bStartDay == null) continue;

      const aEnd = +new Date(aEndDay);
      const bStart = +new Date(bStartDay);

      if (aEnd < bStart) continue;

      const overlapDays = (aEnd - bStart) / MS_PER_DAY;
      if (overlapDays >= OVERLAP_THRESHOLD_DAYS) continue;
      if (!isEndImprecise(a) || !isStartImprecise(b)) continue;

      a.value[1] = toMidMonth(aEndDay);
      b.value[0] = toMidMonth(bStartDay);
    }
  });

  return groups;
}

function isStartImprecise(item: DatedItem): boolean {
  const sources = item?.sources ?? [];
  if (sources.length === 0) return false;
  return sources.every((s) => !s?.from?.date);
}

function isEndImprecise(item: DatedItem): boolean {
  const sources = item?.sources ?? [];
  if (sources.length === 0) return false;
  return sources.every((s) => !s?.to?.date);
}

function toMidMonth(date: string): string {
  return moment(date).date(15).format('YYYY-MM-DD');
}

export interface DurationParts {
  years: number;
  months: number;
  days: number;
}

/**
 * Calendar-exact split of a span into years, months and days. `to` may be
 * nullish for an ongoing tenure, which is measured to today — the same reading
 * the gantt bars and the `dateDiff` pipe give an open range.
 *
 * Both ends are taken to their civil day first (`civilDay`) and measured in
 * UTC. The timestamps come from date-only ISO strings, so in local time a span
 * that crosses a DST change carries an hour of drift and loses a day off the
 * count — 27 юли 2009 — 13 март 2013 measured as "3 години, 7 месеца, 13 дни"
 * against the 14 the same range shows in the card heading; whole civil days
 * have no hours to drift. The `dateDiff` pipe does the same; the two are
 * printed side by side and have to agree.
 */
export function durationParts(from: string | number, to?: string | number | null): DurationParts {
  const start = moment.utc(civilDay(from));
  const end = moment.utc(civilDay(to ?? Date.now()));
  if (end.isBefore(start)) return durationParts(end.valueOf(), start.valueOf());

  const years = end.diff(start, 'years');
  start.add(years, 'years');

  const months = end.diff(start, 'months');
  start.add(months, 'months');

  const days = end.diff(start, 'days');

  return { years, months, days };
}

/**
 * The spelled-out form — "7 години, 11 месеца, 7 дни". Empty units are dropped;
 * a sub-day span still prints "0 дни" so the column is never blank.
 */
export function fullDuration({ years, months, days }: DurationParts): string {
  const parts: string[] = [];

  if (years > 0) parts.push(`${years} ${years !== 1 ? 'години' : 'година'}`);
  if (months > 0) parts.push(`${months} ${months !== 1 ? 'месеца' : 'месец'}`);
  if (days > 0) parts.push(`${days} ${days !== 1 ? 'дни' : 'ден'}`);

  return parts.length ? parts.join(', ') : '0 дни';
}

/**
 * The years and months alone — "7 години, 11 месеца" — for a list of
 * tenures, where the days are noise beside the dates printed with them; the
 * days are cut off, never rounded up, so the figure never claims a month not
 * served. A span under a month still prints its days, so it is never blank.
 */
export function monthsDuration({ years, months, days }: DurationParts): string {
  return years > 0 || months > 0 ? fullDuration({ years, months, days: 0 }) : fullDuration({ years, months, days });
}

/**
 * Adds spans through the calendar rather than in raw days: each span's own
 * y/m/d is walked onto a cursor, so months carry the way they do in the rows
 * the reader is adding up. Overlapping tenures are counted once per row — this
 * is the sum of the list, not the time covered by it.
 */
export function sumDurations(ranges: readonly (readonly [string | number, string | number | null | undefined])[]): DurationParts {
  const anchor = moment(0);
  const cursor = anchor.clone();

  for (const [from, to] of ranges) {
    const { years, months, days } = durationParts(from, to);
    cursor.add(years, 'years').add(months, 'months').add(days, 'days');
  }

  return durationParts(anchor.valueOf(), cursor.valueOf());
}

export function humanDateDiff(from: string | number, to: string | number, inDays = false): string {
  const startTimestamp = from;
  let endTimestamp = to;

  if (endTimestamp === null) {
    endTimestamp = new Date().getTime();
  }

  /* Whole civil days (`civilDay`): a civil-day epoch and a date string have to
     land on the same midnight, or the day count comes out short. */
  const startDate = moment.utc(civilDay(startTimestamp));
  const endDate = moment.utc(civilDay(endTimestamp));

  if (inDays) {
    return endDate.diff(startDate, 'days') + ' дни';
  }

  const years = endDate.diff(startDate, 'years');
  startDate.add(years, 'years');

  const months = endDate.diff(startDate, 'months');
  startDate.add(months, 'months');

  const days = endDate.diff(startDate, 'days');

  const parts = [];

  if (years > 0) {
    parts.push(`${years} ${years !== 1 ? 'години' : 'година'}`);
  }

  if (months > 0) {
    parts.push(`${months} ${months !== 1 ? 'месеца' : 'месец'}`);
  }

  if (days > 0) {
    parts.push(`${days} ${days !== 1 ? 'дни' : 'ден'}`);
  }

  return parts.join(', ');
}
