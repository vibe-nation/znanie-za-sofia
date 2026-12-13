"""Count what each standing committee did with the reports that came before the council.

usage: python3 -I committees.py <data dir> <committees.json> <committee-work.json>

<data dir> holds protocols-text/ (see text.py). <committees.json> is public/data/committees.json: its
committee ids are the keys of the counts. <committee-work.json> is rewritten: `asOf`, `from`, `protocols`,
`reports` and `committees` are counted here, everything else in it (`money`, kept by hand) stays as it is.

lead.py finds, in the paragraph of the opinions under each agenda point, the committee that led the report
(the one named just before the first „като водеща“) and those named without leading; read its docstring.
  lead      the points whose report the committee led;
  opinions  the points on which it is named in that paragraph without leading.
A report that came before the council at two sittings is counted at each. Questions to the mayor and
procedural points have no such paragraph and are not counted. The reports a committee put off before the
sitting are listed under the draft agenda, before point 1, and are not counted either.

The report printed at the end is the check: read it before the file is used. When more than 1% of the
reports have „като водеща“ with no committee recognised before it, the script stops before writing the file.
"""
import collections, json, pathlib, re, sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lead import NAMES, leading  # noqa: E402

data, committees_path, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])

known = [c['id'] for c in json.loads(committees_path.read_text(encoding='utf-8'))['committees']]
if set(known) != set(NAMES):
    sys.exit(f'committees.json and NAMES differ: {sorted(set(known) ^ set(NAMES))}')

texts = {}
for path in sorted((data / 'protocols-text').glob('protokol-*.txt')):
    session, kind = path.name[len('protokol-'):-len('.txt')].rsplit('.', 1)
    if kind == 'ocr' or session not in texts:
        texts[session] = path

lead, opinions = collections.Counter(), collections.Counter()
unnamed, no_lead, unknown, total, examples = [], [], collections.Counter(), 0, []
for session, path in texts.items():
    for point in leading(path.read_text(encoding='utf-8', errors='replace')):
        number, leader, named = point['number'], point['leader'], point['named']
        if point['unnamed']:
            unnamed.append(f"{session} т. {number}: {point['context']}")
        elif not leader and any(named):
            no_lead.append(f'{session} т. {number}')
        if leader:
            total += 1
            lead[leader] += 1
            examples.append((session, number, leader, point['context']))
        for key in {key for key in named if key and key != leader}:
            opinions[key] += 1
        for name in point['unknown']:
            unknown[name] += 1

months = sorted(session[:7] for session in texts)
previous = json.loads(out.read_text(encoding='utf-8')) if out.exists() else {}
counted = {
    'asOf': months[-1],
    'from': months[0],
    'protocols': len(texts),
    'reports': total,
    'committees': {key: {'lead': lead[key], 'opinions': opinions[key]} for key in known},
}
# The description first, then the counts, then what is kept by hand.
kept = {key: value for key, value in previous.items() if key not in counted and key != 'description'}
head = {'description': previous['description']} if 'description' in previous else {}

print(f'{len(texts)} protocols, {months[0]} to {months[-1]}; {total} reports with a leading committee')
before = previous.get('committees', {})
for key in sorted(known, key=lambda k: -lead[k]):
    was = before.get(key)
    change = '' if not was else f"   was {was['lead']} / {was['opinions']}" if (was['lead'], was['opinions']) != (lead[key], opinions[key]) else ''
    print(f'  {key:16} lead {lead[key]:5} {lead[key] / total:6.1%}   opinions {opinions[key]:5}{change}')
print(f'points with opinions and no leading committee (counted as opinions only): {len(no_lead)}')
print(f'„като водеща“ with no committee before it (not counted): {len(unnamed)}')
for line in unnamed[:10]:
    print('   ', line)
print(f'committee names not recognised: {sum(unknown.values())}')
for name, n in unknown.most_common(10):
    print(f'   {n:4} {name}')
print('a sample to read against the protocols:')
for session, number, key, words in examples[::max(1, len(examples) // 12)][:12]:
    print(f'   {session} т. {number} -> {key}: …{words}')
# The stop comes before the write: a file counted with too many leaders lost must never reach the page.
if len(unnamed) > total / 100:
    sys.exit('too many leading committees not recognised: look at the lines above (the file was not written)')
out.write_text(json.dumps({**head, **counted, **kept}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
