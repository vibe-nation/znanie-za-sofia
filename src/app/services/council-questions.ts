/* The questions of „Познаваш ли СОС“ on the council's page: each a short
   question with its answer, and the part of the page the answer lights while
   it is shown. A question names what it speaks of in up to four ways, which it
   may mix:

   - `councillors`, the councillors of councillors.json by their three names
     (and, where a name sat in more than one term, the `term`);
   - `chip`, a chip of the council's groups, by id;
   - `posts`, the posts of committees.json that the committees' chart lights;
   - `ballots`, a claim about how the council voted on a decision, checked
     against the roll call it names.

   The answer is given in `text`, or in `parts` in place of it: the plain
   words between, and the clauses that are links of their own, each with an
   `id` and what it lights, as a retrospective statement's parts are. A
   clause can instead name, in `source`, one of the question's sources by its
   number, or, with `card`, open the card of a committee's chair or
   vice-chair; with `strong` its words are set in bold.

   This file imports nothing of the charts: the page loads it in its first
   download, before their code. */

import { Source } from '../models/source';

/** A councillor of councillors.json by the three names, and the term where the name sat in more than one. */
export interface CouncillorTarget {
  readonly fullName: string;
  readonly term?: string;
}

/** A chip of the council's groups, by id; `term` where the id is not enough. */
export interface ChipTarget {
  readonly id: string;
  readonly term?: string;
}

/** Posts of committees.json to light: by committee, role and person, or by the body they sit in, over a stretch (`to` null for today); `only` lights these and no others. */
export interface PostTarget {
  readonly committee?: string;
  readonly role?: 'chair' | 'vice' | 'member';
  readonly fullName?: string;
  readonly body?: string;
  readonly from?: string;
  readonly to?: string | null;
  readonly only?: true;
}

/** The card of one chair or vice-chair of a committee, which a clause opens. */
export interface CardTarget {
  readonly committee: string;
  readonly role: 'chair' | 'vice';
  readonly fullName: string;
}

/** A claim about a roll call: on decision `election`, `names` voted `vote` (`count` of them, where the claim is a number). */
export interface BallotsClaim {
  readonly election: string;
  readonly vote: string;
  readonly names: readonly string[];
  readonly count?: number;
}

/** What a question, or a clause of its answer, lights. */
export interface QuestionLights {
  readonly councillors?: readonly CouncillorTarget[];
  readonly chip?: ChipTarget;
  readonly posts?: readonly PostTarget[];
  readonly ballots?: BallotsClaim;
}

/** A piece of an answer: plain words, or, with an `id`, a clause that lights what it names apart from the whole; `source` links to one of the question's sources by its number from one, `card` opens a card, `strong` sets the words in bold. */
export interface QuestionPart extends QuestionLights {
  readonly text: string;
  readonly id?: string;
  readonly source?: number;
  readonly strong?: boolean;
  readonly card?: CardTarget;
}

/** A question, its answer and what the answer lights. */
export interface CouncilQuestion extends QuestionLights {
  readonly id: string;
  readonly question: string;
  /** The answer's words; left out when `parts` gives them. */
  readonly text?: string;
  readonly parts?: readonly QuestionPart[];
  readonly sources: readonly Source[];
}

/** An answer's words, whole: its `text`, or its parts run together. */
export const answerText = ({ text, parts }: CouncilQuestion): string => text ?? (parts ?? []).map((part) => part.text).join('');

/** What the question of that id lights, or the clause of that id; null for an unknown id and for none lit. */
export function findLights(questions: readonly CouncilQuestion[], id: string | null): QuestionLights | null {
  if (id === null) return null;
  for (const question of questions) {
    if (question.id === id) return question;
    const part = question.parts?.find((candidate) => candidate.id === id);
    if (part) return part;
  }
  return null;
}

/** The question that is the id, or holds a clause of that id; null for none. */
export function questionOf(questions: readonly CouncilQuestion[], id: string | null): CouncilQuestion | null {
  if (id === null) return null;
  return questions.find((question) => question.id === id || !!question.parts?.some((part) => part.id === id)) ?? null;
}

/** Whether a clause reads as a link: it has an id and lights something, or it opens a card. */
export const isLink = (part: QuestionPart): boolean => !!part.card || (part.id !== undefined && !!(part.councillors || part.chip || part.posts));
