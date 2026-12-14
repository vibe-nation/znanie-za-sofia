import type { Source } from '../../models';
import type { SeatGroup } from '../council-seats';
import type { VoteSide } from '../council-vote';
import type { PartyLogo } from '../party-logos';
import type { PersonPill } from '../person-pill';
import type { PartyTie } from './company-parties';
import type { EventLineStyle } from './event-styles';

/* The contract between the three places that touch a gantt bar: the builder
   (`buildGanttChart` in series.ts), the renderer (`renderItem`, same file) and
   the highlight and dimming helpers in utils.ts that rewrite two of its slots.
   ECharts hands `renderItem` a bar as a flat value tuple read by index, so an
   index wrong in one place corrupts the picture silently — hence a name for
   every slot here, and a tuple type that pins their order. */

/** Which of the four states a bar is in — `value[V.sel]`. Written by the
    helpers in utils.ts, read by `renderItem`. */
export const SEL_NONE = 0;
export const SEL_SELECTED = 1;
export const SEL_DIMMED = 2;
export const SEL_RELATED = 3;
export type SelState = typeof SEL_NONE | typeof SEL_SELECTED | typeof SEL_DIMMED | typeof SEL_RELATED;

/** The slots of a bar's value tuple, by name. */
export const V = {
  /** Row on the category axis: the group's first row plus the bar's lane. */
  lane: 0,
  /** Start, epoch ms — UTC midnight of the civil day. */
  from: 1,
  /** End, epoch ms; `Date.now()` for an ongoing tenure. */
  to: 2,
  /** The name painted inside the bar, encoded — see `encodeLabel`. */
  label: 3,
  /** `'mandate'` for the rest-of-term stripe; `'null'` for an ordinary bar. */
  type: 4,
  /** `'gantt'`, or `'markLine'` for the black-bordered variant. */
  style: 5,
  /** 1 while the tenure is ongoing, else 0. */
  ongoing: 6,
  /** One of the `SEL_` states. */
  sel: 7,
  /** The opacity a `SEL_DIMMED` bar is drawn at. */
  dim: 8,
  /** The letter a badged `status` puts in a white disc at the bar's start
      („В“ for a temporary appointment); '' for every other bar. */
  badge: 9,
} as const;

export type GanttValue = [
  lane: number,
  from: number,
  to: number,
  label: string,
  type: string,
  style: string,
  ongoing: 0 | 1,
  sel: SelState,
  dim: number,
  badge: string,
];

/* The label slot carries sentinels rather than the bare name: a missing name
   travels as the word `'null'` and a present one with an `@` on the end.
   They predate this module and are kept as they were; `decodeLabel` undoes
   both. */
export function encodeLabel(name: string | undefined): string {
  return name === undefined ? 'null' : `${name}@`;
}

export function decodeLabel(encoded: string): string {
  if (encoded === 'null') return '';
  return encoded.endsWith('@') ? encoded.slice(0, -1) : encoded;
}

/**
 * The fields the detail card reads, as the superset of what a bar and an
 * event line carry. One template serves both kinds, so everything only one of
 * them has is optional here; `GanttContent` and `EventContent` narrow it to
 * what each source actually provides.
 */
export interface DetailContent {
  /** The office-holder or the event's title — '' for a rest-of-term bar. */
  name: string;
  chart?: 'gantt';
  id?: string;
  /** The row's institution on the roles grid. */
  group?: string;
  /** The row's full office name when its label abbreviates the institution
      (`fullTitle` in roles.json) — the hover tip on the card's role line. */
  groupTitle?: string;
  title?: string;
  /** A badged bar's `status` (`временно`), shown beside the role in the
      tooltip and the card. Absent on every other bar. */
  status?: string;
  /** An event's day, ISO `YYYY-MM-DD`. */
  date?: string;
  from?: number;
  to?: number;
  period?: [number, number];
  type?: string;
  info?: string;
  description?: string;
  /** What `group` says in one line, for the tooltip and the card to set in two: the post,
      and under it the body it is in. */
  groupRows?: [post: string, body: string];
  /** The later names of the company `group` names, within the bar's post, a line
      each under it: „от 9 април 2009 г. – „ДКЦ VII – София“ ЕООД“. */
  groupRenamed?: string[];
  /** A few words on whose the bar is (a councillor's group), which the tooltip
      sets after the name; the card has them in `description`. */
  byline?: string;
  /** The byline stands in a row of its own under the name: an independent's,
      which says whose list they were elected on, is too long to follow it. */
  bylineBelow?: true;
  /** Of an independent, a row under the byline: the list they were elected on
      („Избрана от листата на БСП“). */
  bylineElected?: string;
  /** The logo the tooltip draws for the name (`name`) the byline begins with,
      or `bylineElected` ends with. */
  bylineLogo?: PartyLogo & { name: string };
  comment?: string;
  sources?: Source[];
  photo?: string;
  subtitle?: string;
  persons?: string[];
  personPills?: PersonPill[];
  lineStyle?: EventLineStyle;
  /** A point of a charts.json line: its value, unit, change on the point
      before and the line's colour — see `pointCard`. */
  reading?: { value: string; unit: string; change?: string; color: string };
  /** `false` on a bar of a row whose bars are bodies, not office-holders
      (`"people": false` in roles.json). Two such bars may share a name — the
      municipality owned the company twice, ГЕРБ led the council with 33 seats
      in two terms — and are still not one person's career: see `personOf`. */
  people?: false;
  /** The council's groups and their seats over the bar's stretch — only on
      the row of the largest group in Столичен общински съвет. */
  seats?: SeatGroup[];
  /** A charts.json line's id, which names its description in
      `public/data/metrics` — see `metric-description.ts`. */
  metric?: string;
  /** Short figures the card lists under the dates, label and value: a
      councillor's years and councils (`councillorFacts`). */
  facts?: { label: string; value: string }[];
  /** A councillor's mandate step by step: the list it was won on, then the
      independents or another council group the councillor moved to
      (`mandateSteps`). The card draws them in place of the status and the
      line of the list, which say the same in passing. */
  steps?: MandateStep[];
  /** The parties of someone who ran a municipal company (`company-parties.json`). */
  parties?: PartyTie[];
  /** Who put the person on the post — the management of a municipal company
      (`services/chart/companies.ts`), or of a council committee
      (`services/chart/committees.ts`). */
  election?: ElectionCard;
}

/** One step of a councillor's mandate: whom they sat for, from when. */
export interface MandateStep {
  kind: 'list' | 'group' | 'independent';
  /** The party's name, the group's, or „Независим“. */
  name: string;
  /** The colour of the party or the group; of the independents, the list's, which the card stripes in white as the bar is. */
  color: string;
  logo?: PartyLogo;
  /** What the step is: „Избран от листата „ВЪЗРАЖДАНЕ“ на изборите на 29
      октомври 2023 г.“, „Група в общинския съвет“; '' of the independents,
      whose name says it all. */
  note: string;
  /** Its days, „13 ноември 2023 г. — до днес“; '' for a list the councillor
      left on the day they took the oath, or a move whose day is not known. */
  when: string;
  /** How long, in years and months; '' where `when` is. */
  duration: string;
  /** Its part of the mandate, 0 to 1, for the card's strip; 0 for a list left
      on the first day, null where its days are not known. */
  share: number | null;
}

/** How someone came to a post: the council's decision and, where the council
    publishes its roll calls, who voted how. */
export interface ElectionCard {
  /** The decision's key in committees.json's `elections`, by which a question
      of „Познаваш ли СОС“ names the roll call it speaks of. */
  key?: string;
  /** „Решение № 340 от 11 юли 2024 г.“, where it is known. */
  decision?: string;
  link?: string;
  /** The protocol the roll call stands in. */
  voteLink?: string;
  /** What the vote was on, where that is not the post itself: for the tooltip. */
  onBoard?: true;
  /** What else there is to say: the board's own choice, a joint vote, no roll call. */
  notes: string[];
  /** The roll call, by side and group. */
  sides: VoteSide[];
}

/** What a gantt bar carries for the tooltip, the card and the selection logic. */
export interface GanttContent extends DetailContent {
  /** Unique per bar — group, name and start day — so a selection can be
      re-found by identity after the chart is rebuilt. */
  id: string;
  chart: 'gantt';
  group: string;
  period: [number, number];
  /** Epoch ms, UTC midnight of the civil day; `to` is `Date.now()` while ongoing. */
  from: number;
  to: number;
  info: string;
}

/** One data item of a gantt series, as `buildGanttChart` emits it and as
    `getOption()` hands it back. */
export interface GanttItem {
  content: GanttContent;
  name: string;
  value: GanttValue;
  itemStyle: { color: string };
}

/** What an event line carries — built by `buildMarkLineItems`. */
export interface EventContent extends DetailContent {
  date: string;
  lineStyle: EventLineStyle;
}
