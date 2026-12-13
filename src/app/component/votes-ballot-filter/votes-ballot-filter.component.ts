import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { VOTE_SIDE_COLORS } from '../../services/council-vote';
import { type BallotButton, ballotButtons } from '../../services/council-votes/councillor';
import type { Ballot, Votes } from '../../services/council-votes/model';
import { inPeriod, type Period, profile } from '../../services/council-votes/stats';

/* The ballots said after the roll call have no colour of the roll call's: a
   grey that is not „Не гласува“'s. */
const DECLARED_COLOR = '#94a3b8';

/* A ballot's colour, by the ballot: the roll call's green, red, amber and grey (`council-vote.ts`). */
const BALLOT_COLORS: Readonly<Record<BallotButton['ballot'], string>> = {
  for: VOTE_SIDE_COLORS['За'],
  against: VOTE_SIDE_COLORS['Против'],
  abstain: VOTE_SIDE_COLORS['Въздържал се'],
  none: VOTE_SIDE_COLORS['Не гласува'],
};

/**
 * A councillor's ballots in the chosen period, over the list of their votes:
 * four buttons, each a count and a filter of the list, a fifth for the
 * ballots declared after the roll call where there are any, and a strip of
 * the same counts as shares. They narrow the list and nothing else: the
 * councillor's view above (its groups, its committees) stays over all their
 * ballots. With a category chosen in the list, they count within it. Every count is of the verified votes (`stats.profile`), so with no
 * other filter a pressed button leaves as many rows as it says.
 */
@Component({
  selector: 'app-votes-ballot-filter',
  templateUrl: './votes-ballot-filter.component.html',
  styleUrl: './votes-ballot-filter.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VotesBallotFilterComponent {
  readonly votes = input.required<Votes>();
  readonly period = input.required<Period>();
  /** Index into `file.members`. */
  readonly member = input.required<number>();
  /** The ballot the list is narrowed to now, for the buttons to show which is pressed. */
  readonly ballot = input<Ballot | null>(null);
  /**
   * The category the list is narrowed to (an index of `Votes.categories`), or
   * `null`: the counts are then of the votes in it alone, so that they answer
   * what the reader asks by choosing one („how did they vote on the sales of
   * municipal property“), and a pressed count still leaves as many rows as
   * it says.
   */
  readonly category = input<number | null>(null);

  /** A press: the ballot to narrow the list to, or `null` to let go. */
  readonly ballotChange = output<Ballot | null>();

  /* The ballots alone: no comparison with the groups, which `profile` makes
     only over the contested votes when asked to; `false` keeps it over all,
     as it is never read here. */
  private readonly profile = computed(() => {
    const category = this.category();
    const of = inPeriod(this.votes(), this.period());
    return profile(this.votes(), category === null ? of : of.filter((vote) => vote.tags.includes(category)), this.member(), false);
  });

  protected readonly ballots = computed(() => ballotButtons(this.profile()));

  /** The strip under the buttons: the same counts as shares of the verified votes of their sittings; nothing of nothing. */
  protected readonly strip = computed(() => {
    const total = this.profile().seatVotes;
    if (total === 0) return [];
    const { buttons, declared } = this.ballots();
    return [
      ...buttons.map((b) => ({ key: b.ballot, color: this.color(b), share: (100 * b.count) / total })),
      { key: 'declared', color: DECLARED_COLOR, share: (100 * declared) / total },
    ].filter((s) => s.share > 0);
  });

  protected readonly declaredColor = DECLARED_COLOR;

  protected color(button: BallotButton): string {
    return BALLOT_COLORS[button.ballot];
  }

  /** A second press lets go. */
  protected press(ballot: Ballot): void {
    this.ballotChange.emit(this.ballot() === ballot ? null : ballot);
  }
}
