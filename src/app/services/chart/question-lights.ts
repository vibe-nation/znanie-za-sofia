/* What a question of „Познаваш ли СОС“ lights in the council's two charts,
   and the check that keeps the questions true to the data.

   A matcher says of one bar whether the question lights it; where the
   question names nothing in a chart, there is no matcher at all (`null`), so
   that the chart stays as the reader left it rather than going dark.

   The questions are written by hand, while councillors.json and
   committees.json are generated: a run of the generator can take away a post
   or a vote an answer leans on. `checkQuestions` says so, one line a problem,
   and a test fails on the real files rather than an answer staying on the
   page that the data no longer bears out. */

import { answerText, type CouncilQuestion, type PostTarget, type QuestionLights } from '../council-questions';
import { type CommitteesData, type PostStretch, memberStretches, postStretches } from './committees';
import { type CouncilMandate, type CouncillorsData, chipHolds, legendChips } from './councillors';

/** Whether a question lights a councillor's mandate. */
export type MandateMatcher = (m: Pick<CouncilMandate, 'fullName' | 'term' | 'party' | 'group' | 'independent'>) => boolean;
/** Whether a question lights a stretch of a committee's post. */
export type PostMatcher = (s: Pick<PostStretch, 'post' | 'body' | 'from' | 'to'>) => boolean;

/** The mandates of the targets' councillors and of the chip; null where it names neither. */
export function mandateMatcher(lights: QuestionLights | null): MandateMatcher | null {
  const councillors = lights?.councillors ?? [];
  const chip = lights?.chip;
  if (!councillors.length && !chip) return null;
  const inTerm = (term: string | undefined, m: Pick<CouncilMandate, 'term'>) => term === undefined || term === m.term;
  return (m) =>
    councillors.some(({ fullName, term }) => fullName === m.fullName && inTerm(term, m)) || (!!chip && chipHolds(chip.id, m) && inTerm(chip.term, m));
}

/* One post target as a test of a stretch. A stretch lies in the period when
   the two share more than a day's edge, as a span of highlights.json does
   (`highlightMatcher`): a chair who hands over on the day the period starts
   belongs to the one before. Without `from` or `to` the period is open at
   that end; `to: null` is today. */
function postTest(target: PostTarget, now: number): PostMatcher {
  const role = target.role ?? 'chair';
  const from = target.from === undefined ? -Infinity : Date.parse(target.from);
  const to = target.to === undefined ? Infinity : target.to === null ? now : Date.parse(target.to);
  return ({ post, body, from: start, to: end }) =>
    (target.committee === undefined || post.committee === target.committee) &&
    post.role === role &&
    (target.fullName === undefined || post.fullName === target.fullName) &&
    (target.body === undefined || body.id === target.body) &&
    start < to &&
    end > from;
}

/** The stretches that any of the post targets names; null where there are none. */
export function postMatcher(lights: QuestionLights | null, now = Date.now()): PostMatcher | null {
  const tests = (lights?.posts ?? []).map((target) => postTest(target, now));
  if (!tests.length) return null;
  return (s) => tests.some((test) => test(s));
}

/** The committees whose members the question lights, each once: the chart opens them, as their cards do. */
export function memberCommittees(lights: QuestionLights | null): string[] {
  const ids = (lights?.posts ?? []).flatMap(({ committee, role }) => (role === 'member' && committee !== undefined ? [committee] : []));
  return [...new Set(ids)];
}

/** What the data says against the questions: a line a problem, each naming the question; none when they hold. */
export function checkQuestions(questions: readonly CouncilQuestion[], council: CouncillorsData, committees: CommitteesData): string[] {
  const problems: string[] = [];
  const chairs = postStretches(committees, council);
  const members = memberStretches(committees, council);
  const chips = new Set(legendChips(council).map(({ id }) => id));
  const committeeIds = new Set(committees.committees.map(({ id }) => id));
  const now = Date.now();

  /* An id is the question's or a part's: the page lights by either. */
  const seen = new Set<string>();
  for (const question of questions) {
    for (const id of [question.id, ...(question.parts ?? []).flatMap((part) => (part.id === undefined ? [] : [part.id]))]) {
      if (seen.has(id)) problems.push(`${question.id}: the id „${id}“ is used more than once`);
      seen.add(id);
    }
  }

  for (const question of questions) {
    const say = (what: string): void => void problems.push(`${question.id}: ${what}`);
    if (!question.question?.trim()) say('no question');
    if (!answerText(question).trim()) say('no answer');
    const sources = question.sources ?? [];
    if (!sources.length) say('no source');
    sources.forEach((source, i) => {
      if (!source.link?.length) say(`source ${i + 1} has no link`);
      if (!source.quote?.trim()) say(`source ${i + 1} has no quote`);
    });
    checkLights(question, say);
    (question.parts ?? []).forEach((part, i) => {
      const sayOfPart = (what: string) => say(`part ${part.id ?? i + 1}: ${what}`);
      const { source, card } = part;
      if (source !== undefined && !(Number.isInteger(source) && source >= 1 && source <= sources.length)) {
        sayOfPart(`names source ${source} of ${sources.length}`);
      }
      checkLights(part, sayOfPart);
      if (!card) return;
      if (!committeeIds.has(card.committee)) sayOfPart(`no committee „${card.committee}“ for the card`);
      else if (!chairs.some(({ post }) => post.committee === card.committee && post.role === card.role && post.fullName === card.fullName)) {
        sayOfPart(`no card of ${card.role} ${card.fullName} of ${card.committee}`);
      }
    });
  }
  return problems;

  function checkLights(lights: QuestionLights, say: (what: string) => void): void {
    for (const { fullName, term } of lights.councillors ?? []) {
      if (!council.councillors.some((m) => m.fullName === fullName && (term === undefined || m.term === term))) {
        say(`no councillor ${fullName}${term === undefined ? '' : ` in the term ${term}`}`);
      }
    }
    /* A chip of the legend lights some mandate, but not in every term: one
       named with a term must hold a mandate in it, as a councillor's must. */
    const chip = lights.chip;
    if (chip && !chips.has(chip.id)) say(`no chip „${chip.id}“ in the legend`);
    else if (chip && !council.councillors.some(mandateMatcher({ chip })!)) {
      say(`no mandate of the chip „${chip.id}“${chip.term === undefined ? '' : ` in the term ${chip.term}`}`);
    }
    for (const target of lights.posts ?? []) checkPost(target, say);
    if (lights.ballots) checkBallots(lights.ballots, say);
  }

  function checkPost(target: PostTarget, say: (what: string) => void): void {
    const role = target.role ?? 'chair';
    const what = JSON.stringify(target);
    if (role === 'member' && target.committee === undefined) return say(`a member's post without its committee: ${what}`);
    if (target.committee !== undefined && !committeeIds.has(target.committee)) return say(`no committee „${target.committee}“`);
    /* The members' bars are drawn apart from the chairs' and vice-chairs'. */
    const stretches = role === 'member' ? members : chairs;
    if (!stretches.some(postTest(target, now))) say(`no post lit by ${what}`);
    if (!target.only) return;
    if (target.body === undefined) return say(`\`only\` without a body: ${what}`);
    /* Every bar of the committee and role in the period, whoever's it is. */
    const all = postTest({ committee: target.committee, role, from: target.from, to: target.to }, now);
    for (const s of stretches.filter((s) => all(s) && s.body.id !== target.body)) {
      say(`not only ${target.body}: ${s.post.fullName}, ${s.body.id}, from ${new Date(s.from).toISOString().slice(0, 10)}, in ${what}`);
    }
  }

  function checkBallots({ election, vote, names, count }: NonNullable<QuestionLights['ballots']>, say: (what: string) => void): void {
    const ballots = committees.elections?.[election]?.ballots;
    if (!ballots?.length) return say(`no roll call of ${election}`);
    for (const name of names) {
      const ballot = ballots.find(([who]) => who === name);
      if (!ballot) say(`${name} is not in the roll call of ${election}`);
      else if (ballot[1] !== vote) say(`${name} voted „${ballot[1]}“ on ${election}, not „${vote}“`);
    }
    const votes = ballots.filter(([, cast]) => cast === vote).length;
    if (count !== undefined && count !== votes) say(`count ${count} „${vote}“ on ${election}, the roll call has ${votes}`);
  }
}
