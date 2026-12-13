import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { Vote, Votes } from '../../services/council-votes/model';
import {
  type CardGroup,
  type CardSide,
  cardSides,
  countsLabel,
  kindLabel,
  pointTitle,
  reasonTexts,
  reference,
  voteResultLabel,
  SCANNED_NOTE,
  sittingLabel,
} from '../../services/council-votes/list';
import { type Ballot as SideName, VOTE_SIDE_COLORS, VOTE_SIDE_INK } from '../../services/council-vote';

/* The sides in the words of `council-vote.ts`, whose colours they take: the
   same green, red and amber as the card of the supervisory board's vote. */
const SIDE_NAME: Readonly<Record<CardSide['ballot'], SideName>> = {
  for: 'За',
  against: 'Против',
  abstain: 'Въздържал се',
  none: 'Не гласува',
};

/** Said on a name whose seat's group rests on no dated source. */
export const UNSURE_TITLE = 'Групата на това място не е потвърдена с датиран източник';

/* The same, as a line under the sides: a `title` reaches neither a finger nor
   the keyboard, and the „?“ must not be left for the reader to guess. */
const UNSURE_NOTE = `? ${UNSURE_TITLE}.`;

/**
 * The card of one vote, in the page's side panel: where and what was voted
 * on, how the roll call went and with what outcome, then everyone on each
 * side by group, the ballots declared after the roll call with the
 * protocol's words, and the place in the protocol to check it all against.
 * An unverified vote says why at the top, where it cannot be missed; the
 * chairman's words on the outcome, which every „ПРИЕТО“ rests on, stand whole
 * above the place in the protocol, so that the reader can judge them too.
 * A councillor's name is a button: it shows their votes (`member`). The
 * heading takes the focus when the page moves it there (`tabindex="-1"`).
 */
@Component({
  selector: 'app-votes-card',
  templateUrl: './votes-card.component.html',
  styleUrl: './votes-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VotesCardComponent {
  readonly votes = input.required<Votes>();
  readonly vote = input.required<Vote>();

  /** Index into `file.members`: a councillor's name was pressed. */
  readonly member = output<number>();

  protected readonly unsureTitle = UNSURE_TITLE;
  protected readonly unsureNote = UNSURE_NOTE;
  protected readonly scannedNote = SCANNED_NOTE;

  protected readonly head = computed(() => {
    const votes = this.votes();
    const vote = this.vote();
    const point = votes.file.points[vote.point];
    const committee = point.committee ? votes.file.committees.find((c) => c.id === point.committee) : undefined;
    const none = vote.ballots.filter((b) => b === 'none').length;
    return {
      where: sittingLabel(votes, vote),
      ...pointTitle(votes, vote),
      kind: kindLabel(vote.kind),
      committee: committee?.label ?? null,
      committeeQuote: committee ? (point.committeeQuote ?? null) : null,
      counts: `${countsLabel(vote)} · ${none} не гласува`,
      result: voteResultLabel(vote),
      reasons: reasonTexts(vote),
    };
  });

  protected readonly card = computed(() => cardSides(this.votes(), this.vote()));

  /** Some name on the card carries the „?“ of an unsure seat: the line under the sides says what it means. */
  protected readonly anyUnsure = computed(() => {
    const card = this.card();
    return card.declared.some((d) => d.unsure) || card.sides.some((side) => side.groups.some((g) => g.members.some((m) => m.unsure)));
  });

  /** Some ballot under „Заявили след гласуването“ was recorded by the roll call too, on a side the file does not give. */
  protected readonly declaredRecorded = computed(() => this.card().declared.some((d) => d.recorded));

  protected readonly reference = computed(() => reference(this.votes(), this.vote()));

  protected sideColor(side: CardSide): string {
    return VOTE_SIDE_COLORS[SIDE_NAME[side.ballot]];
  }

  protected sideInk(side: CardSide): string {
    return VOTE_SIDE_INK[SIDE_NAME[side.ballot]];
  }

  /** The protocol's words of the corrected ballots of a group, each once: one sentence often names several. */
  protected quotesOf(group: CardGroup): string[] {
    return [...new Set(group.members.flatMap((m) => (m.quote ? [m.quote] : [])))];
  }
}
