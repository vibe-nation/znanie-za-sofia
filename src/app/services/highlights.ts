/* The statements of public/data/highlights.json: short texts about the data,
   each a button that lights on the chart the bars it speaks of.
   A statement names its bars in two ways, which
   it may mix:

   - `bars`, one by one, as roles.json names a bar — its row, the item's name
     and the day it starts — so the same name in one row twice (the
     municipality held „Топлофикация София“ under a two-tier board both before
     2002 and after 2018) is told apart by the day;
   - `spans`, whole rows over a stretch of time: every bar of those rows that
     runs within the stretch for at least a day — a mayor's years, say, and
     everyone who sat on a board in them, without listing each tenure — or,
     with `starting`, only the bars that begin within it: the boards appointed
     in those years, not the ones they inherited.

   A statement about the figures names, in `lines`, the charts.json lines it
   speaks of and the stretch of each: its points in it are drawn out, and a
   line switched off is switched on. In `events`, the titles of the
   events.json events it speaks of, whose lines are lit as a pick's are; in
   `periods`, the id of the periods.json span it speaks of, whose band is
   lit as an open card lights it. A statement about a few days can set
   `zoom`, the window it opens the chart on, where they would otherwise be a
   hair's width. Its `sources`, in the site's `Source` shape, follow the
   text as numbered chips, as the sentences of the band's cards have them;
   a source with a `quote` shows it on hover, over the source's name.

   A statement that tells of two stretches in one sentence — the council
   electing one board until 2018 and another after — can give its text in
   `parts` in place of `text`: the plain words between, and the clauses that
   are statements of their own, each with an `id` and what it lights. Such a
   clause reads as a link in the card, and a press on it lights that clause
   alone; a press on the rest of the card lights what the statement as a
   whole names. A clause can instead name, in `source`, one of the
   statement's sources by its number: it reads as a link to it, the words
   themselves the way to what they report. */

import { Source } from '../models/source';
import { quoteTipHtml } from './quote-tip';

/** One bar a statement lights: the roles.json group, the item's `name` and its `value[0]`. */
export interface HighlightBar {
  readonly row: string;
  readonly name: string;
  readonly from: string;
}

/** Every bar of `rows` that overlaps `from`–`to` (ISO days; `to` null for today); with `starting`, only those that begin in it. */
export interface HighlightSpan {
  readonly rows: readonly string[];
  readonly from: string;
  readonly to: string | null;
  readonly starting?: boolean;
}

/** A charts.json line a statement shows, and the stretch of it drawn out: its points dated `from` to `to` (ISO days, both included; `to` null for the last). Without `from`, the line is shown and nothing on it drawn out. */
export interface HighlightLine {
  readonly id: string;
  readonly from?: string;
  readonly to?: string | null;
}

/** A statement and the bars and lines it lights. */
export interface Highlight {
  readonly id: string;
  /** When it happened, as the retrospective's rail says it over the statement: a year or a stretch of years („2010–2023“). */
  readonly when?: string;
  /** The statement's words; left out when `parts` gives them. */
  readonly text?: string;
  /** The words in pieces, in order, some of them statements of their own that light the chart apart from the whole. */
  readonly parts?: readonly HighlightPart[];
  readonly bars?: readonly HighlightBar[];
  readonly spans?: readonly HighlightSpan[];
  readonly lines?: readonly HighlightLine[];
  readonly events?: readonly string[];
  readonly periods?: readonly string[];
  readonly zoom?: { readonly from: string; readonly to: string };
  readonly sources?: readonly Source[];
  /** The statement is of the council's vote on the supervisory board (supervisory-board-vote.json): its card gets a button that opens that vote's card under the chain. */
  readonly vote?: boolean;
}

/**
 * A piece of a statement's text: plain words, or, with an `id`, a clause that
 * is a statement of its own, lighting the bars, lines and events it names as
 * a statement does. Its id is unique among the statements and their parts.
 * Or, with `source`, a link to the statement's source of that number, from
 * one, as its chip shows it. Or, with `strong`, words set in bold.
 */
export interface HighlightPart extends Pick<Highlight, 'bars' | 'spans' | 'lines' | 'events' | 'periods' | 'zoom'> {
  readonly text: string;
  readonly id?: string;
  readonly source?: number;
  /** Words set in bold: the names of the people and parties the statement speaks of, to be found at a glance. */
  readonly strong?: boolean;
}

/** A statement's words, whole: its `text`, or its parts run together. */
export const highlightText = ({ text, parts }: Highlight): string => text ?? (parts ?? []).map((part) => part.text).join('');

/** The statement of that id among those given, or one of their parts that is a statement of its own; null for none. */
export function findHighlight(highlights: readonly Highlight[], id: string): Highlight | null {
  for (const highlight of highlights) {
    if (highlight.id === id) return highlight;
    const part = highlight.parts?.find((candidate) => candidate.id === id);
    if (part) return { ...part, id };
  }
  return null;
}

/**
 * The sources the chips after a statement's text show: all but those a clause
 * of it links to already, whose words are the way to them. Each keeps its
 * number, which a clause names it by.
 */
export function chipRefs(highlight: Highlight): SourceRef[] {
  const linked = new Set((highlight.parts ?? []).map((part) => part.source));
  return highlightRefs(highlight).filter(({ no }) => !linked.has(no));
}

/** The source a part of the statement links to, as its chip has it; null for a part that links to none. */
export const partSource = (highlight: Highlight, { source }: HighlightPart): SourceRef | null =>
  source === undefined ? null : (highlightRefs(highlight).find(({ no }) => no === source) ?? null);

/** Whether the statement lit, by id, is this one or one of its parts. */
export const holdsHighlight = (highlight: Highlight, id: string | null): boolean =>
  id !== null && (highlight.id === id || !!highlight.parts?.some((part) => part.id === id));

/**
 * A source as a chip or a linked clause shows it: where the link goes, the
 * source's name, its number from one, and — for a source with a `quote` —
 * the tooltip of the passage over the name, built on hover.
 */
export interface SourceRef {
  href: string;
  label: string;
  no: number;
  tip?: () => string;
}

/** A text's sources as its chips take them: the link, its hover text and its number from one. */
export const sourceRefs = (sources: readonly Source[]): SourceRef[] =>
  sources.map((source, i) => {
    const label = sourceLabel(source);
    const { quote } = source;
    return { href: source.link[0], label, no: i + 1, ...(quote ? { tip: () => quoteTipHtml(quote, label) } : {}) };
  });

/** A statement's sources as the band's chips take them. */
export const highlightRefs = ({ sources = [] }: Highlight): SourceRef[] => sourceRefs(sources);

/** What a source's link says on hover: its title, then who published it and when. */
export function sourceLabel({ name, media, date }: Source): string {
  const day = date ? date.split('-').reverse().join('.') : '';
  const by = [media, day].filter(Boolean).join(', ');
  return by ? `${name} (${by})` : name;
}

/* Past any date a point can carry, for a stretch that runs to the line's end. */
const OPEN_END = '9999-12-31';

/** The stretches of lines the statement draws out, as the chart takes them. */
export const highlightStretches = ({ lines = [] }: Highlight): { lineId: string; from: string; to: string }[] =>
  lines.flatMap(({ id, from, to }) => (from === undefined ? [] : [{ lineId: id, from, to: to ?? OPEN_END }]));

/** What of a bar a statement reads: as `GanttContent` holds it, `from` and `to` in ms. */
export interface HighlightTarget {
  readonly id: string;
  readonly group: string;
  readonly from: number;
  readonly to: number;
}

/** The ids the chart gives the bars a statement names one by one (`GanttContent.id`), in its order. */
export const highlightBarIds = ({ bars = [] }: Highlight): string[] => bars.map(({ row, name, from }) => `${row}|${name}|${from}`);

/** The roles.json groups the statement's bars sit in, each once: the rows the filter has to show for them to be lit. */
export const highlightRows = ({ bars = [], spans = [] }: Highlight): string[] => [
  ...new Set([...bars.map(({ row }) => row), ...spans.flatMap(({ rows }) => rows)]),
];

/**
 * Whether the statement lights a bar. A bar lies in a span when the two share
 * more than a day's edge: a tenure that ends on the day the span starts — a
 * mayor handing over to the next — belongs to the one before, not to it.
 */
export function highlightMatcher(highlight: Highlight, now = Date.now()): (bar: HighlightTarget) => boolean {
  const ids = new Set(highlightBarIds(highlight));
  const spans = (highlight.spans ?? []).map(({ rows, from, to, starting = false }) => ({
    rows: new Set(rows),
    from: Date.parse(from),
    to: to === null ? now : Date.parse(to),
    starting,
  }));
  return (bar) =>
    ids.has(bar.id) || spans.some((span) => span.rows.has(bar.group) && bar.from < span.to && (span.starting ? bar.from >= span.from : bar.to > span.from));
}
