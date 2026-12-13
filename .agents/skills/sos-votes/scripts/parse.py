"""Parse roll-call votes out of СОС protocol text (pdftotext -layout or OCR output).

usage: python3 -I parse.py <sessions.json> <protocols-text dir> <councillors.json> <out votes.json>

Reads protokol-<id>.ocr.txt when it exists, else protokol-<id>.layer.txt.
Every vote gets the announced totals, the roll call, and named_totals (the roll call counted):
the two must agree, and the last lines printed list the votes where they do not.

A vote starts at a result line (protocol.read_result): its head and „за“ … „против“ … „въздържали се“, also
when OCR left a count unreadable, so that the vote and its roll call are not lost with the count. The results it
does not read (counts under another head, "Гласували:" or one OCR garbled) that have a numbered roll call no vote
took go to missed-results.json beside <out>: votes the protocols print and the data does not have.

A vote is under the agenda point whose heading stands last above it, read by protocol.read_item and numbered by
protocol.item_number as lead.py does it: `item` is its number (0 for the agenda and the procedure), None where the
heading's number cannot be told (neither digits nor words read, or the two disagree and neither continues the
heading before), and
`subject` and `heading` are that heading's own, never the point's before.

Every vote also says how sure it is. `announced` is the counts as the protocol prints them (None where OCR left
no number), `result` the chairman's words read by protocol.read_outcome, `declared` the ballots councillors
declare after the roll call (a damaged surname only for a seat with no ballot in the roll call, with `read`).
`verified` holds only when all three counts were read, equal the roll call, and the outcome was read, and the vote
was not on the leading committee's opinion against the report (`opinion`, protocol.opinion_vote: then „за“ was a
ballot against the report, the result is `unread` and the reason `opinion-vote`); `reasons` says what failed.
`motion` is the chairman's last call to vote before the result, empty where the call is all there is. `totals` keeps its old meaning (an unread count replaced by the roll call's) for the dashboard,
which counts every vote. `kind` is `revote` when the chairman calls a revote („Прегласува…“, „Режим на
прегласуване“, the head „Резултат от прегласуването:“) anywhere between the vote before's roll call and the result,
within the agenda item; a returned act put to the vote again is no revote (protocol.revote_said).
"""
import json, os, pathlib, re, sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))  # -I keeps the script's folder out of the path
from protocol import (clean_subject, counts_line, declared, paged_lines, printed_page, read_count,  # noqa: E402
                      item_number, opinion_vote, read_item, read_outcome, read_result, revote_said, three_counts)

sessions_path, txt_dir, roster_path, out = sys.argv[1:5]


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
ALIASES = {k: v for k, v in GROUPS['aliases'].items() if k != '_'}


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
        if HEADING_END.match(line) or read_item(line) or read_result(line):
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
    decided nothing for want of quorum is no decision to count. A vote on the leading committee's opinion against the
    report (`opinion`, protocol.opinion_vote) is never verified, whatever its words: „за“ there was a ballot against
    the report. Its words are unread as well only where they do not read on their own (a negation the text damaged)."""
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
    if (read_outcome(v['outcome']) if v['opinion'] else v['result']) == 'unread':
        reasons.append('outcome-unread')
    if v['opinion']:
        reasons.append('opinion-vote')
    return not reasons, reasons


def motion_of(between):
    """The chairman's last call to vote in `between` and what follows it to the end of the sentence, or '' where the
    call is all there is („Преминаваме към гласуване .“, „Гласуваме , колеги.“): that is no motion. The space the
    text puts before a comma is taken out."""
    mm = None
    for mm in re.finditer(r'(Подлагам на гласуване|Преминаваме към гласуване|Гласуваме|Да гласуваме)\s*(.{0,260})', between):
        pass
    if not mm:
        return ''
    motion = re.split(r'(?<=[.!?])\s+(?=[А-Я])', (mm.group(1) + ' ' + mm.group(2)).strip())[0][:260]
    if re.fullmatch(r'[\s,.!?:;]*(?:колеги[\s,.!?]*)?', motion[len(mm.group(1)):]):
        return ''
    return re.sub(r'\s+,', ',', motion)


sessions = json.load(open(sessions_path, encoding='utf-8'))
votes, problems, missed = [], [], []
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
    # protocol.read_item reads the headings and item_number numbers them, as lead.py does, so that a vote and its
    # committee are of one number. A heading whose number cannot be told starts a point all the same (item None):
    # its votes take its own heading and subject, never those of the point before. `previous` is the number of the
    # heading before, which settles digits and words that disagree.
    is_heading = lambda line: read_item(line) is not None
    previous = None
    # last_end: where the previous vote's scan stopped (or the item began), for the motion; vote_end: the line after
    # the previous vote's roll call (or its result line, without one), for a revote's call; None before the item's
    # first vote.
    i, last_end, vote_end, prev_call = 0, 0, None, ''
    taken = set()  # the lines of roll-call names some vote of this session took
    while i < len(lines):
        line = lines[i]
        m = read_item(line)
        if m:
            item = previous = item_number(m[0], m[1], previous)
            block = item_heading(lines, i)
            subject = 'Дневен ред и процедурни въпроси' if item == 0 else item_subject(block)
            heading = block[0] if block else None
            last_end, vote_end, prev_call = i, None, ''
            i += 1
            continue
        m = read_result(line)
        if not m:
            i += 1
            continue
        tot = tuple(num(x) for x in m['counts'])
        # Where the roll call is looked for: after the outcome's lines, and never past the next result, whose roll
        # call it would be (a closing-debate vote and the vote on the report a few lines below it), also one under a
        # head read_result does not read.
        j = i + 1
        while (j < len(lines) and lines[j].strip() and not NAME.match(lines[j]) and not read_result(lines[j])
               and not three_counts(lines[j]) and j - i < 6):
            j += 1
        context = [l.strip() for l in lines[max(0, i - 6):i] if l.strip()][-4:]
        # the motion: last "Подлагам на гласуване …" (or similar) since the previous vote or item heading
        motion = motion_of(' '.join(l.strip() for l in lines[max(last_end, i - 60):i]))
        names, k, gap, first_name, last_name = {}, j, 0, None, None
        while k < len(lines) and gap < (4 if names else 12):
            # Another result ends the search, also one under a head read_result does not read: its names are its own
            # (2024-11-28-24 p.21, a vote with no names printed and then its revote under a garbled head).
            if read_result(lines[k]) or is_heading(lines[k]) or three_counts(lines[k]):
                break
            n = NAME.match(lines[k])
            if n:
                taken.add(k)
            who = resolve(n.group(1)) if n else None
            if who:
                names[who] = VALUE[re.sub(r'\s+', ' ', n.group(2).lower())]
                first_name = k if first_name is None else first_name
                last_name, gap = k, 0
            elif lines[k].strip() and not PAGE_NO.match(lines[k]):
                gap += 1
            k += 1
        # The chairman's words are all that stands between the counts and the roll call: a list of declared
        # ballots can run for lines before "Приема се", so the text is not cut short. The roll call's own header
        # ("Общо гласували: 51 / За 51 …") ends it. Without a roll call the old few lines stand.
        outcome = [m['rest']]
        for later in lines[i + 1:j if first_name is None else first_name]:
            if ROLL_HEADER.match(later):
                break
            if not PAGE_NO.match(later):
                outcome.append(later)
        outcome = re.sub(r'\s+', ' ', ' '.join(outcome)).strip()
        seq += 1
        cnt = (sum(v == 'for' for v in names.values()), sum(v == 'against' for v in names.values()),
               sum(v == 'abstain' for v in names.values()))
        # A revote is called anywhere after the vote before it, within the item: "Прегласуване, колеги." can stand
        # lines above the heading "Окончателно гласуване:", or at the foot of the page before it. A call above the
        # vote before's roll call called that vote. The analysis drops the vote before a revote, so only the vote
        # this one could replace counts: none for the item's first vote (the call is of a vote the protocol does not
        # print, or of another item's: every heading read_item reads starts an item, a damaged one too), and none
        # when a result the parser does not read stands between them ("Гласували: …", the very vote called again).
        window = lines[vote_end:i] if vote_end is not None else []
        called = (vote_end is not None
                  and (revote_said(' '.join(window)) or 'прегласуването' in m['head'])  # "Резултат от прегласуването:"
                  and not any(counts_line(w) for w in window))
        kind = ('revote' if called else
                'main' if any('основен въпрос' in c or 'Окончателно гласуване' in c for c in context[-3:]) else
                'disputed' if m['head'].startswith('Оспорено') else 'other')
        # Was the leading committee's opinion against the report put to the vote, not the report (protocol.opinion_vote)?
        # The chairman calls it between the vote before (its roll call, or the item's heading) and this result; a
        # revote takes the vote it revotes again, whose call stands above that vote, so its call is that vote's call
        # and its own. Then the vote is unread: „за“ there was a ballot against the report, and „прието“ says the
        # report fell. A vote that decided nothing for want of quorum, or a quorum check, stays what it is.
        result = read_outcome(outcome)
        call = ' '.join(l.strip() for l in lines[max(last_end if vote_end is None else vote_end, i - 60):i])
        call = (prev_call + ' ' + call) if called else call
        opinion = result in ('passed', 'failed', 'unread') and opinion_vote(outcome, call)
        result = 'unread' if opinion else result
        prev_call = call
        page = page_of[i]
        v = {'session': s['no'], 'session_id': s['id'], 'date': s['date'], 'seq': seq, 'item': item, 'subject': subject,
             'heading': heading, 'kind': kind, 'motion': motion, 'context': ' / '.join(context),
             'page': page,
             # A scan's printed number is the page's own, and paged_lines takes it for the page marker: what is
             # left at the foot of an OCR'd page is a stray number, so a scanned protocol gives none.
             'printed_page': None if scanned else printed_page(page_lines[page]),
             'quote': quote_of(line[m['start']:]), 'scanned': scanned,
             'outcome': outcome, 'result': result, 'passed': result == 'passed', 'opinion': opinion,
             'announced': dict(zip(KEYS, (read_count(g) for g in m['counts']))),
             'totals': {'for': tot[0], 'against': tot[1], 'abstain': tot[2]},
             'unclear': [k for k, g in zip(KEYS, m['counts']) if not g.isdigit()],
             'named_totals': dict(zip(KEYS, cnt)),
             'votes': names}
        if cnt != tot:
            problems.append((s['id'], seq, item, tot, cnt))
        votes.append(v)
        # Without a roll call the vote ends with its result line: the lines after it that the search for names
        # passed over hold the chairman's words, and often the call of the revote that follows.
        vote_end = last_name + 1 if last_name is not None else i + 1
        i = last_end = k

    # What the file does not have: a result line under a head read_result does not read ("Гласували:", a head OCR
    # garbled), followed by a numbered roll call no vote took. Either reader finds the line: counts_line one whose
    # counts OCR spoiled, three_counts one with no dash after „за“ ("'за'. 43", 2024-06-13-13 p.141). A secret ballot prints its counts with no roll call, and a result whose names a vote took is that
    # vote's (or wrongly given to it): neither is counted.
    for r, line in enumerate(lines):
        if not (counts_line(line) or three_counts(line)) or read_result(line):
            continue
        own, k, gap = [], r + 1, 0
        while k < len(lines) and gap < (4 if own else 12):
            if read_result(lines[k]) or is_heading(lines[k]) or counts_line(lines[k]) or three_counts(lines[k]):
                break
            if NAME.match(lines[k]) and re.match(r'^\s*\d+\s*\.', lines[k]):
                own.append(k)
                gap = 0
            elif lines[k].strip() and not PAGE_NO.match(lines[k]):
                gap += 1
            k += 1
        if own and not taken & set(own):
            missed.append({'session_id': s['id'], 'page': page_of[r], 'line': re.sub(r'\s+', ' ', line).strip()[:160],
                           'names': len(own)})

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
    # Declared ballots are read once the roll call's names are the roster's: a seat whose name OCR garbled in the
    # roll call would otherwise look as if it had no ballot (protocol.declared). A seat voting under another form
    # of its name (groups.json `aliases`) has its ballot under either form.
    voted = {ALIASES.get(n, n) for n in v['votes']}
    v['declared'], v['notes'] = declared(v['outcome'], SEATS, [s for s in SEATS if ALIASES.get(s, s) not in voted])
problems = [(v['session_id'], v['seq'], v['item'], tuple(v['totals'].values()), tuple(v['named_totals'].values())) for v in votes if v['totals'] != v['named_totals']]
json.dump(votes, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
json.dump(missed, open(pathlib.Path(out).with_name('missed-results.json'), 'w', encoding='utf-8'), ensure_ascii=False,
          indent=1)
print(len(missed), 'result lines not read, with a roll call no vote took')
print(len(votes), 'votes;', len(problems), 'with named list ≠ totals')
print('unresolved names:', sorted(UNKNOWN.items(), key=lambda x: -x[1])[:30])
for p in problems[:40]:
    print('  session %s vote %s item %s totals %s named %s' % p)
