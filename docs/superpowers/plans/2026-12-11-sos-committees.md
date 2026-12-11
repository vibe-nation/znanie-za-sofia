# Council Committees Chart Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A second chart on `/obshtinski-savetnitsi` showing, by committee and over time, which party held the chair and the two vice-chairs of each standing committee of Столичен общински съвет since 2011.

**Architecture:** `public/data/committees.json` (made by a script outside the repository) holds committees and dated posts; the party of a post is derived from `councillors.json`. `services/chart/committees.ts` is pure: posts in, stretches, legend and ECharts options out. `component/committees-chart` draws it and the councillors page hosts it.

**Tech Stack:** Angular 22, ECharts 6 (custom series) through ngx-echarts, Karma/Jasmine.

**Spec:** `docs/superpowers/specs/2026-12-11-sos-committees-design.md`

## Global Constraints

- Reader-facing text Bulgarian; code and comments English, comments say why.
- The party of a post is the councillor's council group **on that day**; a move mid-post splits the bar.
- Chair bar prints „фамилия · партия“, else „фамилия“, else nothing. Vice bars carry no text.
- Starts at the first sitting of 2011 (`terms[id=2011].value[0]`); a term enters only if every committee of it has a known chair on at least one date.
- Unconfirmed time is paler with a dashed outline; unknown time is grey „няма данни“; a real vacancy is empty.
- Nothing under `tmp/`, no machine paths, in tracked files. `roles.json` and `persons.json` untouched.
- No commits and no pushes: the user has not asked for them.

## Review Focus

- A post that starts on the very day of a move (Петрова, Гълъбов: 2024-02-08) → one stretch, no zero-length one in the list's colour. (Task 2)
- A handover on one day (A ends D, B starts D) → not an overlap; both vices fit in two lanes. (Task 2)
- `committees.json` or `councillors.json` fails to load → the councillors' chart still works and the page shows no empty frame. (Task 3)
- A post still running → its bar ends today and the tooltip says it runs. (Task 2)
- Phone width → labels over the rows, last two terms in view, the wheel and the finger still scroll the page. (Task 3)

---

### Task 1: The data

**Files:** Create `public/data/committees.json`.

**Interfaces — Produces:**

```ts
{ committees: { id: string; label: string; names: { name: string; from: string; to: string | null }[] }[];
  posts: { committee: string; role: 'chair' | 'vice' | 'member'; fullName: string;
           value: [string, string | null]; confirmed?: [string, string | null];
           comment?: string; sources: Source[] }[];
  gaps: { committee: string; role: 'chair' | 'vice'; value: [string, string | null] }[] }
```

`confirmed` is present only where part of `value` is unconfirmed. `gaps` are the stretches of „няма данни“.

- [ ] Download every archived copy of each committee's page (2019–2026 site and the 2004–2015 one), and the decisions that elect or change committees; keep the raw pages with the members.
- [ ] Parse chair, vice-chairs and members of each copy; read the decisions' dates from the council's protocols.
- [ ] Apply the spec's rules 1–6; print the coverage by term and the table of renamed committees.
- [ ] **Stop: show the user the table of renamed committees and the coverage; go on when approved.**
- [ ] Check: every `fullName` is in `councillors.json` with a mandate covering `value`; at most one chair and two vice-chairs of a committee at a time; every post has a source.

### Task 2: Stretches, legend and options

**Files:** Create `src/app/services/chart/committees.ts`, `src/app/services/chart/committees.spec.ts`.

**Interfaces**

Consumes `CouncillorsData`, `GROUP_FOCUS_PREFIX`, `INDEPENDENT_FOCUS`, `fade`, `ZoomWindow` from `councillors.ts`.

Produces:

```ts
export interface CouncilBody { id: string; name: string; color: string }        // party id, 'group:<id>' or 'independent'
export function bodyOn(council: CouncillorsData, fullName: string, day: string): CouncilBody | null;
export interface PostStretch { post: CommitteePost; body: CouncilBody; from: number; to: number; ongoing: boolean;
                               row: number; lane: 0 | 1 | 2; confirmed: [number, number] }
export function postStretches(data: CommitteesData, council: CouncillorsData): PostStretch[];
export interface CommitteeChip { id: string; name: string; color: string; chairs: number; vices: number }
export function committeeChips(data: CommitteesData, council: CouncillorsData): CommitteeChip[];
export function barLabel(stretch: PostStretch, width: number, measure: (s: string) => number): string;
export function committeesChartHeight(data: CommitteesData): number;
export function committeesChart(data: CommitteesData, council: CouncillorsData, people: readonly PersonPhoto[],
                                focus: string | null, window: ZoomWindow | null, narrow: boolean): any;
```

- [ ] Write the failing tests:
  - `bodyOn`: list before a move; `group:spasi` from the day of the move on; `independent` from its day; the mandate of that day for someone elected twice on different lists; `null` for a stranger.
  - `postStretches`: one stretch for a post with no move; two, meeting at the move's day, for a move mid-post; one, independent, when post and move start the same day; chair in lane 0, vices in lanes 1 and 2, the second lane freed by a same-day handover; `ongoing` when the end is `null`; members left out.
  - `committeeChips`: sorted by chairs, then vices; a person re-elected to the same post in the same term counts once, in another term twice, under two groups once each.
  - `barLabel`: „Вучев · ГЕРБ“, „Вучев“, ''.
  - `committeesChart`: focus fades the others' colours; `content` carries name, role and committee, party, dates and sources; the committee's name is the one in force on the bar's start; no post of `member`.
- [ ] Run `npx ng test --watch=false --browsers=ChromeHeadless`; the new tests fail.
- [ ] Implement; a category y axis, a row a committee, the three bars at fixed offsets in the row's band; run again, all pass.

### Task 3: The component on the page

**Files:** Create `src/app/component/committees-chart/committees-chart.component.{ts,html,scss}`; modify `src/app/pages/councillors-page/councillors-page.component.ts`, `AGENTS.md`.

**Interfaces:** Consumes Task 2. Produces `app-committees-chart`, input `people`, output `picked: GanttContent`.

- [ ] The component: `h2` „Комисии“, the legend (swatch, name, „председатели · зам.“ counts with a tip spelling them out), the chart; a press on a chip focuses, a second press or a press outside lets go; renders nothing until both files have loaded.
- [ ] The page: the chart inside the same `@defer`, after the councillors'; its bars open the same side panel; `DESCRIPTION` mentions the committees.
- [ ] `AGENTS.md`: an entry for `committees.json`.
- [ ] Verify in the browser at 1400 px and 390 px: first view, a hover, a card, a focused party, no console errors.
- [ ] `npm run lint`, the unit tests and `npm run build:pages` pass; Prettier on the changed TS/SCSS/JSON.
- [ ] A fresh reviewer reads the whole change.
