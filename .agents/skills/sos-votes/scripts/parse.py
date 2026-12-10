"""Parse roll-call votes out of СОС protocol text (pdftotext -layout or OCR output).

usage: python3 -I parse.py <sessions.json> <protocols-text dir> <councillors.json> <out votes.json>

Reads protokol-<id>.ocr.txt when it exists, else protokol-<id>.layer.txt.
Every vote gets the announced totals, the roll call, and named_totals (the roll call counted):
the two must agree, and the last lines printed list the votes where they do not.
"""
import json, os, re, sys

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


def item_subject(lines, i):
    """Text after 'Точка N' heading: the report's 'относно ...' clause."""
    block = ' '.join(l.strip() for l in lines[i + 1:i + 25])
    m = re.search(r'относно\s+(.*?)(?:\.\s+(?:Постоянн|Комисия|Господин|Госпожа|Г-н|Г-жа)|\.\s*$)', block)
    if m:
        return m.group(1).strip()[:400]
    m = re.search(r'(Доклад[^.]*|Предложение[^.]*|Питан[^.]*|Избор[^.]*)', block)
    return (m.group(1) if m else block)[:400]


sessions = json.load(open(sessions_path, encoding='utf-8'))
votes, problems = [], []
for s in sessions:
    try:
        base = f"{txt_dir}/protokol-{s['id']}"  # OCR text if made, else the PDF's text layer
        path = base + '.ocr.txt' if os.path.exists(base + '.ocr.txt') else base + '.layer.txt'
        lines = open(path, encoding='utf-8').read().splitlines()
    except FileNotFoundError:
        continue
    item, subject, seq = 0, 'Дневен ред и процедурни въпроси', 0
    i, last_end = 0, 0
    while i < len(lines):
        line = lines[i]
        m = ITEM.match(line)
        if m:
            item = int(m.group(1))
            subject = item_subject(lines, i) if item else 'Дневен ред и процедурни въпроси'
            last_end = i
            i += 1
            continue
        m = RESULT.search(line)
        if not m:
            i += 1
            continue
        tot = tuple(num(x) for x in m.group(2, 3, 4))
        outcome = m.group(5)
        j = i + 1
        while j < len(lines) and lines[j].strip() and not NAME.match(lines[j]) and j - i < 6:
            outcome += ' ' + lines[j].strip()
            j += 1
        context = [l.strip() for l in lines[max(0, i - 6):i] if l.strip()][-4:]
        # the motion: last "Подлагам на гласуване …" (or similar) since the previous vote or item heading
        between = ' '.join(l.strip() for l in lines[max(last_end, i - 60):i])
        mm = None
        for mm in re.finditer(r'(Подлагам на гласуване|Подлагам на гласуване|Преминаваме към гласуване|Гласуваме|Да гласуваме)\s*(.{0,260})', between):
            pass
        motion = re.split(r'(?<=[.!?])\s+(?=[А-Я])', (mm.group(1) + ' ' + mm.group(2)).strip())[0][:260] if mm else ''
        names, k, gap = {}, j, 0
        while k < len(lines) and gap < (4 if names else 12):
            if RESULT.search(lines[k]) or ITEM.match(lines[k]):
                break
            n = NAME.match(lines[k])
            who = resolve(n.group(1)) if n else None
            if who:
                names[who] = VALUE[re.sub(r'\s+', ' ', n.group(2).lower())]
                gap = 0
            elif lines[k].strip() and not PAGE_NO.match(lines[k]):
                gap += 1
            k += 1
        seq += 1
        cnt = (sum(v == 'for' for v in names.values()), sum(v == 'against' for v in names.values()),
               sum(v == 'abstain' for v in names.values()))
        kind = ('revote' if any('Прегласуване' in c for c in context[-2:]) else
                'main' if any('основен въпрос' in c or 'Окончателно гласуване' in c for c in context[-3:]) else
                'disputed' if m.group(1).startswith('Оспорено') else 'other')
        v = {'session': s['no'], 'session_id': s['id'], 'date': s['date'], 'seq': seq, 'item': item, 'subject': subject,
             'kind': kind, 'motion': motion, 'context': ' / '.join(context), 'outcome': re.sub(r'\s+', ' ', outcome).strip()[:300],
             'passed': bool(re.search(r'Приема се|Приемат се|се приема', outcome)) and 'Не се приема' not in outcome,
             'totals': {'for': tot[0], 'against': tot[1], 'abstain': tot[2]},
             'unclear': [k for k, g in zip(('for', 'against', 'abstain'), m.group(2, 3, 4)) if not g.isdigit()],
             'named_totals': dict(zip(('for', 'against', 'abstain'), cnt)),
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
problems = [(v['session_id'], v['seq'], v['item'], tuple(v['totals'].values()), tuple(v['named_totals'].values())) for v in votes if v['totals'] != v['named_totals']]
json.dump(votes, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(votes), 'votes;', len(problems), 'with named list ≠ totals')
print('unresolved names:', sorted(UNKNOWN.items(), key=lambda x: -x[1])[:30])
for p in problems[:40]:
    print('  session %s vote %s item %s totals %s named %s' % p)
