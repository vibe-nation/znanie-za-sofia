# Council Votes Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A page `/glasuvaniya-sos` where a citizen picks a councillor of Столичен общински съвет (term 2023–2027) and sees every ballot, which groups they vote with, the votes by committee, and for each vote the protocol page and a quote; only verified votes enter any number.

**Architecture:** The `sos-votes` skill's scripts are fixed first (outcome, counts, declared ballots, page and quote), then a new `site.py` writes one compact file, `public/data/council-votes.json`, carrying its own `check` numbers. The page loads that file in the browser; pure functions in `src/app/services/council-votes/` decode it and compute everything, and a test holds them to `check`. The build prerenders the heading, the tiles, the roster and the group and committee tables from a small summary.

**Tech Stack:** Python 3 standard library (`python3 -I`, `unittest`), Angular 22 (signals, `@defer`, static prerender), Karma/Jasmine. No ECharts on this page.

**Spec:** `docs/superpowers/specs/2026-12-12-sos-votes-page-design.md`

## Global Constraints

- Reader-facing text Bulgarian, plain words: never „кохезия“, „спорни“, „роля“. A contested vote is „гласуване с разделен съвет“. Every percentage stands beside the count it is of. Code, comments and test names English; comments say why.
- **Only verified votes enter a count or a percentage.** An unverified vote is listed with the mark „несверено“ and its reason. Nothing uncertain is shown as certain.
- The outcome is `passed`, `failed` or `unread`, read from the chairman's words only, never from the numbers.
- A group is shown as a group only with at least 2 voting members in the period. „Независими“ and „ВМРО“ never get a group position.
- The protocol reference is „Протокол № N от DD.MM.YYYY г., стр. P“, linking `<protocol url>#page=P` (page of the PDF file), then a one-line quote.
- Nothing is corrected by hand in silence: a fix outside the scripts (a name, a date) goes into `groups.json` with its source.
- `councillors.json`, `committees.json`, `committee-work.json`, `supervisory-board-vote.json`, `persons.json` stay byte-identical.
- Python scripts run with `python3 -I` and import their siblings after `sys.path.insert(0, str(pathlib.Path(__file__).parent))`.
- Data directory: `tmp/sos-votes-mandate/` (git-ignored). Nothing under `tmp/`, no machine paths, in tracked files.
- The dashboard artifact is not republished and `assets/dashboard.html` is not edited.
- No Prettier on `council-votes.json` (compact on purpose); add it to `.prettierignore`. Prettier on the TypeScript and SCSS you touch.
- No commits and no pushes: the user has not asked for them. The tree has unrelated uncommitted work; do not touch it.

## Review Focus

- A councillor with no verified contested vote in the chosen period (joined in 2026, period 2024) → the view says „Няма гласувания в този период“; no `NaN%`, no empty bars. (Task 8, Task 10)
- `?savetnik=` or `?glasuvane=` naming nobody → the page opens with nothing chosen and no error. (Task 9)
- A group that exists in only part of the period (ПП–ДБ–Спаси София in 2026) → no row, no column, no empty cell. (Task 8)
- The result line is the first line of a PDF page, or the roll call runs onto the next → `page` is the page of the result line. (Task 1)
- `council-votes.json` fails to load → the prerendered part stays, and the lists show „Данните не се заредиха. Опитайте отново.“ (Task 9)

---

## File map

| File | Responsibility |
|---|---|
| `.agents/skills/sos-votes/scripts/protocol.py` (new) | Pure readers of protocol text: pages, counts, outcome, declared ballots, subject |
| `.agents/skills/sos-votes/scripts/stats.py` (new) | `majority`, `contested`, `summarize`: one definition for `analyze.py` and `site.py` |
| `.agents/skills/sos-votes/scripts/lead.py` (new) | The leading committee of each agenda point, for `committees.py` and `site.py` |
| `.agents/skills/sos-votes/scripts/site.py` (new) | Writes `public/data/council-votes.json` |
| `.agents/skills/sos-votes/scripts/tests/test_*.py` (new) | `unittest` for the four modules |
| `parse.py`, `analyze.py`, `build.py`, `committees.py`, `groups.json` (modify) | Use the modules; record uncertainty |
| `src/app/services/council-votes/model.ts` | The file's types and `decode()` |
| `src/app/services/council-votes/stats.ts` | Period, tiles, group tables, committee table, councillor profile |
| `src/app/services/council-votes/list.ts` | Filters, search, URL parameters, the vote's label and reference |
| `src/app/pages/votes-page/` | The page: shell, period, tiles, sections, side panel |
| `src/app/component/votes-*/` | `votes-councillor-picker`, `votes-councillor-view`, `votes-group-tables`, `votes-committee-table`, `votes-list`, `votes-card` |

---

### Task 1: Readers of the protocol text

**Files:**
- Create: `.agents/skills/sos-votes/scripts/protocol.py`, `.agents/skills/sos-votes/scripts/tests/test_protocol.py`

**Interfaces:**
- Produces:
  - `paged_lines(text: str, ocr: bool) -> list[tuple[int, str]]`: every line with its PDF page from 1. Layer text: a form feed ends a page. OCR text: `text.py` writes each page followed by a line holding its number; those marker lines are consumed in sequence (`1`, `2`, …) and not returned.
  - `printed_page(lines_of_page: list[str]) -> int | None`: the last non-empty line if it is 1–3 digits, else `None`.
  - `read_count(raw: str) -> int | None`: digits as they are; the known look-alikes (`О о O o ( | [ ]` → 0, `З з` → 3, `б Б` → 6, `l I` → 1) replaced; anything else, or an empty string, → `None`.
  - `read_outcome(text: str) -> str`: `'quorum'`, `'passed'`, `'failed'` or `'unread'`.
  - `declared(text: str, seats: list[str]) -> tuple[list[dict], list[str]]`: ballots declared after the roll call, `{'name', 'vote': 'for'|'against'|'abstain', 'was': same or None, 'quote'}`, and the sentences that name nobody uniquely.
  - `clean_subject(raw: str) -> str | None`.

- [ ] **Step 1: Write the failing tests** in `tests/test_protocol.py` (`unittest.TestCase`), with these cases:

```python
def test_layer_pages_split_on_form_feed(self):
    self.assertEqual(paged_lines('a\nb\n\x0cc', ocr=False), [(1, 'a'), (1, 'b'), (2, 'c')])
def test_result_line_first_on_a_page_belongs_to_that_page(self):
    self.assertEqual(paged_lines('x\n\x0cРезултат от гласуването', ocr=False)[-1], (2, 'Резултат от гласуването'))
def test_ocr_page_markers_are_consumed_in_sequence(self):
    # the "1" inside page 2 is text, not a marker: the next marker expected is 2
    self.assertEqual(paged_lines('a\n1\nb\n1\nc\n2\n', ocr=True), [(1, 'a'), (2, 'b'), (2, '1'), (2, 'c')])
def test_counts(self):
    for raw, n in [('31', 31), ('О', 0), ('(', 0), ('З1', 31), ('б', 6), ('', None), ('би', None)]:
        self.assertEqual(read_count(raw), n, raw)
def test_outcome(self):
    cases = {
        'Приема се.': 'passed', 'Предложението е прието.': 'passed', 'Господин Х е избран за заместник-председател.': 'passed',
        'Приема предложението на вносителя.': 'passed', 'Не се приема.': 'failed',
        'Предложението на господин Борис Бонев не се приема.': 'failed', 'Предложението не е прието.': 'failed',
        'Имаме кворум, колеги.': 'quorum', 'Няма кворум.': 'quorum', 'Разглеждането на доклада се отлага.': 'unread',
        'Не се приема предложението. Приема се докладът.': 'unread', '': 'unread',
    }
    for text, want in cases.items():
        self.assertEqual(read_outcome(text), want, text)
def test_declared_ballot_resolves_initial_and_surname(self):
    got, notes = declared('Г-н Р. Александров казва, че не е успял да гласува и гласът му да се зачете „За“. Приема се.', ['Радослав Александров', 'Анна Стойкова'])
    self.assertEqual([(d['name'], d['vote'], d['was']) for d in got], [('Радослав Александров', 'for', None)])
def test_declared_correction_keeps_what_was_recorded(self):
    got, _ = declared('Г-жа В. Григорова казва, че е гласувала „За“, но гласът й да се зачете „Против“.', ['Ваня Григорова'])
    self.assertEqual((got[0]['vote'], got[0]['was']), ('against', 'for'))
def test_declared_ambiguous_name_becomes_a_note(self):
    got, notes = declared('Г-н И. Иванов казва, че не е успял да гласува и гласът му да се зачете „За“.', ['Иван Иванов', 'Ивайло Иванов'])
    self.assertEqual((got, len(notes)), ([], 1))
def test_subject(self):
    self.assertEqual(clean_subject('предоставяне на имот.\n 83\n'), 'Предоставяне на имот.')
    self.assertIsNone(clean_subject('Госпожа Грети Стефанова - председателстваща заседанието'))
```

- [ ] **Step 2: Run** `python3 -I -m unittest discover -s .agents/skills/sos-votes/scripts/tests -t .agents/skills/sos-votes/scripts` → FAIL (no module `protocol`).
- [ ] **Step 3: Implement `protocol.py`.** `read_outcome` looks at the whole text given, case-insensitively: rejection words (`не се приема(т)`, `не е прието/приет/приета`, `не са приети`, `отхвърл`) and acceptance words (`приема(т) се`, `се приема(т)`, `е прието/приет/приета`, `са приети`, `приема предлож`, `е избран(а)`), acceptance searched after the rejection matches are cut out; both present → `unread`; neither and `кворум` → `quorum`. `declared` splits on sentences holding `да се зачет`, reads the quoted ballot at the end as `vote` and one after `гласувал(а)` as `was`; a name is `initial(s). Surname` and resolves when exactly one seat has that surname and a first name starting with the initial. `clean_subject` returns `None` when the text opens with `Господин|Госпожа|Г-н|Г-жа`.
- [ ] **Step 4: Run the tests** → PASS.

### Task 2: The parser records what it is sure of

**Files:**
- Modify: `.agents/skills/sos-votes/scripts/parse.py`, `.agents/skills/sos-votes/scripts/build.py`
- Create: `.agents/skills/sos-votes/scripts/tests/test_parse.py`

**Interfaces:**
- Consumes: Task 1's functions.
- Produces: every vote in `votes-mandate.json` gains `page: int`, `printed_page: int | None`, `quote: str` (the result line, whitespace squeezed, at most 120 characters cut at a word), `result` (`passed|failed|unread|quorum`), `announced: {for, against, abstain}` (each `int | None`, as read), `declared: list`, `notes: list[str]`, `scanned: bool`, `outcome` (now uncut, up to the roll call), `subject` (cleaned, or `None`) and `heading` (first line under „Точка N“). `passed` stays, `= result == 'passed'`. `totals` keeps its present meaning. New: `verified: bool` and `reasons: list[str]` from `count-mismatch` (announced read, ≠ roll call), `count-unread` (an announced count is `None`), `outcome-unread`.

- [ ] **Step 1: Write the failing test** `tests/test_parse.py`: it builds a temporary folder with a one-session `sessions.json`, a roster of three names and a two-page layer text with one clean vote on page 2 and one whose announced „за“ is unreadable, runs `parse.py` on it with `subprocess`, and asserts for the first vote `page == 2`, `result == 'passed'`, `verified is True`, `quote` starting `Резултат от гласуването`, and for the second `verified is False` and `reasons == ['count-unread']`. Lower the roll-call threshold through nothing: the fixture is read from `votes-mandate.json`, which keeps every vote.
- [ ] **Step 2: Run it** → FAIL (`KeyError: 'page'`).
- [ ] **Step 3: Change `parse.py`**: read lines through `paged_lines` (the page of line `i` wherever `lines[i]` is used), take the fields above, drop the `[:300]` cut of `outcome`, keep the old `unclear` logic for `totals`.
- [ ] **Step 4: Extend `build.py`'s report** with the audit, printed after the match rate:

```
audit of roll-call votes: N in all
  verified                 n
  count-mismatch           n
  count-unread             n
  outcome-unread           n
  quorum checks (left out) n
  with a declared ballot   n   (ballots: n, of them corrections: n; sentences naming nobody: n)
  from scanned protocols   n
```

- [ ] **Step 5: Run the unit tests** → PASS. **Run the build**: `python3 -I .agents/skills/sos-votes/scripts/build.py tmp/sos-votes-mandate public/data/councillors.json`. Expected: the check „vote counts of old sessions changed“ fires once (quorum votes go in Task 3; if counts change here, find out why before going on).
- [ ] **Step 6: Review by hand** every vote whose `passed` differs from the previous `decisions.csv` (keep a copy of the old file first): read the outcome text of each, about 70. Each must now agree with its text; fix `read_outcome` and its test for any that does not.

### Task 3: One set of definitions, and the uncertain groups

**Files:**
- Create: `.agents/skills/sos-votes/scripts/stats.py`, `.agents/skills/sos-votes/scripts/tests/test_stats.py`
- Modify: `.agents/skills/sos-votes/scripts/analyze.py`, `.agents/skills/sos-votes/scripts/groups.json`

**Interfaces:**
- Produces:
  - `majority(counts: Mapping[str, int]) -> str | None`: the single most frequent of `for|against|abstain`, `None` on a tie or no ballots. (A tie is no position; the old code let the roll call's order decide.)
  - `is_contested(totals: dict, passed: bool) -> bool`: the spec's definition.
  - `summarize(votes: list[dict]) -> dict`: `{'votes', 'contested', 'failed', 'cohesion': {group: share}, 'agreement': {'A|B': [share, n]}}`; each vote is `{'totals', 'passed', 'ballots': [(group, vote)]}`. Cohesion: votes with ≥ 2 ballots of the group, `max(count) / ballots`. Agreement: pairs where both groups have a `majority`, at least 10 such votes.
  - `analyze.py` leaves out votes with `result == 'quorum'`; `ballots.csv` and `seats.csv` gain a last column `unsure` (`1` or empty); `decisions.csv` gains `result`, `verified`, `reasons` (joined with `;`), `page`.
  - `groups.json`: a move may carry `"unsureFrom"` and `"sureFrom"` (ISO days): the councillor's group is unsure from the first to the day before the second; a substitute may carry `"unsure": true`: every ballot of theirs is unsure.

- [ ] **Step 1: Write the failing tests** `tests/test_stats.py`:

```python
def test_majority(self):
    self.assertEqual(majority({'for': 3, 'against': 1}), 'for')
    self.assertIsNone(majority({'for': 2, 'against': 2}))
    self.assertIsNone(majority({}))
def test_contested(self):
    self.assertTrue(is_contested({'for': 40, 'against': 8, 'abstain': 2}, True))     # 10 of 50
    self.assertFalse(is_contested({'for': 41, 'against': 7, 'abstain': 2}, True))    # 9 of 50
    self.assertTrue(is_contested({'for': 50, 'against': 0, 'abstain': 0}, False))
def test_tied_group_has_no_position_in_agreement(self):
    # 10 contested votes: A all for, B split 1-1 → no pair 'A|B'
    ...
def test_cohesion_counts_the_tied_vote(self):
    # B split 1-1 in every vote → cohesion['B'] == 0.5
    ...
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement `stats.py`**; make `analyze.py` use it (its own `summarize` goes), drop quorum votes, write the new columns.
- [ ] **Step 4: `groups.json`.** For Благовест Георгиев: `unsureFrom` is the day after the last sitting where `tags.json` or a dated source shows him in the list's group, or `2023-11-13` if none does; `sureFrom` is the day of the earliest dated source that shows him independent (a Wayback capture of `council.sofia.bg/councilors2023-2027`, or the press), written into `source`. If no dated source is found, leave `sureFrom` out: unsure to the end. Антон Бранков: `"unsure": true`. Say in the report which dates were found.
- [ ] **Step 5: Rebuild** (as in Task 2). Expected: old sessions change by the quorum votes only; `summary.json` changes. Record the audit block the build prints: Task 5 puts it in the file. Then compare vote `2024-07-11-15-49` with `public/data/supervisory-board-vote.json` as `SKILL.md` says („One vote on the site“); the file is not to be changed here, so report any difference to the user instead.

### Task 4: The leading committee, shared

**Files:**
- Create: `.agents/skills/sos-votes/scripts/lead.py`, `.agents/skills/sos-votes/scripts/tests/test_lead.py`
- Modify: `.agents/skills/sos-votes/scripts/committees.py`

**Interfaces:**
- Produces: `leading(text: str) -> Iterator[dict]`: for each agenda point with opinions, once, `{'number': int, 'leader': str | None, 'quote': str | None, 'named': list[str | None], 'unnamed': bool}`; `leader` is a committee id of `NAMES`; `quote` is the protocol's words up to and including „като водеща“, at most 160 characters, starting at the committee's name. `NAMES` lives in `lead.py`.

- [ ] **Step 1:** Save the present output: `cp public/data/committee-work.json <scratch>/committee-work.before.json`.
- [ ] **Step 2: Write the failing test**: a point whose paragraph is „Постоянната комисия по финанси и бюджет, като водеща, и Постоянната комисия по транспорт подкрепят доклада.“ gives `leader == 'finance'`, `'транспорт'` among the named as `transport`, and `quote.endswith('като водеща')`; a point with opinions and no „като водеща“ gives `leader is None`.
- [ ] **Step 3: Move** `NAMES`, `ITEM`, `SPEAKER`, `COMMITTEE`, `LEADS`, `committee`, `mentions`, `points` and the leader logic into `lead.py`; `committees.py` counts from `leading()` and keeps its report.
- [ ] **Step 4: Run** the tests → PASS; run `committees.py` as in `SKILL.md` step 7 and `diff` the result with the saved copy → no difference.

### Task 5: The site's file

**Files:**
- Create: `.agents/skills/sos-votes/scripts/site.py`, `.agents/skills/sos-votes/scripts/tests/test_site.py`, `public/data/council-votes.json`
- Modify: `.prettierignore`

**Interfaces:**
- Consumes: `votes-mandate.json`, `decisions.csv`, `ballots.csv`, `seats.csv`, `sessions.json` of the data directory; `public/data/committees.json` (labels), `public/data/councillors.json` (`fullName`, party colours); `stats.summarize`, `lead.leading`.
- Produces: `python3 -I site.py <data dir> <committees.json> <councillors.json> <out>` writes, without indentation:

```jsonc
{
  "description": "…",                       // one English line, as the other data files have
  "from": {"no": 2, "date": "2024-02-08"}, "asOf": {"no": 72, "date": "2026-11-19"},
  "protocols": 72,                           // protocols read, with or without a roll call
  "groups": [{"name": "ГЕРБ–СДС", "color": "#…"}],
  "committees": [{"id": "finance", "label": "Финанси и бюджет"}],
  "members": [{"name": "Борис Бонев", "fullName": "…", "slug": "boris-bonev"}],
  "sessions": [{"id": "2024-07-11-15", "no": 15, "date": "2024-07-11", "protocol": "https://…/protokol-15",
                "scanned": false, "seats": [[0, 3], [5, 1, 1]]}],        // [member, group, unsure?]
  "points": [{"session": 0, "no": 16, "subject": "…", "heading": "…", "committee": "economy", "committeeQuote": "…"}],
  "votes": [{"id": "2024-07-11-15-49", "point": 12, "kind": "revote", "motion": "…", "outcome": "…",
             "result": "passed", "announced": [31, 29, 0], "counted": [31, 29, 0], "reasons": [],
             "page": 130, "printedPage": 128, "quote": "…", "ballots": "fa-s…",
             "declared": [{"member": 7, "vote": "f", "was": null, "quote": "…"}], "notes": ["…"]}],
  "audit": {"votes": 0, "verified": 0, "reasons": {"count-mismatch": 0, "count-unread": 0, "outcome-unread": 0},
            "declared": 0, "scanned": 0, "checkedByHand": null},
  "check": {"all": {…}, "2024": {…}}        // stats.summarize over the verified votes, sure ballots only
}
```

  `ballots` has one character for each seat of the vote's session, in the order of `seats`: `f` за, `a` против, `s` въздържал се, `-` no ballot, `d` no ballot and a declared one, `c` a recorded ballot the councillor declared wrong. Empty and `null` fields are left out. `members[].slug` is the name in Latin, lower case, hyphens (the transliteration of `src/app/services/translit.ts`: copy its table). Group colours: the party colours of `councillors.json` where a group is one party's, the colours of `supervisory-board-vote.json` for the rest; a group with no colour found stops the script.

- [ ] **Step 1: Write the failing test** `tests/test_site.py`: from a fixture data directory of one session, three seats and two votes (one verified, one `count-mismatch`), assert `ballots` strings by seat order, that `check['all']['votes'] == 1`, that a declared ballot gives `d` and an entry in `declared`, and that an unsure seat's ballot is absent from `check`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement `site.py`.** It ends by printing the audit, the file's size, and the ten largest fields by bytes.
- [ ] **Step 4: Run it on the real data.** Expected: the file is under 4 MB; every vote has `page ≥ 1`; vote `2024-07-11-15-49` has `page == 130`; `check.all.votes == audit.verified`.
- [ ] **Step 5:** add `public/data/council-votes.json` to `.prettierignore`.

### Task 6: Check against the PDFs by hand

Needs the user: ask them to open https://council.sofia.bg/municipal-meetings in their Chromium, then follow `SKILL.md` steps 1–4 (this also brings any protocol newer than № 72; rerun Tasks 2–5's build and `site.py` if one came).

- [ ] **Step 1:** With a fixed seed, pick 30 verified votes: 10 from clean protocols, 10 from scanned ones, 10 with a declared ballot, from at least 6 protocols. Download those protocols' PDFs (`fetch.py` keeps them in `pdf/`; one request a second).
- [ ] **Step 2:** For each vote open the PDF page (`pdftoppm -f P -l P -r 100 -png`, and read the image) and compare: the page, the three counts, the outcome, five ballots chosen at random, each declared ballot. Write the table to `tmp/sos-votes-mandate/verification-2026-12.md`.
- [ ] **Step 3:** Any mismatch in a verified vote: stop, tighten the rule in `protocol.py`/`parse.py` with a test, rebuild, and repeat this task with a new seed. No mismatch: set `audit.checkedByHand` to `{"date": "<today>", "votes": 30, "protocols": n}` through a `site.py` argument `--checked <date> <votes> <protocols>` and rerun it.
- [ ] **Step 4:** Report to the user: the audit numbers, the result of the check, the group dates found in Task 3. **Do not start Task 9 before this step.** Tasks 7 and 8 need only the file's shape and may go on meanwhile.

### Task 7: The file in TypeScript

**Files:**
- Create: `src/app/services/council-votes/model.ts`, `src/app/services/council-votes/model.spec.ts`

**Interfaces:**
- Produces:

```ts
export type Ballot = 'for' | 'against' | 'abstain' | 'none' | 'declared' | 'corrected';
export type Result = 'passed' | 'failed' | 'unread';
export type Reason = 'count-mismatch' | 'count-unread' | 'outcome-unread';
export interface VotesFile { /* the JSON of Task 5, field for field */ }
export interface Seat { member: number; group: number; unsure: boolean; }
export interface Vote {
  id: string; date: string; year: string; session: number; point: number;
  kind: 'main' | 'revote' | 'disputed' | 'other'; motion?: string; outcome: string; result: Result;
  announced: readonly (number | null)[]; counted: readonly number[];
  verified: boolean; reasons: readonly Reason[]; scanned: boolean; contested: boolean;
  page: number; printedPage?: number; quote: string;
  seats: readonly Seat[]; ballots: readonly Ballot[];           // by seat
  declared: readonly { member: number; vote: Ballot; was?: Ballot; quote: string }[]; notes: readonly string[];
  committee?: string;
}
export interface Votes { file: VotesFile; votes: readonly Vote[]; memberBySlug: ReadonlyMap<string, number>; }
export function decode(file: VotesFile): Votes;
export function isContested(counted: readonly number[], result: Result): boolean;
```

- [ ] **Step 1: Write the failing spec** with a hand-made two-session file: `decode` gives `ballots` `['for', 'against', 'none', 'declared']` for `"fa-d"`; `verified` is `reasons.length === 0`; `contested` is `false` for `[41, 7, 2]` passed and `true` for `[40, 8, 2]` passed and for anything failed, and `false` whenever `result === 'unread'`; a `ballots` string shorter than the seats throws `Error('council-votes.json: vote <id> has N ballots for M seats')`.
- [ ] **Step 2: Run** `npx ng test --watch=false --browsers=ChromeHeadless --include='**/council-votes/*.spec.ts'` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.

### Task 8: The numbers

**Files:**
- Create: `src/app/services/council-votes/stats.ts`, `stats.spec.ts`, `stats.real.spec.ts`

**Interfaces:**
- Consumes: Task 7.
- Produces:

```ts
export type Period = 'all' | string;                                   // a year
export function inPeriod(votes: Votes, period: Period): readonly Vote[];
export function majority(counts: Record<'for' | 'against' | 'abstain', number>): 'for' | 'against' | 'abstain' | null;
export interface Tiles { votes: number; verified: number; contested: number; failed: number; sessions: number; }
export function tiles(votes: readonly Vote[]): Tiles;                  // contested, failed: of the verified
export function shownGroups(votes: Votes, of: readonly Vote[]): number[];   // ≥ 2 voting members in a vote; never „Независими“, „ВМРО“
export function cohesion(votes: Votes, of: readonly Vote[]): { group: number; share: number; ballots: number }[];
export function agreement(votes: Votes, of: readonly Vote[]): { a: number; b: number; share: number; votes: number }[];
export interface CommitteeRow { id: string; label: string; reports: number; passed: number;
  groups: { group: number; supported: number; of: number }[]; }
export function committeeRows(votes: Votes, of: readonly Vote[], contestedOnly: boolean): CommitteeRow[];
export interface Profile {
  member: number; groups: { group: number; from: string; to: string; unsure: boolean }[];
  seatVotes: number; counts: Record<Ballot, number>;
  withGroups: { group: number; own: boolean; together: Vote[]; apart: Vote[] }[];
  byCommittee: { id: string; label: string; counts: Record<'for' | 'against' | 'abstain', number> }[];
}
export function profile(votes: Votes, of: readonly Vote[], member: number, contestedOnly: boolean): Profile;
export function summary(votes: Votes): VotesSummary;                   // what the build prerenders, period 'all'
```

  Rules, all from the spec: only `verified` votes and only ballots whose seat is not `unsure`; `declared` and `corrected` ballots count for nothing but `Profile.counts`; `withGroups` lists a group with at least 10 votes in `together + apart`; the decisive vote of a point is its last `main` vote, or a `revote` that follows it; a group supports a report when `for` is more than half of its ballots cast.

- [ ] **Step 1: Write the failing specs.** `stats.spec.ts` on small hand-made files, one `it` each: an unverified vote changes no number; an unsure seat's ballot changes no group's number; a tied group is absent from `agreement` for that vote; a one-member group and „Независими“ are not in `shownGroups`; a group absent from the period has no row and no column (Review Focus); `profile` of a member with no verified contested vote in the period returns `withGroups: []` and `seatVotes: 0` without `NaN` (Review Focus); `committeeRows` takes the revote after the main vote as decisive; `profile.counts.declared` counts a `d` ballot and `counts.for` does not.
  `stats.real.spec.ts`: `fetch('/data/council-votes.json')`, then for `all` and each year of `file.check`, `tiles`, `cohesion` (rounded to 3 places) and `agreement` equal `check`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS, the real-file spec included.

### Task 9: The page, the list and the card

**Files:**
- Create: `src/app/pages/votes-page/votes-page.component.{ts,html,scss}`, `src/app/services/council-votes/list.ts`, `list.spec.ts`, `src/app/component/votes-list/`, `src/app/component/votes-card/`
- Modify: `src/app/site.ts` (`PATHS.votes = 'glasuvaniya-sos'`), `src/app/app.routes.ts`, `src/app/app.routes.server.ts`, `src/app/pages/page-data.ts` (`votesSummaryResolver`, through `CatalogService.fileData('votes', 'council-votes.json', …)`), `src/app/component/navigation/navigation.component.html` (third link „Гласувания“), `scripts/finish-pages.mjs` (`'glasuvaniya-sos': ['public/data/council-votes.json']`)

**Interfaces:**
- Consumes: Tasks 7 and 8.
- Produces:

```ts
export interface ListFilter { text: string; committee: string | null; member: number | null;
  ballot: Ballot | null; againstOwnGroup: boolean; contestedOnly: boolean; failedOnly: boolean; ids: ReadonlySet<string> | null; }
export function filterVotes(votes: Votes, of: readonly Vote[], filter: ListFilter): Vote[];   // newest first
export function kindLabel(kind: Vote['kind']): string;
export function reference(votes: Votes, vote: Vote): { label: string; link: string; quote: string; scanned: boolean };
export function readParams(votes: Votes, params: ParamMap): { member: number | null; committee: string | null; vote: Vote | null };
export const SCANNED_NOTE = 'Протоколът е сканиран: в PDF файла не може да се търси. Цитатът е от машинно разчитане и може да има грешки.';
```

  Fixed copy: page title „Гласувания в Столичния общински съвет 2023–2027“; lead „Как гласува всеки общински съветник: от протоколите на съвета, <месец година> – <месец година>.“; tiles „гласувания“ with „от тях N сверени“ under it, „с разделен съвет“, „неприети предложения“, „заседания с поименни гласувания“; first mention of „с разделен съвет“ carries „поне една пета от гласувалите не са подкрепили предложението, или то не е прието“; `kindLabel`: „Гласуване по основния въпрос“, „Прегласуване“, „Оспорено гласуване“, „Друго гласуване по точката“; reasons: „списъкът дава A „за“, B „против“, C „въздържали се“, а са обявени X, Y, Z“, „обявеният сбор не се чете в протокола“, „изходът не е разчетен от протокола“; result: „ПРИЕТО“, „НЕПРИЕТО“, „ИЗХОДЪТ НЕ Е РАЗЧЕТЕН“; ballots: „За“, „Против“, „Въздържал се“, „Не гласувал“, „Заявил след гласуването: …“, „По списъка: …; заявил: …“; load error: „Данните не се заредиха. Опитайте отново.“; reference as in Global Constraints, with „стр. P от протокола (стр. F от PDF файла)“ when `printedPage` differs.

- [ ] **Step 1: Write the failing spec** `list.spec.ts`: search is case-blind over subject and motion; filters add up; `againstOwnGroup` keeps only votes where the member's ballot differs from their group's `majority`; `reference` gives `…/protokol-15#page=130` and „Протокол № 15 от 11.07.2024 г., стр. 130“; `readParams` with an unknown slug or vote id gives `null` for it and does not throw (Review Focus).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement `list.ts`** → PASS.
- [ ] **Step 4: The page.** Follow `pages/councillors-page` for the shell (navigation, `pg pg--full`, `detail-panel`, Escape closes, `SeoService`, breadcrumbs). The resolver's summary is drawn at once; the full file is fetched with `DataService` after the first render, and a failure sets the load error in place of the lists while the prerendered part stays (Review Focus: write a component spec that fails the request and expects the message and the title both). The period is `app-segmented`; the choice and the query parameters `savetnik`, `komisiya`, `glasuvane` are kept in the address with `Router.navigate([], { queryParams, queryParamsHandling: 'merge', replaceUrl: true })`.
- [ ] **Step 5: `votes-list`** (inputs `votes`, `rows: Vote[]`, `member: number | null`; output `picked: Vote`): 50 rows a page with „Покажи още“; a row is date, „Заседание № N“, „т. N“, the subject (or „Точка N“ and the heading), `kindLabel` and the motion when there is one, the counts, the result, the marks „несверено“ and „сканиран протокол“, and with `member` set their ballot and their group's majority. **`votes-card`** (input `vote`; output `member`): the head as in the spec's sketch, the sides by group reusing `VOTE_SIDE_COLORS`/`VOTE_SIDE_INK` of `services/council-vote.ts`, the reasons when unverified, declared ballots with their quotes, the committee with `committeeQuote`, the reference.
- [ ] **Step 6: Verify:** `npm run lint`; the specs; `npm start` and open `/glasuvaniya-sos?glasuvane=2024-07-11-15-49`: the card shows 31 за, 29 против and the link opens page 130.

### Task 10: Choosing a councillor, and their view

**Files:**
- Create: `src/app/component/votes-councillor-picker/`, `src/app/component/votes-councillor-view/`
- Modify: `src/app/pages/votes-page/`

**Interfaces:**
- Consumes: `profile`, `filterVotes`, `Votes`; portraits through `toPersonRoster` of `services/person-photo` from `councillor-photos.json` by `fullName`.
- Produces: `<app-votes-councillor-picker [votes] [summary] (picked)="member">`; `<app-votes-councillor-view [votes] [period] [member] (filter)="ListFilter patch" (back)>`.

- [ ] **Step 1: Picker.** Headings by the councillor's latest group, largest first, each with its count; „ВМРО“ and „Независими“ under their own headings; „Вече не са в съвета“ last but one; „Временно заместващ“ last, with the mark „несигурно“ and no portrait. The search narrows as one types and matches first or last name, case-blind. Drawn from the resolver's summary, so the build writes the names.
- [ ] **Step 2: View.** As the spec's sketch: name, groups with dates („?“ and „датата е изведена от гласовете му, не от източник“ on an unsure stretch), „Гласувал в N от M гласувания, докато е имал място в съвета“, four buttons that are counts and filters, a fifth line „Заявил след гласуването: N“ when not zero, the strip, „С кои групи гласува“ with the own group first and „заедно в N“ / „различно в N“ as links that set `ids`, the switch „с разделен съвет / всички гласувания“, „По комисии“, then `votes-list` with `member`. With no vote in the period: „Няма гласувания в този период“ and nothing else under the name (Review Focus: component spec).
- [ ] **Step 3: Verify** in the browser: three councillors, one of them Благовест Георгиев and one who left the council; phone width (390 px).

### Task 11: The groups and the committees

**Files:**
- Create: `src/app/component/votes-group-tables/`, `src/app/component/votes-committee-table/`
- Modify: `src/app/pages/votes-page/`

**Interfaces:**
- Consumes: `cohesion`, `agreement`, `committeeRows`, `shownGroups`; the summary for the prerender.
- Produces: `<app-votes-group-tables [votes] [of]>`, `<app-votes-committee-table [votes] [of] (picked)="{ committee: string }">`.

- [ ] **Step 1:** „Кои групи гласуват заедно“: a table, a cell is the share with the count in its title and a tint by the share; pairs under 10 votes are „–“. „Колко единна е всяка група“: bars with the share and „от N гласа“. Under both: „„Независими“ не са група и нямат обща позиция; ВМРО е с един съветник. Затова не са в таблиците.“
- [ ] **Step 2:** „По комисии“: the switch „всички доклади / само с разделен съвет“; columns „доклади“, „приети“, then the shown groups; a cell under 5 reports is pale with its count; a press on a row sets the list's committee and scrolls to the list.
- [ ] **Step 3:** „Как са изчислени числата“ at the foot (`app-fold-text`, texts built in the page from `file.audit`): the definitions of the spec in plain words, the audit counts by reason, „Проверени на ръка срещу протокола: N гласувания на DD.MM.YYYY г.“ from `checkedByHand`, the protocols with no roll call, the sittings with no protocol, and „Данни до протокол № N от DD.MM.YYYY г.“.
- [ ] **Step 4: Verify:** `npm run build:pages`, then in `dist/…/browser/glasuvaniya-sos/index.html` find the title, a councillor's name, a group table cell and a committee's label; the page is in `sitemap.xml`.

### Task 12: The link from the councillors' page, and the documents

**Files:**
- Modify: `src/app/component/detail-card-body/` (or where the councillor's card of term 2023 is built: find it from `councillorOfBar`), `AGENTS.md`, `public/data/README.md`, `.agents/skills/sos-votes/SKILL.md`

- [ ] **Step 1:** A councillor's card for a mandate of term `2023` gets the link „Как гласува“ to `/glasuvaniya-sos?savetnik=<slug>`, with a spec that a card of term `2019` has none.
- [ ] **Step 2:** `AGENTS.md`: a bullet for `council-votes.json` in the style of its neighbours (what it is, who makes it, the ballot characters, `check`, `audit`, no Prettier). `README.md`: its line, Bulgarian then English. `SKILL.md`: the new modules in „Where things are“; `result`, `verified`, `declared`, `unsure` in „Answering questions“; a step after „Build and check“ for `site.py`; „Group changes“ gains `unsureFrom`/`sureFrom`/`unsure`; the tests' command under „When the scripts need fixing“; the hand check of Task 6 as a step to repeat when the parser changes.
- [ ] **Step 3: Final run:** the Python tests, `npx ng test --watch=false --browsers=ChromeHeadless`, `npm run lint`, `npm run build:pages` → all pass. `git status`: only the files of this plan are new or changed besides what was already uncommitted.
