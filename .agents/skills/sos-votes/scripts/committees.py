"""Count what each standing committee did with the reports that came before the council.

usage: python3 -I committees.py <data dir> <committees.json> <committee-work.json>

<data dir> holds protocols-text/ (see text.py). <committees.json> is public/data/committees.json: its
committee ids are the keys of the counts. <committee-work.json> is rewritten: `asOf`, `from`, `protocols`,
`reports` and `committees` are counted here, everything else in it (`money`, kept by hand) stays as it is.

Under the heading of an agenda point the protocol gives the committees' opinions before anyone speaks:
„Постоянната комисия по финанси и бюджет, като водеща, и Постоянната комисия по … подкрепят доклада“.
  lead      the points whose report the committee led: the one named just before the first „като водеща“;
  opinions  the points on which it is named in that paragraph without leading.
A report that came before the council at two sittings is counted at each. Questions to the mayor and
procedural points have no such paragraph and are not counted. The reports a committee put off before the
sitting are listed under the draft agenda, before point 1, and are not counted either.

The report printed at the end is the check: read it before the file is used.
"""
import collections, json, pathlib, re, sys

data, committees_path, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])

# What tells a committee by its name, through the renamings and the OCR: a word or two that no other has.
NAMES = {
    'economy': r'икономика|стопанска\s+политика',
    'finance': r'финанси',
    'corruption': r'противодействие\s+на\s+коруп',
    'territory': r'устройство\s+на?\s+терит',
    'transport': r'транспорт',
    'environment': r'околната\s+среда',
    'health': r'здравеопазване',
    'self-government': r'местно\s+самоуправление',
    'education': r'образовани',
    'infrastructure': r'инженерна\s+инфраструктура',
    'order': r'обществен\s+ред',
    'children': r'децата',
    'civil': r'гражданското\s+общество',
    'international': r'международно\s+сътрудничество',
    'ethics': r'етика',
}
ITEM = re.compile(r"^\s*Точка\s+(\d+)\s*\)?\s*[({]([^)]*)\)\s*$")
# Where the opinions end: the first speaker, or the vote.
SPEAKER = re.compile(r"(?:Господин|Госпожа|Г-н|Г-жа)\s[^:]{3,90}:|Общинският\s+съвет\s+гласува|Резултат\s+от\s+гласуването")
COMMITTEE = re.compile(r"(?:остоя\w{1,4}т[ае]|остоянно\s+действаща(?:та)?)\s+комиси[яи]|(?<=\sи\s)[Кк]омисия(?:та)?\s+(?=по\s|за\s)", re.I)
# Of a committee alone: a report may be about the municipality „като водещ партньор“.
LEADS = re.compile(r"като\s+водеща\b")
PARAGRAPH = 6000


def committee(text, last=False):
    """The committee a name starts with: of several words that tell one, the first in the text, or the last."""
    found = [(m.start(), key) for key, pattern in NAMES.items() for m in re.finditer(pattern, text, re.I)]
    return (max(found) if last else min(found))[1] if found else None


def mentions(paragraph):
    """Every committee named in the paragraph, with its place: a name runs to the next one, or 110 characters."""
    starts = [m.end() for m in COMMITTEE.finditer(paragraph)]
    for i, start in enumerate(starts):
        end = min(start + 110, starts[i + 1] if i + 1 < len(starts) else len(paragraph))
        yield start, committee(paragraph[start:end]), paragraph[start:end]


def points(text):
    """The agenda points of a protocol, each once: its number and the paragraph of the opinions."""
    lines, seen, current = text.split('\n'), set(), None
    for line in lines + ['Точка 0 (край)']:
        m = ITEM.match(line)
        if not m:
            if current is not None:
                current[1].append(line)
            continue
        if current is not None:
            number, body = current
            block = re.sub(r'\s+', ' ', ' '.join(body))
            cut = SPEAKER.search(block)
            paragraph = block[:cut.start() if cut else PARAGRAPH][:PARAGRAPH]
            # A point the council came back to has the heading twice: the first with opinions counts.
            if number not in seen and (COMMITTEE.search(paragraph) or LEADS.search(paragraph)):
                seen.add(number)
                yield number, paragraph
        current = (int(m.group(1)), [])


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
    for number, paragraph in points(path.read_text(encoding='utf-8', errors='replace')):
        named = list(mentions(paragraph))
        for _, key, name in named:
            if not key:
                unknown[re.sub(r'\W+$', '', name[:60])] += 1
        word = LEADS.search(paragraph)
        leader = None
        if word:
            before = [key for place, key, _ in named if place < word.start() and key]
            # The OCR may have lost the words „Постоянната комисия“ and kept the name: it stands right before.
            leader = before[-1] if before else committee(paragraph[max(0, word.start() - 110):word.start()], last=True)
            if not leader:
                unnamed.append(f'{session} т. {number}: {paragraph[max(0, word.start() - 120):word.start() + 20]}')
        elif any(key for _, key, _ in named):
            no_lead.append(f'{session} т. {number}')
        if leader:
            total += 1
            lead[leader] += 1
            examples.append((session, number, leader, paragraph[max(0, word.start() - 150):word.start() + 12]))  # type: ignore[union-attr]
        for key in {key for _, key, _ in named if key and key != leader}:
            opinions[key] += 1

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
out.write_text(json.dumps({**head, **counted, **kept}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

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
if len(unnamed) > total / 100:
    sys.exit('too many leading committees not recognised: look at the lines above')
