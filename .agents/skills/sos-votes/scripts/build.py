"""Rebuild the vote data from the protocol texts and check it: tags -> parse -> analyze -> report.

usage: python3 -I build.py <data dir> <councillors.json> [--no-roll-call <session id> ...]

<data dir> holds sessions.json and protocols-text/; it gets tags.json, votes-mandate.json, missed-results.json,
decisions.csv, ballots.csv, members.csv, seats.csv and summary.json. Rebuilds everything each time (about a
minute), so a parser or groups.json change applies to the whole mandate.
The report at the end compares with the previous build and lists what needs a look. Exit code 1 if a check fails.
build-state.json (the protocols with text) is written only when every check has passed, so that a new protocol
without a roll-call vote fails every run until it is looked at. --no-roll-call names the new protocols whose text a
person has read and found without any roll-call vote: for those the check passes, and the state remembers them, so
later builds need no flag. An id there that is not a new protocol without a roll-call vote stops the build: a typo
must not pass silently. The comparison of old sessions is with the
decisions.csv the run overwrites: it fires once, on the first build after a change, and a second run passing proves
nothing. Compare with a copy of decisions.csv kept from before the change.
"""
import collections, csv, json, pathlib, subprocess, sys

data, roster_path = pathlib.Path(sys.argv[1]), sys.argv[2]
acknowledged = set(sys.argv[sys.argv.index('--no-roll-call') + 1:]) if '--no-roll-call' in sys.argv[3:] else set()
here = pathlib.Path(__file__).parent
texts = data / 'protocols-text'


def per_session(path):
    if not path.exists():
        return {}
    with open(path, encoding='utf-8', newline='') as f:
        return dict(collections.Counter(r['session_id'] for r in csv.DictReader(f)))


def run(script, *args):
    print(f'--- {script}', flush=True)
    r = subprocess.run([sys.executable, '-I', str(here / script), *map(str, args)])
    if r.returncode:
        sys.exit(f'{script} failed')


before = per_session(data / 'decisions.csv')
run('tags.py', data / 'sessions.json', texts, data / 'tags.json')
run('parse.py', data / 'sessions.json', texts, roster_path, data / 'votes-mandate.json')
run('analyze.py', data / 'votes-mandate.json', data / 'sessions.json', roster_path, data)

print('--- report')
load = lambda p: json.loads(pathlib.Path(p).read_text(encoding='utf-8'))
sessions, votes = load(data / 'sessions.json'), load(data / 'votes-mandate.json')
roster = {c['name'] for c in load(roster_path)['councillors'] if c['term'] == '2023'}
groups = load(here / 'groups.json')
known = roster | set(groups['aliases']) | set(groups['substitutes'])
after = per_session(data / 'decisions.csv')
failed = []

lists = [v for v in votes if len(v['votes']) >= 20]
match = sum(v['totals'] == v['named_totals'] for v in lists)
rate = match / len(lists)
print(f'roll calls matching the announced totals: {match} of {len(lists)} ({rate:.1%})')
if rate < 0.99:
    failed.append('match rate below 99%: the parser misreads something, look at the mismatches parse.py printed')

# What the page may count: only verified votes enter its numbers, so the reasons of the rest are printed here
# (a vote may have more than one; `opinion-vote` is a vote on the leading committee's opinion against the report,
# protocol.opinion_vote). Quorum checks are no decision and are left out by the analysis.
reasons = collections.Counter(r for v in lists for r in v['reasons'])
ballots = [b for v in lists for b in v['declared']]
print(f'audit of roll-call votes: {len(lists)} in all')
for label, n in [('verified', sum(v['verified'] for v in lists)),
                 ('count-mismatch', reasons['count-mismatch']),
                 ('count-unread', reasons['count-unread']),
                 ('outcome-unread', reasons['outcome-unread']),
                 ('opinion-vote', reasons['opinion-vote']),
                 ('no-quorum', reasons['no-quorum']),
                 ('quorum checks (left out)', sum(v['result'] == 'quorum' for v in lists))]:
    print(f'  {label:<24} {n}')
print(f"  {'with a declared ballot':<24} {sum(bool(v['declared']) for v in lists)}   (ballots: {len(ballots)}, "
      f"of them corrections: {sum(b['was'] is not None for b in ballots)}, "
      f"read through a damaged name: {sum('read' in b for b in ballots)}; "
      f"sentences naming nobody: {sum(len(v['notes']) for v in lists)})")
print(f"  {'from scanned protocols':<24} {sum(v['scanned'] for v in lists)}")
# A revote drops the vote before it, a vote printed twice its first print (analyze.py prints how many of those).
print(f"  {'revotes':<24} {sum(v['kind'] == 'revote' for v in lists)}")
# The outcome is the chairman's words, never the counts (protocol.read_outcome): the council's majorities differ
# from point to point. But a verified adoption with no more „за“ than the rest is worth a person's eyes on the page,
# for the words may be damaged in a way no rule knows yet ("Ие се приема" was read as an adoption once). The list is
# for reading only: it decides nothing, and an adoption that stands on the page stays one.
# Each line ends with the outcome's last 120 characters: the verdict stands at its end, after the declarations of
# ballots that often open it.
few = [v for v in lists if v['verified'] and v['result'] == 'passed'
       and v['announced']['for'] <= v['announced']['against'] + v['announced']['abstain']]
print(f"  verified adoptions with „за“ not more than „против“ + „въздържали се“, for reading, never for deciding "
      f"(read each outcome on its page) ({len(few)})")
for v in few:
    a = v['announced']
    print(f"    {v['session_id']}-{v['seq']} p.{v['page']} {a['for']}/{a['against']}/{a['abstain']}: "
          f"{' '.join(v['outcome'].split())[-120:]}")
# Votes the protocols print that the data does not have (parse.py): counts under a head it does not read, with a
# roll call no vote took. They are not counted anywhere; a rise means a new form of head to read.
missed = load(data / 'missed-results.json')
print(f"  {'result lines not read, with a roll call':<24} {len(missed)}")
for m in missed:
    print(f"    {m['session_id']} p.{m['page']} ({m['names']} names): {m['line'][:90]}")

print(f'roll-call votes: {sum(after.values())} in {len(after)} sessions')
new = sorted(set(after) - set(before))
if before:
    print('new sessions:', ', '.join(f'{s} ({after[s]} votes)' for s in new) or 'none')
    changed = {s: (before[s], after.get(s, 0)) for s in before if before[s] != after.get(s, 0)}
    if changed:
        print('CHANGED old sessions (before, after):', changed)
        failed.append('vote counts of old sessions changed: expected only after a parser or groups.json change')

have_text = {s['id'] for s in sessions if any((texts / f"protokol-{s['id']}.{k}.txt").exists() for k in ('layer', 'ocr'))}
quiet = sorted(have_text - set(after))
print('protocols with text but no roll-call vote:', ', '.join(quiet) or 'none')
state = data / 'build-state.json'  # which protocols the previous build had, to spot new ones without votes
seen = set(load(state)['protocols']) if state.exists() else None
new_quiet = set(quiet) - seen if seen is not None else set()
for wrong in sorted(acknowledged - new_quiet):
    sys.exit(f'--no-roll-call {wrong}: not a new protocol without a roll-call vote (new ones now: '
             f'{", ".join(sorted(new_quiet)) or "none"})')
if acknowledged:
    print('acknowledged as without a roll-call vote:', ', '.join(sorted(acknowledged)))
if new_quiet - acknowledged:
    failed.append(f'new protocol without any roll-call vote ({", ".join(sorted(new_quiet - acknowledged))}): '
                  'read its text: a roll call there is one the parser missed (fix the reader); if there is none, '
                  'run again with --no-roll-call <session id>')
no_text = sorted(s['id'] for s in sessions if s.get('protocol') and s['id'] not in have_text)
if no_text:
    print('protocols linked but without text (run fetch.py and text.py):', ', '.join(no_text))

names = collections.Counter(n for v in lists for n in v['votes'])
strangers = {n: c for n, c in names.items() if n not in known}
if strangers:
    print('names not in the roster:', strangers)
    failed.append('names outside the roster: a new councillor or substitute (update councillors.json or groups.json) or OCR noise')

with open(data / 'ballots.csv', encoding='utf-8', newline='') as f:
    nogroup = sorted({r['name'] for r in csv.DictReader(f) if r['group'] == '—'})
if nogroup:
    print('ballots without a group:', nogroup)
    failed.append('councillors without a group: add them to councillors.json or groups.json')

with open(data / 'seats.csv', encoding='utf-8', newline='') as f:
    seats = collections.Counter(r['session_id'] for r in csv.DictReader(f))
print('sessions with fewer than 61 seats (a seat was vacant):', {s: n for s, n in seats.items() if n < 61} or 'none')
over = {s: n for s, n in seats.items() if n > 61}
if over:
    print('sessions with MORE than 61 seats:', over)
    failed.append('more than 61 seats: a term date in councillors.json is off, or a substitute is missing in groups.json')

years = sorted({s[:4] for s in after})
print('years with votes:', ', '.join(years), '(the dashboard needs a period option for each)')
print('date range of votes:', min(after)[:10], '-', max(after)[:10])
if failed:
    print('\nCHECKS FAILED:')
    for f in failed:
        print(' -', f)
    sys.exit(1)
# Remembered only now: a build whose checks failed must fail the same way when it is run again, so the protocols it
# flagged are not taken for seen ones.
state.write_text(json.dumps({'protocols': sorted(have_text)}), encoding='utf-8')
print('\nall checks passed')
