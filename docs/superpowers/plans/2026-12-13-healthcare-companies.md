# Healthcare companies in „Общински дружества“ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the 36 municipal healthcare companies, with who ran them since 19.11.2007, to the chart and the tables of `/obshtinski-druzhestva`, with a checkbox filter by kind over the chart.

**Architecture:** The generator outside the repository (`tmp/companies/gen.py`) gains the 36 companies and writes a `group` on every company and a `groups` list into `public/data/companies.json`. The pure layout and chart helpers take a set of shown groups; the chart component owns the checkboxes and keeps the choice in the browser. The tables are split under two headings by a flag the groups carry.

**Tech Stack:** Angular 22, ECharts 6 (ngx-echarts), Karma/Jasmine, Python 3 for the generator, the Trade Register's open API.

**Spec:** `docs/superpowers/specs/2026-12-13-healthcare-companies-design.md` (and, for the rules it inherits, `docs/superpowers/specs/2026-12-11-municipal-companies-design.md`).

## Global Constraints

- Reader-facing text Bulgarian; code, comments, commit messages English. Comments say why.
- `companies.json` is only written by the generator; after it, `npx prettier --write public/data/companies.json`.
- Nothing of `tmp/`, no dev-machine paths in tracked files.
- The Trade Register: one request every 15 s (`tr.py` does it), name searches every 20 s; stop on repeated refusals. No scripted downloads from council.sofia.bg.
- Python is run as `python3 -I`; no packages installed.
- Storage key: `znanie-za-sofia.companies-groups`.
- Group ids and labels, in order: `transport` „Транспорт“, `energy` „Енергетика и вода“, `markets` „Пазари“, `property` „Имоти, финанси и строителство“, `other` „Други“, `hospitals` „Болници“ (`health: true`), `outpatient` „ДКЦ и центрове“ (`health: true`).
- A healthcare company's bars start the day the register first shows its management; before that a gap labelled „преди вписването в регистъра“; never `before: true` for them.
- Work on `main`; commit per task; never push.

## Review Focus

- A stored choice naming a group that no longer exists, or broken JSON in storage: all groups shown, no error.
- Every box unticked: the mayors' and the majority's rows stay, with a line „Няма избран вид“; „Покажи всички имена“ does not break.
- The pressed bar's row gets hidden by the filter: its card closes.
- A `companies.json` without `groups` (an old cached file): everything shown, no filter drawn, one heading.
- A company without posts at all (register gave nothing): its row and table still render, with the gap's label.

---

### Task 1: The 36 companies and their states of the register

**Files:**
- Create: `tmp/companies/health/list.json` (untracked): `[{id, label, group, uics:[…], full}]`
- Uses: `tmp/companies/health/eik.py` (already run, answers in `health/eik/`), `tmp/companies/tr.py`

**Interfaces:**
- Produces: `health/list.json`, 36 entries in the spec's order (hospitals ЕАД, hospitals ЕООД, ДКЦ by number, then ДЦ 2, МЦ 31, the two centres); ids `mbal-1`, `mbal-2`, `mbal-4`, `mbal-klementina`, `sagbal-1`, `sagbal-2`, `sbaloz`, `sbplr-buhovo`, `sbplr-kremikovtsi`, `sbplr-pancharevo`, `sbr-dcp`, `dkc-2` … `dkc-30`, `dc-2`, `mc-31`, `cpz`, `ckvz`; labels „I МБАЛ“, „ДКЦ 2“ …; `raw/tr/<uic>/*.json` for each.

- [ ] **Step 1:** From `health/eik.log` pick the UIC of each of the 36 names of the municipality's list (in the spec); search again by a narrower name for any not found. Write `health/list.json`.
- [ ] **Step 2:** Run `cd tmp/companies && python3 -I tr.py <36 uics>` in the background (hours; it resumes). Its start moment in `tr.py` is set to today 20:00 first.
- [ ] **Step 3:** Check each newest state: sole owner Столична община (field `CR_F_23_L`), not struck off. Print the mismatches; a company of the list that fails, or a municipal healthcare company the search showed that is not on the list, is reported to the owner before it is dropped or added.

### Task 2: The generator writes groups and the healthcare companies

**Files:**
- Modify: `tmp/companies/gen.py` (untracked)
- Modify (generated): `public/data/companies.json`

**Interfaces:**
- Produces in `companies.json`: `groups: {id: string; label: string; health?: true}[]`; `companies[].group: string`; posts and gaps of the 36 as the spec's „Данни“ says.

- [ ] **Step 1:** Add the checks first, at the end of `gen.py`'s own checks, so that they fail: every company has a `group` of `groups`; 18 companies outside the health groups and one for each entry of `health/list.json`; no healthcare post has `before`; every healthcare company's first post or a gap starts at `2007-11-19`; no two overlapping `executive`/`manager` posts in a company.
- [ ] **Step 2:** Replace `G`'s labels with the ids above and write `groups`; read `health/list.json` into `C`. For those companies: no `ABOUT`, logo, website; the first state gives no backward stretch but a gap `{company, value: [START, first entry day], label: 'преди вписването в регистъра'}`; both ends `registered` unless a decision is matched.
- [ ] **Step 3:** Decisions: add a title pattern per healthcare company (roman and arabic numerals both: „ДКЦ XXX“, „ДКЦ 30“, „Диагностично-консултативен център XXX“); print every match of a healthcare post to a decision as `company | post | entry day | decision title` and keep only those whose title names the same company and the same kind of post (a list `HEALTH_OK` of accepted keys in `gen.py`); the rest stay register-dated.
- [ ] **Step 4:** ЕАД hospitals: fill `HEADS`/`POSITIONS` where the register's way of representation names the executive; otherwise the post carries the `comment` the 18 use for an executive inferred from who represents the company.
- [ ] **Step 5:** Run `python3 -I gen.py`; expected: its checks pass, the warnings printed are each explained in a note for the owner. Then `npx prettier --write public/data/companies.json`.
- [ ] **Step 6:** Commit `public/data/companies.json` („Add the municipal healthcare companies and the companies' groups“).

### Task 3: Layout and chart by shown groups

**Files:**
- Modify: `src/app/services/chart/companies-data.ts`, `src/app/services/chart/companies.ts`
- Test: `src/app/services/chart/companies.spec.ts`

**Interfaces:**
- Produces:
  - `Company.group?: string`; `CompanyGroup { id: string; label: string; health?: true }`; `CompaniesData.groups?: CompanyGroup[]`
  - `CompaniesView.groups?: ReadonlySet<string> | null` — the groups shown; absent or `null` shows all
  - `shownCompanies(data: CompaniesData, groups?: ReadonlySet<string> | null): Company[]` in `companies-data.ts` (a company without `group` is always shown)
  - `CompaniesRow.kind` gains `'none'`: one row, id `none`, label „Няма избран вид“, `lanes: 0`, when groups are given and no company is shown
  - `companiesLayout` and `companiesChart` draw only `shownCompanies`; bars, gaps and lanes of hidden companies are left out.

- [ ] **Step 1: Failing tests** in `companies.spec.ts`, on a small fixture with groups `a`, `b`:
  - `companiesLayout(data, { groups: new Set(['a']) }).rows` has the company rows of `a` only, in the file's order, and is shorter than with all;
  - with `groups: new Set()` the company rows are replaced by a single row of kind `none`; the mayor's row stays when `roles` has it;
  - without `groups`, and with data lacking `group`, all rows are there (the old tests keep passing);
  - `companiesChart(data, council, { groups: new Set(['a']) })`: no item of the series `COMPANIES_SERIES_ID` has a `rowId` of group `b`.
- [ ] **Step 2:** Run `npx ng test --watch=false --browsers=ChromeHeadless`; the new ones fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests; all pass. `npm run lint`.
- [ ] **Step 5:** Commit.

### Task 4: The checkboxes

**Files:**
- Create: `src/app/services/company-groups.ts`, `src/app/services/company-groups.spec.ts`
- Modify: `src/app/component/companies-chart/companies-chart.component.{ts,html,scss}`, `src/app/pages/companies-page/companies-page.component.ts`

**Interfaces:**
- Consumes: Task 3's `CompaniesView.groups`, `CompanyGroup`.
- Produces:
  - `COMPANY_GROUPS_STORAGE_KEY = 'znanie-za-sofia.companies-groups'`
  - `readHiddenGroups(known: readonly string[]): Set<string>` and `writeHiddenGroups(hidden: ReadonlySet<string>): void` — the *hidden* ids are stored (a JSON array), so a group added later is shown; unknown ids, a non-array and a throwing storage give an empty set.
  - the chart component's output `hid = output<ReadonlySet<string>>()`: the ids of the companies no longer drawn; the page closes the card whose row is among them (`GanttContent` of a bar carries the company: find how `selected` is matched and use the same id).

- [ ] **Step 1: Failing tests** for `readHiddenGroups`/`writeHiddenGroups`: round trip; `'not json'` → empty; `'["gone","a"]'` with known `['a','b']` → `{a}`; `'{}'` → empty.
- [ ] **Step 2:** Implement, as `hover-dim.ts` and `money.ts` guard storage.
- [ ] **Step 3:** Component: a signal of hidden groups, read after first render (not on the server); `layout` and `options` pass `groups` (the shown set) only when the data has `groups`. Template, over the names' button: `<fieldset>` with `<legend>Покажи</legend>`, a labelled checkbox a group; the health ones follow the words „Лечебни заведения:“. No fieldset when the data has no `groups`. `toggleAll`/`allOpen` ignore the `none` row. Style after the controls there already; wraps on a narrow screen.
- [ ] **Step 4:** Page: on `(hid)`, close the card if its company is hidden.
- [ ] **Step 5:** Tests and lint pass. In the browser (`npm start`, `/obshtinski-druzhestva`): untick and tick each box, reload keeps the choice, all unticked shows „Няма избран вид“, a card closes when its row is hidden; wide and phone widths. Screenshots go to `.playwright-mcp/` or `/tmp/claude-screenshots/`.
- [ ] **Step 6:** Commit.

### Task 5: Two headings over the tables

**Files:**
- Modify: `src/app/services/chart/companies-data.ts`, `src/app/pages/companies-page/companies-page.component.ts` (+ `.scss` if needed)
- Test: `src/app/services/chart/companies.spec.ts`

**Interfaces:**
- Produces: `CompanyTable.health?: true` (the company's group has `health`). The page renders `<h2 id="companies-tables-title">Дружества</h2>` over the tables without it and `<h2 id="companies-health-title">Лечебни заведения</h2>` over those with it; the second section only when there is one.

- [ ] **Step 1: Failing test:** `companyTables` marks `health` only on companies of a `health` group, and keeps the file's order.
- [ ] **Step 2:** Implement; the row's template is shared by both sections (`ng-template` + `ngTemplateOutlet`), not copied.
- [ ] **Step 3:** Tests, lint; in the browser both headings, and a healthcare row shows its initials for a logo.
- [ ] **Step 4:** Commit.

### Task 6: Texts, docs, build

**Files:**
- Modify: `public/data/page-texts.json`, `src/app/pages/companies-page/companies-page.component.ts` (`DESCRIPTION`), `src/app/site.ts` + `src/index.html` only if they name the companies' number, `AGENTS.md`, `public/data/README.md`

- [ ] **Step 1:** `page-texts.json` → `companies.text`, with the real numbers of Task 2: „Столичната община притежава изцяло N дружества; 36 от тях са лечебни заведения – болници, диагностично-консултативни центрове и други. Не кметът, а Столичният общински съвет решава да ги създаде, преобразува или закрие и избира ръководствата им; тези на лечебните заведения – след конкурс. Само в „Топлофикация София“ съветът избира надзорен съвет, а той – управителния.“ Add the source „Наредба за общинските лечебни заведения на Столичния общински съвет, чл. 18, ал. 1 и чл. 40, ал. 1“, link `https://www.lex.bg/laws/ldoc/2135786744`, `quote` copied from the page: чл. 18, ал. 1 and the words of чл. 40, ал. 1 on the competition.
- [ ] **Step 2:** `DESCRIPTION` names the healthcare companies too. `AGENTS.md` (`companies.json` entry: `group`, `groups`, the healthcare rule on the first entry, what they lack) and `public/data/README.md` (both languages).
- [ ] **Step 3:** `npx prettier --write` on the changed files; `npx ng test --watch=false --browsers=ChromeHeadless`; `npm run lint`; `npm run build:pages` — all pass; the prerendered `/obshtinski-druzhestva` has both headings.
- [ ] **Step 4:** Commit. Update the memory note `municipal-companies.md` (what was done, what is open: decisions not matched, closed healthcare companies seen, portraits, parties).
