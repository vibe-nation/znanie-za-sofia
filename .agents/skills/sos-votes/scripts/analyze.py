"""Aggregate parsed СОС votes of the 2023-2027 mandate, with each councillor's group as of the vote's date.

usage: python3 -I analyze.py <votes.json> <sessions.json> <councillors.json> <out dir> [<groups.json>]

Writes decisions.csv, ballots.csv (with the group at the time), members.csv, seats.csv and summary.json.
Group changes, name aliases and substitutes come from groups.json (next to this script by default).
Only votes with a roll call of 20+ names count; a vote followed by a revote in the same session is dropped.
"""
import collections, csv, itertools, json, os, pathlib, sys

votes_path, sessions_path, roster_path, outdir = sys.argv[1:5]
groups_path = sys.argv[5] if len(sys.argv) > 5 else pathlib.Path(__file__).with_name('groups.json')
os.makedirs(outdir, exist_ok=True)
load = lambda p: json.load(open(p, encoding='utf-8'))

G = load(groups_path)
J = G['joint']
BREAKAWAY = set(J['breakaway'])
MOVES = sorted((m['name'], m['from'], m['group']) for m in G['moves'])
ALIASES = {k: v for k, v in G['aliases'].items() if k != '_'}
SUBSTITUTES = {k: v for k, v in G['substitutes'].items() if k != '_'}

councillors = [c for c in load(roster_path)['councillors'] if c['term'] == '2023']
roster = {c['name']: c['party'] for c in councillors}


def group_at(name, date):
    if name in SUBSTITUTES:
        return SUBSTITUTES[name]['label']
    moved = [g for n, d, g in MOVES if n == name and d <= date]
    if moved:
        return moved[-1]
    party = roster.get(name)
    if party == J['party'] or name in BREAKAWAY:
        if date < J['split']:
            return J['name_before']
        return J['breakaway_name'] if name in BREAKAWAY else J['name_after']
    return G['by_list'].get(party, '—')


votes = load(votes_path)
proto = {s['id']: s.get('protocol') for s in load(sessions_path)}
for v in votes:
    v['votes'] = {ALIASES.get(n, n): x for n, x in v['votes'].items()}
for a, b in zip(votes, votes[1:]):
    a['superseded'] = b['session_id'] == a['session_id'] and b['kind'] == 'revote'
votes[-1]['superseded'] = False
roll = [v for v in votes if len(v['votes']) >= 20 and not v['superseded']]
for v in roll:
    cast = sum(v['totals'].values())
    v['contested'] = (min(v['totals']['for'], v['totals']['against'] + v['totals']['abstain']) / cast >= 0.2 if cast else False) or not v['passed']
    v['groups'] = {n: group_at(n, v['date']) for n in v['votes']}

unknown = sorted({n for v in roll for n, g in v['groups'].items() if g == '—'})
LABEL = {'for': 'За', 'against': 'Против', 'abstain': 'Въздържал се'}
vid = lambda v: f"{v['session_id']}-{v['seq']}"
out = lambda name: open(f'{outdir}/{name}', 'w', newline='', encoding='utf-8')
with out('decisions.csv') as f:
    w = csv.writer(f)
    w.writerow(['vote_id', 'session', 'session_id', 'date', 'year', 'item', 'subject', 'kind', 'motion', 'outcome', 'passed',
                'for', 'against', 'abstain', 'contested', 'protocol'])
    for v in roll:
        w.writerow([vid(v), v['session'], v['session_id'], v['date'], v['date'][:4], v['item'], v['subject'], v['kind'],
                    v.get('motion', ''), v['outcome'], int(v['passed']), v['totals']['for'], v['totals']['against'],
                    v['totals']['abstain'], int(v['contested']), proto.get(v['session_id']) or ''])
with out('ballots.csv') as f:
    w = csv.writer(f)
    w.writerow(['vote_id', 'name', 'vote', 'group'])
    for v in roll:
        for n, x in sorted(v['votes'].items()):
            w.writerow([vid(v), n, LABEL[x], v['groups'][n]])
last = {}
for v in roll:
    for n in v['votes']:
        last[n] = (v['date'], v['groups'][n])
with out('members.csv') as f:
    w = csv.writer(f)
    w.writerow(['name', 'group', 'last_vote'])
    for n, (d, g) in sorted(last.items(), key=lambda x: (x[1][1], x[0])):
        w.writerow([n, g, d])


def summarize(vs):
    con = [v for v in vs if v['contested']]
    pos = {}
    for v in con:
        by = collections.defaultdict(collections.Counter)
        for n, x in v['votes'].items():
            by[v['groups'][n]][x] += 1
        pos[vid(v)] = by
    cohesion = {}
    for g in {g for p in pos.values() for g in p}:
        num = den = 0
        for p in pos.values():
            c = p.get(g)
            if c and sum(c.values()) >= 2:
                num += max(c.values()); den += sum(c.values())
        if den:
            cohesion[g] = round(num / den, 3)
    groups = sorted(cohesion)
    agree = {}
    for a, b in itertools.combinations(groups, 2):
        both = [(p[a].most_common(1)[0][0], p[b].most_common(1)[0][0]) for p in pos.values() if a in p and b in p]
        if len(both) >= 10:
            agree[f'{a}|{b}'] = (round(sum(x == y for x, y in both) / len(both), 3), len(both))
    return {'votes': len(vs), 'contested': len(con), 'failed': sum(not v['passed'] for v in vs),
            'cohesion': dict(sorted(cohesion.items(), key=lambda x: -x[1])), 'agreement': agree}


summary = {'all': summarize(roll)}
for y in sorted({v['date'][:4] for v in roll}):
    summary[y] = summarize([v for v in roll if v['date'][:4] == y])
json.dump(summary, open(f'{outdir}/summary.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f"{len(votes)} votes, {len(roll)} roll-call (after revotes), sessions {len({v['session_id'] for v in roll})}; unknown group: {unknown}")
for k, s in summary.items():
    print(k, s['votes'], s['contested'], s['failed'], s['cohesion'])

# seats.csv: who held a seat at each session with roll calls (for "did not vote"), with the group at that date
seats_by_session = collections.defaultdict(dict)
terms = {c['name']: c['value'] for c in councillors}
for v in roll:
    sid, d = v['session_id'], v['date']
    for n, (a, b) in terms.items():
        if a <= d and (b is None or d < b):
            seats_by_session[sid][n] = group_at(n, d)
    for n in v['votes']:
        seats_by_session[sid].setdefault(n, v['groups'][n])
    for sub, s in SUBSTITUTES.items():  # a substitute holds the seat of the councillor they replace
        if sub in seats_by_session[sid]:
            seats_by_session[sid].pop(s['for'], None)
with out('seats.csv') as f:
    w = csv.writer(f)
    w.writerow(['session_id', 'name', 'group'])
    for sid in sorted(seats_by_session):
        for n, g in sorted(seats_by_session[sid].items()):
            w.writerow([sid, n, g])
sizes = collections.Counter(len(x) for x in seats_by_session.values())
print('seats per session:', sorted(sizes.items()))
