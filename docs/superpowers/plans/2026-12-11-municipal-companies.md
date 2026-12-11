# Municipal Companies Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A page `/obshtinski-druzhestva` charting who sat in the management of Sofia's 18 municipal companies since 2011, when and by which council decision they were elected, in their party's colour if they were councillors, with the roll call of the electing vote.

**Architecture:** A generated data file `public/data/companies.json` (script outside the repo, in `tmp/companies/`), a pure service `services/chart/companies.ts` that turns it plus `councillors.json` and `roles.json` into stretches, legend chips, layout and ECharts options, and a component + page that draw them and prerender the tables. The committees chart (`services/chart/committees.ts`, `component/committees-chart`) is the model; shared helpers are imported from it, not copied.

**Tech Stack:** Angular 22, ECharts 6 via ngx-echarts, Karma/Jasmine, Python 3 standard library for the generator (`python3 -I`).

**Spec:** `docs/superpowers/specs/2026-12-11-municipal-companies-design.md` (read it first; it is in Bulgarian and binding).

## Global Constraints

- Reader-facing text Bulgarian; code, comments, commit messages English. Comments explain why.
- Period: `2011-11-01` to today. Scope: the 18 companies the spec lists, grouped Транспорт / Енергетика и вода / Пазари / Имоти, финанси, строителство / Други, in the spec's order.
- A party colour only by the spec's rule 3: the three names equal exactly one person of `councillors.json` who sat in a term from 2007 on, or a source ties the two. Otherwise neutral. Never from media claims.
- Which party: the group on the day of the election to the company if a councillor then; else the last before it; else the first after it, and the card says so (rule 4).
- A roll call only for the decision that elected the person, only where the protocol has one (term 2023–2027, data in `tmp/sos-votes-mandate/`), and its totals must equal the announced ones.
- Election date = date of the council's decision; where none is found, the Trade Register entry date with `dateFrom: "register"`, and the card reads „вписан на …“.
- `roles.json`, `councillors.json`, `persons.json` are not edited. „Топлофикация София“ is read from `roles.json` by the generator.
- council.sofia.bg is read only with the user's browser cookies, after asking them (the `sos-votes` skill's `cookies.py`, never saving rotated cookies, 1 request a second). Wayback copies are allowed. No personal data in outbound requests; User-Agent `research-client` elsewhere.
- No commits and no pushes unless the user asks. Prettier on changed files, except `roles.json`.
- `tmp/` paths and other machine details stay out of tracked files.

## Review Focus

1. A board member whose three names match two councillors (namesakes) → neutral bar, not the first match's colour. Test in Task 2.
2. A post that starts before `2011-11-01` or has `to: null` → clipped to the window, open end drawn to today. Test in Task 2.
3. One decision electing several boards in one vote → the same roll call on every one of those posts, and the card says the vote was a joint one. Test in Task 2.
4. An executive elected by the board (`electedBy: "board"`) → the card shows the council decision that made them a board member, not an empty vote. Test in Task 2.
5. A company with no posts found for part of the period → a `gaps` stretch „няма данни“, not an empty row that reads as "nobody". Check in Task 1's generator, test in Task 2.

---

### Task 1: The data

**Files:**
- Create (untracked, outside git): `tmp/companies/gen.py`, `tmp/companies/notes.md`, `tmp/companies/raw/`
- Create: `public/data/companies.json`
- Modify: `AGENTS.md` (a bullet for `companies.json`, in the style of the `committees.json` one)

**Interfaces — produces `companies.json`:**

```ts
{ description: string,
  companies: { id: string, short: string, uic: string, group: string, system: 'one-tier'|'two-tier'|'manager',
               names: { name: string, form: 'ЕАД'|'ЕООД', from: string }[] }[],
  posts: { company: string, role: 'executive'|'chair'|'member'|'supervisory'|'manager'|'controller',
           name: string, from: string, to: string|null, dateFrom?: 'register',
           elected?: string, electedBy?: 'board', confirmed?: [string,string], openEnd?: true, sources: string[] }[],
  decisions: Record<string, { number: string, date: string, link: string, proposedBy?: string[], vote?: string, joint?: true }>,
  votes: Record<string, CouncilVote>,            // the shape of services/council-vote.ts
  councillors: Record<string, { as: string, basis: 'names'|'source', source?: string }>,  // key: posts[].name
  gaps: { company: string, role: string, from: string, to: string }[],
  sources: Record<string, Source> }
```

- [ ] **Step 1:** List, per company, every council decision 2011–today that elects or releases management: from `tmp/sos-votes-mandate/decisions.csv` for 2023–, and for 2011–2023 from the council's `reshenia-<year>` pages (ask the user for the cookies first). Save pages under `tmp/companies/raw/`, findings in `notes.md`.
- [ ] **Step 2:** Probe the Trade Register (`portal.registryagency.bg/CR/api/Deeds/<uic>`) for field history; record in `notes.md` whether dated history is reachable without login. Use it only to fill what decisions leave open.
- [ ] **Step 3:** Write `gen.py`: tables of posts per company, „Топлофикация София“ from the `roles.json` rows (Надзорен съвет, Съвет на директорите, Управителен съвет, Директор), `votes` from `ballots.csv`/`seats.csv` joined on `vote_id`, `councillors` by rule 3.
- [ ] **Step 4:** `gen.py` prints its own checks and exits non-zero on failure: every post has a source; no company has two `executive`/`manager` at once unless listed as an exception; every `elected` key exists; every vote's counted ballots equal the announced totals; every `councillors[].as` exists once in `councillors.json`; uncovered time per company is in `gaps`.
- [ ] **Step 5:** Run it, then `npx prettier --write public/data/companies.json`. Report to the user which companies are complete and which have gaps.

### Task 2: Stretches, legend, layout, options

**Files:**
- Create: `src/app/services/chart/companies.ts`, `src/app/services/chart/companies.spec.ts`
- Modify: `src/app/services/chart/committees.ts` only to export helpers that are needed and now private.

**Interfaces:**
- Consumes: `companies.json` (Task 1); `CouncillorsData`, `bodyOn(council, fullName, day)`, `MayorRole`, `barLabel` from `committees.ts`; `CouncilVote`, `voteSides` from `services/council-vote.ts`.
- Produces:

```ts
export interface CompaniesData { /* Task 1's shape */ }
export interface CompanyStretch { id: string; company: string; role: PostRole; name: string; from: string; to: string;
  open: boolean; party: string | null; color: string; partyNote: 'on-day'|'before'|'after'|null;
  decision?: Decision; vote?: CouncilVote; jointVote: boolean; byBoard: boolean; unconfirmed: boolean; gap: boolean }
export function partyOf(data: CompaniesData, council: CouncillorsData, name: string, day: string): { party: string; color: string; note: 'on-day'|'before'|'after' } | null;
export function companyStretches(data: CompaniesData, council: CouncillorsData, today: string): CompanyStretch[];
export function companyChips(data: CompaniesData, council: CouncillorsData): { party: string; color: string; people: number }[]; // last chip: party '' = never councillors
export function companiesLayout(data: CompaniesData, open: ReadonlySet<string>, narrow: boolean): CompaniesRow[];
export function companiesChart(data: CompaniesData, council: CouncillorsData, roles: readonly MayorRole[] | null, view?: CompaniesView): any;
export function companyTables(data: CompaniesData): { company: string; group: string; rows: { name: string; role: string; from: string; to: string | null; decision: string; link?: string }[] }[];
export const WINDOW_FROM = '2011-11-01';
```

- [ ] **Step 1: Failing tests** in `companies.spec.ts`, on a small hand-made fixture:
  - `partyOf`: councillor on the day → that group, `'on-day'`; councillor only earlier → last group, `'before'`; only later → first group, `'after'`; name absent from `data.councillors` → `null`; two councillors sharing the three names and `basis: 'names'` → `null`.
  - `companyStretches`: a post from `2009-05-01` is clipped to `WINDOW_FROM`; `to: null` ends at `today` with `open: true`; `electedBy: 'board'` → `byBoard: true` and `decision` is the person's board-member decision; two posts sharing a `joint` decision → both carry the same `vote` and `jointVote: true`; a `gaps` entry → a stretch with `gap: true`.
  - `companyChips`: counts people, not bars (one person in two companies counts once); sorted by `people` descending; the never-councillors chip last.
  - `companiesLayout`: group headings in the spec's order; a closed company takes one thick lane plus thin lanes; an open one a row a member.
  - `companyTables`: rows ordered by `from`, role labels in Bulgarian (`Изпълнителен директор`, `Председател на съвета на директорите`, `Член на съвета на директорите`, `Член на надзорния съвет`, `Управител`, `Контрольор`).
- [ ] **Step 2:** `npx ng test --watch=false --browsers=ChromeHeadless` → the new specs fail.
- [ ] **Step 3:** Implement. Rows above the companies: „Кмет“ as `mayorStretches` does, and „Най-голяма група в съвета“ from the `roles.json` group of that name. Neutral colour: one constant, readable on light and dark.
- [ ] **Step 4:** Tests pass; `npm run lint` clean.

### Task 3: Component, page, navigation

**Files:**
- Create: `src/app/component/companies-chart/companies-chart.component.{ts,html,scss}`, `src/app/pages/companies-page/companies-page.component.ts`
- Modify: `src/app/site.ts` (`PATHS.companies = 'obshtinski-druzhestva'`), `src/app/app.routes.ts`, `src/app/app.routes.server.ts` (Prerender), `src/app/pages/page-data.ts` (resolver for `companyTables`), `src/app/server-data.ts` if it lists data files, `src/app/component/navigation/navigation.component.html` (link „Общински дружества“ after „Общински съветници“), `scripts/finish-pages.mjs` (sitemap entry → `public/data/companies.json`), `src/app/component/detail-card-body/*` (the election block), `AGENTS.md` (the page in „Build and deploy“).

**Interfaces:** consumes Task 2's exports; the detail card reuses the roll-call markup of the „Избор“ card in `component/toplofikacia-governance` (extract it into a small shared component if it cannot be reused in place).

- [ ] **Step 1:** Component modelled on `CommitteesChartComponent`: legend chips that light a party, press on a company name opens its members, press on a bar emits the card's content, slider, no wheel zoom, narrow layout under 640 px.
- [ ] **Step 2:** Card content for a bar: role and dates („вписан на …“ for `dateFrom: 'register'`); „Избран с Решение № … от …“ with link and proposers; for `byBoard` the sentence that the board chose the executive and the council decision that made them a member; the councillor line with `partyNote` wording; the roll call by group with totals and protocol link, plus „гласувано общо за няколко дружества“ when `jointVote`; without a vote: „За този мандат съветът не е публикувал протокол с поименно гласуване.“
- [ ] **Step 3:** Page: heading, a paragraph on what the council elects and what the colours mean, the chart, then a table per company from the resolver (in the prerendered HTML), SEO tags and breadcrumbs as the councillors' page sets them.
- [ ] **Step 4:** Verify: `npx ng test --watch=false --browsers=ChromeHeadless`, `npm run lint`, `npm run build:pages` (the page and its tables are in `dist/.../obshtinski-druzhestva/index.html` and in `sitemap.xml`); `npm start` and look at the page wide and at 390 px, a card with a vote, a card without one, a lit party. Screenshots go to `.playwright-mcp/` or `/tmp/claude-screenshots/`.
