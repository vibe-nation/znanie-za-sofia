---
name: sos-votes
description: Roll-call votes of Столичен общински съвет (СОС, council.sofia.bg), mandate 2023–2027 — download new session protocols, extract who voted за / против / въздържал се, rebuild the vote data and the dashboard, and answer questions from it. Use whenever the user asks to update, refresh or re-run the council votes („обнови гласуванията на СОС“, „има ли нови протоколи“, „добави новото заседание“), asks how a councillor or a group voted („как гласува Х по точка Y“, „кой гласува против бюджета“, „с кого гласува ГЕРБ“, „колко единна е групата на БСП“), reports that a councillor changed group, left or was replaced, asks to update the table of the committees' work („обнови показателите на комисиите“, „колко доклада е водила комисията по …“, committee-work.json), or mentions the votes dashboard, поименни гласувания, протоколи на СОС, decisions.csv or ballots.csv — even if they never say "skill" or "votes data".
---

# Votes of Столичен общински съвет

The council publishes a verbatim protocol of every session as a PDF. Each vote in it has the announced totals and a numbered roll call („Име Фамилия: За“). This skill turns those protocols into data, and the scripts in `scripts/` do all the mechanical work. They were tested against the whole mandate: 3,487 of 3,515 roll calls match the announced totals. Use them instead of writing new ones; fix them when the site or the protocol format changes.

Run every script with `python3 -I` (standard library only; `cookies.py` also needs the system `gi` and `cryptography` modules). The tools `pdftotext`, `pdftoppm`, `pdfinfo`, `tesseract` with `bul`, and `curl` must be installed. If one is missing, give the user the install command; do not run `sudo`.

## Where things are

| What | Where |
|---|---|
| Data directory (git-ignored) | `tmp/sos-votes-mandate/` |
| Roster of councillors, with term dates and list | `public/data/councillors.json` (term `2023`) |
| Group changes, name aliases, substitutes | `scripts/groups.json` |
| Dashboard page source | `assets/dashboard.html` |
| The committees' work, for the site's table | `public/data/committee-work.json` |
| Dashboard artifact (slug, link), once one is published | `dashboard.json` in the data directory |

The data directory holds:
- `sessions.json`: every session, keyed `YYYY-MM-DD-NN` (date + number, because several early sessions are all "№ 01"), with the protocol link.
- `protocols-text/protokol-<id>.layer.txt` (the PDF's text layer) and `.ocr.txt` (OCR, when the layer is unusable).
- `votes-mandate.json`: every parsed vote, including procedural ones and votes without a roll call.
- `decisions.csv`, `ballots.csv`, `members.csv`, `seats.csv`, `summary.json`: see "Answering questions".

## Answering questions

Most questions need no download: read the CSVs with a few lines of Python.

- `decisions.csv`: one row per roll-call vote. `vote_id`, `session`, `session_id`, `date`, `year`, `item` (agenda item; 0 = agenda and procedure), `subject`, `kind` (`main`, `revote`, `disputed`, `other`), `motion`, `outcome`, `passed`, `for`, `against`, `abstain`, `contested`, `protocol` (link to the PDF).
- `ballots.csv`: `vote_id`, `name`, `vote` (`За`, `Против`, `Въздържал се`), `group` (the councillor's group on the date of the vote).
- `members.csv`: `name`, `group` (latest), `last_vote`.
- `seats.csv`: `session_id`, `name`, `group`. Who held a seat at each session. A seat holder with no ballot for a vote did not vote (absent or not voting; the protocols do not say which).
- `summary.json`: counts, cohesion and agreement for the whole mandate and per year.

To find a decision, search `subject` and `motion` for keywords, then join `ballots.csv` on `vote_id`. One agenda item often has several votes (amendments, then the item as a whole): show them all, or pick `kind == main`, and say which.

Use the same definitions as the dashboard, so numbers agree:
- **Contested**: the minority (the smaller of "for" and "against + abstain") is at least 20% of the votes cast, or the motion was not adopted.
- **Cohesion of a group**: on contested votes, the share of its members' ballots that match the group's majority (votes with at least 2 members voting).
- **Agreement of two groups**: the share of contested votes on which their majorities voted the same (pairs with at least 10 shared votes).

Answer in Bulgarian. Link the protocol for any vote you cite, and mention the limits when they matter:
- some protocols are OCR'd, so single ballots can be missing;
- sessions from November 2023 to January 2024 have no published protocol;
- group dates marked INFERRED in `groups.json` are not official.

## Updating with new sessions

Protocols appear weeks after a session, so an update usually brings zero to two new ones.

### 1. Get the browser session

The site sits behind a bot defence (F5 BIG-IP) that answers scripts with 403 "Unsupported Browser". The arrangement for this one site is to use the user's own browser session: its cookies and its User-Agent, nothing else. Do not spoof other headers, solve CAPTCHAs or look for other ways around the block.

Ask the user to open https://council.sofia.bg/municipal-meetings in their Chromium and tell you when it has loaded. This gives fresh cookies, and it is their go-ahead. Then:

```bash
python3 -I .agents/skills/sos-votes/scripts/cookies.py \
  <chromium config dir> <auth dir>
```

`<chromium config dir>` is the browser's profile folder, the one that holds `Default/Cookies` and `Last Version`: usually `~/.config/chromium` or `~/.config/google-chrome`, and `~/.var/app/<app id>/config/chromium` for a Flatpak. Ask the user when it is at none of these.

`<auth dir>` is a new temporary folder outside the repository (your session's scratch folder, if you have one, or one made with `mktemp -d`), never inside it. The script exports only `*sofia.bg` cookies to a mode-600 `jar.txt`, plus `ua.txt`. Never print the jar. Delete `<auth dir>` when the update is done.

### 2. Download

```bash
python3 -I .agents/skills/sos-votes/scripts/fetch.py <auth dir> tmp/sos-votes-mandate
```

It fetches the session list, the pages of new sessions and of recent sessions still without a protocol, and the new protocol PDFs, one request a second. It only reads the cookie jar. Keep it that way: saving the cookies the server rotates got the session blocked once („Търсената страница е блокирана“).

If it stops with `BLOCKED`, ask the user to reload the site in the browser, run `cookies.py` again and rerun `fetch.py`; it continues where it stopped. Do not retry in a loop.

### 3. Text

```bash
python3 -I .agents/skills/sos-votes/scripts/text.py tmp/sos-votes-mandate
```

It writes the text layer, checks it (many 2025–2026 protocols have Cyrillic stored as Latin look-alikes, or no layer), and runs OCR when needed: a few minutes per protocol, in parallel. Run it in the background for more than one OCR. Once a protocol has text, its PDF in `pdf/` can be deleted.

### 4. Build and check

```bash
python3 -I .agents/skills/sos-votes/scripts/build.py tmp/sos-votes-mandate public/data/councillors.json
```

It rebuilds all outputs from all texts (about a minute) and ends with a report. Read the report; it is the quality gate:
- **Match rate** of roll calls against announced totals must stay at or above 99%. `parse.py` prints each mismatch as session, vote number, item, totals, named counts. Open that protocol's text at the vote and see what was misread.
- **New sessions** should list the new protocols, with a plausible number of votes (regular sessions usually have 40–130; extraordinary ones can have a handful or none).
- **Old sessions must not change** unless you changed `parse.py` or `groups.json`.
- **Names not in the roster** or **ballots without a group**: a new councillor, a substitute, or OCR noise. See step 5.
- **More than 61 seats** at a session: a term date or a substitute is missing. Fewer than 61 is normal while a seat is vacant.

Fix the cause and rebuild until the checks pass. Do not publish numbers from a failed build.

### 5. Group changes and new people

Every ballot carries the group the councillor was in on that date, so a missed change skews cohesion and agreement from that date on. After each update, look for changes:
- `tags.json` (rebuilt by `build.py`) lists the group tag each speaker carries per session („Име /Група/ - Изказване“). Compare the new sessions' tags with `members.csv`.
- The councillor list at https://council.sofia.bg/web/guest/councilors2023-2027 shows current groups, with dates of changes in brackets.
- A councillor who starts voting against their group most of the time may have left it. Treat that as a lead to check, and record it only as INFERRED if no source gives a date.

Record changes in `scripts/groups.json`: `moves` (name, first session date in the new group, group, source), `aliases` (the voting system's name → roster name), `substitutes` (people voting in place of a councillor). A councillor who is sworn in or leaves belongs in `public/data/councillors.json`, which is generated by a script kept outside the repository: change it in that script where you have it, and otherwise in the file, saying so in the report; then rebuild.

If `groups.json` changed, also update the methodology paragraph in `assets/dashboard.html` and section 5 of the shareable prompts `sos-votes-mandate.*.md` in the data directory, if they exist.

### 6. Dashboard

Skip this step when the data directory has no `dashboard.json`: no dashboard was published from it. Otherwise republish only when the data changed and the checks pass. Read `references/dashboard.md` first: it lists the calls, and the page may be shared publicly, in which case confirm with the user before writing to it.

### 7. The committees' work

`public/data/committee-work.json` is the table „Колко работа минава през всяка комисия“ on `/obshtinski-savetnitsi`. Its counts come from the same protocol texts, so bring them up to date whenever a protocol was added (and on request, „обнови показателите на комисиите“: then do steps 1–4 first, to have the newest protocols):

```bash
python3 -I .agents/skills/sos-votes/scripts/committees.py \
  tmp/sos-votes-mandate public/data/committees.json public/data/committee-work.json
npx prettier --write public/data/committee-work.json
```

The script rewrites `asOf` (the month of the last protocol counted, which the page prints under the table), `from`, `protocols`, `reports` and `committees` (`lead`, `opinions` by committee id), and leaves the rest of the file as it is. Its docstring says how a report is counted. Read what it prints, as with the build:
- **Old counts must only grow**, by about the reports of the new sittings (a regular sitting has 40–130 points). Each committee's line shows what it was before; a count that fell, or jumped with no new protocol, means the parsing changed.
- **„като водеща“ with no committee before it**: a name the OCR lost. A handful in the whole mandate is normal; more, and the script stops. Add the misreading to `NAMES` or `COMMITTEE`.
- **Committee names not recognised**: mostly „Постоянните комисии на Столичния общински съвет“ in general. A real committee here means a new or renamed one: give it a word in `NAMES`. The script also stops when `committees.json` has a committee that `NAMES` does not, or the other way round.
- **The sample** at the end: read a few lines against the committee named in them.

`money` in the file is kept by hand, and no script fills it: for each committee the sum of its field in the budget of `year`, in millions of euro (`amount`), what the sum is of (`note`) and its `sources`, each with a `quote` that has the figure. Change it when the council adopts a new budget or amends the year's: take the sums from the adopted budget or, failing that, from press reports of it, never from a draft, and leave a committee out when no sum of its own field is found. Change `year` with them. `posts` is by hand as well: the paragraph under „Комисии мандат 2023–2027“ on what a chair does and what a vice-chair, quoted from the committees' internal rules; it needs a look only when a new term's rules come out. The chairs in the table are not in this file: they are today's of `public/data/committees.json`.

After either change, rebuild the site: the page is prerendered from the data.

### 8. Report

Tell the user, in Bulgarian:
- which sessions were added and how many votes each brought;
- the match rate;
- group changes found and their sources;
- anything that still needs their decision (an inferred date, a name that could not be placed);
- whether the dashboard was republished;
- whether `committee-work.json` was brought up to date, and through which month.

## One vote on the site: `supervisory-board-vote.json`

`public/data/supervisory-board-vote.json` is the roll call on Решение № 340 of 11 July 2024, which elected the supervisory board of „Топлофикация София“; the „Избор“ card under the governance chain reads it. No script makes it: it was taken once from this data, and it is checked or remade by hand.

- **The vote**: `vote_id` `2024-07-11-15-48` in `decisions.csv` (item 16, the revote that adopted the report as a whole, 31 for, 29 against). The other votes on item 16 are amendments and earlier tries; do not take one of them.
- **`votes`**: one entry for each seat holder at session `2024-07-11-15` in `seats.csv` (61). `vote` is the ballot from `ballots.csv` for that `vote_id`, or `Не гласува` for a seat holder with no ballot; `party` is the ballot's `group` (the seat's `group` for one who did not vote); `photo` is `assets/councillors/<name in Latin, lower case, hyphens>.jpg`.
- **The rest**: `decision`, `date`, `report` (the report's number), `subject` (the rest of the agenda item, from „от …“), `proposedBy` (the report's authors), `link` and `page` (the protocol PDF at the roll call, `protokol-15#page=130`, pages 130–131) and `colors` (one colour a group). These are written by hand from the protocol, and stay as they are when the votes are remade.
- **The portraits** in `public/assets/councillors/` are the council's own, from its list of councillors. They stay out of `public/data/persons.json`, because councillors share names with people of the timeline. A councillor with no file there needs one before the entry can point at it.

`reshenie-340-2024-07-11.json` in the data directory, where it was kept, is the bare roll call it was first taken from (name, vote, group). After a rebuild that touched session `2024-07-11-15` (a parser fix, a name alias, a group change dated on or before that day), compare the vote against `supervisory-board-vote.json` and update `vote` and `party` where they differ; every count on the card follows from the entries. Say in the report if anything changed.

## When the scripts need fixing

- **The list or session pages changed** (no sessions found, no „Протокол“ link): save one page with `fetch.py`'s `get`, look at the HTML and adjust the regexes in `fetch.py`.
- **The protocol wording changed** (a new protocol with text but no votes): `parse.py` matches result lines with `RESULT`, roll-call lines with `NAME` and item headings with `ITEM`. OCR noise it already handles: quote marks read as `!` or `"`, zeros read as `(`, `|` or `О`, a digit glued to the next word („би“ = „6 и“). Counts that are not clean numbers, and totals above 61, are taken from the roll call.
- **A name is read wrongly**: `resolve()` in `parse.py` matches names against the roster after removing spaces and punctuation, reduces three-part names to first + last, and `canonicalize()` attaches rare variants by unique surname or drops them.

After any parser change, rebuild and compare with the previous build: old sessions should change only where you meant them to.
