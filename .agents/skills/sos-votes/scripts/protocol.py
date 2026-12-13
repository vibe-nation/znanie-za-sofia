"""Readers of the protocol text: pages, result lines, counts, outcomes, revotes, the ballots declared after a roll
call and the headings of the agenda points.

Pure functions, standard library only, so they can be tried on any text without the downloaded protocols.
parse.py reads the roll calls; this module reads what the chairman and the councillors say around them. Both
parse.py and lead.py take an agenda point's heading from read_item, so that a vote and its leading committee are
always under the same number.

The outcome of a vote is read from the chairman's words only, never from the counts: the counts are
OCR-prone and the council's own rules (majorities of the sitting, of those present) differ from item to item.
"""
import re

_QUOTES = '„“"”\'‘’'
# A ballot is a whole word: after an opening quote in any case ("„за“", "„Въздържали се“", OCR's "„Въздържалсе“"),
# without one only capitalised, so "да се зачете за заседанието" is not a ballot. The word is all that is quoted:
# a closing quote, a sign or the end of the text follows it (OCR reads a closing quote as "44"), so neither
# "„за заседанието“" nor "За заседанието" is one.
_VOTES = r'за|против|въздържал(?:а|и)?\s*се'
_VOTE_WORD = (r'(?:[' + _QUOTES + r']+\s*(?i:(?P<quoted>' + _VOTES + r'))|(?-i:(?P<plain>За|Против|Въздържал(?:а|и)?\s*се)))'
              r'(?=\s*(?:[' + _QUOTES + r'\d.,;:!?)]|$))')
# After the roll call the chairman's words are one sentence: "Приема се", "Не се приема", "Избран е". A vote on a
# decision returned by the mayor or the governor is followed by the decision itself: "Изменя Решение № …",
# "Потвърждава се Решение № …", "Повторно приема и изменя Решение № …".
_REJECTED = re.compile(r'не се приемат?|не се прие\b|не е прие(?:то|т|та)|не са приети|не е избран\w*|отхвърл', re.I)
# "Няма взето решение, тъй като няма кворум" ends a vote on a report too few took part in: nobody rejected it, nothing
# was decided. It is no quorum check either, which says no more than "Има кворум" or "Няма кворум".
_NO_DECISION = re.compile(r'(?:няма|не е)\s+(?:(?:взето|прието)\s+)?решение'
                          r'|няма кворум за (?:приемане|вземане|взимане)', re.I)
_ACCEPTED = re.compile(r'приемат? се|се приемат?|е прие(?:то|т|та)|са приети|приема предлож|е избран\w*'
                       r'|приема и изменя|приема изменен|изменя(?: се)? решение|потвърждава се решение', re.I)
# A misprinted negation ("Предложението на е прието", "Не ес приема") reads as acceptance, yet its counts show a
# rejection: a negation-like word before "прие…" that is not one of the rejections above leaves the outcome unread.
_MISPRINT = re.compile(r'\bна е прие|\bне\s+[а-я]{1,3}\s+прие', re.I)
# "Реално …" after the outcome says what the vote meant in effect: "Становището на водещата комисия е прието. Реално
# докладът е отхвърлен." (session 2024-07-11-15). The motion was then the committee's opinion, not the report, so a
# ballot "За" may have been one against the report, whether the words seem to agree or not. Only a sentence that
# begins with it: a speaker's "няма реално да подкрепим" in the middle of one qualifies nothing.
_IN_EFFECT = re.compile(r'(?:^|(?<=[.!?]))\s*Реално\b')
# OCR reads the count's digits as these letters and signs; anything else is left unread rather than guessed.
# A bracket is a 0 (by the roll calls: "(" 158 times, "(0" 166, ")" 47, "()" 38, "(0)" 9, "1)" once for 10, never
# otherwise). A lone "|" is a 1 (136 times; 4 times it was a 0 on the page, which the roll call then shows as a
# mismatch), "(|" a 0 (78 times); a bar among other signs ("||", "|3") is too rare to say, and is left unread.
_LOOKALIKES = str.maketrans({**dict.fromkeys('Оо', '0'), **dict.fromkeys('Oo()[]|', '0'), **dict.fromkeys('Зз', '3'),
                             **dict.fromkeys('бБ', '6'), **dict.fromkeys('lI', '1')})
_TITLE = re.compile(r'^(?:господин|госпожа|г-н|г-жа)\b', re.I)
_VERB = re.compile(r'казват?,\s*че\b', re.I)
_ZACHET = re.compile(r'да се зачет\w*\s*' + _VOTE_WORD, re.I)
_WAS = re.compile(r'гласувал[аи]?\s*' + _VOTE_WORD, re.I)
_PREFIX = re.compile(r'^(?:г-н|г-жа|д-р|господин|госпожа)\s*', re.I)
# Where one person ends and the next begins: a comma, "и", or an "и" glued to the surname by OCR ("Радеваи г-н").
_NAME_SPLIT = re.compile(r'\s*,\s*|\s+и\s+|(?<=[а-я])и\s+(?=[ГгДд]-)')


def paged_lines(text, ocr):
    """Every line with its PDF page from 1.

    A layer text has a form feed at the end of each page. An OCR text (text.py) has a line holding the page's
    number after each page; those lines are consumed in sequence, so a "1" inside page 2 stays text.
    """
    if not ocr:
        return [(n, line) for n, page in enumerate(text.split('\x0c'), 1) for line in page.splitlines()]
    out, page = [], 1
    for line in text.splitlines():
        if line.strip() == str(page):
            page += 1
        else:
            out.append((page, line))
    return out


def printed_page(lines_of_page):
    """The number printed at the foot of a page: its last non-empty line, if that is 1-3 digits."""
    for line in reversed(lines_of_page):
        if line.strip():
            return int(line.strip()) if re.fullmatch(r'\d{1,3}', line.strip()) else None
    return None


def read_count(raw):
    """A vote count from OCR: digits as they are, known look-alikes replaced, else None."""
    raw = raw.strip()
    if raw == '|':
        return 1
    if '|' in raw and raw != '(|':
        return None
    digits = raw.translate(_LOOKALIKES)
    return int(digits) if re.fullmatch(r'\d+', digits) else None


# A result line: one of three heads, then the counts after „за“, „против“ and „въздържали се“, then the chairman's
# words. The strict form is the line as printed, with OCR's look-alikes in the counts; the loose form takes any line
# with the head and the three words, so that a count OCR made unreadable ("против" - Г", № 66 p.81) costs the count
# and not the vote, whose roll call would otherwise go to nobody. Two plain variants of the heads are heads too:
# "Резултат от прегласуването:" and a comma for the colon ("Резултат от гласуването, за - 45"). A head OCR garbled
# ("^зултатТт гласуването:") or "Гласували:" is not guessed at.
_HEAD = r'(Общинският съвет гласува и със|Резултат от (?:пре)?гласуването\s*[:,]|Оспорено гласуване\s*[:,])'
_Q = r"[^\wА-Яа-я\d]{0,3}"
_NUM = r"([\dOОoо()|\[\]ЗзбБПпдДlI]{0,4})"
_STRICT = re.compile(
    _HEAD + r"\s*"
    + _Q + r"за" + _Q + r"\s*[-–—~]\s*" + _NUM + r"\s*[,.]?\s*"
    + _Q + r"против" + _Q + r"\s*[-–—~]\s*" + _NUM + r"\s*(?:и|,)?\s*"
    + _Q + r"въздържали\s*се" + _Q + r"\s*[-–—~]\s*" + _NUM + r"\s*\.?\s*(.*)", re.I)
_LOOSE = re.compile(_HEAD + r"\s*" + _Q + r"за(.{0,16}?)против(.{0,16}?)въздържали\s*се(.*)", re.I)
# A count in the loose form is read only as the strict form reads it, after its dash: a letter that is no look-alike,
# digits glued to the word ("въздържали се111", OCR for the quotes) and a figure without its dash ("'въздържали се'
# 1.") leave it unread. That figure may well be right, but a count is taken only in the form it is printed in.
_COUNT = r"[^\w]{0,3}\s*[-–—~]\s*" + _NUM
_MIDDLE = re.compile(_COUNT + r"\s*[,.]?\s*(?:и|,)?\s*[^\w]{0,3}")
_LAST = re.compile(_COUNT + r"\s*\.?\s*")


def read_result(line):
    """The result line in `line`, or None: {'start', 'head', 'counts', 'rest'}.

    `counts` are the raw for/against/abstain as printed, for read_count; '' where the count cannot be read (no
    number or look-alike after a dash, or missing), which read_count gives as None. `rest` is what follows on the
    line: the start of the chairman's words. A line the strict form reads is read as before; the loose form only
    adds lines it missed.
    """
    m = _STRICT.search(line)
    if m:
        return {'start': m.start(), 'head': m.group(1), 'counts': m.group(2, 3, 4), 'rest': m.group(5)}
    m = _LOOSE.search(line)
    if not m:
        return None
    counts = []
    for chunk in m.group(2, 3):
        c = _MIDDLE.fullmatch(chunk)
        counts.append(c.group(1) if c else '')
    last = _LAST.match(m.group(4))
    counts.append(last.group(1) if last else '')
    rest = m.group(4)[last.end():] if last else re.sub(r'^[^А-Яа-яA-Za-z]*', '', m.group(4))
    return {'start': m.start(), 'head': m.group(1), 'counts': tuple(counts), 'rest': rest}


# "Прегласуване:", "Прегласуваме, колеги", "Режим на прегласуване": the chairman calls the vote again. A capital
# "П" only: a speaker's "да прегласуваме" in the middle of a sentence calls nothing. "Прегласуване на кворума" checks
# the quorum again, which revotes nothing.
_REVOTE = re.compile(r'(?:Прегласува\w*(?!\w)|(?i:режим на прегласуване))(?!\s+(?:на\s+)?кворума)')
# Two readers of a result under any head, for results read_result does not read ("Гласували:", a head OCR garbled).
# counts_line asks only for „за“ - something, then „против“: whatever OCR made of the rest ("против - (и! али се - 1",
# 2025-06-12-40 p.219), a result stands there. It is used where a false hit costs little: it keeps a vote from being
# marked a revote, and it finds the results the file misses (whose roll call must also go to no vote). three_counts
# asks for a figure after each of the three words, a dash or not ("'за'. 43"), and is used where a false hit would
# cost a vote its names: it ends the outcome's lines and the search for a roll call. Neither holds the other: the
# missed results are looked for with both.
_COUNTS = re.compile(r'\bза' + _Q + r'\s*[-–—~]\s*[^\s,.]{1,4}\s*[,.]?\s*' + _Q + r'против', re.I)


# An act the mayor or the governor returned is voted on again in the law's sense: a new vote on it, not the council
# taking its previous vote again ("Подлагам на прегласуване доклада, както е върнат в цялост", 2024-03-28-07).
_RETURNED = re.compile(r'прегласува.*върнат|върнат.*прегласува', re.I)


def revote_said(text):
    """True when the text between a vote and the next result calls a revote.

    A sentence that calls the vote again and says the act was returned ("върнат", "върнатото") calls none, and
    nothing else said there does: "Прегласуване искат колегите" right after it is the same new vote."""
    if any(_RETURNED.search(s) for s in re.split(r'(?<=[.!?])\s+', text)):
        return False
    return bool(_REVOTE.search(text))


# The three counts, each a figure, under any head or none: "Гласували: 'за' - 30, 'против' -17 и 'въздържали се' - 0".
_THREE = re.compile(r'\bза' + _Q + r'\s*[-–—~]?\s*\d{1,2}\b.{0,30}?против' + _Q + r'\s*[-–—~]?\s*\d{1,2}\b'
                    r'.{0,30}?въздърж\S*\s*се' + _Q + r'\s*[-–—~]?\s*\d{1,2}\b', re.I)


def three_counts(line):
    """True when the line prints a figure for „за“, „против“ and „въздържали се“, whatever its head."""
    return bool(_THREE.search(line))


def counts_line(line):
    """True when the line prints the counts of a vote, whatever its head: „за“ - N, … „против“."""
    return bool(_COUNTS.search(line))


def read_outcome(text):
    """'quorum', 'no-quorum', 'passed', 'failed' or 'unread', from the chairman's words after a result.

    A rejection is cut out before acceptance is looked for ("не се приема" holds "се приема"); words of both
    kinds, or of neither, leave the outcome unread for a person to settle. "No decision for want of quorum" is
    'no-quorum' only when it is all the chairman says of the outcome and names the quorum; so is a rejection that
    names the quorum in the same sentence ("Не се приема решение, тъй като няма кворум"). An outcome the
    chairman qualifies "Реално …" is unread, agreeing or not: the motion was a committee's opinion on the report, and
    what a ballot on it meant for the report is not for the parser to settle.
    """
    if _IN_EFFECT.search(text):
        return 'unread'
    # A rejection that names the quorum in its own sentence is no rejection, whatever the words: "Не се приема
    # решение, тъй като няма кворум за това" (2025-07-24-43-88), "… поради липса на кворум". A rejection in one
    # sentence and "Няма кворум" in another stay apart: that is a rejection and a quorum check.
    sentences = re.split(r'(?<=[.!?])\s+', text)
    want = [re.search(r'кворум', s, re.I) and (_NO_DECISION.search(s) or _REJECTED.search(s)) for s in sentences]
    if any(want) or _NO_DECISION.search(text):
        rest = _NO_DECISION.sub(' ', ' '.join(s for s, w in zip(sentences, want) if not w))
        plain = re.search(r'кворум', text, re.I) and not (_REJECTED.search(rest) or _ACCEPTED.search(rest))
        return 'no-quorum' if plain else 'unread'
    rejected = bool(_REJECTED.search(text))
    rest = _REJECTED.sub(' ', text)
    accepted = bool(_ACCEPTED.search(rest))
    if (rejected and accepted) or _MISPRINT.search(rest):
        return 'unread'
    if rejected:
        return 'failed'
    if accepted:
        return 'passed'
    return 'quorum' if re.search(r'кворум', text, re.I) else 'unread'


def _clause_start(window):
    """Where the sentence naming the speakers begins in the text before "казва, че".

    A full stop ends a sentence unless it follows an initial ("Бл.", "Севд."): a short capitalised word.
    """
    start = 0
    for m in re.finditer(r'\.\s*', window):
        words = window[:m.start()].split()
        if not words or not re.fullmatch(r'[А-Я][а-я]{0,5}', words[-1]):
            start = m.end()
    return start


def _vote(match):
    word = (match.group('quoted') or match.group('plain')).lower()
    return 'for' if word == 'за' else 'against' if word == 'против' else 'abstain'


def _resolve(segment, seats):
    """The one seat a name like "г-н Д. Вучев" stands for, or None when there is none or more than one."""
    tokens = _PREFIX.sub('', segment.strip()).split()
    if not 2 <= len(tokens) <= 3:
        return None
    given, surname = tokens[0].rstrip('.').lower(), tokens[-1].lower()
    found = [s for s in seats if s.split()[-1].lower() == surname and s.split()[0].lower().startswith(given)]
    return found[0] if len(found) == 1 else None


def _one_edit(a, b):
    """True when a and b differ by at most one letter replaced, missing or added."""
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b)) <= 1
    short, long = sorted((a, b), key=len)
    return any(long[:i] + long[i + 1:] == short for i in range(len(long)))


def _resolve_damaged(segment, seats, without_ballot):
    """The seat a name with an OCR-damaged surname ("г-жа В. 1агарева") stands for, or None.

    Only a surname of at least 6 Cyrillic letters as read, within one edit of exactly one seat's surname, with an
    initial that agrees where it is read as letters, and only a seat with no ballot in the roll call: one that voted
    has no ballot to declare, so a name near theirs is somebody else's or a misprint, and stays a note. Every word
    before the surname that reads as letters is taken for the initial: a title OCR cut short ("г-ж Л. Радева") is
    no letters and is passed over, and a father's name that is no start of the first name leaves a note."""
    tokens = _PREFIX.sub('', segment.strip()).split()
    if not 2 <= len(tokens) <= 3:
        return None
    letters = lambda word: re.sub(r'[^а-я]', '', word.lower())
    surname = letters(tokens[-1])
    if len(surname) < 6:
        return None
    near = [s for s in seats if _one_edit(surname, letters(s.split()[-1]))]
    if len(near) != 1 or near[0] not in without_ballot:
        return None
    first = near[0].split()[0].lower()
    initials = [t.rstrip('.').lower() for t in tokens[:-1] if re.fullmatch(r'[А-Яа-я]+', t.rstrip('.'))]
    if any(not first.startswith(initial) for initial in initials):
        return None
    return near[0]


# "не е успял(а) да гласува", "не са успели да гласуват": a ballot the roll call lacks, not a correction of one.
_MISSED = re.compile(r'не\s+(?:е\s+успял[аи]?|са\s+успели)\s+да\s+гласува', re.I)


def declared(text, seats, without_ballot=None):
    """Ballots declared after a roll call, and the sentences that name nobody uniquely.

    "Г-н Х. Y казва, че не е успял да гласува и гласът му да се зачете „За“" gives a ballot for the seat Х. Y;
    "…че е гласувал „За“, но гласът му да се зачете „Против“" keeps the recorded vote as `was`. Several names
    in one sentence each get the ballot. A name that is not exactly one seat is never guessed: its sentence
    goes to the notes (once), and the names of that sentence that did resolve still count.

    `without_ballot`, the seats with no ballot in this vote's roll call, lets one kind of damaged name through: in
    a sentence of the "не е успял да гласува" kind, a surname that OCR damaged by one letter resolves when the
    seat it is near is one of these (see _resolve_damaged). Its ballot carries `read`, the name as the text has
    it, so that a reader sees it was read through damage. Without `without_ballot` no damaged name resolves.
    """
    text = re.sub(r'(?i)([гд]-)\s+(н|жа|р)', r'\1\2', re.sub(r'\s+', ' ', text))
    text = re.sub(r'(?i)([гд]-(?:н|жа|р))(?=[А-Я])', r'\1 ', text)
    ballots, notes, prev_end = [], [], 0
    verbs = list(_VERB.finditer(text))
    for i, verb in enumerate(verbs):
        limit = verbs[i + 1].start() if i + 1 < len(verbs) else len(text)
        ballot = _ZACHET.search(text, verb.end(), limit)
        # The ballot belongs to the verb only within one sentence: further on it is somebody else's words.
        if not ballot:
            # "да се зачете" with a word that is no ballot (OCR: „Въздържал не“) is for a person to read.
            unread = re.compile(r'да се зачет').search(text, verb.end(), limit)
            if unread and not _clause_start(text[verb.end():unread.start()]):
                notes.append(text[verb.start():unread.end() + 40].strip())
                prev_end = unread.end()
            continue
        if _clause_start(text[verb.end():ballot.start()]):
            continue
        window = text[max(prev_end, verb.start() - 400):verb.start()]
        start = max(prev_end, verb.start() - 400) + _clause_start(window)
        quote = text[start:ballot.end()].strip()
        prev_end = ballot.end()
        was = _WAS.search(text, verb.end(), ballot.start())
        missed = not was and _MISSED.search(text, verb.end(), ballot.start())
        names = []
        for segment in _NAME_SPLIT.split(text[start:verb.start()]):
            if not segment.strip():
                continue
            name, read = _resolve(segment, seats), None
            if not name and missed and without_ballot is not None:
                name = _resolve_damaged(segment, seats, without_ballot)
                read = segment.strip() if name else None
            names.append(name)
            if name:
                ballots.append({'name': name, 'vote': _vote(ballot), 'was': _vote(was) if was else None,
                                'quote': quote, **({'read': read} if read else {})})
        if not names or None in names:
            notes.append(quote)
    return ballots, notes


def clean_subject(raw):
    """A subject line of an agenda item: page numbers and line breaks removed, None if it is a speaker's line."""
    lines = [line.strip() for line in raw.splitlines() if line.strip()]
    while lines and re.fullmatch(r'\d{1,3}', lines[-1]):
        lines.pop()
    subject = ' '.join(lines)
    if not subject or _TITLE.match(subject):
        return None
    return subject[0].upper() + subject[1:]


# The ordinals of the headings, in the feminine the protocols use („Точка 21 (двадесет и първа)“). The texts have
# no other spelling of them (no „единайсета“, no „двайсета“); 100 is „сто“ in them, „стотна“ in the grammar.
_UNITS = {'първа': 1, 'втора': 2, 'трета': 3, 'четвърта': 4, 'пета': 5, 'шеста': 6, 'седма': 7, 'осма': 8, 'девета': 9}
_TEENS = {'десета': 10, 'единадесета': 11, 'дванадесета': 12, 'тринадесета': 13, 'четиринадесета': 14,
          'петнадесета': 15, 'шестнадесета': 16, 'седемнадесета': 17, 'осемнадесета': 18, 'деветнадесета': 19}
_TENS = {'двадесет': 20, 'тридесет': 30, 'четиридесет': 40, 'петдесет': 50, 'шестдесет': 60, 'седемдесет': 70,
         'осемдесет': 80, 'деветдесет': 90}
_ALONE = {**_UNITS, **_TEENS, **{tens + 'а': n for tens, n in _TENS.items()}}


def _below_hundred(words):
    """1-99 from the words of an ordinal: one word („двадесета“), or tens, „и“ and a unit („двадесет и първа“)."""
    if len(words) == 1:
        return _ALONE.get(words[0])
    if len(words) == 3 and words[0] in _TENS and words[1] == 'и' and words[2] in _UNITS:
        return _TENS[words[0]] + _UNITS[words[2]]
    return None


def ordinal(words):
    """The number an ordinal in words gives: „нулева“ 0, „двадесет и първа“ 21, „сто и десета“ 110, or None.

    Case and spaces do not matter; anything else does. A word OCR damaged („гридесет и първа“), a sign after it, a
    word too many or too few give None: the number is then taken from the digits, never guessed from the words.
    Above 100 the texts write „сто и първа“, „сто и двадесета“ and „сто двадесет и първа“; „сто и двадесет и трета“
    is read as well."""
    tokens = words.lower().split()
    if tokens == ['нулева']:
        return 0
    if tokens in (['сто'], ['стотна']):
        return 100
    if tokens[:1] != ['сто']:
        return _below_hundred(tokens)
    rest = tokens[1:]
    # Only the compound may stand without „и“ after „сто“: „сто двадесет и първа“, never „сто първа“.
    n = _below_hundred(rest[1:]) if rest[:1] == ['и'] else _below_hundred(rest) if len(rest) == 3 else None
    return 100 + n if n else None


# An agenda point's heading is a line of its own: „Точка 20 (двадесета)“. OCR leaves stray signs after the digits
# („Точка 21) (двадесета)“, 2025-12-18-53 p.69; „Точка 35. (…)“) and reads the opening bracket as „{“; the
# stenographer loses it now and then („Точка 10 Десета)“, 2024-09-26-20, a text layer). The number is a token with
# a digit in it: a Roman one („Точка II (втора) да придобие …“) is a point of a draft decision, and so is anything
# the line goes on with after the bracket.
_HEADING = re.compile(r'^\s*(?P<head>\w+)\s+(?P<digits>[^\s(){}]*\d[^\s(){}]*?)[).\s]*(?P<open>[({])?'
                      r'(?P<words>[^(){}]*)\)\s*$')


def read_item(line):
    """What a heading line says of its point: (digits, words, the words in its brackets), or None for any other line.

    `digits` is the number in figures and `words` the one ordinal reads from the brackets, each None where it is
    not read; item_number settles the point's number from the two. Two forms are read only when the words are an
    ordinal, as nothing else tells them from a line of a speech: a heading without its opening bracket („Точка 10
    Десета)“), and „Точка“ damaged by one letter („Тока 54 (петдесет и четвърта)“, 2025-10-23-50), that one only
    when the digits say the same. A sub-point („Точка 1.1 (първа, подточка първа)“, 2026-08-20-67) is part of the
    point above it and starts none."""
    m = _HEADING.match(line)
    if not m:
        return None
    token, text = m.group('digits'), m.group('words').strip()
    if re.search(r'\d[.,]\d', token):
        return None
    digits = int(token) if token.isdigit() else None
    words = ordinal(text)
    damaged_head = m.group('head') != 'Точка'
    if damaged_head and not (_one_edit(m.group('head').lower(), 'точка') and words is not None and words == digits):
        return None
    if not m.group('open') and words is None:
        return None
    return digits, words, text


def item_number(digits, words, previous):
    """The number of a point from its heading's digits and words (read_item), or None where it cannot be told.

    Where the two agree, or only one is read, that one, whatever came before: points are sometimes taken out of
    order, and a heading that reads cleanly is right as it reads. Where they disagree, either may be the slip: OCR
    damages a digit („Точка 21) (двадесета)“ after point 19, 2025-12-18-53 p.69), and the stenographer copies the
    words of an earlier heading („Точка 17 (Десета)“ after point 16, 2024-06-27-14; „Точка 15 (Тринадесета)“, „Точка
    38 (тридесет и трета)“). The one that continues the sequence, `previous` (the number of the heading before in
    the same text) + 1, is taken; where neither does, or no heading came before, the number is unknown."""
    if digits is None or words is None or digits == words:
        return words if digits is None else digits
    if previous is None:
        return None
    return digits if digits == previous + 1 else words if words == previous + 1 else None
