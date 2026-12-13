# Council Votes Categories Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The list of votes on `/glasuvaniya-sos` gets a dropdown „Категория“ with a tree of five categorisations (subject, kind of decision, submitter, district, company) that narrows the list, and a councillor's ballot counts follow it.

**Architecture:** A new module of the `sos-votes` skill, `categories.py`, labels each agenda point by rules: the submitter from the heading under „Точка N“ in the protocol text, the rest from the point's subject. `site.py` writes the tree (`categories`) and each point's labels (`tags`) into `public/data/council-votes.json`. The page decodes them (`model.ts`), counts and filters with pure functions (`categories.ts`, `list.ts`), and a new component draws the tree.

**Tech Stack:** Python 3 standard library (`python3 -I`, `unittest`), Angular 22 signals, Karma/Jasmine.

**Spec:** `docs/superpowers/specs/2026-12-13-sos-votes-categories-design.md`

## Global Constraints

- Reader-facing text Bulgarian, plain words; code, comments and test names English; comments say why.
- A rule that does not recognise gives no label: nothing is guessed. Every rule has a test written from a real line of a protocol.
- Categories enter no number of `check` and change no vote's `verified`. But for `categories` and `points[].tags`, `council-votes.json` stays byte-identical (`audit.checkedByHand` included).
- A node's `id` is Latin, lower case, hyphens, and does not change between runs: it is the address (`?kategoriya=`).
- `council-votes.json` is never edited by hand and never run through Prettier. Prettier on the TypeScript, SCSS touched; Markdown tables aligned by hand.
- `parse.py`, `protocol.py`, `analyze.py` are not changed: no vote id moves.
- Nothing under `tmp/`, no machine paths, in tracked files.
- No commits and no pushes. The tree has uncommitted work of the session before (`votes-ballot-filter`, `votes-councillor-view`, `votes-page`): build on it, do not revert it.

## Review Focus

- A namesake of two offices in one line („г-н Димитър Петров - кмет на район „Красна поляна““ and a councillor Димитър Петров): the office is that of the segment the name stands in, never the name's alone. (Task 1)
- A question („Питане от … - общински съветник до кмета на Столична община - Васил Терзиев, относно“): the mayor is whom it is to, not who submitted it. (Task 1)
- „транспорт“ holds „спорт“, „паркиране“ holds „парк“: a keyword matches a word's start, not its middle. (Task 2)
- `?kategoriya=` naming no node, or a file without `categories` (the specs' fixtures, a cached older file): nothing chosen, no dropdown, no error. (Task 4, Task 6)
- A branch is chosen and the reader then picks a councillor or a year with no vote in it: the list is empty, the button still names the branch, and the tree still shows it (with 0) so that it can be let go. (Task 4, Task 5)

---

## File map

| File                                                                 | Responsibility                                                         |
|----------------------------------------------------------------------|------------------------------------------------------------------------|
| `.agents/skills/sos-votes/scripts/categories.py` (new)               | The rules and the tree: heading → submitters; subject → the other four |
| `.agents/skills/sos-votes/scripts/tests/test_categories.py` (new)    | Tests of the rules, from lines of the protocols                        |
| `.agents/skills/sos-votes/scripts/site.py`                           | Writes `categories` and `points[].tags`; prints how much was labelled  |
| `.agents/skills/sos-votes/scripts/tests/test_site.py`                | The two new fields in the written file                                 |
| `src/app/services/council-votes/model.ts`                            | `categories`, `tags` of the file; `Votes.categories`, `Vote.tags`      |
| `src/app/services/council-votes/categories.ts` (new)                 | The tree with counts for a list of votes; a node's path                |
| `src/app/services/council-votes/list.ts`                             | `ListFilter.category`; `readParams` reads `kategoriya`                 |
| `src/app/component/votes-category-tree/` (new)                       | The dropdown with the tree                                             |
| `src/app/component/votes-ballot-filter/`                             | Counts within the chosen category, and says so                         |
| `src/app/pages/votes-page/`                                          | Wires the dropdown, the address and the filter                         |
| `src/app/services/council-votes/method.ts`                           | The paragraph on the categories                                        |
| `AGENTS.md`, `.agents/skills/sos-votes/SKILL.md`, `public/data/README.md` | What the new fields are and where the rules live                  |

---

### Task 1: The heading of a point and who submitted the report

**Files:** Create `scripts/categories.py`, `scripts/tests/test_categories.py`.

**Interfaces (produces):**
- `headings(text: str) -> dict[int, str]`: for each numbered agenda point (numbered by `protocol.read_item` and `protocol.item_number`, as `lead.py` does), the heading under it as one line: the lines after „Точка N“ up to the committees' paragraph or the first speaker (the rule of `parse.item_heading`, copied, as `parse.py` is a script and cannot be imported). Of a point whose heading stands twice, the first with „относно“.
- `submitters(heading: str, seats: dict[str, tuple[str, bool]]) -> list[tuple[str, str | None]] | None`: `seats` is name → (group, unsure) of the session. `None` for a heading with no „относно“ (no report). Otherwise the offices in the words between „от“ (also OCR's „ог“, „ат“) and „относно“, cut at „ до “: `('mayor', None)`, `('deputy', None)`, `('district', <district id or None>)`, `('architect', None)`, `('councillor', <seat name or None>)`, `('other', None)`; an empty list where none is read. A name belongs to the office that follows it in its own segment; a name with no office after it is a councillor only if it is exactly one seat's.

- [ ] **Step 1: failing tests** in `test_categories.py`, each from a line of a protocol:
  - `test_heading_stops_at_the_committees` — a „Точка 20 (двадесета)“ block of 2025-10-23-50 gives the line with „Доклад … относно …“ and not the committees' paragraph.
  - `test_councillors_by_name` — „от д-р Ваня Тагарева и д-р Антон Койчев - общински съветници, относно“ → two `('councillor', name)`.
  - `test_office_is_of_the_segment` — „от г-н Димитър Петров - кмет на район „Красна поляна“, г-жа Росица Николова - общински съветник, относно“ with a seat „Димитър Петров“ → `('district', 'krasna-polyana')` and `('councillor', 'Росица Николова')`, no councillor Петров.
  - `test_question_to_the_mayor` — „Питане от г-н Иван Таков - общински съветник до кмета на Столична община - Васил Терзиев, относно“ → only the councillor.
  - `test_mayor_deputy_architect` — „кмет на CO“ (Latin), „зам.- кмет на СО“, „вр.и.д. гл. архитект на CO“.
  - `test_chair_is_a_councillor` — „г-н Цветомир Петров - председател на СОС“ → `('councillor', 'Цветомир Петров')`.
  - `test_unread` — a heading with „относно“ and no „от“ → `[]`; one without „относно“ → `None`.
  - `test_unsure_or_unknown_name` — „- общински съветник“ after a name of no seat → `('councillor', None)`.
- [ ] **Step 2:** run `python3 -I -m unittest discover -s .agents/skills/sos-votes/scripts/tests -t .agents/skills/sos-votes/scripts`; the new tests fail on import.
- [ ] **Step 3:** implement `headings` and `submitters`.
- [ ] **Step 4:** tests pass. Then over all the protocol texts print the share of headings with „относно“ that give `[]`, and read twenty of them: a kind of line that reads plainly and is missed gets a rule and a test.

### Task 2: District, company, kind of decision, subject, and the tree

**Files:** Modify `scripts/categories.py`, `scripts/tests/test_categories.py`.

**Interfaces (produces):**
- `DISTRICTS: dict[str, str]` — id → name of the 24 districts; `districts(text) -> set[str]` (ids).
- `companies(subject, municipal) -> set[str]` — node ids; `municipal` is `companies.json`'s `companies` (`id`, `label`, `names`).
- `act(subject, item) -> str | None` — one node id; `subjects(subject, item) -> set[str]` — node ids; item 0 is `predmet-protsedurni` alone.
- `tags(subject, item, heading, seats, municipal) -> set[str]` — every node id of the point, the most specific ones.
- `tree(used: set[str], groups: list[str], municipal) -> list[dict]` — the nodes in pre-order (`id`, `label`, `parent` as an index, missing for a root), only those in `used` and their ancestors; the five roots are `predmet`, `vid`, `vnositel`, `rayon`, `druzhestvo`, in this order. Fixed nodes in the order the spec lists them; districts and councillors by name in Bulgarian alphabetical order; council groups in the order of `groups`.
- Node ids: `rayon-<slug>`, `vnositel-kmet`, `vnositel-zamestnik-kmet`, `vnositel-rayon[-<slug>]`, `vnositel-arhitekt`, `vnositel-savetnitsi[-<group slug>[-<member slug>]]`, `vnositel-drug`, `vnositel-nerazcheten`, `druzhestvo-obshtinski-<company id>`, `druzhestvo-lechebni-{dkts,bolnitsi,tsentrove}`, `druzhestvo-drugi[-sofiyska-voda|-erm-zapad]`, `vid-…`, `predmet-…[-…]`. Slugs by `site.slug` (moved here; `site.py` imports it).

- [ ] **Step 1: failing tests**, each with a real subject:
  - districts: „район „Панчарево““, „CO - район “Младост”“, two districts in one subject, „район „Гриадица““ → `triaditsa` (one letter from exactly one), „район „Искър““ is not „Нови Искър“, a damaged name one letter from two districts → none.
  - companies: „„Център за градска мобилност“ ЕАД“ and OCR's „КАД“ → `druzhestvo-obshtinski-mobilnost`; „„Диагностично - консултативен център XI - София“ ЕООД“ → `druzhestvo-lechebni-dkts`; „„Софийска вода” АД“ → `druzhestvo-drugi-sofiyska-voda` and, with „„Водоснабдяване и канализация” ЕАД“ in the same subject, `…-obshtinski-vik` too; „„А1 България“ ЕАД“ → `druzhestvo-drugi`; a subject with no company → empty.
  - act: one test a node, from the opening words („Даване на съгласие …“, „Одобряване на проект за ПУП …“, „Приемане на Наредба …“, „Изменение на Решение № …“, „Откриване на процедура …“, „Осигуряване на средства …“, „Продажба на имот …“, „Именуване на безименна улица …“, „Избор на …“, „Създаване на работна група …“), „Меморандум за сътрудничество …“ → `vid-drugo`, item 0 → `None`.
  - subjects: „Продажба на имот - частна общинска собственост …“ → `predmet-imoti-prodazhba`; a lease in a hospital → `predmet-imoti-naem` and `predmet-zdraveopazvane`; „… транспорт …“ is not sport; „паркиране“ is not environment; a subject no rule knows → empty; item 0 → `{'predmet-protsedurni'}`.
  - tree: `tree({'rayon-bankya','predmet-imoti-naem'}, [], [])` gives roots before children, `parent` indices right, and no node outside the used ones and their ancestors.
- [ ] **Step 2:** run; fail.
- [ ] **Step 3:** implement. Keywords match at a word's start (`(?<![а-яa-z])`), blind to case.
- [ ] **Step 4:** tests pass. Then over the subjects of `public/data/council-votes.json` print, a root at a time, how many points each node takes and how many take none, and read a sample of thirty points of each second-level node and thirty unlabelled ones; tighten a rule that is wrong on the page, with a test.

### Task 3: `site.py` writes the tree and the labels

**Files:** Modify `scripts/site.py`, `scripts/tests/test_site.py`.

**Interfaces:** consumes `categories.headings`, `categories.tags`, `categories.tree`. Produces in the file: `categories: [{id, label, parent?}]` after `committees`, and `tags: [index, …]` (ascending) on a point with any. New positional argument: none — `companies.json` is read beside `<councillors.json>`, as `supervisory-board-vote.json` is.

- [ ] **Step 1: failing test** `test_categories_and_tags`: the fixture of `test_site.py` with a protocol text whose point 1 reads „Доклад № … от г-н … - общински съветник, относно продажба на имот - частна общинска собственост, находящ се в район „Банкя““ → the file's `categories` are in pre-order with valid `parent`s, point 1's `tags` name `predmet-imoti-prodazhba`, `rayon-bankya`, `vid-imot` and the councillor's node under their group; a point of item 0 has `predmet-protsedurni` only. And `test_no_text_no_submitter`: a session without a protocol text has subject labels and no `vnositel` one.
- [ ] **Step 2:** run; fail.
- [ ] **Step 3:** implement; `site.py` prints after the audit a line a root: points labelled, and for `vnositel` how many unread.
- [ ] **Step 4:** tests pass. Keep a copy of `public/data/council-votes.json` in the scratch folder, run `site.py` as SKILL.md step 6 gives it, and check with a short script that the new file without `categories` and `tags` equals the old one.

### Task 4: The page's model, the tree's counts, the filter

**Files:** Modify `model.ts`, `list.ts` and their specs; create `categories.ts`, `categories.spec.ts`.

**Interfaces (produces):**
- `model.ts`: `VotesFileCategory { id: string; label: string; parent?: number }`; `VotesFile.categories?: VotesFileCategory[]`; `VotesFilePoint.tags?: number[]`; `Vote.tags: readonly number[]` (the point's nodes and all their ancestors, shared by the point's votes; `[]` without any); `Votes.categories: readonly VotesFileCategory[]` (`[]` for a file without them); `Votes.categoryById: ReadonlyMap<string, number>`.
- `categories.ts`: `interface CategoryNode { index: number; id: string; label: string; count: number; children: CategoryNode[] }`; `categoryTree(votes: Votes, rows: readonly Vote[], keep: number | null): CategoryNode[]` — the roots, each node with the number of `rows` in it, nodes of no row left out except `keep` and its ancestors; `categoryPath(votes: Votes, index: number): string[]` — labels from the root down.
- `list.ts`: `ListFilter.category: number | null` (`NO_FILTER` has `null`); `readParams` returns `category: number | null` from `?kategoriya=`.

- [ ] **Step 1: failing specs**: `decode` gives a vote the closure of its point's tags and `[]` for a file without `categories`; `categoryTree` counts a vote once in a parent that has it under two children, leaves out empty nodes, keeps `keep` with 0; `categoryPath` of a leaf is three labels; `filterVotes` with `category` keeps the votes of the node and of its descendants; `readParams` with an unknown `kategoriya` gives `null`.
- [ ] **Step 2:** `npx ng test --watch=false --browsers=ChromeHeadless`; the new specs fail.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** specs pass.

### Task 5: The tree's dropdown

**Files:** Create `src/app/component/votes-category-tree/votes-category-tree.component.{ts,html,scss,spec.ts}`.

**Interfaces:** inputs `nodes: CategoryNode[]`, `selected: number | null`, `path: string[]`; output `picked: number | null`. Selector `app-votes-category-tree`, class prefix `vct2-` is taken by nothing — use `vcat-`.

Behaviour: a button „Категория: всички“ (or the path joined with „ › “) with `aria-expanded`; pressed, it opens a panel under it with „всички“ first and the tree (`role="tree"`, nodes `role="treeitem"`, `aria-expanded` on a node with children). A root only folds and unfolds; any other node is a button that emits its index and closes the panel; a node with children has a fold button of its own beside it. On opening, the ancestors of `selected` are unfolded. Escape and a press outside close it; Escape gives the focus back to the button.

- [ ] **Step 1: failing spec**: closed at first and names „всички“; opens on a press; a root's press unfolds and emits nothing; a leaf's press emits its index and closes; with `selected` a leaf two levels down, opening shows it unfolded and `aria-current`; „всички“ emits `null`; Escape closes; the counts stand beside the labels.
- [ ] **Step 2:** run; fail. **Step 3:** implement, in the style of the page's other filters (`votes-input`). **Step 4:** pass.

### Task 6: Wire the page, the ballots' counts and the method's text

**Files:** Modify `votes-page.component.{ts,html,spec.ts}`, `votes-ballot-filter.component.{ts,html,spec.ts}`, `method.ts`, `method.spec.ts`.

**Interfaces:** `VotesBallotFilterComponent` gains `category = input<number | null>(null)` and counts over the period's votes that have it in `tags`. The page: `category` computed from `chosen()`; `rows` passes it; the tree's `nodes` are `categoryTree(data, <the rows with every filter but the category>, category)`; a pick sets `?kategoriya=<id>` through `setParams`; `narrowed` counts it. The dropdown stands first in `.votes-filters`, and only when the file has categories.

- [ ] **Step 1: failing specs**: the page with `?kategoriya=<id>` lists only that node's votes and the button names its path; a pick writes the id into the address and „всички“ takes it out; a file without `categories` has no dropdown; the ballot filter with a category counts only its votes and prints „Броят се гласуванията от избраната категория.“; the method's texts have the paragraph on the categories.
- [ ] **Step 2:** run; fail. **Step 3:** implement. **Step 4:** all specs pass, `npm run lint` clean.

### Task 7: Say what is new, and see it work

**Files:** Modify `AGENTS.md` (the paragraph of `council-votes.json`), `.agents/skills/sos-votes/SKILL.md` (the table „Where things are“, step 6, „When the scripts need fixing“), `public/data/README.md` if it describes the file's fields.

- [ ] **Step 1:** write the three texts.
- [ ] **Step 2:** `python3 -I -m unittest discover …`, `npx ng test --watch=false --browsers=ChromeHeadless`, `npm run lint`, `npm run build:pages`: all pass.
- [ ] **Step 3:** `npm start`, open `/glasuvaniya-sos?savetnik=<a slug>`, pick „По предмет › Имоти и собственост › Продажба“, and check on the screen: the count beside the node equals the rows listed, the ballots' counts add up to it, the address carries `kategoriya`, and a reload keeps the choice.
