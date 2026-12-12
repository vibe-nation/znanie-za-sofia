"""Parse roll-call votes out of СОС protocol text (pdftotext -layout or OCR output).

usage: python3 -I parse.py <sessions.json> <protocols-text dir> <councillors.json> <out votes.json>

Reads protokol-<id>.ocr.txt when it exists, else protokol-<id>.layer.txt.
Every vote gets the announced totals, the roll call, and named_totals (the roll call counted):
the two must agree, and the last lines printed list the votes where they do not.

Every vote also says how sure it is. `announced` is the counts as the protocol prints them (None where OCR left
no number), `result` the chairman's words read by protocol.read_outcome, `declared` the ballots councillors
declare after the roll call. `verified` holds only when all three counts were read, equal the roll call, and the
outcome was read; `reasons` says what failed. `totals` keeps its old meaning (an unread count replaced by the
roll call's) for the dashboard, which counts every vote.
"""
import json, os, pathlib, re, sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))  # -I keeps the script's folder out of the path
from protocol import clean_subject, declared, paged_lines, printed_page, read_count, read_outcome  # noqa: E402

sessions_path, txt_dir, roster_path, out = sys.argv[1:5]

Q = r"[^\wА-Яа-я\d]{0,3}"
NUM = r"([\dOОoо()|\[\]ЗзбБПпдДlI]{0,4})"
RESULT = re.compile(
    r"(Общинският съвет гласува и със|Резултат от гласуването:|Оспорено гласуване:)\s*"
    + Q + r"за" + Q + r"\s*[-–—~]\s*" + NUM + r"\s*[,.]?\s*"
    + Q + r"против" + Q + r"\s*[-–—~]\s*" + NUM + r"\s*(?:и|,)?\s*"
    + Q + r"въздържали\s*се" + Q + r"\s*[-–—~]\s*" + NUM + r"\s*\.?\s*(.*)", re.I)


def num(s):
    d = re.sub(r'\D', '', s)
    return int(d) if d else 0
NAME = re.compile(r"^\s*(\S.{4,50}?)\s*[:;]\s*(За|Против|Въздържал\s*се)\s*[.,]?\s*$")
ROSTER = [c['name'] for c in json.load(open(roster_path, encoding='utf-8'))['councillors'] if c['term'] == '2023']
SQUASH = {re.sub(r'[^а-я]', '', r.lower()): r for r in ROSTER}
UNKNOWN = {}
GROUPS = json.load(open(pathlib.Path(__file__).with_name('groups.json'), encoding='utf-8'))
# Whom a declared ballot may name: every seat of the term under the name its roll call gives it, so the roster,
# the voting system's other form of a name ("Драгомир Иванов", aliased in groups.json) and the substitutes.
SEATS = ROSTER + [n for part in ('aliases', 'substitutes') for n in GROUPS[part] if n != '_']


def resolve(raw):
    raw = re.sub(r'\s*-\s*', '-', raw)
    words = [w.strip('„“"\'«»()[]|.,') for w in raw.replace(';', ' ').split()]
    words = [w for w in words if w]
    while words and (len(words[0]) <= 2 or not re.match(r'^[А-Я][а-я]', words[0])):
        words = words[1:]
    sq = lambda ws: re.sub(r'[^а-я]', '', ''.join(ws).lower())
    if words and sq(words) in SQUASH:            # glued or split by OCR: "ГергинБорисов", "В асил Драганов"
        return SQUASH[sq(words)]
    if len(words) >= 3 and sq([words[0], words[-1]]) in SQUASH:   # full name with father's name
        return SQUASH[sq([words[0], words[-1]])]
    if len(words) < 2:
        UNKNOWN[raw] = UNKNOWN.get(raw, 0) + 1
        return None
    if len(words) >= 3:
        words = [words[0], words[-1]]
    return ' '.join(words)


def canonicalize(votes):
    """Map OCR variants of a name to the most frequent spelling (or the roster's)."""
    import difflib
    key = lambda n: re.sub(r'[^а-я]', '', n.lower())
    freq, forms = {}, {}
    for v in votes:
        for n in v['votes']:
            k = key(n)
            freq[k] = freq.get(k, 0) + 1
            forms.setdefault(k, {}).setdefault(n, 0)
            forms[k][n] += 1
    top = max(freq.values())
    frequent = [k for k, c in freq.items() if c >= 0.1 * top or k in SQUASH]
    mapping = {}
    for k in freq:
        if k in frequent:
            mapping[k] = k
            continue
        best = max(frequent, key=lambda f: difflib.SequenceMatcher(None, k, f).ratio())
        r = difflib.SequenceMatcher(None, k, best).ratio()
        mapping[k] = best if r >= 0.8 or k.endswith(best) else k
        if mapping[k] == k and freq[k] < 5:
            # OCR noise in the first name: attach by surname if exactly one frequent name has it, else drop
            sur = re.sub(r'[^а-я]', '', list(forms[k])[0].split()[-1].lower())
            same = [f for f in frequent if f.endswith(sur)] if len(sur) >= 4 else []
            mapping[k] = same[0] if len(same) == 1 else None
            print('  rare name', list(forms[k])[0], freq[k], '->', mapping[k] or 'dropped')
        elif mapping[k] == k:
            print('  kept rare name', k, freq[k])
    display = {}
    for k in set(mapping.values()) - {None}:
        display[k] = SQUASH.get(k) or max(forms.get(k, {k: 1}).items(), key=lambda x: x[1])[0]
    for v in votes:
        v['votes'] = {display[mapping[key(n)]]: val for n, val in v['votes'].items() if mapping[key(n)]}
    return {display[mapping[k]]: freq[k] for k in freq if mapping[k]}
ITEM = re.compile(r"^\s*Точка\s+(\d+)\s*\(([^)]*)\)\s*$")
PAGE_NO = re.compile(r"^\s*\d{1,3}\s*$")
VALUE = {'за': 'for', 'против': 'against', 'въздържал се': 'abstain', 'въздържалсе': 'abstain'}


def norm_name(n):
    n = re.sub(r'\s*-\s*', '-', n.strip())
    return re.sub(r'\s+', ' ', n)


HEADING_END = re.compile(r'^\s*(?:Постоянн|Комисия|Господин|Госпожа|Г-н|Г-жа)')
ROLL_HEADER = re.compile(r'^\s*Об[щш]{1,2}о\s+гласували', re.I)  # OCR: "Обшо", "Общшо"
# The heading's end in the middle of a line: the committees' paragraph or "Изказвания:" after the subject's full
# stop, sometimes behind a scrap of OCR ("КАД. па Постоянната", "Банкя“. -ч, Постоянната"), with the "П" lost
# ("остоянната") or the committee's own line lost ("… център). въз основа на състоялите се разисквания"). The scrap
# is never a preposition: "отчет за 2024 г. на Постоянната комисия" is a subject that names a committee.
SUBJECT_END = re.compile(r'\.\s+(?:(?!(?:на|по|от|за|до|в|с|и|към)\s)[^\w\s]*\w{0,2}[^\w\s]*\s+)?'
                         r'(?:П?остоянн|Комисия|Изказвания|въз основа на състоялите се)')
KEYS = ('for', 'against', 'abstain')


def item_heading(lines, i):
    """The heading under 'Точка N': its lines up to the committees' paragraph or the first speaker, without page
    numbers. Only this is searched for the subject, so that a speaker's "относно" never becomes one."""
    block = []
    for line in lines[i + 1:i + 25]:
        if HEADING_END.match(line) or ITEM.match(line) or RESULT.search(line):
            break
        if line.strip() and not PAGE_NO.match(line):
            block.append(line.strip())
    return block


def item_subject(block):
    """The report's 'относно ...' clause of the heading, cleaned, or None when the heading has none."""
    m = re.search(r'относно\s+(.*?)\.?\s*$', '\n'.join(block), re.S)
    if not m:
        return None
    end = SUBJECT_END.search(m.group(1))
    return clean_subject(m.group(1)[:end.start()] if end else m.group(1))


def quote_of(line):
    """The result line as a reader searches for it in the PDF: whitespace squeezed, at most 120 characters, cut
    at a word so that no half word fails the search."""
    q = re.sub(r'\s+', ' ', line).strip()
    return q if len(q) <= 120 else q[:121].rsplit(' ', 1)[0]


def verdict(v):
    """(verified, reasons): verified only when every announced count was read and equals the roll call and the
    chairman's words give the outcome. A quorum check is neither; the analysis leaves it out. A vote that
    decided nothing for want of quorum is no decision to count."""
    if v['result'] == 'quorum':
        return False, []
    if v['result'] == 'no-quorum':
        return False, ['no-quorum']
    a, named = v['announced'], v['named_totals']
    reasons = []
    if any(a[k] is not None and a[k] != named[k] for k in KEYS):
        reasons.append('count-mismatch')
    if any(a[k] is None for k in KEYS):
        reasons.append('count-unread')
    if v['result'] == 'unread':
        reasons.append('outcome-unread')
    return not reasons, reasons


sessions = json.load(open(sessions_path, encoding='utf-8'))
votes, problems = [], []
for s in sessions:
    try:
        base = f"{txt_dir}/protokol-{s['id']}"  # OCR text if made, else the PDF's text layer
        path = base + '.ocr.txt' if os.path.exists(base + '.ocr.txt') else base + '.layer.txt'
        text = open(path, encoding='utf-8').read()
    except FileNotFoundError:
        continue
    scanned = path.endswith('.ocr.txt')
    paged = paged_lines(text, scanned)
    lines = [line for _, line in paged]
    page_of = [page for page, _ in paged]
    page_lines = {}
    for page, line in paged:
        page_lines.setdefault(page, []).append(line)
    item, subject, heading, seq = 0, 'Дневен ред и процедурни въпроси', None, 0
    i, last_end = 0, 0
    while i < len(lines):
        line = lines[i]
        m = ITEM.match(line)
        if m:
            item = int(m.group(1))
            block = item_heading(lines, i)
            subject = item_subject(block) if item else 'Дневен ред и процедурни въпроси'
            heading = block[0] if block else None
            last_end = i
            i += 1
            continue
        m = RESULT.search(line)
        if not m:
            i += 1
            continue
        tot = tuple(num(x) for x in m.group(2, 3, 4))
        # Where the roll call is looked for: after the outcome's lines, and never past the next result, whose roll
        # call it would be (a closing-debate vote and the vote on the report a few lines below it).
        j = i + 1
        while (j < len(lines) and lines[j].strip() and not NAME.match(lines[j]) and not RESULT.search(lines[j])
               and j - i < 6):
            j += 1
        context = [l.strip() for l in lines[max(0, i - 6):i] if l.strip()][-4:]
        # the motion: last "Подлагам на гласуване …" (or similar) since the previous vote or item heading
        between = ' '.join(l.strip() for l in lines[max(last_end, i - 60):i])
        mm = None
        for mm in re.finditer(r'(Подлагам на гласуване|Подлагам на гласуване|Преминаваме към гласуване|Гласуваме|Да гласуваме)\s*(.{0,260})', between):
            pass
        motion = re.split(r'(?<=[.!?])\s+(?=[А-Я])', (mm.group(1) + ' ' + mm.group(2)).strip())[0][:260] if mm else ''
        names, k, gap, first_name = {}, j, 0, None
        while k < len(lines) and gap < (4 if names else 12):
            if RESULT.search(lines[k]) or ITEM.match(lines[k]):
                break
            n = NAME.match(lines[k])
            who = resolve(n.group(1)) if n else None
            if who:
                names[who] = VALUE[re.sub(r'\s+', ' ', n.group(2).lower())]
                first_name = k if first_name is None else first_name
                gap = 0
            elif lines[k].strip() and not PAGE_NO.match(lines[k]):
                gap += 1
            k += 1
        # The chairman's words are all that stands between the counts and the roll call: a list of declared
        # ballots can run for lines before "Приема се", so the text is not cut short. The roll call's own header
        # ("Общо гласували: 51 / За 51 …") ends it. Without a roll call the old few lines stand.
        outcome = [m.group(5)]
        for later in lines[i + 1:j if first_name is None else first_name]:
            if ROLL_HEADER.match(later):
                break
            if not PAGE_NO.match(later):
                outcome.append(later)
        outcome = re.sub(r'\s+', ' ', ' '.join(outcome)).strip()
        ballots, notes = declared(outcome, SEATS)
        result = read_outcome(outcome)
        seq += 1
        cnt = (sum(v == 'for' for v in names.values()), sum(v == 'against' for v in names.values()),
               sum(v == 'abstain' for v in names.values()))
        kind = ('revote' if any('Прегласуване' in c for c in context[-2:]) else
                'main' if any('основен въпрос' in c or 'Окончателно гласуване' in c for c in context[-3:]) else
                'disputed' if m.group(1).startswith('Оспорено') else 'other')
        page = page_of[i]
        v = {'session': s['no'], 'session_id': s['id'], 'date': s['date'], 'seq': seq, 'item': item, 'subject': subject,
             'heading': heading, 'kind': kind, 'motion': motion, 'context': ' / '.join(context),
             'page': page,
             # A scan's printed number is the page's own, and paged_lines takes it for the page marker: what is
             # left at the foot of an OCR'd page is a stray number, so a scanned protocol gives none.
             'printed_page': None if scanned else printed_page(page_lines[page]),
             'quote': quote_of(line[m.start():]), 'scanned': scanned,
             'outcome': outcome, 'result': result, 'passed': result == 'passed',
             'announced': dict(zip(KEYS, (read_count(g) for g in m.group(2, 3, 4)))),
             'totals': {'for': tot[0], 'against': tot[1], 'abstain': tot[2]},
             'unclear': [k for k, g in zip(KEYS, m.group(2, 3, 4)) if not g.isdigit()],
             'named_totals': dict(zip(KEYS, cnt)),
             'declared': ballots, 'notes': notes,
             'votes': names}
        if cnt != tot:
            problems.append((s['id'], seq, item, tot, cnt))
        votes.append(v)
        i = last_end = k

canonicalize(votes)
for v in votes:
    v['named_totals'] = {x: sum(val == x for val in v['votes'].values()) for x in ('for', 'against', 'abstain')}
    if len(v['votes']) >= 20:
        for k in v['unclear']:  # OCR'd count is not a clean number: trust the roll call
            v['totals'][k] = v['named_totals'][k]
        if sum(v['totals'].values()) > 61:  # more votes than seats: an OCR'd digit too many
            v['unclear'] = [k for k in v['totals'] if v['totals'][k] != v['named_totals'][k]]
            v['totals'] = dict(v['named_totals'])
    v['verified'], v['reasons'] = verdict(v)
problems = [(v['session_id'], v['seq'], v['item'], tuple(v['totals'].values()), tuple(v['named_totals'].values())) for v in votes if v['totals'] != v['named_totals']]
json.dump(votes, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(votes), 'votes;', len(problems), 'with named list ≠ totals')
print('unresolved names:', sorted(UNKNOWN.items(), key=lambda x: -x[1])[:30])
for p in problems[:40]:
    print('  session %s vote %s item %s totals %s named %s' % p)
