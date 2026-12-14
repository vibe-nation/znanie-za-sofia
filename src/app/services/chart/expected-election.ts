import type { TimelineEvent } from '../../models';
import type { Term } from './councillors';
import { ELECTION_LABEL_GAP_PX, electionLabel } from '../expected-election';
import { buildMarkLineItems, eventLineTooltip } from './series';

/* A council sits four years from its first sitting. */
const TERM_YEARS = 4;

/** A council still to be elected: its name over the grid, as the councils of
    councillors.json have theirs, and the four years it is expected to sit. */
export interface ExpectedCouncil {
  name: string;
  value: [string, string];
}

const yearsOn = (day: string, years: number) => `${+day.slice(0, 4) + years}${day.slice(4)}`;

/**
 * The councils the expected elections will elect, as far as the charts draw
 * them: each takes over on the day the one before it is expected to end, the
 * running one first, and sits four years. Only those that take over before
 * the last of the elections, so the chart runs to the end of the council
 * that election ends, as the running council's runs a fortnight past the
 * next elections: with the elections of 2027 and 2031, the council of
 * 2027 – 2031 alone. None without a running council.
 */
export function expectedCouncils(running: Term | undefined, elections: readonly TimelineEvent[]): ExpectedCouncil[] {
  const end = running?.value[1];
  const last = elections.at(-1)?.date;
  if (!end || !last) return [];
  const councils: ExpectedCouncil[] = [];
  for (let from = end; from < last; from = yearsOn(from, TERM_YEARS)) {
    const to = yearsOn(from, TERM_YEARS);
    councils.push({ name: `${from.slice(0, 4)} – ${to.slice(0, 4)}`, value: [from, to] });
  }
  return councils;
}

/** The label of an expected council's name: paler than a sitting one's, as
    the stripes past today are paler than the bars, and clear of the word
    over the election before it. */
export const EXPECTED_COUNCIL_LABEL = { color: '#94a3b8', padding: [0, 0, 0, ELECTION_LABEL_GAP_PX] };

/**
 * The expected elections as a series of the council's charts: each event's
 * own dashed line down the grid, with a word over it, and the timeline's
 * tooltip; a press hands its content to the page, which opens the event's
 * card. Nothing to draw without an election.
 */
export function electionLineSeries(id: string, elections: readonly TimelineEvent[]): any {
  const items = buildMarkLineItems(elections.map((election) => ({ ...election, name: election.title })));
  return {
    id,
    type: 'custom',
    renderItem: () => null,
    data: [],
    /* Over the bars, so that a line stays whole where it crosses them and
       the hover finds it. */
    z: 4,
    markLine: {
      silent: false,
      symbol: 'none',
      animation: false,
      tooltip: eventLineTooltip(),
      emphasis: { lineStyle: { width: 2 } },
      data: items.map((item, i) => {
        const election = elections[i];
        /* An id of its own, so that a second press on the line closes its
           card, as a second press on a bar does. */
        item.content.id = `event|${election.date}|${election.title}`;
        return {
          ...item,
          label: electionLabel(item.lineStyle.color),
        };
      }),
    },
  };
}
