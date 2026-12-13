"""Write public/data/council-votes.json, the one file the site's page of the council's votes reads, and beside it
the members' file the councillors' page reads.

usage: python3 -I site.py <data dir> <committees.json> <councillors.json> <out> [--checked <date> <votes> <protocols>]

<data dir> is the folder analyze.py writes to: decisions.csv (the votes that count), ballots.csv, seats.csv,
declared.csv, with votes-mandate.json, missed-results.json (parse.py), sessions.json and protocols-text/ beside
them. <committees.json> gives the committees' ids and labels, <councillors.json> the three names and the party
colours; supervisory-board-vote.json, beside it, the colours of the groups that are no one party's, and
companies.json, beside it too, the municipal companies' names for the categories. --checked records
that a sample was checked by hand against the PDF files (the day, how many votes, how many protocols, all rounds
together); without it the record of the file already at <out> is kept, the one field that outlives a run, so a run
after <out> was deleted or reverted loses or rolls back the record.

Two files are written, both or neither: every check that stops the script runs before either is written.
  <out>                 the votes (below);
  <out>-members         the same folder and name with "-members" before ".json" (council-votes-members.json): a JSON
                        array of the members' slugs, in the order of `members`, one line. The councillors' page links a
                        councillor's card to the votes only for these, and needs no more of the file for it.

<out> is compact, as it holds some 140 000 ballots: one line, no indentation, and nothing empty or null.
  description  what the file is, in English;
  from, asOf   the first and the last session with a vote: `no` and `date`;
  protocols    how many protocols were read (those without a roll call too);
  groups       every group a seat was held under (`name`, `color`), by its seats at the last session, largest first;
               the indices of `seats` point into it;
  committees   the standing committees (`id`, `label`) of committees.json;
  categories   the tree of categories the points are sorted by (categories.py), flat and in pre-order, a parent
               before its children: `id` (Latin, the page's address of the node, the same from run to run), `label`,
               and `parent`, an index into this list, missing for the five roots (by subject, by kind of decision,
               by submitter, by district, by company). Only the nodes some point is in, and their ancestors;
  members      everyone who held a seat, by name (the roll call's two names), with `fullName` (the three names of
               councillors.json, missing for a substitute outside it) and `slug` (personSlug of the name, as the page
               builds it): index of `seats` and `declared`;
  sessions     the sessions with a vote: `id`, `no`, `date`, `protocol` (the PDF's link), `scanned` (its text is OCR),
               and their seats as [member, group] or [member, group, 1] when the group of that seat rests on no dated
               source (groups.json): such a seat's ballots count nowhere;
  points       the agenda points with a vote: `session` (index), `no`, the subject (or the heading where no subject
               was read) and the committee that led the report, with the protocol's words (`committeeQuote`), only
               where lead.py recognised it. A heading whose number parse.py could not tell is a point of its own,
               without `no` and without a committee, after the numbered point before it. `tags`: the indices of the
               `categories` the point is in, the most specific node of each (a point in a node is in its ancestors
               too), ascending; missing for a point no rule labels. Who submitted the report is read from the
               protocol's text, so a point of a session without one, or without a number, has no such label;
  votes        one entry a vote of decisions.csv: `id` (the session's id and the vote's place in it, which a parser
               change may renumber), `point` (index), `kind`, `motion`, `outcome` (the chair's words), `result`
               (passed, failed, unread, no-quorum), `announced` (what the chair read out, null where a count did not
               read), `counted` (the roll call as recorded), `reasons` (why a vote is not verified: a vote without
               them is verified), `page` (the PDF's page), `printedPage` (the number printed on it, where it differs),
               `quote` (the result line as printed), `notes` (declarations naming nobody uniquely), and `ballots`: a
               character for each seat of the session, in the order of `seats`: f за, a против, s въздържал се,
               - no ballot, d no ballot and one declared after the roll call, c a recorded ballot the councillor
               declared afterwards (as wrong, or again); `declared` holds what was declared: `member`, `vote`, `was`
               (the ballot the councillor says the roll call has, where they say so), `recorded` on a c seat (the
               roll call's ballot, f/a/s, so that the sides add up to `counted`), `quote`, and `read` where the name
               was read through OCR damage (the text's form of it);
  audit        how many votes, how many verified, by reason, the declared ballots and the votes of scanned protocols;
               `missed`, the votes the protocols print that the file does not have: lines with the counts of „за“ and
               „против“ under a head the parser does not read ("Гласували:", a head OCR garbled), followed by a
               numbered roll call that no vote took, as parse.py lists them in missed-results.json. A result without a
               roll call of its own (a secret ballot) is not counted, nor one whose names a vote took;
               `checkedByHand`, the record of --checked;
  check        stats.summarize over the verified votes, with only the recorded ballots of sure seats: the numbers the
               page's own TypeScript has to give.
"""
import argparse
import collections
import csv
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))  # -I keeps the script's folder out of the path
from categories import headings, slug, tags, tree  # noqa: E402,F401  (slug: the members' addresses)
from lead import leading  # noqa: E402
from stats import summarize  # noqa: E402

DESCRIPTION = ('Roll-call votes of the Sofia Municipal Council (Столичен общински съвет), mandate 2023–2027, read from '
               "the council's protocols: the seats of each session, a character per seat for each vote (f for, "
               'a against, s abstained, - no ballot, d declared after the vote without a ballot, c a recorded ballot '
               'declared afterwards), the agenda points with the committee that led each report, and what is '
               'verified; only verified votes and sure seats count in `check`. Written by site.py of the sos-votes skill.')
LETTER = {'За': 'f', 'Против': 'a', 'Въздържал се': 's'}
STATS = {'f': 'for', 'a': 'against', 's': 'abstain'}
REASONS = ('count-mismatch', 'count-unread', 'outcome-unread', 'opinion-vote', 'no-quorum')
ROSTER_TERM = '2023'

def sure_ballots(ballots, seats, group_names):
    """The (group, for/against/abstain) of the ballots stats.summarize counts: recorded, of a sure seat, not declared.

    A `c` ballot is left out with the `d` ones: the councillor said afterwards it was not their vote, and the
    page counts neither the roll call's nor the declared one."""
    return [(group_names[seat[1]], STATS[x]) for x, seat in zip(ballots, seats) if x in STATS and len(seat) == 2]


def members_path(out):
    """The members' file beside <out>: the same folder and name, with "-members" before ".json"."""
    return out.with_name(f'{out.stem}-members{out.suffix}')


def compact(entry):
    """The entry without its empty and null fields (0 and false stay: they say something)."""
    return {k: v for k, v in entry.items() if v is not None and v != '' and v != [] and v != {}}


def rows(path):
    with open(path, encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))


def load(path):
    return json.loads(pathlib.Path(path).read_text(encoding='utf-8'))


def protocol_texts(data):
    """{session id: path} of the protocols read, the OCR text where there is one (as committees.py chooses)."""
    texts = {}
    for path in sorted((data / 'protocols-text').glob('protokol-*.txt')):
        session, kind = path.name[len('protokol-'):-len('.txt')].rsplit('.', 1)
        if kind == 'ocr' or session not in texts:
            texts[session] = path
    return texts


def body(councillor, date):
    """What a seat-holder sat as on the day by councillors.json: ('group', id), ('independent',), ('party', id),
    or None for someone not in the roster (a substitute)."""
    if councillor is None:
        return None
    changes = [(c['from'], key) for key, c in (('group', councillor.get('group')),
                                                 ('independent', councillor.get('independent')))
               if c and c['from'] <= date]
    if not changes:
        return ('party', councillor['party'])
    key = max(changes)[1]
    return ('group', councillor['group']['id']) if key == 'group' else ('independent',)


def group_colours(seats, dates, roster, councillors, others):
    """{group: colour}. A group whose seats are all one party's (or one council group's of councillors.json) takes
    its colour; the rest take supervisory-board-vote.json's. A substitute, outside the roster and in no group,
    takes the colour councillors.json gives those without a group. A group with no colour stops the script."""
    parties = {p['id']: p['color'] for p in councillors['parties']}
    council_groups = {g['id']: g['color'] for g in councillors.get('groups', [])}
    bodies = collections.defaultdict(set)
    for session, held in seats.items():
        for name, group, _ in held:
            bodies[group].add(body(roster.get(name), dates[session]))
    colours, missing = {}, []
    for group, found in bodies.items():
        only = next(iter(found)) if len(found) == 1 else False
        if only is None:
            colour = parties.get('nogroup')
        elif only and only[0] == 'party':
            colour = parties.get(only[1])
        elif only and only[0] == 'group':
            colour = council_groups.get(only[1])
        else:
            colour = others.get(group)
        if colour:
            colours[group] = colour
        else:
            missing.append(group)
    if missing:
        sys.exit(f'no colour for the group(s) {", ".join(sorted(missing))}: add it to supervisory-board-vote.json '
                 "`colors` or councillors.json, or say why it is one party's")
    return colours


def largest_fields(doc, n=10):
    """The n largest fields by bytes: a list of objects counts by field across its items (`votes.ballots`)."""
    size = lambda value: len(json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
    sizes = collections.Counter()
    for key, value in doc.items():
        if isinstance(value, list) and value and all(isinstance(x, dict) for x in value):
            for item in value:
                for field, x in item.items():
                    sizes[f'{key}.{field}'] += size(x) + len(field.encode('utf-8')) + 4
        else:
            sizes[key] += size(value)
    return sizes.most_common(n)


def main():
    parser = argparse.ArgumentParser(description='Write the votes page file of the site.')
    parser.add_argument('data', type=pathlib.Path)
    parser.add_argument('committees', type=pathlib.Path)
    parser.add_argument('councillors', type=pathlib.Path)
    parser.add_argument('out', type=pathlib.Path)
    parser.add_argument('--checked', nargs=3, metavar=('DATE', 'VOTES', 'PROTOCOLS'))
    args = parser.parse_args()
    data = args.data

    decisions = rows(data / 'decisions.csv')
    mandate = {f"{v['session_id']}-{v['seq']}": v for v in load(data / 'votes-mandate.json')}
    session_info = {s['id']: s for s in load(data / 'sessions.json')}
    councillors = load(args.councillors)
    roster = {c['name']: c for c in councillors['councillors'] if c['term'] == ROSTER_TERM}
    others = load(args.councillors.with_name('supervisory-board-vote.json'))['colors']
    committees = [{'id': c['id'], 'label': c['label']} for c in load(args.committees)['committees']]
    municipal = load(args.councillors.with_name('companies.json'))['companies']
    # The other form of a councillor's name, where the reports have one and the roll call another.
    aliases = {form: name for form, name in load(pathlib.Path(__file__).with_name('groups.json'))['aliases'].items()
               if form != '_'}
    committee_ids = {c['id'] for c in committees}

    # The sessions of the file: those with a vote in decisions.csv, in the order of their ids (the date first).
    session_ids = sorted({d['session_id'] for d in decisions})
    session_index = {s: i for i, s in enumerate(session_ids)}
    dates = {s: session_info[s]['date'] for s in session_ids}
    seats = collections.defaultdict(list)
    for s in rows(data / 'seats.csv'):
        if s['session_id'] in session_index:
            seats[s['session_id']].append((s['name'], s['group'], s['unsure'] == '1'))

    names = sorted({name for held in seats.values() for name, _, _ in held})
    member = {name: i for i, name in enumerate(names)}
    members = [compact({'name': n, 'fullName': roster.get(n, {}).get('fullName'), 'slug': slug(n)}) for n in names]
    twins = [s for s, k in collections.Counter(m['slug'] for m in members).items() if k > 1]
    if twins:
        sys.exit(f'two members share a slug: {twins}')

    colours = group_colours(seats, dates, roster, councillors, others)
    last = collections.Counter(g for _, g, _ in seats[session_ids[-1]])
    total = collections.Counter(g for held in seats.values() for _, g, _ in held)
    substitute = {g for g in colours if all(n not in roster for held in seats.values() for n, h, _ in held if h == g)}
    group_names = sorted(colours, key=lambda g: (g in substitute, -last[g], -total[g], g))
    group_index = {g: i for i, g in enumerate(group_names)}

    # Each session's seats in the order of the members, which is the order of the characters of its ballots.
    session_seats = {}
    for sid in session_ids:
        seats[sid].sort(key=lambda s: member[s[0]])
        session_seats[sid] = [[member[n], group_index[g]] + ([1] if unsure else []) for n, g, unsure in seats[sid]]

    texts = protocol_texts(data)
    leaders, heads = {}, {}
    for sid in session_ids:
        if sid in texts:
            text = texts[sid].read_text(encoding='utf-8', errors='replace')
            leaders[sid] = {p['number']: p for p in leading(text) if p['leader']}
            heads[sid] = headings(text)
    unknown = {p['leader'] for found in leaders.values() for p in found.values()} - committee_ids
    if unknown:
        sys.exit(f'lead.py names committees that committees.json does not have: {sorted(unknown)}')

    # One point for each agenda item with a vote; item 0 holds the votes on the agenda and the procedure. A point is
    # keyed (session, number, 0, 0). A heading whose number parse.py could not tell (item '' in decisions.csv) is a
    # point of its own, keyed (session, the number of the point before it, 1, its count in the session), so that it
    # sorts where it stands: its votes are a run of votes of that heading's words, no other point's vote between.
    point_key, point_text, point_of = {}, {}, {}
    last_number, unnumbered, previous = {}, collections.Counter(), None
    for d in decisions:
        sid = d['session_id']
        v = mandate[d['vote_id']]
        subject = ' '.join(v['subject'].split()) if v['subject'] else None
        text = (subject, None if subject else v['heading'])
        if d['item'] != '':
            key = (sid, int(d['item']), 0, 0)
            last_number[sid] = int(d['item'])
        elif previous and previous[0] == sid and previous[2] == 1 and point_text[previous] == text:
            key = previous
        else:
            unnumbered[sid] += 1
            key = (sid, last_number.get(sid, -1), 1, unnumbered[sid])
        point_key[d['vote_id']] = previous = key
        if point_text.setdefault(key, text) != text:
            sys.exit(f'the votes of point {key[:2]} have different subjects: {point_text[key]} / {text}')
    # The categories of each point (categories.py): by its subject, and by who submitted its report, read from the
    # heading under „Точка N“ in the protocol's text. `made` gathers the nodes the points themselves make.
    points, labels, made = [], [], {}
    seat_names = {sid: {n: n for n, _, _ in held} for sid, held in seats.items()}
    for sid, names in seat_names.items():
        names.update({form: name for form, name in aliases.items() if name in names})
    for i, key in enumerate(sorted(point_text, key=lambda k: (session_index[k[0]], *k[1:]))):
        point_of[key] = i
        sid, no = key[0], (key[1] if key[2] == 0 else None)
        subject, heading = point_text[key]
        lead = leaders.get(sid, {}).get(no) if no else None
        points.append(compact({'session': session_index[sid], 'no': no, 'subject': subject, 'heading': heading,
                               'committee': lead and lead['leader'], 'committeeQuote': lead and lead['quote']}))
        labels.append(tags(subject, no, heads.get(sid, {}).get(no) if no else None, seat_names[sid],
                           {n: (g, unsure) for n, g, unsure in seats[sid]}, municipal, made))
    categories = tree(set().union(*labels), made, group_names)
    node = {c['id']: i for i, c in enumerate(categories)}
    for point, found in zip(points, labels):
        if found:
            point['tags'] = sorted(node[key] for key in found)

    recorded = collections.defaultdict(dict)
    for b in rows(data / 'ballots.csv'):
        recorded[b['vote_id']][b['name']] = LETTER[b['vote']]
    declared = collections.defaultdict(list)
    for d in rows(data / 'declared.csv'):
        declared[d['vote_id']].append(d)

    votes, reasons, check_votes = [], collections.Counter({r: 0 for r in REASONS}), collections.defaultdict(list)
    written_declared = scanned = verified = 0
    scanned_sessions = set()
    for d in decisions:
        vid, sid = d['vote_id'], d['session_id']
        v = mandate[vid]
        why = [r for r in d['reasons'].split(';') if r]
        if (d['verified'] == '1') == bool(why):
            sys.exit(f'{vid}: verified is {d["verified"]} and the reasons are {why}')
        if not why and d['result'] not in ('passed', 'failed'):
            sys.exit(f'{vid}: verified, and its result is {d["result"]}')
        on_record, said = recorded[vid], {x['name'] for x in declared[vid]}
        strays = (set(on_record) | said) - {n for n, _, _ in seats[sid]}
        if strays:
            sys.exit(f'{vid}: ballots of people without a seat at the session: {sorted(strays)}')
        ballots = ''.join(('c' if n in said else on_record[n]) if n in on_record else ('d' if n in said else '-')
                          for n, _, _ in seats[sid])
        # `recorded` on a c seat: the roll call's own ballot, which `was` (the councillor's word, and absent where
        # they say they did not vote at all) does not always give; without it the card's sides fall one short.
        entries = [compact({'member': member[x['name']], 'vote': LETTER[x['vote']],
                            'was': LETTER[x['was']] if x['was'] else None, 'recorded': on_record.get(x['name']),
                            'quote': x['quote'], 'read': x.get('read')})
                   for x in declared[vid]]
        announced = [v['announced'][k] for k in ('for', 'against', 'abstain')]
        votes.append(compact({
            'id': vid, 'point': point_of[point_key[vid]], 'kind': d['kind'], 'motion': v['motion'],
            'outcome': v['outcome'], 'result': d['result'],
            'announced': announced if any(x is not None for x in announced) else None,
            'counted': [v['named_totals'][k] for k in ('for', 'against', 'abstain')], 'reasons': why,
            'page': int(d['page']),
            'printedPage': v['printed_page'] if v['printed_page'] not in (None, int(d['page'])) else None,
            'quote': v['quote'], 'ballots': ballots, 'declared': entries, 'notes': v['notes']}))
        reasons.update(why)
        written_declared += len(entries)
        scanned += bool(v['scanned'])
        if v['scanned']:
            scanned_sessions.add(sid)
        if not why:
            verified += 1
            counted = {'totals': {'for': int(d['for']), 'against': int(d['against']), 'abstain': int(d['abstain'])},
                       'passed': d['result'] == 'passed',
                       'ballots': sure_ballots(ballots, session_seats[sid], group_names)}
            check_votes['all'].append(counted)
            check_votes[dates[sid][:4]].append(counted)

    sessions = []
    for sid in session_ids:
        info = session_info[sid]
        if not info.get('protocol'):
            sys.exit(f'{sid} has votes and no protocol link in sessions.json')
        sessions.append({'id': sid, 'no': info['no'], 'date': info['date'], 'protocol': info['protocol'],
                         'scanned': sid in scanned_sessions, 'seats': session_seats[sid]})

    if args.checked:
        day, n_votes, n_protocols = args.checked
        checked = {'date': day, 'votes': int(n_votes), 'protocols': int(n_protocols)}
    elif args.out.exists():
        checked = load(args.out).get('audit', {}).get('checkedByHand')
    else:
        checked = None

    first, final = session_info[session_ids[0]], session_info[session_ids[-1]]
    doc = {
        'description': DESCRIPTION,
        'from': {'no': first['no'], 'date': first['date']},
        'asOf': {'no': final['no'], 'date': final['date']},
        'protocols': len(texts),
        'groups': [{'name': g, 'color': colours[g]} for g in group_names],
        'committees': committees,
        'categories': categories,
        'members': members,
        'sessions': sessions,
        'points': points,
        'votes': votes,
        'audit': {'votes': len(votes), 'verified': verified, 'reasons': dict(reasons), 'declared': written_declared,
                  'scanned': scanned, 'missed': len(load(data / 'missed-results.json')), 'checkedByHand': checked},
        'check': {key: summarize(check_votes[key]) for key in ['all'] + sorted(k for k in check_votes if k != 'all')},
    }
    raw = json.dumps(doc, ensure_ascii=False, separators=(',', ':')) + '\n'
    args.out.write_text(raw, encoding='utf-8')
    # The councillors' page asks only whom to link to the votes: their slugs, from the same members, in a file of
    # its own, so that it does not download the votes for it.
    members_raw = json.dumps([m['slug'] for m in members], ensure_ascii=False, separators=(',', ':')) + '\n'
    members_path(args.out).write_text(members_raw, encoding='utf-8')

    print('audit:', json.dumps(doc['audit'], ensure_ascii=False))
    print(f"{len(sessions)} sessions, {len(points)} points, {len(members)} members, {len(group_names)} groups; "
          f"votes with a committee: {sum('committee' in points[v['point']] for v in votes)}")
    # How much the rules of categories.py label: a root that falls far from run to run means a rule lost its words.
    roots = [c for c in categories if 'parent' not in c]
    for root in roots:
        n = sum(any(key == root['id'] or key.startswith(root['id'] + '-') for key in found) for found in labels)
        print(f"  {root['label']}: {n} of {len(points)} points")
    print(f"  submitter not read: {sum('vnositel-nerazcheten' in found for found in labels)} points; "
          f"{len(categories)} categories")
    print(f'{args.out}: {len(raw.encode("utf-8")):,} bytes')
    for field, n in largest_fields(doc):
        print(f'  {field:24} {n:>10,}')
    print(f'{members_path(args.out)}: {len(members)} slugs')


if __name__ == '__main__':
    main()
