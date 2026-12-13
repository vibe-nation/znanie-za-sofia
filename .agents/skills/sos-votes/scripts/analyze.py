"""Aggregate parsed СОС votes of the 2023-2027 mandate, with each councillor's group as of the vote's date.

usage: python3 -I analyze.py <votes.json> <sessions.json> <councillors.json> <out dir> [<groups.json>]

Writes decisions.csv, ballots.csv (with the group at the time), declared.csv, members.csv, seats.csv and summary.json.
Group changes, name aliases and substitutes come from groups.json (next to this script by default).
Only votes with a roll call of 20+ names count; a quorum check is no decision and is left out; a vote followed by
a revote in the same session is dropped, also when the revote has no roll call of its own or a quorum check
stands between the two; so is the first print of a vote the protocol prints twice (printed_twice).

A ballot or a seat is `unsure` when the councillor's group on that day rests on no dated source (between
unsureFrom and sureFrom of a move in groups.json), or the voter is a substitute groups.json marks unsure. Such a
ballot is written out with the group it would have, flagged, and enters none of the numbers of summary.json.
"""
import collections, csv, json, os, pathlib, re, sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))  # -I keeps the script's folder out of the path
from stats import is_contested, summarize  # noqa: E402

votes_path, sessions_path, roster_path, outdir = sys.argv[1:5]
groups_path = sys.argv[5] if len(sys.argv) > 5 else pathlib.Path(__file__).with_name('groups.json')
os.makedirs(outdir, exist_ok=True)
load = lambda p: json.load(open(p, encoding='utf-8'))

G = load(groups_path)
J = G['joint']
BREAKAWAY = set(J['breakaway'])
MOVES = sorted((m['name'], m['from'], m['group']) for m in G['moves'])
# [unsureFrom, sureFrom) of each move that has one: no sureFrom leaves the group unsure to the end of the mandate
UNSURE = [(m['name'], m['unsureFrom'], m.get('sureFrom', '9999')) for m in G['moves'] if 'unsureFrom' in m]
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


def unsure_at(name, date):
    if name in SUBSTITUTES:
        return bool(SUBSTITUTES[name].get('unsure'))
    return any(n == name and a <= date < b for n, a, b in UNSURE)


votes = load(votes_path)
proto = {s['id']: s.get('protocol') for s in load(sessions_path)}
for v in votes:
    v['votes'] = {ALIASES.get(n, n): x for n, x in v['votes'].items()}
    v['declared'] = [{**d, 'name': ALIASES.get(d['name'], d['name'])} for d in v['declared']]
# A vote is superseded by a revote right after it in the same session. Quorum checks are no votes on anything: one
# between a vote and its revote ("Няма кворум" → "Проверка на кворума" → "Прегласуване") does not shield the vote,
# and one the protocol heads "Прегласуване" revotes nothing.
decided = [v for v in votes if v['result'] != 'quorum']
for a, b in zip(decided, decided[1:] + [None]):
    a['superseded'] = b is not None and b['session_id'] == a['session_id'] and b['kind'] == 'revote'


def heading_of(v):
    """The last line above the vote's result, page numbers left out: the protocol's heading of the vote."""
    lines = [c.strip() for c in v.get('context', '').split(' / ') if c.strip() and not c.strip().isdigit()]
    return lines[-1] if lines else ''


def printed_twice(a, b):
    """True when b is a's vote printed again.

    The agenda is printed twice at nearly every session: under "Гласуване на дневния ред" (OCR: "па дневния ред"),
    then under "Окончателно гласуване на дневен ред", each with its own roll call. There the roll call of 40-60
    names decides: the same name by name is one vote, whatever OCR and the stenographer made of the counts and the
    words of the two prints. Elsewhere it takes the same counts, the same roll call and the same words of the
    chairman, the second under "Окончателно гласуване": two votes of one point that came out alike differ in one
    of these, or the second has another heading (a revote is "Прегласуване")."""
    if a['session_id'] != b['session_id'] or a['item'] != b['item'] or not a['votes'] or a['votes'] != b['votes']:
        return False
    if (a['item'] == 0 and re.match(r'Гласуване\s+[нп]а\s+дневния\s+ред', heading_of(a))
            and re.match(r'Окончателно\s+гласуване\s+на\s+дневен\s+ред', heading_of(b))):
        return True
    squeeze = lambda text: re.sub(r'\s+', ' ', text).strip()
    return (a['announced'] == b['announced'] and squeeze(a['outcome']) == squeeze(b['outcome'])
            and heading_of(b).startswith('Окончателно гласуване'))


for a, b in zip(votes, votes[1:] + [None]):
    a['twice'] = b is not None and printed_twice(a, b)
roll = [v for v in decided if len(v['votes']) >= 20 and not v['superseded'] and not v['twice']]
for v in roll:
    v['contested'] = is_contested(v['totals'], v['passed'])
    v['groups'] = {n: group_at(n, v['date']) for n in v['votes']}
    v['unsure'] = {n for n in v['votes'] if unsure_at(n, v['date'])}

unknown = sorted({n for v in roll for n, g in v['groups'].items() if g == '—'})
LABEL = {'for': 'За', 'against': 'Против', 'abstain': 'Въздържал се'}
flag = lambda unsure: '1' if unsure else ''
vid = lambda v: f"{v['session_id']}-{v['seq']}"
out = lambda name: open(f'{outdir}/{name}', 'w', newline='', encoding='utf-8')
with out('decisions.csv') as f:
    w = csv.writer(f)
    w.writerow(['vote_id', 'session', 'session_id', 'date', 'year', 'item', 'subject', 'kind', 'motion', 'outcome', 'passed',
                'for', 'against', 'abstain', 'contested', 'protocol', 'result', 'verified', 'reasons', 'page'])
    for v in roll:
        w.writerow([vid(v), v['session'], v['session_id'], v['date'], v['date'][:4], v['item'], v['subject'], v['kind'],
                    v.get('motion', ''), v['outcome'], int(v['passed']), v['totals']['for'], v['totals']['against'],
                    v['totals']['abstain'], int(v['contested']), proto.get(v['session_id']) or '',
                    v['result'], int(v['verified']), ';'.join(v['reasons']), v['page']])
with out('ballots.csv') as f:
    w = csv.writer(f)
    w.writerow(['vote_id', 'name', 'vote', 'group', 'unsure'])
    for v in roll:
        for n, x in sorted(v['votes'].items()):
            w.writerow([vid(v), n, LABEL[x], v['groups'][n], flag(n in v['unsure'])])
last = {}
for v in roll:
    for n in v['votes']:
        last[n] = (v['date'], v['groups'][n])
with out('members.csv') as f:
    w = csv.writer(f)
    w.writerow(['name', 'group', 'last_vote'])
    for n, (d, g) in sorted(last.items(), key=lambda x: (x[1][1], x[0])):
        w.writerow([n, g, d])


# summary.json counts every vote decisions.csv holds, unverified ones included (the site counts the verified ones only),
# but no unsure ballot: a group's cohesion is not to rest on a guess of who was in it.
def counted(v):
    return {'totals': v['totals'], 'passed': v['passed'],
            'ballots': [(v['groups'][n], x) for n, x in v['votes'].items() if n not in v['unsure']]}


summary = {'all': summarize([counted(v) for v in roll])}
for y in sorted({v['date'][:4] for v in roll}):
    summary[y] = summarize([counted(v) for v in roll if v['date'][:4] == y])
json.dump(summary, open(f'{outdir}/summary.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f"{len(votes)} votes, {len(roll)} roll-call (after revotes and quorum checks), sessions "
      f"{len({v['session_id'] for v in roll})}; unknown group: {unknown}")
print(f"printed twice (the first print left out): {sum(v['twice'] for v in votes)}")
unsure = collections.Counter(n for v in roll for n in v['unsure'])
print(f"unsure ballots (left out of summary.json): {sum(unsure.values())}", dict(sorted(unsure.items())))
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
date_of = {v['session_id']: v['date'] for v in roll}
with out('seats.csv') as f:
    w = csv.writer(f)
    w.writerow(['session_id', 'name', 'group', 'unsure'])
    for sid in sorted(seats_by_session):
        for n, g in sorted(seats_by_session[sid].items()):
            w.writerow([sid, n, g, flag(unsure_at(n, date_of[sid]))])
sizes = collections.Counter(len(x) for x in seats_by_session.values())
print('seats per session:', sorted(sizes.items()))

# declared.csv: the ballots councillors declared after the roll call ("не успях да гласувам, да се зачете „За“"),
# for the votes of decisions.csv. A declaration is only theirs to make for a seat they hold: one naming somebody
# without a seat that day (the councillor a substitute stood in for, a misread name) is left out and counted.
# `read` is the name as the text has it, where OCR damaged it (protocol.declared).
written = left_out = 0
with out('declared.csv') as f:
    w = csv.writer(f)
    w.writerow(['vote_id', 'name', 'vote', 'was', 'group', 'unsure', 'quote', 'read'])
    for v in roll:
        for d in v['declared']:
            n = d['name']
            if n not in seats_by_session[v['session_id']]:
                left_out += 1
                continue
            written += 1
            w.writerow([vid(v), n, LABEL[d['vote']], LABEL[d['was']] if d['was'] else '', group_at(n, v['date']),
                        flag(unsure_at(n, v['date'])), d['quote'], d.get('read', '')])
print(f'declared ballots: {written} written, {left_out} left out (no seat at the session)')
