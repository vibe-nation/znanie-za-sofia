import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import type { Vote, Votes } from '../../services/council-votes/model';
import {
  ballotLabel,
  countsLabel,
  dayLabel,
  groupPosition,
  kindLabel,
  pointTitle,
  positionLabel,
  reasonTexts,
  resultLabel,
  seatOf,
} from '../../services/council-votes/list';
import { VOTE_SIDE_INK } from '../../services/council-vote';

/** How many rows a press of „Покажи още“ adds: a page of the list. */
const PAGE = 50;

/* The ink of a ballot in a row, the same as the card's heads of the sides; a
   declared or corrected ballot is in none of them, and stays in plain ink. */
const BALLOT_INK: Partial<Record<Vote['ballots'][number], string>> = {
  for: VOTE_SIDE_INK['За'],
  against: VOTE_SIDE_INK['Против'],
  abstain: VOTE_SIDE_INK['Въздържал се'],
  none: VOTE_SIDE_INK['Не гласува'],
};

/** A row of the list, worked out once for the rows shown. */
interface Row {
  vote: Vote;
  day: string;
  session: number;
  point: number;
  title: string;
  heading?: string;
  kind: string;
  counts: string;
  result: string;
  /** Why the vote is not verified; empty for a verified one. */
  reasons: string[];
  /** With a councillor chosen: their ballot, and their group's position where it has one. */
  mine?: { ballot: string; ink: string | null; group: string | null };
}

/**
 * The votes the page's filters keep (`filterVotes`), the newest first, a page
 * of 50 at a time. A row says what was voted on, how and with what outcome,
 * and marks an unverified vote with its reason and a vote of a scanned
 * protocol, on the row itself, so that no reader takes either for more than
 * it is. With a councillor chosen, each row adds their ballot and the
 * position of the group they sat in that day. A press on a row opens its card.
 */
@Component({
  selector: 'app-votes-list',
  templateUrl: './votes-list.component.html',
  styleUrl: './votes-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VotesListComponent {
  readonly votes = input.required<Votes>();
  readonly rows = input.required<readonly Vote[]>();
  /** Index into `file.members`: the councillor whose ballots the rows add. */
  readonly member = input<number | null>(null);
  /** The id of the vote whose card is open, marked in the list. */
  readonly selected = input<string | null>(null);

  readonly picked = output<Vote>();

  /** How many rows are shown: a page, back to one whenever the rows change. */
  protected readonly limit = linkedSignal({ source: this.rows, computation: () => PAGE });

  protected readonly shown = computed(() => {
    const votes = this.votes();
    const member = this.member();
    return this.rows()
      .slice(0, this.limit())
      .map((vote) => this.row(votes, vote, member));
  });

  protected readonly more = computed(() => Math.max(0, this.rows().length - this.limit()));

  protected showMore(): void {
    this.limit.update((n) => n + PAGE);
  }

  private row(votes: Votes, vote: Vote, member: number | null): Row {
    const session = votes.file.sessions[vote.session];
    const { title, heading } = pointTitle(votes, vote);
    const row: Row = {
      vote,
      day: dayLabel(vote.date),
      session: session.no,
      point: votes.file.points[vote.point].no,
      title,
      ...(heading ? { heading } : {}),
      kind: kindLabel(vote.kind),
      counts: countsLabel(vote),
      result: resultLabel(vote.result),
      reasons: reasonTexts(vote),
    };
    if (member !== null) {
      const seat = seatOf(votes, vote, member);
      if (seat >= 0) {
        const { group } = vote.seats[seat];
        const position = groupPosition(votes, vote, group);
        row.mine = {
          ballot: ballotLabel(vote, seat),
          ink: BALLOT_INK[vote.ballots[seat]] ?? null,
          group: position ? `групата ${votes.file.groups[group].name}: ${positionLabel(position).toLocaleLowerCase('bg')}` : null,
        };
      }
    }
    return row;
  }
}
