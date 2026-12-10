# Republishing the votes dashboard

The dashboard is a Claude artifact made from the Dashboard ("Data") type. Its slug and link are in `dashboard.json` in the data directory, which is kept out of git. Its page is `assets/dashboard.html` in this skill; its data are the four CSVs from the data directory.

The artifact tools change over time. If a call below is refused, call the artifacts `guide` and `describe_type` for the type slug in `dashboard.json`, and follow what they say.

## Before writing

1. Call `get_artifact` with the slug. Note its `read` value.
2. If `read` is `public`, `org` or `users`, other people see the page. Tell the user what will change (new sessions, new numbers) and get their go-ahead before any write. Every write call then needs `shared_live` set to that value, and `upload_asset` needs `artifact_title` when the page is public.
3. Never change who can see the page.

## Data

1. `upload_asset` the four files: `decisions.csv`, `ballots.csv`, `members.csv`, `seats.csv`. Each returns a url of the form `/_blob/<hash>`.
2. For each of `datasets/decisions`, `datasets/ballots`, `datasets/members`, `datasets/seats`: `db_get` it (for its version and current fields), then `db_write` a `set` with `ifVersion`, keeping the fields and replacing the source and date:

```json
{
  "title": "…", "description": "…", "link": "…",
  "source": {"kind": "file", "url": "/_blob/<new hash>", "name": "decisions.csv", "format": "csv"},
  "updated": {"at": "<now, ISO 8601 UTC>", "by": "Claude"}
}
```

The description of `datasets/decisions` names the date range of the votes: update it.

## Page

Edit `assets/dashboard.html` when one of these changed, then write it to the artifact:
- **The date range** in the header paragraph („от февруари 2024 до … г.“): use the last line of the `build.py` report.
- **A new year with votes**: add an `<option>` to `#period-select` and an entry to the `PERIOD` map in the script.
- **Groups**: a new group name goes into the `order` list of the heatmap; changed dates or people go into the methodology paragraph under „Как са изчислени числата“.

To publish the page: `db_get` `files/index.html` for its version, then `db_write` a `set` of `{"text": "<the whole file>"}` with `ifVersion`. Send the datasets and the page in one `db_write` call, so the page never shows a mix of old and new.

## Check

The type checks the page after each write. Read `data/users/<user id>/check` (the user id comes from `db_whoami`). It goes from "checking" to "passed"; read it again after a few seconds if it is still checking. If it fails, read `data/users/<user id>/runs` for the errors, fix `assets/dashboard.html` and write it again.

After it passes, compare the headline tiles with the `build.py` report (roll-call votes, sessions) and `summary.json` (contested, failed).
