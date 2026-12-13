# „Познаваш ли СОС“ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A section „Познаваш ли СОС“ over the two charts of `/obshtinski-savetnitsi`: rotating question cards whose answers light, in those charts, the councillors, committee posts and votes they speak of.

**Architecture:** The questions are a hand-kept file, `public/data/council-questions.json`, in the shape of `highlights.json` with targets that point into `councillors.json` and `committees.json`. The page holds which question (or part of one) is lit and hands its targets to both charts; each chart turns them into a matcher over its own bars and fades the rest. A check, run with the unit tests against the real files, fails when a target no longer matches the data.

**Tech Stack:** Angular 22 (signals, OnPush, `@defer`), ECharts 6 through ngx-echarts, Karma/Jasmine.

**Spec:** `docs/superpowers/specs/2026-12-13-poznavash-li-sos-design.md`. Read it first; this plan does not repeat its behaviour rules.

## Global Constraints

- Reader-facing text Bulgarian; code, comments, commit messages English. Comments say why, in the style of the file they are in.
- No new colours; the card and the strip are dressed as the retrospective's and the committees' cards (font, source chips, links in text).
- `deploy.yml` is not touched. `councillors.json` and `committees.json` are not touched.
- A chart the lit question names nothing in stays exactly as it is.
- No scripted downloads from council.sofia.bg. A source's `quote` is copied from a quote the repo's data already holds for the same fact, or read on the page itself; a figure with no such quote is left out of the answer and named in the final report.
- Nothing of `tmp/`, no dev-machine paths in tracked files.
- `ROTATE_MS = 8000`. Transition between questions at most 300 ms, none under `prefers-reduced-motion`.
- After each task: `npx prettier --write <changed .ts/.scss/.json>`, `npm run lint`, `npx ng test --watch=false --browsers=ChromeHeadless`. Work on `main`; commit per task; never push.

## Review Focus

- `council-questions.json` missing, empty or unreadable: no section, both charts as before, no error.
- A target that matches no bar in a chart (the data moved on): that chart is left as it is, not faded whole; „Покажи в графиките ↓“ is not shown when neither chart has a lit bar.
- A party chip, picks in the search and the years' filter set before a question is lit: all three are back as they were once the question is let go.
- One question in the file: no arrows, no counter, no rotation.
- Escape with a card open and a question lit: the first press closes the card, the second lets go of the question.

## File Structure

- `src/app/services/council-questions.ts` (+spec): the file's types; finding a question or part by id; its text. No chart imports: the page loads it in its first download.
- `src/app/services/chart/question-lights.ts` (+spec): targets → matchers over mandates and post stretches; the window that holds lit bars; `checkQuestions`.
- `src/app/services/chart/council-questions-data.spec.ts`: `checkQuestions` over the real files.
- `src/app/component/council-questions/council-questions.component.{ts,html,scss}` (+spec): the card, the rotation, the strip.
- Modified: `chart/councillors.ts`, `chart/committees.ts`, `chart/content.ts`, both chart components, `detail-card-body`, `councillors-page`, `pages/page-data.ts`, `app.routes.ts`, `tsconfig.spec.json`, `public/data/README.md`, `AGENTS.md`.

---

### Task 1: The questions' types and lookups

**Files:** Create `src/app/services/council-questions.ts`, `src/app/services/council-questions.spec.ts`.

**Interfaces (produces):**

```ts
export interface CouncillorTarget { fullName: string; term?: string }
export interface ChipTarget { id: string; term?: string }
export interface PostTarget { committee?: string; role?: 'chair' | 'vice' | 'member'; fullName?: string; body?: string; from?: string; to?: string | null; only?: true }
export interface CardTarget { committee: string; role: 'chair' | 'vice'; fullName: string }
export interface BallotsClaim { election: string; vote: string; names: string[]; count?: number }
export interface QuestionLights { councillors?: CouncillorTarget[]; chip?: ChipTarget; posts?: PostTarget[]; ballots?: BallotsClaim }
export interface QuestionPart extends QuestionLights { text: string; id?: string; source?: number; strong?: boolean; card?: CardTarget }
export interface CouncilQuestion extends QuestionLights { id: string; question: string; text?: string; parts?: QuestionPart[]; sources: Source[] }
export const answerText: (q: CouncilQuestion) => string;                       // text, or the parts run together
export function findLights(questions: readonly CouncilQuestion[], id: string | null): QuestionLights | null; // a question's own targets, or a part's
export function questionOf(questions: readonly CouncilQuestion[], id: string | null): CouncilQuestion | null; // the question that is, or holds, that id
export const isLink: (part: QuestionPart) => boolean;                          // has an id and at least one target, or a card
```

- [ ] **Step 1: Failing tests.** `findLights` returns the question's targets for its id, the part's for a part's id, `null` for an unknown id and for `null`; `questionOf` returns the holding question for a part's id; `answerText` joins parts; `isLink` is false for a `strong`-only part and for a part with `source` only.
- [ ] **Step 2: Run, see them fail.** `npx ng test --watch=false --browsers=ChromeHeadless`
- [ ] **Step 3: Implement.** Source chips come from the existing `sourceRefs` / `chipRefs` pattern of `services/highlights.ts`; do not copy them here, the component calls `sourceRefs` and filters out the numbers its parts link to.
- [ ] **Step 4: Run, pass. Step 5: Commit** `Add the types and lookups of the council questions`.

### Task 2: Targets to matchers, and the check

**Files:** Create `src/app/services/chart/question-lights.ts` (+`.spec.ts`). Modify `src/app/services/chart/councillors.ts` (extract the legend-chip test out of `councillorsChart`'s `lit`).

**Interfaces:**
- Consumes: Task 1's types; `CouncilMandate`, `CouncillorsData`, `legendChips`, `INDEPENDENT_FOCUS`, `GROUP_FOCUS_PREFIX`, `ZoomWindow` from `councillors.ts`; `CommitteesData`, `PostStretch`, `postStretches`, `memberStretches` from `committees.ts`.
- Produces:

```ts
// councillors.ts
export function chipHolds(chip: string, m: Pick<CouncilMandate, 'party' | 'group' | 'independent'>): boolean; // what `lit` does today for a pressed chip
export function windowHolding(window: ZoomWindow, min: number, max: number, from: number, to: number): ZoomWindow; // `window` if it holds from–to, else widened just enough, clamped to 0–100

// question-lights.ts
export type MandateMatcher = (m: Pick<CouncilMandate, 'fullName' | 'term' | 'party' | 'group' | 'independent'>) => boolean;
export type PostMatcher = (s: Pick<PostStretch, 'post' | 'body' | 'from' | 'to'>) => boolean;
export function mandateMatcher(lights: QuestionLights | null): MandateMatcher | null; // null: no `councillors` and no `chip`
export function postMatcher(lights: QuestionLights | null, now?: number): PostMatcher | null; // null: no `posts`
export function memberCommittees(lights: QuestionLights | null): string[]; // committees of `posts` with role `member`
export function checkQuestions(questions: readonly CouncilQuestion[], council: CouncillorsData, committees: CommitteesData): string[]; // one line a problem; empty when sound
```

Rules the tests pin: a post target's `role` defaults to `chair`; a stretch is in `from`–`to` when they share more than a day's edge (as `highlightMatcher`); `to: null` is `now`; a councillor target with `term` matches only that term's mandate; a chip target with `term` only that term's. `checkQuestions` reports, each as its own line naming the question's id: a duplicate id (questions and parts together); no `question`, no text, no source; a source without `link` or `quote`; a part's `source` number out of range; a `fullName` (with its `term`) not in the council; a `chip.id` not among `legendChips`; a `committee` id not in the file; a post target or a `card` matching no stretch; `only: true` with a stretch of that committee and role in the period whose `body.id` is another; `role: 'member'` without `committee`; a `ballots.election` without ballots, a name absent or voting otherwise, a `count` that is not the number of ballots with that vote.

- [ ] **Step 1: Failing tests** over small hand-made fixtures (two terms, two committees, five posts, one election of four ballots): one test per rule above, plus `windowHolding({start: 40, end: 100}, 0, 1000, 100, 200)` → `{ start: 10, end: 100 }` and unchanged when already inside.
- [ ] **Step 2: Run, fail. Step 3: Implement;** `councillorsChart`'s `lit` now calls `chipHolds`. **Step 4: Run, pass** (the existing `councillors.spec.ts` too). **Step 5: Commit** `Turn a question's targets into matchers and check them against the data`.

### Task 3: The first three questions and the check over the real files

**Files:** Create `public/data/council-questions.json`, `src/app/services/chart/council-questions-data.spec.ts`. Modify `tsconfig.spec.json` (`"resolveJsonModule": true`), `public/data/README.md` (a line in each language), `AGENTS.md`.

- [ ] **Step 1: Failing test.** Import the three JSON files (`../../../../public/data/…`) and expect `checkQuestions(questions, council, committees)` to equal `[]`, and `questions.length` to be at least 1. Fails: no file.
- [ ] **Step 2: Write the three questions** of the spec's „Първите въпроси“, ids `independent-from-day-one`, `committees-vote-2024`, `gerb-economy-finance`:
  - 1: `councillors` `[{ fullName: 'Иван Михайлов Алексиев', term: '2023' }]`; source: the council's list of the 2023–2027 councillors, link and quote as `councillors.json` has them for him.
  - 2: whole: `councillors` the five (Алексиев, Гълъбов, Драганов, Стойчев, Петрова; three names from `councillors.json`, `term: '2023'`), `posts` the chairs of `economy` and `finance` from `2024-02-22`, `ballots` `{ election: '2024-004', vote: 'За', names: [their five short names], count: 33 }`. Parts with their own ids: the five; each of the two committees; „гласуват „за““ with `card` `{ committee: 'finance', role: 'chair', fullName: 'Димитър Бойков Вучев' }`. The answer says that the regional governor returned the decision, that the council adopted it again on 22 February 2024 (Решение № 6), that no roll call of that vote is published and that the anti-corruption chair was elected then. Sources: Решение № 4 and № 6 (`committees.json` `sources`, with the posts' `quotes`), the protocol (`elections['2024-004'].voteLink`), the council's list of independents. No „нужни са 31“ and no „32 на 24“ unless a quote says them (Global Constraints).
  - 3: `posts` `[{ committee: 'economy', body: 'gerb', from: '2011-11-14', to: null, only: true }, { committee: 'finance', … same }]`, each committee also a part of its own; the answer says „поне от ноември 2011 г., откогато са данните тук“. Sources: the decisions that elected the first and the current chairs, from `committees.json`.
- [ ] **Step 3: Run, pass.** Then break one target by hand (a wrong `term`), see the test name the question, undo.
- [ ] **Step 4: Docs.** `README.md`: what the file is, in both lists. `AGENTS.md`: an entry for `council-questions.json` (shape, targets, kept by hand, guarded by the check), and in the entries of `councillors.json` and `committees.json`: after a new generation run the unit tests, which guard the answers of „Познаваш ли СОС“.
- [ ] **Step 5: Commit** `Add the first questions of „Познаваш ли СОС“ and guard them by the data`.

### Task 4: The councillors' chart lights a question

**Files:** Modify `src/app/services/chart/councillors.ts` (+spec), `src/app/component/councillors-chart/councillors-chart.component.ts`.

**Interfaces:**
- Consumes: `MandateMatcher`, `mandateMatcher`, `windowHolding`.
- Produces: `councillorsChart(…, mayors, question: MandateMatcher | null = null)` (a ninth parameter); on the component `question = input<QuestionLights | null>(null)`, `released = output<void>()`, `reveal(): boolean`.

- [ ] **Step 1: Failing tests** in `councillors.spec.ts`: with a matcher that holds one mandate, that bar keeps its party's colour and every other bar and every mayor's is `fade`d, whatever `focus`, `picked` and `years` are; with a matcher that holds no mandate the options equal those without one; built again without the matcher, with the same `focus`, `picked` and `years`, the options equal those from before it; a lit bar left of the given window widens `dataZoom[0].start` to hold it.
- [ ] **Step 2: Run, fail. Step 3: Implement.** In the builder a matcher that holds at least one mandate replaces `inFocus` and fades the mayors. In the component: the matcher is `mandateMatcher(question())`; while it is non-null `open()` adds nothing to the lit names; `toggleParty` and `togglePick` emit `released` when it is non-null; `reveal()` scrolls to the highest lit row (the path `scrollTo` takes, by `councillorRowTop` over the lit mandates' names) and returns whether any bar is lit.
- [ ] **Step 4: Run, pass. Step 5: Commit** `Light a question's councillors in the councillors' chart`.

### Task 5: The committees' chart lights a question and hands out a post's card

**Files:** Modify `src/app/services/chart/committees.ts` (+spec), `src/app/services/chart/content.ts`, `src/app/component/committees-chart/committees-chart.component.ts`.

**Interfaces:**
- Consumes: `PostMatcher`, `postMatcher`, `memberCommittees`, `windowHolding`, `CardTarget`.
- Produces: `CommitteesView.question?: PostMatcher | null`; `ElectionCard.key?: string` (the key of `elections`, set by `electionOf`); on the component `question = input<QuestionLights | null>(null)`, `released = output<void>()`, `reveal(): boolean`, `cardOf(target: CardTarget): GanttContent | null` (the last bar of that committee, role and person).

- [ ] **Step 1: Failing tests** in `committees.spec.ts`: a matcher holding one chair's stretch keeps its colour and fades the other bars and the mayors, whatever `focus`, `selected` and `committee` are; the rest-of-term bar past a lit ongoing post stays lit; a matcher holding nothing leaves the options as without one; built again without the matcher, with the same `focus` and `open`, the options equal those from before it; a lit stretch outside the window widens it; `electionOf(...).key` is the decision's key.
- [ ] **Step 2: Run, fail. Step 3: Implement.** The component shows the members of `memberCommittees(question())` along with `open()`, without changing `open`; `toggle` and `pickCard` emit `released` while the matcher is non-null; `reveal()` scrolls the row of the first lit bar into view and returns whether any is lit; `cardOf` generalises `chairBars` to chairs and vice-chairs.
- [ ] **Step 4: Run, pass. Step 5: Commit** `Light a question's posts in the committees' chart`.

### Task 6: The roll call marks the voters a question names

**Files:** Modify `src/app/component/detail-card-body/detail-card-body.component.{ts,html,scss}` (+spec if the component has one; else a new one).

**Interfaces (produces):** `markedVoters = input<ReadonlySet<string>>(new Set())`: in „Избор“ a voter whose name is in it carries the class `dcb-election-marked` (bold, in the ink of the names; no new colour).

- [ ] **Step 1: Failing test:** a content with an election of two voters and `markedVoters` holding one: exactly that name's element has the class. **Steps 2–4: fail, implement, pass. Step 5: Commit** `Mark in a roll call the voters a question speaks of`.

### Task 7: The section's component

**Files:** Create `src/app/component/council-questions/council-questions.component.{ts,html,scss}`, `.spec.ts`.

**Interfaces:**
- Consumes: Task 1; `sourceRefs` of `services/highlights.ts`; `TipDirective`.
- Produces: `<app-council-questions [questions] [lit] [canReveal] (litChange) (reveal) (card)>`: `questions = input<readonly CouncilQuestion[]>([])`; `lit = input<string | null>(null)` (the id lit, a question's or a part's); `canReveal = input(false)` (a chart has a lit bar); `litChange = output<string | null>()`; `reveal = output<void>()` (scroll to what is lit); `card = output<CardTarget>()`. Exports `ROTATE_MS`.

Behaviour is the spec's „Изглед и поведение“. The decisions it leaves: the answer is shown when `lit` is the shown question's id or one of its parts'; „Виж отговора“ emits `litChange(question.id)`, „Скрий“ and ✕ emit `litChange(null)`; a part link emits its id and then `reveal`, a second press on it emits the question's id; a `card` part emits `card`; a change of question emits `litChange(null)` when something is lit. The strip is `position: fixed` at the viewport's top, under the site's navigation if that is sticky, shown while something is lit and an `IntersectionObserver` says the card is out of view. Heading: `<h2 class="pg-section">Познаваш ли СОС</h2>`, the section `role="region"` named by it.

- [ ] **Step 1: Failing tests** (`fakeAsync`): the first question's text is rendered and no answer; after `ROTATE_MS` the second is shown; after a press on „Виж отговора“ `litChange` emitted the id and `tick(3 * ROTATE_MS)` changes nothing; with `matchMedia('(prefers-reduced-motion: reduce)')` matching, no rotation; while the pointer is inside, none; with one question no arrows and no rotation; with none, the host renders nothing; with `lit` set to a question's id its answer, its source chips and (with `canReveal`) „Покажи в графиките ↓“ are there, and the next arrow emits `litChange(null)`; ArrowRight with focus inside moves on.
- [ ] **Steps 2–4: fail, implement, pass. Step 5: Commit** `Add the question cards of „Познаваш ли СОС“`.

### Task 8: The page ties them together

**Files:** Modify `src/app/pages/page-data.ts`, `src/app/app.routes.ts`, `src/app/pages/councillors-page/councillors-page.component.{ts,scss}`.

**Interfaces:**
- Consumes: everything above; `CatalogService.fileData`.
- Produces: `councilQuestionsResolver: ResolveFn<CouncilQuestion[]>` (key `council-questions`, the file as it is; `[]` when it fails to load), on the route as `questions`, read by the page as the companies' page reads `tables`.

- [ ] **Step 1: Wire.** The section goes between the `h1` and the `h2` „Общински съветници“, outside `@defer`. The page holds `lit = signal<string | null>(null)`; `lights = computed(() => findLights(questions(), lit()))` goes to both charts' `question`; either chart's `released` sets `lit` to `null`; `reveal` calls the councillors' chart's `reveal()` and, if it returns false, the committees' (both by `viewChild`); `canReveal` is whether either matcher holds a bar (the charts say so through an output or a signal the builder picks, since the page must not import chart code); `card` opens `committees.cardOf(target)` in the side panel; `markedVoters` is the names of `questionOf(questions(), lit())?.ballots` when the open card's `election?.key` is its `election`, else empty; Escape closes an open card first, else lets go of the question.
- [ ] **Step 2: A page spec** (`councillors-page.component.spec.ts`, charts stubbed): with a card open and a question lit, the first Escape closes the card and keeps the question, the second lets go of the question; with `questions` empty there is no `app-council-questions` content.
- [ ] **Step 3: Run the unit tests, lint, `npm run build:pages`.** Expected: all pass; the prerendered `obshtinski-savetnitsi/index.html` contains the first question's text.
- [ ] **Step 4: See it work** (`npm start`, the browser tools; screenshots to `/tmp/claude-screenshots/`): each of the three questions reveals, lights what it says in the right chart and leaves the other alone; each part link; the card with the five voters marked; the strip while scrolled; a legend chip lets go; the five Review Focus cases; a 390 px wide window.
- [ ] **Step 5: Commit** `Put „Познаваш ли СОС“ on the council's page`.
