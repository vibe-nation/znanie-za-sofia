import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { VOTE_SIDE_COLORS } from '../../services/council-vote';
import {
  type BallotButton,
  ballotButtons,
  committeeCounts,
  type GroupPick,
  groupStretches,
  participation,
  withGroupRows,
} from '../../services/council-votes/councillor';
import { seatOf } from '../../services/council-votes/list';
import type { Ballot, Votes } from '../../services/council-votes/model';
import { inPeriod, type Period, profile } from '../../services/council-votes/stats';
import { type PersonIndex, councillorPhoto, initialsOf } from '../../services/person-photo';
import { type SegmentedOption, SegmentedComponent } from '../segmented/segmented.component';
import { SUBSTITUTE_NOTE } from '../votes-councillor-picker/votes-councillor-picker.component';

/** What a press in the view asks of the page's list; a key left out is left as it is. */
export interface CouncillorFilter {
  ballot?: Ballot | null;
  pick?: GroupPick | null;
  committee?: string | null;
}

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

const CONTESTED_OPTIONS: readonly SegmentedOption<boolean>[] = [
  { value: true, label: 'с разделен съвет' },
  { value: false, label: 'всички гласувания' },
];

/**
 * One councillor in the chosen period: who they are and in which groups they
 * sat; how often they voted, and how, in four buttons that are both counts
 * and filters of the page's list; with which groups they vote and how often
 * apart from each; their ballots by committee. Every count is of the verified
 * votes (`stats.profile`); every press asks the page to narrow its list
 * (`filter`), which keeps the one state of the list and hands back here what
 * is pressed (`ballot`, `pick`, `committee`). With no seat in the period,
 * nothing but the name and that there is nothing to show.
 */
@Component({
  selector: 'app-votes-councillor-view',
  imports: [RouterLink, SegmentedComponent],
  templateUrl: './votes-councillor-view.component.html',
  styleUrl: './votes-councillor-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VotesCouncillorViewComponent {
  readonly votes = input.required<Votes>();
  readonly period = input.required<Period>();
  /** Index into `file.members`. */
  readonly member = input.required<number>();
  /** The portraits by name (`indexPeople`); `null` until they have loaded. */
  readonly photos = input<PersonIndex | null>(null);
  /** What the list is narrowed to now, for the buttons to show which is pressed. */
  readonly ballot = input<Ballot | null>(null);
  readonly pick = input<GroupPick | null>(null);
  readonly committee = input<string | null>(null);
  /** The committee of the list was set here, by a row of „По комисии“: „← всички съветници“ lets go of it too. */
  readonly committeeFromView = input(false);

  readonly filter = output<CouncillorFilter>();

  protected readonly contestedOptions = CONTESTED_OPTIONS;
  protected readonly substituteNote = SUBSTITUTE_NOTE;

  /** „С кои групи гласува“ over the votes with a divided council (as the page's group tables), or over all. */
  protected readonly contestedOnly = signal(true);

  /** Back to all the councillors, and to a list not narrowed by a committee the reader chose in this view. */
  protected readonly backParams = computed(() => (this.committeeFromView() ? { savetnik: null, komisiya: null } : { savetnik: null }));

  private readonly of = computed(() => inPeriod(this.votes(), this.period()));

  protected readonly person = computed(() => {
    const { name, fullName } = this.votes().file.members[this.member()];
    const photos = this.photos();
    const photo = photos && fullName ? councillorPhoto(photos, { name, fullName }) : undefined;
    /* The substitute is the one member without three names: not a
       councillor of the lists, and so with no portrait. */
    return { name, photo, initials: initialsOf(name), substitute: !fullName };
  });

  /** They held a seat at some sitting of the period. */
  protected readonly seated = computed(() => {
    const votes = this.votes();
    const member = this.member();
    return this.of().some((vote) => seatOf(votes, vote, member) >= 0);
  });

  private readonly profile = computed(() => profile(this.votes(), this.of(), this.member(), this.contestedOnly()));

  protected readonly stretches = computed(() => groupStretches(this.votes().file, this.profile().groups));
  protected readonly anyUnsure = computed(() => this.stretches().some((s) => s.unsure));

  protected readonly participation = computed(() => participation(this.profile()));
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

  protected readonly groups = computed(() => withGroupRows(this.votes().file, this.profile()));
  /** Some group the councillor sat in for part of the period: its rows say so, and the line under the heading why. */
  protected readonly split = computed(() => this.groups().some((g) => g.tag !== null && g.tag !== 'своята група'));

  protected readonly committees = computed(() => this.profile().byCommittee.map((c) => ({ id: c.id, label: c.label, counts: committeeCounts(c.counts) })));

  protected color(button: BallotButton): string {
    return BALLOT_COLORS[button.ballot];
  }

  protected readonly declaredColor = DECLARED_COLOR;

  /** A second press lets go. */
  protected pressBallot(ballot: Ballot): void {
    this.filter.emit({ ballot: this.ballot() === ballot ? null : ballot });
  }

  protected isPicked(group: number, own: boolean, together: boolean): boolean {
    const pick = this.pick();
    return pick !== null && pick.group === group && pick.own === own && pick.together === together;
  }

  /** „заедно в N“, „различно в N“: the list keeps exactly those votes; a second press lets go. */
  protected pressPick(group: number, own: boolean, together: boolean): void {
    if (this.isPicked(group, own, together)) {
      this.filter.emit({ pick: null });
      return;
    }
    const row = this.profile().withGroups.find((g) => g.group === group && g.own === own);
    if (!row) return;
    const ids = new Set((together ? row.together : row.apart).map((v) => v.id));
    this.filter.emit({ pick: { group, own, together, ids } });
  }

  /* The votes a pressed count stood for are those of the other switch no
     more: the list lets them go with it. */
  protected setContested(contested: boolean): void {
    if (contested === this.contestedOnly()) return;
    this.contestedOnly.set(contested);
    if (this.pick()) this.filter.emit({ pick: null });
  }

  protected pressCommittee(id: string): void {
    this.filter.emit({ committee: this.committee() === id ? null : id });
  }
}
