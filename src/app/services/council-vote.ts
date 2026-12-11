import { initialsOf } from './person-photo';

/* public/data/supervisory-board-vote.json: the roll call of the Столичен
   общински съвет on the decision that put today's supervisory board of
   „Топлофикация София“ in place — every councillor who held a seat that day,
   how they voted and the group they sat in. Taken from the session's
   protocol (the `sos-votes` skill), not from the council's own data, which
   it does not publish in any other form. The portraits are the council's
   own, kept apart from persons.json: councillors share names with people of
   the timeline, and a wrong face would be worse than none. */

/** How one councillor voted, as the protocol writes it; „Не гласува“ for a seat with no ballot. */
export type Ballot = 'За' | 'Против' | 'Въздържал се' | 'Не гласува';

export interface CouncilVote {
  /** The decision, by number and body. */
  decision: string;
  /** ISO day of the session. */
  date: string;
  /** The report put to the vote, by its number. */
  report: string;
  /** The rest of what was put to the vote: who brought the report and what it decides, read on from `report`. */
  subject: string;
  /** The protocol, opened at the page of the vote. */
  link: string;
  /** The protocol's page or pages the vote and its roll call stand on. */
  page: string;
  /** The colour of each group, as the councillors' chart paints its list. */
  colors?: Record<string, string>;
  /** The councillors who brought the report to the vote, by `votes[].name`. */
  proposedBy?: string[];
  /** `party` is the group sat in on the day; `electedWith` the list an independent won the seat on. */
  votes: { name: string; vote: Ballot; party: string; photo?: string; electedWith?: string }[];
}

/** A councillor as the card draws them: the portrait, or the initials in its place. */
export interface Voter {
  name: string;
  photo?: string;
  initials: string;
  /** For an independent: the list the seat was won on. */
  electedWith?: string;
}

/** One group's councillors on one side of the vote. */
export interface PartyBallots {
  party: string;
  color: string;
  people: Voter[];
  /** How many the group is, over all sides of the vote: „7/9“ says the group split. */
  of: number;
}

/** One side of the vote: how many took it, by group. */
export interface VoteSide {
  vote: Ballot;
  count: number;
  parties: PartyBallots[];
}

/** A councillor who brought the report, with the group they sat in. */
export interface Proposer extends Voter {
  party: string;
}

/** Who brought the report to the vote, in the file's order; a name not among the ballots is left out. */
export function proposers(vote: CouncilVote): Proposer[] {
  return (vote.proposedBy ?? []).flatMap((name) => {
    const ballot = vote.votes.find((candidate) => candidate.name === name);
    if (!ballot) return [];
    const { party, photo, electedWith } = ballot;
    return [{ name, party, initials: initialsOf(name), ...(photo ? { photo } : {}), ...(electedWith ? { electedWith } : {}) }];
  });
}

/* The sides of a vote have colours of their own, apart from the groups': in
   the tooltip and the card the strip says how the vote went, the squares who
   the groups are. */
export const VOTE_SIDE_COLORS: Record<Ballot, string> = { За: '#16a34a', Против: '#dc2626', 'Въздържал се': '#d97706', 'Не гласува': '#d1d5db' };
/* The same, dark enough to read as text: the heads of the sides. */
export const VOTE_SIDE_INK: Record<Ballot, string> = { За: '#15803d', Против: '#b91c1c', 'Въздържал се': '#b45309', 'Не гласува': '#6b7280' };

const NO_COLOR = '#9ca3af';
const SIDES: readonly Ballot[] = ['За', 'Против', 'Въздържал се', 'Не гласува'];

/**
 * The vote by side — for, against, abstained, did not vote, in that order and
 * only the sides someone took — and within a side by group, the larger group
 * first, names in alphabetical order: how the council itself reads a roll
 * call, by who carried it. A group the file gives no colour is grey.
 */
export function voteSides(vote: Pick<CouncilVote, 'votes' | 'colors'>): VoteSide[] {
  const sizes = new Map<string, number>();
  for (const { party } of vote.votes) sizes.set(party, (sizes.get(party) ?? 0) + 1);
  return SIDES.flatMap((side) => {
    const ballots = vote.votes.filter((ballot) => ballot.vote === side);
    if (!ballots.length) return [];
    const byParty = new Map<string, Voter[]>();
    for (const { name, party, photo, electedWith } of ballots) {
      byParty.set(party, [
        ...(byParty.get(party) ?? []),
        { name, initials: initialsOf(name), ...(photo ? { photo } : {}), ...(electedWith ? { electedWith } : {}) },
      ]);
    }
    const parties = [...byParty]
      .map(([party, people]) => ({
        party,
        color: vote.colors?.[party] ?? NO_COLOR,
        people: people.sort((a, b) => a.name.localeCompare(b.name, 'bg')),
        of: sizes.get(party) ?? people.length,
      }))
      .sort((a, b) => b.people.length - a.people.length || a.party.localeCompare(b.party, 'bg'));
    return [{ vote: side, count: ballots.length, parties }];
  });
}
