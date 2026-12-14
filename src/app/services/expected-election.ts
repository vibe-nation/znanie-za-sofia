import type { TimelineEvent } from '../models';

/* Apart from the line the charts draw (`chart/expected-election.ts`), so that
   the council's page can pick the election without taking the charts' code
   into its first download. */

/* The title events.json gives the regular local elections still to come: the
   timeline draws them as dashed lines past today, and so do the council's
   charts. */
export const EXPECTED_ELECTIONS_TITLE = 'Очаквани местни избори';

/** The local elections events.json expects that are still to come on `today`
    (an ISO day), the earliest first: the next ones and the ones after them,
    as on the timeline. Each event is kept whole: its description, comment and
    sources make the card, as on the timeline. */
export function upcomingElections(events: readonly TimelineEvent[] | null | undefined, today: string): TimelineEvent[] {
  return (events ?? []).filter((e) => e.title === EXPECTED_ELECTIONS_TITLE && e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
}

/* The room between the word over an election's line, which ends at the line,
   and the name of the council it elects on the council's charts, which
   begins a fortnight later: on a narrow chart the two days are a pixel
   apart. */
export const ELECTION_LABEL_GAP_PX = 4;

/** The word over an expected election's line, on the timeline and on the
    council's charts alike: „Избори“ in the line's colour, over the grid's top
    edge, leftwards from the line, as on its right the axis ends or the
    council it elects takes over. The tooltip and the card say the rest. */
export function electionLabel(color: string) {
  return {
    show: true,
    /* The y axis runs top-down, so the line's start is the top. */
    position: 'start',
    distance: 4,
    align: 'right',
    fontFamily: 'Sofia Sans',
    fontSize: 12,
    fontWeight: 700,
    color,
    padding: [0, ELECTION_LABEL_GAP_PX, 0, 0],
    formatter: 'Избори',
  };
}
