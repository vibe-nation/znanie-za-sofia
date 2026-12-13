---
name: sos-votes
description: Roll-call votes of Столичен общински съвет (СОС, council.sofia.bg), mandate 2023–2027 — download new session protocols, extract who voted за / против / въздържал се, rebuild the vote data, the site's page of the council's votes (/glasuvaniya-sos, public/data/council-votes.json), check a sample by hand against the PDFs, and answer questions from it. Use whenever the user asks to update, refresh or re-run the council votes („обнови гласуванията на СОС“, „има ли нови протоколи“, „добави новото заседание“), asks how a councillor or a group voted („как гласува Х по точка Y“, „кой гласува против бюджета“, „с кого гласува ГЕРБ“, „колко единна е групата на БСП“), reports that a councillor changed group, left or was replaced, asks to update the table of the committees' work („обнови показателите на комисиите“, „колко доклада е водила комисията по …“, committee-work.json), or mentions the votes page, council-votes.json, the hand check, поименни гласувания, протоколи на СОС, decisions.csv or ballots.csv — even if they never say "skill" or "votes data".
---

# Votes of Столичен общински съвет

The council publishes a verbatim protocol of every session as a PDF. Each vote in it has the counts the chairman announces, the chairman's words on the outcome and a numbered roll call („Име Фамилия: За“). This skill turns those protocols into data, and the scripts in `scripts/` do all the mechanical work. On the 72 protocols published up to № 72 of 19 November 2026 the scripts read 3,523 roll-call votes, of which 3,189 are verified: every announced count read and equal to the roll call, the outcome read, and the motion the report or a proposal, not the leading committee's opinion against the report. Use the scripts instead of writing new ones; fix them when the site or the protocol format changes.

The data feed the site's page `/glasuvaniya-sos` through `public/data/council-votes.json`. One rule binds everything built on them: **only verified votes enter a number, and nothing uncertain is shown as certain.** A vote the scripts cannot read with certainty stays in the data, marked with the reason; it is never mended by hand.

Run every script with `python3 -I` (standard library only; `cookies.py` also needs the system `gi` and `cryptography` modules). The tools `pdftotext`, `pdftoppm`, `pdfinfo`, `tesseract` with `bul`, and `curl` must be installed. If one is missing, give the user the install command; do not run `sudo`.

## Where things are

| What                                                                                                     | Where                                                                                                         |
|----------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------|
| Data directory (git-ignored)                                                                             | `tmp/sos-votes-mandate/`                                                                                      |
| Roster of councillors, with term dates and list                                                          | `public/data/councillors.json` (term `2023`)                                                                  |
| Group changes, name aliases, substitutes                                                                 | `scripts/groups.json`                                                                                         |
| Readers of the protocol text: result lines, counts, outcomes, revotes, declared ballots, agenda headings | `scripts/protocol.py`                                                                                         |
| Roll calls into votes                                                                                    | `scripts/parse.py`                                                                                            |
| The committee that leads an agenda point                                                                 | `scripts/lead.py`                                                                                             |
| The categories of an agenda point: subject, kind of decision, submitter, district, company               | `scripts/categories.py`                                                                                       |
| The definitions behind every number (contested, majority, position, unity, agreement)                    | `scripts/stats.py`                                                                                            |
| The CSVs and `summary.json`                                                                              | `scripts/analyze.py`                                                                                          |
| The site's files                                                                                         | `scripts/site.py`, which writes `public/data/council-votes.json` and `public/data/council-votes-members.json` |
| Tests of the scripts                                                                                     | `scripts/tests/`                                                                                              |
| The site's page                                                                                          | `src/app/pages/votes-page/`, reading `src/app/services/council-votes/`                                        |
| The page's text „Как са изчислени числата“                                                               | `src/app/services/council-votes/method.ts`                                                                    |
| The committees' work, for the site's table                                                               | `public/data/committee-work.json`                                                                             |

The page counts in TypeScript (`services/council-votes/stats.ts`) with the definitions of `stats.py`, written apart on purpose; `stats.real.spec.ts` holds the page's numbers to the `check` that `site.py` writes, so a definition changed on one side only fails the site's tests.

The data directory holds:
- `sessions.json`: every session, keyed `YYYY-MM-DD-NN` (date + number, because several early sessions are all "№ 01"), with its page and the protocol link (`protocol`).
- `pages/` and `pdf/`: what `fetch.py` downloaded. A PDF can be deleted once its text is made; the hand check downloads the ones it needs again.
- `protocols-text/protokol-<id>.layer.txt` (the PDF's text layer) and `.ocr.txt` (OCR, when the layer is unusable). The scripts read the OCR text where both exist.
- `tags.json`: the group tag each speaker carries per session (`tags.py`, run by `build.py`).
- `votes-mandate.json`: every vote `parse.py` read, procedural ones, quorum checks and votes without a roll call included. Besides the session, `seq` (its place among the session's results), `item`, `subject`, `heading`, `kind`, `motion`, `context` and the roll call (`votes`, name → for/against/abstain, with `named_totals`), each vote has:
  - `result`: the chairman's words read by `protocol.read_outcome`: `passed`, `failed`, `no-quorum` (nothing was decided for want of a quorum), `unread`, or `quorum` (a quorum check, no vote on anything). `passed` is `result == 'passed'`.
  - `announced`: the three counts as printed, each `null` where it does not read. `totals` is the older field, kept for `summary.json`: an unreadable count replaced by the roll call's, and `unclear` names those counts.
  - `verified`, and `reasons` for a vote that is not: `count-mismatch`, `count-unread`, `outcome-unread`, `opinion-vote`, `no-quorum` (`parse.verdict`). A quorum check is neither verified nor given a reason. `opinion-vote` is a vote on the leading committee's opinion against the report (`opinion`, `protocol.opinion_vote`): its `result` is `unread`, whatever the words say, as „за“ there was a ballot against the report; it has `outcome-unread` as well only where the words do not read on their own.
  - `page`: the PDF's page of the result line; `printed_page`: the number printed at the foot of that page, `null` for a scanned protocol and where a text-layer page has no number at its foot; `quote`: the result line as printed, at most 120 characters, for a search in the PDF; `scanned`: the text is OCR.
  - `declared`: ballots councillors declared after the roll call (`name`, `vote`, `was` where they say what the roll call has, `quote`, and `read`, the name as the text has it, where it was read through OCR damage); `notes`: the sentences of that kind that name nobody uniquely.
  - `item`: the agenda point's number, 0 for the agenda and the procedure, `null` where the heading's number cannot be told (see „When the scripts need fixing“).
- `missed-results.json`: result lines `parse.py` did not read (counts under a head it does not know, "Гласували:", a head OCR garbled) with a numbered roll call that no vote took: votes the protocols print and the data does not have.
- `decisions.csv`, `ballots.csv`, `declared.csv`, `members.csv`, `seats.csv`, `summary.json`: see „Answering questions“.
- `build-state.json`: which protocols the previous build had, to spot a new one without votes.
- `verification-<YYYY-MM-DD>.md`: the table of each round of the hand check, by its day (the rounds of December 2026 are `verification-2026-12.md` and `verification-2026-12-round2.md`).

## Answering questions

Most questions need no download: read the CSVs with a few lines of Python.

- `decisions.csv`: one row per vote that counts. `vote_id` (`<session id>-<seq>`), `session`, `session_id`, `date`, `year`, `item` (empty where the heading's number cannot be told), `subject`, `kind` (`main`, `revote`, `disputed`, `other`), `motion` (the chairman's last call to vote before it, empty where there is none or the call is all there is: „Преминаваме към гласуване .“), `outcome` (the chairman's words), `passed`, `for`, `against`, `abstain` (the old `totals`), `contested`, `protocol` (link to the PDF), `result`, `verified` (`1` or `0`), `reasons` (`;`-separated), `page`.
- What is not in `decisions.csv` (`analyze.py`): quorum checks; a vote followed in the same session by a revote, which replaced it (also when the revote has no roll call of its own, and a quorum check between the two does not shield it); the first print of a vote the protocol prints twice (`printed_twice`: the agenda is printed twice at nearly every session); and every vote with fewer than 20 names in its roll call.
- `ballots.csv`: `vote_id`, `name`, `vote` (`За`, `Против`, `Въздържал се`), `group` (the councillor's group on the date of the vote), `unsure` (`1` where that group rests on no dated source).
- `declared.csv`: the declared ballots of the votes of `decisions.csv`: `vote_id`, `name`, `vote`, `was`, `group`, `unsure`, `quote`, `read`. A declaration naming someone without a seat at the session is left out. The roll call's own ballot of a councillor who declared one (`recorded` in the site's file) is in `ballots.csv`.
- `members.csv`: `name`, `group` (latest), `last_vote`.
- `seats.csv`: `session_id`, `name`, `group`, `unsure`. Who held a seat at each session. A seat holder with no ballot for a vote did not vote (absent or present without a ballot; the protocols do not say which).
- `summary.json`: counts, unity and agreement for the whole mandate and per year, **over every vote of `decisions.csv`, the unverified ones included** (an `unread` or `no-quorum` vote counts there as not adopted). Do not give its numbers: the site's numbers are those of the verified votes, in the file's `check`.

To find a decision, search `subject` and `motion` for keywords, then join `ballots.csv` on `vote_id`. One agenda item often has several votes (amendments, the committee's opinion, then the item as a whole, then a revote): show them all, or the decisive one, and say which.

Give numbers from verified votes only (`verified == 1`), and say how many votes of the question are not verified and why. For the whole term and each year, `check` in `public/data/council-votes.json` already has them: the numbers the page shows. For anything else count as `site.py` does: verified votes, the ballots of sure seats only (`unsure` empty), and no recorded ballot of a councillor who also declared one for that vote (a row of theirs in `declared.csv`), whether they declared it wrong or declared it again. Use the definitions of `stats.py`, so that numbers agree with the page:
- **Verified** (`parse.verdict`): all three announced counts read, each equal to the count of the roll call, the outcome read as adopted or not, and no vote on the leading committee's opinion against the report (`opinion-vote`).
- **Contested** (`is_contested`): the minority (the smaller of "for" and "against + abstain") is at least a fifth of the votes cast, counted in integers, or the motion was not adopted. The page says „с разделен съвет“.
- **A group's position** (`majority`): the single most frequent of for/against/abstain among the ballots of its members who voted, **also when only one did**; a tie for first is no position. There is no floor of two members: the owner decided so (December 2026), as one vote can be decisive and the parties with one councillor (ВМРО) are to be compared as the others. The same rule holds everywhere on the page: agreement, a councillor against a group, a group's support for a report.
- **A councillor is not compared with their own ballot**: in a vote in which the councillor's ballot is the only one of their group, that vote is neither „заедно“ nor „различно“ with their group, and the list gives no position of the group beside it. Otherwise ВМРО's one councillor would stand „заедно“ with ВМРО in every vote; it holds for any group (a member of a larger group who alone voted).
- **Unity of a group** (`summarize`'s cohesion): on contested votes where at least two of its members voted (`UNITY_MIN_BALLOTS`, the one floor of two left), the share of their ballots that match the group's most frequent vote (a tie counts its larger half). The page no longer shows it; it is still in `summary.json` and in the file's `check`, to which `stats.real.spec.ts` holds the TypeScript.
- **Agreement of two groups**: the share of contested votes, among those where both have a position, on which the two positions are the same; only pairs with at least 10 such votes, among all the groups with a position in some contested vote (ВМРО and „Независими“ as a whole included).
- On the page only (`stats.ts`): a report is an agenda point with a leading committee and a verified decisive vote, the point's last `main` vote or the last `revote` after it (a point with no `main` vote takes its last vote if that is a revote); a group supports a report when „за“ are more than half of its members who voted, counted where at least one did.
- On the page only: „Независими“ are no group. In the table „Кои групи гласуват заедно“ they stand one by one, each for the time they are independent, and, at the owner's request, also as a whole (the majority of the independents who voted, a row and a column after the groups); they are not a column of „По комисии“ nor a group a councillor is compared with.

Answer in Bulgarian. Link the protocol at the vote's page (`<protocol>#page=<page>`) for any vote you cite, and mention the limits when they matter:
- some protocols are OCR'd, and the text layer of the others is the publisher's own OCR too: a name or a count may be misread, which is why only verified votes count;
- the sessions of November 2023 to January 2024 have no published protocol;
- group dates marked unsure in `groups.json` rest on no dated source.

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

`<auth dir>` is a new temporary folder outside the repository (your session's scratch folder, if you have one, or one made with `mktemp -d`), never inside it. The script exports only `*sofia.bg` cookies to a mode-600 `jar.txt`, plus `ua.txt`. Never print the jar. Delete `<auth dir>` when the update and its hand check are done.

### 2. Download

```bash
python3 -I .agents/skills/sos-votes/scripts/fetch.py <auth dir> tmp/sos-votes-mandate
```

It fetches the session list, the pages of new sessions and of sessions younger than 180 days still without a protocol, and the new protocol PDFs, one request a second; `--recheck-all` fetches the page of every session without a protocol, whatever its age. A protocol is downloaded only when neither its PDF nor its text is there. It only reads the cookie jar. Keep it that way: saving the cookies the server rotates got the session blocked once („Търсената страница е блокирана“).

If it stops with `BLOCKED`, ask the user to reload the site in the browser, run `cookies.py` again and rerun `fetch.py`; it continues where it stopped. Do not retry in a loop.

### 3. Text

```bash
python3 -I .agents/skills/sos-votes/scripts/text.py tmp/sos-votes-mandate
```

It writes the text layer, checks it (many 2025–2026 protocols have Cyrillic stored as Latin look-alikes, or no layer), and runs OCR when needed: a few minutes per protocol, a page a job, as many jobs as cores less one (`--jobs N` sets it). `--ocr <id> …` runs OCR on the protocols named even where the layer looked clean: for a layer whose text misreads too much. Run it in the background for more than one OCR. Keep the new PDFs until the hand check of step 7 has read them.

### 4. Build and check

Keep a copy of `decisions.csv` first (outside the data directory): it is what the result is compared with.

```bash
python3 -I .agents/skills/sos-votes/scripts/build.py tmp/sos-votes-mandate public/data/councillors.json
```

It rebuilds all outputs from all texts (about a minute) and ends with a report. Read the report; it is the quality gate:
- **Match rate**: the share of roll calls whose `totals` equal the count of their names. It must stay at or above 99%, as the parser's own alarm, but it says less than its name: `totals` takes the roll call's count wherever an announced count did not read, so the rate does not move when unread counts grow. The verified votes of the audit below are the measure to watch and to report. `parse.py` prints each mismatch as session, vote number, item, totals, named counts. Open that protocol's text at the vote and see what was misread.
- **The audit of roll-call votes** counts every vote with 20 names or more in `votes-mandate.json`, before `analyze.py` drops replaced votes, first prints and quorum checks, so its numbers are larger than the site's: `verified`; one line a reason (a vote may have more than one); `quorum checks (left out)`; `with a declared ballot`, with how many ballots, how many corrections (`was`), how many read through a damaged name, and the sentences naming nobody; `from scanned protocols`; `revotes`; and `result lines not read, with a roll call`, each listed. On the protocols up to № 72 it reads 3,523 votes, 3,189 verified, 32 count-mismatch, 97 count-unread, 41 outcome-unread, 115 opinion-vote, 23 no-quorum, 37 quorum checks, 9 result lines not read. Under them, **for reading and never for deciding**, it lists the verified adoptions whose „за“ are not more than „против“ plus „въздържали се“ (id, page, counts, the outcome's last 120 characters, where the chairman's verdict stands): the outcome is the chairman's words, never the counts, and a decision may well pass with few votes, but such a list is where words damaged in a way no rule knows show first (a negation garbled to „Ие се приема“ was once read as an adoption). Read each on its page; if the words there say otherwise, write the rule. Three today, all adoptions on the page. New protocols should move these by their size; a jump in a reason, or in the lines not read, means a new form of text: read those votes in the text, and add a rule (see „When the scripts need fixing“).
- **`analyze.py`'s lines**: the votes left after revotes and quorum checks, how many first prints were left out, the unsure ballots (left out of every number) by name, the declared ballots written and left out (no seat at the session).
- **New sessions** should list the new protocols, with a plausible number of votes (regular sessions usually have 40–130; extraordinary ones can have a handful or none).
- **Old sessions must not change** unless you changed `parse.py`, `protocol.py`, `analyze.py` or `groups.json`. `build.py` compares the votes per session with the `decisions.csv` it is about to overwrite, so this check fires once, on the first build after a change: a second run compares the build with itself, and its passing proves nothing. Compare with the copy kept before the change. Vote ids are the session and the vote's place in it: a parser change that finds or drops a vote renumbers the later votes of that session. The page's address of a vote carries its page beside the id (`?glasuvane=<id>&str=<page>`), so that a link someone kept, whose id now names a vote on another page or none, opens no vote and says „Връзката е към гласуване от по-стара версия на данните“ (an address without `str` opens the vote by its id alone). That is one more reason to change the parser seldom, and to tell the user when ids moved.
- **A new protocol without any roll-call vote** fails every build until it is acknowledged: `build-state.json`, the protocols the last passing build had, is written only when every check has passed. Read that protocol's text: search it for the result heads („Общинският съвет гласува и със“, „Резултат от гласуването“, „Оспорено гласуване“, „Гласували:“) and look under each for a numbered list of names. A session with no roll call looks like a solemn sitting („тържествено заседание“: greetings, no votes) or a short extraordinary one whose votes are printed with their counts and the totals' table („Общо гласували: 53 / За 53“) but no names; eight of the first 72 protocols are so. If a roll call is there, the parser missed it: fix the reader with a test (see „When the scripts need fixing“) and do not acknowledge it. If there is none, run the build again with `--no-roll-call <session id>` (after the two paths; several ids may follow): the check passes for those, the run prints them as acknowledged, and, the other checks passing, the state remembers them, so later builds need no flag. An id that is not a new protocol without a roll-call vote stops the build with a message. Say in the report to the user which protocols were acknowledged so.
- **Names not in the roster** or **ballots without a group**: a new councillor, a substitute, or OCR noise. See step 5.
- **More than 61 seats** at a session: a term date or a substitute is missing. Fewer than 61 is normal while a seat is vacant.

Fix the cause and rebuild until the checks pass, comparing with the kept copy, not with the run before. Do not publish numbers from a failed build.

### 5. Group changes and new people

Every ballot carries the group the councillor was in on that date, so a missed change skews unity and agreement from that date on. After each update, look for changes:
- `tags.json` lists the group tag each speaker carries per session („Име /Група/ - Изказване“). Compare the new sessions' tags with `members.csv`.
- The councillor list at https://council.sofia.bg/web/guest/councilors2023-2027 shows current groups, with dates of changes in brackets. Its copies on the Wayback Machine date a change the list itself does not.
- A councillor who starts voting against their group most of the time may have left it. Treat that as a lead to check, never as a date.

Record changes in `scripts/groups.json`. A councillor's group is the last of their `moves` dated on or before the vote; without one, the group of their list (`by_list`, roster party → group name); the roster party of `joint` (ПП–ДБ and Спаси София on one list) gives `name_before` until `split`, then `breakaway_name` to the names in `breakaway` and `name_after` to the rest (`analyze.group_at`). `moves`: name, `from` (the first session date in the new group; on a move without a dated source, the inferred date, which also opens its unsure stretch), group, source. `aliases`: the voting system's name → roster name. `substitutes`: people voting in place of a councillor, outside the roster, each with `for` (the councillor whose seat they hold at the sessions they vote at), `label` (the group they are shown under) and source. A councillor who is sworn in or leaves belongs in `public/data/councillors.json`, which is generated by a script kept outside the repository: change it in that script where you have it, and otherwise in the file, saying so in the report; then rebuild.

A move whose date no source gives carries `unsureFrom` and, once a dated source shows the new group, `sureFrom`. From `unsureFrom` to the day before `sureFrom` (to the end of the mandate without it) the councillor's ballots and seats are `unsure` (`analyze.unsure_at`): written with the group they would have, flagged, and counted in no number: not in `summary.json`, not in the site's `check`, not on the page, which marks the stretch with „?“. `unsureFrom` is the day after the last dated source that shows the old group, or the inferred date itself when that comes first; `sureFrom` the day of the first dated source that shows the new one. A substitute no source names (whom they stood in for is inferred from the sessions they vote at) has `"unsure": true`, which makes every ballot and seat of theirs unsure. A date inferred from votes is never written as sure: it goes in with `unsureFrom`, and the source says it is inferred.

A group no one sat in before needs a colour: `site.py` stops until it has one in `supervisory-board-vote.json` (`colors`) or `councillors.json`.

If `groups.json` changed, also update section 5 of the shareable prompts `sos-votes-mandate.*.md` in the data directory, if they exist. The page's own text takes the groups from the data.

### 6. The site's files

```bash
python3 -I .agents/skills/sos-votes/scripts/site.py tmp/sos-votes-mandate \
  public/data/committees.json public/data/councillors.json public/data/council-votes.json
```

It writes `public/data/council-votes.json` from the build's outputs and the protocol texts (`lead.py` reads the leading committees from them, `categories.py` who submitted each report), and beside it, from the same members, `public/data/council-votes-members.json`: a JSON array of the members' slugs, which the councillors' page reads to know whose card links to the votes (the name is `<out>` with `-members` before `.json`). Its docstring describes every part of both. The big file is compact on purpose, one line of about 4 MB (some 470 KB over the wire): never run Prettier on either (both are in `.prettierignore`) and never edit them by hand. It stops, writing neither file, on what would make the page wrong: a vote verified with reasons or without them unverified, a verified vote whose result is neither adopted nor rejected, a ballot of someone without a seat at the session, a group without a colour, two members with one slug, a committee `lead.py` names that `committees.json` lacks, a session with votes and no protocol link, one point with two subjects.

It also sorts every agenda point into categories (`categories.py`: the file's `categories`, a tree, and each point's `tags`), for the dropdown „Категория“ of the page's list. The rules read the point's subject for four of the five trees (by subject, by kind of decision, by district, by company; the municipal companies' names come from `public/data/companies.json`, beside `councillors.json`) and, for the fifth, the heading under „Точка N“ in the protocol's text („Доклад № … от г-н … - кмет на район „Банкя“, относно …“): who submitted the report, a councillor by name only where an office says they are one and the name is exactly one seat's (or its other form in `groups.json`'s `aliases`), under their group of the day. Nothing is guessed: what no rule recognises has no label. After the audit it prints, a tree a line, how many points it labelled, and how many reports have a submitter it could not read (12 of 2,729 points on the protocols up to № 72; by subject 2,558, by kind of decision 2,656, by submitter 2,656, by district 1,144, by company 360; 238 categories). A tree that falls far from run to run means a rule lost its words: read the unlabelled points. A node's `id` is the page's address of it (`?kategoriya=`): do not rename one without need, as a kept link then names nothing and opens the list unsorted.

It prints the `audit` it writes, then the counts and the largest fields. The `audit` is over the votes of `decisions.csv`: `votes`, `verified`, `reasons` by reason, `declared` (ballots), `scanned` (votes from OCR'd protocols), `missed` (the entries of `missed-results.json`: printed votes the file does not have), and `checkedByHand`. On the protocols up to № 72 it is 3,090 votes, 2,853 verified, 28 count-mismatch, 93 count-unread, 31 outcome-unread, 90 opinion-vote, 4 no-quorum, 1,222 declared ballots, 1,013 votes from scanned protocols, 9 missed. The page prints these numbers in „Как са изчислени числата“, with no edit of the page.

`audit.checkedByHand` (the hand check's record: the votes and protocols of all its rounds, and the day of the latest) is read from the file already at `<out>` on every run, and changed only with `--checked` (step 7). Deleting or reverting `council-votes.json` before a run therefore loses the record or rolls it back: read it before and pass it again with `--checked` if that happened. A rebuild after a parser change keeps the record as it was: settle it by the rule of step 7 before the page is published (recount it, or check anew).

Then run the site's tests (`npx ng test --watch=false --browsers=ChromeHeadless`): `stats.real.spec.ts` holds the page's numbers to the file's `check`.

### 7. The hand check

The scripts check themselves against the protocol's own arithmetic; the hand check reads the PDF's page with a person's eyes, which is the only check of what the text got wrong in the same way twice. Its record (`audit.checkedByHand`) adds up: the distinct verified votes read against their page over all rounds, still verified in the file, the protocols they came from, and the day of the latest round. After a parser change, the comparison with the kept `decisions.csv` says what to do with it:
- **A change that only withdraws verification** (votes that were verified are not any more, and no verified vote changed otherwise) cannot make a checked vote wrong: **recount** the record, the checked votes still verified and their protocols, and record those numbers with the record's own day. The round's file lists the vote ids, which is what the recount needs.
- **A change that newly verifies a vote, or alters the counts, ballots, outcome or point of a verified vote** calls for reading on the page: the altered votes at least, and a full sample (below) if they are many, which then replaces the record.

There are two kinds of round:
- **A full sample, which replaces the record.** After a change to `parse.py`, `protocol.py` or `analyze.py` that alters many verified votes (the comparison with the copy kept in step 4 shows it), the record no longer covers the data: check 30 verified votes anew, 10 from protocols with a text layer, 10 from scanned ones and 10 with a declared ballot, from at least six protocols, and record those numbers alone.
- **A batch of new protocols, which adds to the record.** Five verified votes from each new protocol, one of them with a declared ballot where the protocol has one; never fewer than ten in all (ten from the one protocol of a batch of one). Read `audit.checkedByHand` in the file, add this round's votes and protocols to it, and record the totals with the new day.
- And when a rule newly verifies votes: a sample of exactly those votes, read on the page before the record is written.

The PDFs need the user's browser session, as in step 1. `fetch.py` skips a protocol that already has text, so take each PDF from its `protocol` link in `sessions.json` with the same `curl` call as `get()` in `fetch.py` (the jar only read, the user's User-Agent, a second between requests) into `pdf/`, and keep a file only when it begins with `%PDF-`, as `fetch.py` does: a blocked answer is an HTML page saved under the PDF's name. Render the pages needed with `pdftoppm -r 130 -f <page> -l <page> -png <pdf> <out prefix>` (200 dpi where a figure is hard to read).

1. **Draw the sample before any PDF is opened**, with a short script over `public/data/council-votes.json` and one `random.Random(<seed>)`, a new seed each round, and write the selection into `verification-<YYYY-MM-DD>.md` in the data directory first (by the day, so that two rounds of one month do not clash): the seed, how it was drawn, and a table of the votes (id, protocol, page, point, kind, announced, result, the five seats drawn, the declared ballots). For each vote draw five seats with a ballot.
2. **Compare on the page image, not the text**: the page (the vote's `page` is the PDF's; `printedPage` where the printed number differs); the counts as printed, which must equal `announced` and `counted`; the outcome in the chairman's words; what was put to the vote, in the chairman's sentence above the result: the report, an amendment, or the leading committee's opinion (a vote on an opinion against the report must be `opinion-vote`, never verified); the five ballots; every declared ballot (its side, `was`, `recorded` on a `c` seat, `read`), and that no declared sentence on the page is missing from both `declared` and `notes`; the agenda point (the „Точка N“ heading above the vote) and its leading committee (the „… като водеща“ sentence). Note what else the pages show: a printed roll call the file lacks beyond `audit.missed`, a revote left as `main`.
3. **On a mismatch, change nothing by hand.** Find in the text why the script read it so, write the rule in `protocol.py`, `parse.py` or `analyze.py` with a test that fails first (see „When the scripts need fixing“), rebuild (steps 4 and 6), list which votes changed, and check again with a new seed: the old sample has done its work, and if the rule altered existing votes the new round is a full sample.
4. **Record it** only when no verified vote of the round is wrong:

```bash
python3 -I .agents/skills/sos-votes/scripts/site.py tmp/sos-votes-mandate \
  public/data/committees.json public/data/councillors.json public/data/council-votes.json \
  --checked <YYYY-MM-DD> <votes> <protocols>
```

`<YYYY-MM-DD>` is the day of this round. `<votes>` counts the votes checked in full that are verified in the file, `<protocols>` the protocols they came from: for a full sample, this round's alone; for new protocols, the record's numbers plus this round's. The page prints from it „До DD.MM.YYYY г. на ръка са сравнени N сверени гласувания от M протокола със страниците на протоколите: …“. The file must not change but for `audit.checkedByHand`: compare it with a copy taken before the run.

The check of December 2026 took three rounds (seeds 20261213, 20261214, 20261215) and was recorded as of 13 December 2026 with 50 votes from 12 protocols. The rule for votes on a committee's opinion then withdrew verification from one of them (2025-07-24-43-89, the only one of № 43), and the record was recounted to 49 votes from 11 protocols. What the rounds and the review after them found, and the kinds of fault to look for:
- a declared ballot lost because OCR damaged one letter of the surname („1агарева“): the sentence went to `notes`;
- „Не се приема решение, тъй като няма кворум“ read as a rejection, and verified;
- a whole vote lost because OCR spoiled one count („против - Г“), with its roll call given to nobody;
- a revote called at the foot of the page before („Прегласуване, колеги.“, then „Окончателно гласуване:“) left as `main`, so the vote it replaced stayed;
- the agenda vote printed twice and counted twice; and once (№ 53), the second print's roll call split by OCR, so the file keeps the first print;
- a lone „|“ read as 0 where the page prints 1 (unverified votes with a wrong `announced`);
- an agenda heading OCR damaged („Точка 21) (двадесета)“) not read, so its votes went under the point before; and slips of the typist in the words of headings of text-layer protocols („Точка 17 (Десета)“);
- the text layer of the "clean" protocols is the publisher's OCR of scanned pages, with misreadings of its own: once „Не“ at the head of the chairman's sentence („Ие се приема“, „Пе се приема“, „Jle се приема“), which read as an adoption, under verified counts;
- a vote on the leading committee's opinion against the report taken for a vote on the report, every fact the check compared right („Не се приема предложението на вносителя, съгласно становището на водещата … комисия, която не подкрепя доклада“): „за“ there was a ballot against the report. The check did not ask what was put to the vote; it does now (2.).

### 8. The committees' work

`public/data/committee-work.json` is the table „Тежестта на комисиите“ on `/obshtinski-savetnitsi`. Its counts come from the same protocol texts, so bring them up to date whenever a protocol was added (and on request, „обнови показателите на комисиите“: then do steps 1–4 first, to have the newest protocols):

```bash
python3 -I .agents/skills/sos-votes/scripts/committees.py \
  tmp/sos-votes-mandate public/data/committees.json public/data/committee-work.json
npx prettier --write public/data/committee-work.json
```

The script rewrites `asOf` (the month of the last protocol counted, which the page prints under the table), `from`, `protocols`, `reports` and `committees` (`lead`, `opinions` by committee id), and leaves the rest of the file as it is. Its docstring says how a report is counted. Read what it prints, as with the build:
- **Old counts must only grow**, by about the reports of the new sittings (a regular sitting has 40–130 points). Each committee's line shows what it was before; a count that fell, or jumped with no new protocol, means the parsing changed. Once, at its next run, it will also count 4 reports more on the old protocols (2,711 → 2,715): the agenda headings are now read by `protocol.read_item`, which reads four headings the old reader missed. That run is the one exception.
- **„като водеща“ with no committee before it**: a name the OCR lost. A handful in the whole mandate is normal; more (over 1% of the reports), and the script stops before it writes `committee-work.json`, which stays as it was. Add the misreading to `NAMES` in `lead.py` or to its `COMMITTEE`.
- **Committee names not recognised**: mostly „Постоянните комисии на Столичния общински съвет“ in general. A real committee here means a new or renamed one: give it a word in `NAMES`. The script also stops when `committees.json` has a committee that `NAMES` does not, or the other way round.
- **The sample** at the end: read a few lines against the committee named in them.

`money` in the file is kept by hand, and no script fills it: for each committee the sum of its field in the budget of `year`, in millions of euro (`amount`), what the sum is of (`note`) and its `sources`, each with a `quote` that has the figure. Change it when the council adopts a new budget or amends the year's: take the sums from the adopted budget or, failing that, from press reports of it, never from a draft, and leave a committee out when no sum of its own field is found. Change `year` with them. `posts` is by hand as well: the paragraph under „Комисии мандат 2023–2027“ on what a chair does and what a vice-chair, quoted from the committees' internal rules; it needs a look only when a new term's rules come out. The chairs in the table are not in this file: they are today's of `public/data/committees.json`.

### 9. Rebuild the site

```bash
npm run build:pages
```

The pages are prerendered from the data, `/glasuvaniya-sos` with its numbers and `/obshtinski-savetnitsi` with the committees' table: after a change to either file, build again.

### 10. Report

Tell the user, in Bulgarian:
- which sessions were added and how many votes each brought, and which new protocols were acknowledged as having no roll-call vote (`--no-roll-call`);
- of all roll-call votes how many are verified (the build's audit), and the site's `audit` (votes, verified, missed), each with the change since the last update; not the match rate, which does not see unread counts;
- whether vote ids moved (a parser change): links to single votes (`?glasuvane=…&str=…`) that people kept then open no vote and say so, and a link without its page may open another vote;
- the hand check: the sample, what was found, and whether `--checked` was recorded;
- group changes found and their sources;
- anything that still needs their decision (an unsure date, a name that could not be placed);
- whether `committee-work.json` was brought up to date, and through which month;

## What is typed, not derived

A few facts of the page are written in the code, not taken from the data. Look at them on every update:
- `src/app/services/council-votes/method.ts`: the sentence that the sittings of November 2023 to January 2024 have no protocol („За заседанията от ноември 2023 до януари 2024 г. съветът не е публикувал протоколи.“). Change it if the council publishes them.
- The term the votes are of, `2023`: `ROSTER_TERM` in `site.py`, the roster's term in `parse.py`, `analyze.py` and `build.py`, and `VOTES_TERM` in `src/app/services/chart/councillors.ts`, which gives a councillor's card on `/obshtinski-savetnitsi` its link „Как гласува“ (only to a councillor among the file's `members`, read from `council-votes-members.json`). A new term needs all of them.

## One vote on the site: `supervisory-board-vote.json`

`public/data/supervisory-board-vote.json` is the roll call on Решение № 340 of 11 July 2024, which elected the supervisory board of „Топлофикация София“; the „Избор“ card under the governance chain reads it. No script makes it: it was taken once from this data, and it is checked or remade by hand.

- **The vote**: `vote_id` `2024-07-11-15-49` in `decisions.csv`: item 16, the revote that adopted the report as a whole, 31 for, 29 against, 0 abstaining, on page 130 of the protocol. The other votes on item 16 are amendments, the committee's opinion and earlier tries; do not take one of them. Vote ids are not stable across parser changes (a vote found or dropped earlier in the session renumbers the rest: this one was `2024-07-11-15-48` until December 2026, which `public/data/companies.json` still uses as a key of its own; that file is generated outside the repository). The page's own addresses of single votes carry the page for this reason (`?glasuvane=<id>&str=<page>`): after a renumbering, a kept link opens no vote and says so. After a parser change, find the vote again by what it is: session `2024-07-11-15`, item 16, `kind` `revote`, 31/29/0, page 130.
- **`votes`**: one entry for each seat holder at session `2024-07-11-15` in `seats.csv` (61). `vote` is the ballot from `ballots.csv` for that vote, or `Не гласува` for a seat holder with no ballot; `party` is the ballot's `group` (the seat's `group` for one who did not vote); `photo` is `assets/councillors/<name in Latin, lower case, hyphens>.jpg`.
- **The rest**: `decision`, `date`, `report` (the report's number), `subject` (the rest of the agenda item, from „от …“), `proposedBy` (the report's authors), `link` and `page` (the protocol PDF at the roll call, `protokol-15#page=130`, pages 130–131) and `colors` (one colour a group). These are written by hand from the protocol, and stay as they are when the votes are remade.
- **The portraits** in `public/assets/councillors/` are the council's own, from its list of councillors. They stay out of `public/data/persons.json`, because councillors share names with people of the timeline. A councillor with no file there needs one before the entry can point at it.

`reshenie-340-2024-07-11.json` in the data directory, where it was kept, is the bare roll call it was first taken from (name, vote, group). After a rebuild that touched session `2024-07-11-15` (a parser fix, a name alias, a group change dated on or before that day), compare the vote against `supervisory-board-vote.json` and update `vote` and `party` where they differ; every count on the card follows from the entries. Say in the report if anything changed.

## When the scripts need fixing

Every fix is a rule with a test, never a list of vote ids or a value mended in the data: a rule says what kind of text it reads, and the next protocol with the same fault is read by it too. Write the test first, in `scripts/tests/`, from the very line of the protocol (it should fail), then the rule; run all the tests:

```bash
python3 -I -m unittest discover -s .agents/skills/sos-votes/scripts/tests -t .agents/skills/sos-votes/scripts
```

Then rebuild (steps 4 and 6), compare `decisions.csv` and the site's file with their copies (which votes changed, and only those you meant), and settle the hand check's record as step 7 says: a recount where the change only withdrew verification, reading on the page where it verified a vote anew or altered a verified one. Change the parser seldom: every change that renumbers votes leaves the kept links of the page to those votes opening none (and a link without its page opening another vote). A rule that newly verifies votes, or moves votes to another point, is read on the page for a sample of exactly those votes.

- **The list or session pages changed** (no sessions found, no „Протокол“ link): save one page with `fetch.py`'s `get`, look at the HTML and adjust the regexes in `fetch.py`.
- **A result line is not read** (a jump in `result lines not read`, a new protocol with text but no votes): `protocol.read_result` reads three heads, „Общинският съвет гласува и със“, „Резултат от гласуването:“ (or „прегласуването“, or with a comma for the colon) and „Оспорено гласуване:“, first in the strict form, the counts after their dashes; then in a loose form that keeps a vote whose count OCR made unreadable (the count is then `null`, the vote `count-unread`, and its roll call is not lost). A head OCR garbled and „Гласували:“ are not guessed at: `parse.py` lists such lines with a numbered roll call no vote took in `missed-results.json` (found by `counts_line` and `three_counts`), and the page says how many. Read a new plain form of a head as a head; leave a garbled one counted as missed.
- **A count is misread**: `protocol.read_count` takes digits as they are and replaces only known look-alikes: „О“/„о“ and Latin „O“/„o“ and the brackets „(“, „)“, „[“, „]“ as 0, „З“/„з“ as 3, „б“/„Б“ as 6, „l“/„I“ as 1; a lone „|“ is 1, „(|“ is 0, and a bar among other signs is left unread. A count that does not read is `null`, never guessed: the roll call is not used to fill it in a verified vote. A new look-alike needs its count in the roll calls (how often it is which digit) before it goes into `_LOOKALIKES`, and a reading that newly verifies votes is read on the page.
- **An outcome is misread**: `protocol.read_outcome` reads the chairman's words only, never the counts, and gives `passed`, `failed`, `no-quorum`, `unread` or `quorum`. A rejection („не се приема“, „не е прието“, „отхвърл…“) is cut out before acceptance is looked for; words of both kinds, or of neither, or a misprinted negation („Не ес приема“), leave it `unread`. So does a sentence that begins with a word of one to four signs other than „Не“ right before „се приема / е прието / са приети“ („Ие се приема“, „Пе се приема“, „Jle“, a Latin „He“): a negation the text damaged, never guessed a rejection (no adoption in the texts has that shape: it begins „Приема се“ or with a longer noun, and „Дневният ред се приема“ has its short word inside the sentence). „Няма взето решение, тъй като няма кворум“, and a rejection that names the quorum in its own sentence, are `no-quorum`. A sentence beginning „Реално …“ is the chairman's word on what the outcome meant for the report: `read_outcome` leaves it out, and `opinion_vote` takes it. A line about the quorum alone is a quorum check (`quorum`). Postponements and „Разискванията се прекратяват“ stay `unread`: those words name neither adoption nor rejection.
- **A vote on the leading committee's opinion is taken for one on the report**: when the leading committee does not support a report, the chairman puts its opinion to the vote, and „за“ is a ballot against the report. `protocol.opinion_vote` reads it from the chairman's words, the outcome's and the call's (the text from the vote before to this result; for a revote, the call of the vote it revotes too): the outcome qualified „Реално …“; a negative opinion named in the outcome („Не се приема негативното становище …“); a rejection in line with an opinion „която не подкрепя“ the report; the chairman's last call naming the opinion and the words from it on saying it is against the report („Гласуваме негативното становище“, „становището на водещата комисия, което е отрицателно“, „трябва да не подкрепим становището“); or the outcome naming the opinion as what was adopted or not („Не се приема становището на водещата …“, „Становището на Комисията по икономика не е прието“), unless the call said the opinion supports the report („Подкрепяме го“, „която подкрепя доклада“). Not one: „Гласуваме със становището …“ (the report with the committee's changes), an opinion that supports the report called with changes, „ще гласуваме доклада“ (what is to come), and „Не се приема предложения нов проект за решение, съгласно становището …“ where the call put the report with a supporting opinion (2026-11-05-71-6: short of 41 votes). `parse.py` then makes the vote `unread` with the reason `opinion-vote`. Where the words cannot tell an opinion from the report, the rule leaves the vote as the words read; read such a vote on its page.
- **A declared ballot is missed or misplaced**: `protocol.declared` reads „Г-н Х. Y казва, че не е успял да гласува и гласът му да се зачете „За““ (and „казват“ for several names, and „… е гласувал „За“, но гласът му да се зачете „Против““, which keeps `was`). A name resolves only to exactly one seat (`_resolve`: initial and surname); one that is not is never guessed, and its sentence goes to `notes`. One kind of damaged name resolves (`_resolve_damaged`): only in a sentence of the „не е успял да гласува“ kind, a surname of at least six letters as read, one letter from exactly one seat's surname, with an initial that agrees, and only when that seat has no ballot in the roll call; the ballot keeps `read`, the name as the text has it.
- **A vote is under the wrong agenda point**: `protocol.read_item` reads a heading line („Точка 20 (двадесета)“), with OCR's stray signs after the digits, „{“ for the bracket, a lost opening bracket (only when the words are an ordinal) and „Точка“ damaged by one letter (only when the digits and the words agree); a sub-point („Точка 1.1“) and a Roman numeral are no heading. `protocol.ordinal` reads the number in words. `protocol.item_number` settles the number: where digits and words agree, or only one is read, that one; where they disagree, the one that continues the heading before (its number + 1), as either side may be the slip; where neither does, the number is unknown, and the heading starts a point of its own with no number and no committee rather than leaving its votes under the point before. `parse.py` and `lead.py` both read headings through these, so that a vote and its committee are under one number: keep it so.
- **A revote is missed, or a vote taken for one**: `parse.py` marks a vote `revote` when the chairman calls one („Прегласува…“ with a capital, „Режим на прегласуване“; not „Прегласуване на кворума“, `protocol.revote_said`) anywhere between the previous vote's roll call and this result, within the item, or when its head is „Резултат от прегласуването:“; a result `parse.py` does not read between the two cancels it. A sentence that calls the vote again and says the act was returned („върнат…“) calls no revote: a decision the mayor or the governor returned is voted on again in the law's sense, a new vote. `analyze.py` drops the vote a revote follows in the same session, quorum checks between them aside.
- **A vote printed twice**: `analyze.printed_twice`. The agenda is printed twice at nearly every session, first under „Гласуване на дневния ред“, then under „Окончателно гласуване на дневен ред“: two such prints of item 0 with the same roll call name by name are one vote, whatever the counts and the words. Any other vote is a second print only with the same counts, roll call and outcome words, the second under „Окончателно гласуване“. The first print is left out.
- **A name is read wrongly**: `resolve()` in `parse.py` matches roll-call names against the roster after removing spaces and punctuation, reduces three-part names to first + last, and `canonicalize()` attaches rare variants by unique surname or drops them. The roll call's own lines are read by `NAME`, and its header („Общо гласували“, also OCR's „Обшо“) by `ROLL_HEADER`.
- **A leading committee is not recognised**: `lead.py`'s `NAMES` and `COMMITTEE` (see step 8).
- **A point is in a wrong category, or in none**: `categories.py`. The subject's words are in `SUBJECTS` (a branch's own words, then its children's; a point takes a child's node where a child's words match, the branch's where only its own do) and are matched at the start of a word, on the first `SUBJECT_HEAD` characters of the subject only: what a point is about stands at its head, and a long subject goes on with addresses and plots whose words say nothing of the matter. The kind of decision is the first of `ACTS` whose words the subject opens with, the narrower before the wider. A district is read only after the word „район“ (`districts`), a company only before its legal form (`companies`). The submitter's offices are `_OFFICES`, with OCR's forms of „кмет“ and „на“; a name belongs to the office that follows it, because a district's mayor has a namesake on the council. A new node goes into `NODES` (its place there is its place on the page) with a rule and a test from a real subject; a changed rule is read on a sample of the points it newly takes and of those it lets go.
