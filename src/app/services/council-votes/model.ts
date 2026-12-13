/* public/data/council-votes.json: every roll-call vote of the Столичен общински
   съвет in the running term, in the compact form `sos-votes`' `site.py` writes
   (some 140 000 ballots, one character each). `decode` turns it into votes the
   page computes from.

   One rule binds everything built on this file: only verified votes enter a
   number, and nothing uncertain is shown as certain. `decode` therefore filters
   nothing: it marks (`Vote.verified`, `Seat.unsure`) and leaves the deciding to
   the statistics, so that a number can always say what it left out. */

/** How one seat voted. `declared` and `corrected` are ballots the councillor said afterwards, not recorded ones. */
export type Ballot = 'for' | 'against' | 'abstain' | 'none' | 'declared' | 'corrected';

/** The chair's own word on the outcome; `no-quorum` is a sitting that took no decision for want of one. */
export type Result = 'passed' | 'failed' | 'unread' | 'no-quorum';

/**
 * Why a vote is not verified: the file leaves a verified vote with none.
 * `opinion-vote`: the leading committee's opinion against the report was put
 * to the vote, not the report, so „за“ was a ballot against the report.
 */
export type Reason = 'count-mismatch' | 'count-unread' | 'outcome-unread' | 'opinion-vote' | 'no-quorum';

/** The letter of a ballot the file gives for a councillor's own declaration. */
type Letter = 'f' | 'a' | 's';

export interface VotesFileGroup {
  name: string;
  color: string;
}

export interface VotesFileMember {
  /** As the protocols write it. */
  name: string;
  /** Left out for Антон Бранков: a substitute, who is not in councillors.json, which is where the full names come from. */
  fullName?: string;
  /** `personSlug` of `name`, for the link to the councillor's page. */
  slug: string;
}

export interface VotesFileSession {
  id: string;
  no: number;
  /** ISO day. */
  date: string;
  protocol: string;
  /** The protocol is a scan, read by character recognition. */
  scanned: boolean;
  /** `[member, group]`, or `[member, group, 1]` when the group of the seat rests on no dated source. */
  seats: ([number, number] | [number, number, 1])[];
}

export interface VotesFilePoint {
  /** Index into `sessions`. */
  session: number;
  /** The number on the agenda; left out where the protocol's heading of the point did not read. */
  no?: number;
  subject?: string;
  heading?: string;
  /** Id of `committees`: the committee that led the report, only where it was recognised. */
  committee?: string;
  /** The protocol's words that name it. */
  committeeQuote?: string;
  /**
   * Indices of `categories`: the most specific node of each tree the point
   * is in (a point in a node is in its ancestors too). Left out for a point
   * no rule labels.
   */
  tags?: number[];
}

/**
 * A node of the tree of categories the points are sorted by (`categories.py`
 * of the `sos-votes` skill): by subject, by kind of decision, by who
 * submitted the report, by district, by company. The list is in pre-order, a
 * parent before its children.
 */
export interface VotesFileCategory {
  /** Latin, lower case: the node's name in the address (`?kategoriya=`), the same from run to run. */
  id: string;
  label: string;
  /** Index into the same list; left out for the five roots. */
  parent?: number;
}

export interface VotesFileDeclared {
  /** Index into `members`. */
  member: number;
  vote: Letter;
  /** What the councillor said their recorded ballot was, where they said it. */
  was?: Letter;
  /** On a `c` seat: the side the roll call itself recorded. */
  recorded?: Letter;
  quote: string;
}

export interface VotesFileVote {
  id: string;
  /** Index into `points`. */
  point: number;
  kind: 'main' | 'revote' | 'disputed' | 'other';
  motion?: string;
  outcome: string;
  result: Result;
  /** What the chair read out: for, against, abstained; `null` for a count that was not read. */
  announced: (number | null)[];
  /** The roll call as recorded: for, against, abstained. */
  counted: number[];
  reasons?: Reason[];
  /** The page of the PDF file. */
  page: number;
  /** The number printed on the page, left out where it is the same. */
  printedPage?: number;
  quote: string;
  /** One character a seat of the session, in the order of `seats`: f, a, s, -, d or c. */
  ballots: string;
  declared?: VotesFileDeclared[];
  notes?: string[];
}

/** What `stats.summarize` says of the verified votes of a year (or `all`): the numbers the page has to give too. */
export interface VotesFileCheck {
  votes: number;
  contested: number;
  failed: number;
  cohesion: Record<string, number>;
  /** `'A|B'` to `[share, votes]`. */
  agreement: Record<string, [number, number]>;
}

export interface VotesFile {
  description: string;
  from: { no: number; date: string };
  asOf: { no: number; date: string };
  protocols: number;
  /** Largest first, by seats at the last session. */
  groups: VotesFileGroup[];
  committees: { id: string; label: string }[];
  /** Optional: `site.py` has written it since December 2026, and a file without it has no categories to choose. */
  categories?: VotesFileCategory[];
  members: VotesFileMember[];
  sessions: VotesFileSession[];
  points: VotesFilePoint[];
  votes: VotesFileVote[];
  audit: {
    votes: number;
    verified: number;
    reasons: Partial<Record<Reason, number>>;
    declared: number;
    scanned: number;
    /**
     * Votes the protocols print with a numbered roll call under a result line
     * the reading does not recognise, which the file therefore does not have.
     * Optional: `site.py` has written it since December 2026.
     */
    missed?: number;
    /** A sample checked against the PDF files: the day, how many votes, how many protocols. */
    checkedByHand: { date: string; votes: number; protocols: number } | null;
  };
  check: Record<string, VotesFileCheck>;
}

/** A seat of a session. `unsure`: its group rests on no dated source, so its ballots count nowhere. */
export interface Seat {
  member: number;
  group: number;
  unsure: boolean;
}

export interface Vote {
  id: string;
  date: string;
  year: string;
  session: number;
  point: number;
  kind: 'main' | 'revote' | 'disputed' | 'other';
  motion?: string;
  outcome: string;
  result: Result;
  announced: readonly (number | null)[];
  counted: readonly number[];
  verified: boolean;
  reasons: readonly Reason[];
  scanned: boolean;
  contested: boolean;
  page: number;
  printedPage?: number;
  quote: string;
  seats: readonly Seat[];
  /** By seat, in the order of `seats`. */
  ballots: readonly Ballot[];
  /** `recorded`: on a corrected seat, the side the roll call recorded. */
  declared: readonly { member: number; vote: Ballot; was?: Ballot; recorded?: Ballot; quote: string }[];
  notes: readonly string[];
  committee?: string;
  /**
   * Every category the vote's point is in, as indices of `Votes.categories`:
   * the point's own nodes and all their ancestors, each once. The categories
   * are of the point, so the votes of one point share the list.
   */
  tags: readonly number[];
}

export interface Votes {
  file: VotesFile;
  votes: readonly Vote[];
  /** Index into `file.members` by the slug of the councillor's page. */
  memberBySlug: ReadonlyMap<string, number>;
  /** The file's tree of categories; empty for a file without one. */
  categories: readonly VotesFileCategory[];
  /** Index into `categories` by a node's id. */
  categoryById: ReadonlyMap<string, number>;
}

const BALLOT_OF: Readonly<Record<string, Ballot>> = {
  f: 'for',
  a: 'against',
  s: 'abstain',
  '-': 'none',
  d: 'declared',
  c: 'corrected',
};

const DECLARED_OF: Readonly<Record<Letter, Ballot>> = { f: 'for', a: 'against', s: 'abstain' };

/**
 * The minority (the smaller of „за“ and „против“ plus „въздържали се“) is at
 * least a fifth of the votes cast, or the motion failed. Counted in integers,
 * as `is_contested` of `stats.py` does, so the two cannot part at exactly a
 * fifth. A vote whose result was not read, or that took no decision, is not
 * contested: there is no outcome to dispute.
 */
export function isContested(counted: readonly number[], result: Result): boolean {
  if (result === 'failed') return true;
  if (result !== 'passed') return false;
  const [forVotes, against, abstain] = counted;
  const cast = forVotes + against + abstain;
  const minority = Math.min(forVotes, against + abstain);
  return cast > 0 && 5 * minority >= cast;
}

function seatsOf(session: VotesFileSession): Seat[] {
  return session.seats.map(([member, group, unsure]) => ({ member, group, unsure: unsure === 1 }));
}

function decodeBallots(vote: VotesFileVote, seats: number): Ballot[] {
  if (vote.ballots.length !== seats) {
    throw new Error(`council-votes.json: vote ${vote.id} has ${vote.ballots.length} ballots for ${seats} seats`);
  }
  return Array.from(vote.ballots, (letter) => {
    const ballot = BALLOT_OF[letter];
    if (!ballot) throw new Error(`council-votes.json: vote ${vote.id} has an unknown ballot "${letter}"`);
    return ballot;
  });
}

/**
 * Decodes the file into votes. Nothing is dropped: an unverified vote is kept
 * and says why, as a seat of an unsure group is kept and says so. A session's
 * seats are built once and shared by its votes (3 000 votes on 70 sessions).
 */
export function decode(file: VotesFile): Votes {
  const seatsBySession = new Map<number, readonly Seat[]>();
  const categories = file.categories ?? [];
  /* A point's nodes with their ancestors, built once a point: the reader
     chooses a branch, and a point under a leaf of it is in the branch. */
  const tagsByPoint = file.points.map((point): readonly number[] => {
    const all = new Set<number>();
    for (const tag of point.tags ?? []) {
      for (let at: number | undefined = tag; at !== undefined && categories[at] && !all.has(at); at = categories[at].parent) all.add(at);
    }
    return [...all];
  });
  const votes = file.votes.map((v): Vote => {
    const point = file.points[v.point];
    const sessionIndex = point.session;
    const session = file.sessions[sessionIndex];
    let seats = seatsBySession.get(sessionIndex);
    if (!seats) {
      seats = seatsOf(session);
      seatsBySession.set(sessionIndex, seats);
    }
    const reasons = v.reasons ?? [];
    return {
      id: v.id,
      date: session.date,
      year: session.date.slice(0, 4),
      session: sessionIndex,
      point: v.point,
      kind: v.kind,
      motion: v.motion,
      outcome: v.outcome,
      result: v.result,
      announced: v.announced,
      counted: v.counted,
      verified: reasons.length === 0,
      reasons,
      scanned: session.scanned,
      contested: isContested(v.counted, v.result),
      page: v.page,
      printedPage: v.printedPage,
      quote: v.quote,
      seats,
      ballots: decodeBallots(v, seats.length),
      declared: (v.declared ?? []).map((d) => ({
        member: d.member,
        vote: DECLARED_OF[d.vote],
        ...(d.was ? { was: DECLARED_OF[d.was] } : {}),
        ...(d.recorded ? { recorded: DECLARED_OF[d.recorded] } : {}),
        quote: d.quote,
      })),
      notes: v.notes ?? [],
      committee: point.committee,
      tags: tagsByPoint[v.point],
    };
  });
  const memberBySlug = new Map(file.members.map((m, i) => [m.slug, i]));
  const categoryById = new Map(categories.map((c, i) => [c.id, i]));
  return { file, votes, memberBySlug, categories, categoryById };
}
