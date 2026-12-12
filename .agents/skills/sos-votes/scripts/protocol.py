"""Readers of the protocol text: pages, counts, outcomes and the ballots declared after a roll call.

Pure functions, standard library only, so they can be tried on any text without the downloaded protocols.
parse.py reads the roll calls; this module reads what the chairman and the councillors say around them.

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
_LOOKALIKES = str.maketrans({**dict.fromkeys('Оо', '0'), **dict.fromkeys('Oo([]|', '0'), **dict.fromkeys('Зз', '3'),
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
    digits = raw.strip().translate(_LOOKALIKES)
    return int(digits) if re.fullmatch(r'\d+', digits) else None


def read_outcome(text):
    """'quorum', 'no-quorum', 'passed', 'failed' or 'unread', from the chairman's words after a result.

    A rejection is cut out before acceptance is looked for ("не се приема" holds "се приема"); words of both
    kinds, or of neither, leave the outcome unread for a person to settle. "No decision for want of quorum" is
    'no-quorum' only when it is all the chairman says of the outcome and names the quorum. An outcome the
    chairman qualifies "Реално …" is unread, agreeing or not: the motion was a committee's opinion on the report, and
    what a ballot on it meant for the report is not for the parser to settle.
    """
    if _IN_EFFECT.search(text):
        return 'unread'
    if _NO_DECISION.search(text):
        rest = _NO_DECISION.sub(' ', text)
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


def declared(text, seats):
    """Ballots declared after a roll call, and the sentences that name nobody uniquely.

    "Г-н Х. Y казва, че не е успял да гласува и гласът му да се зачете „За“" gives a ballot for the seat Х. Y;
    "…че е гласувал „За“, но гласът му да се зачете „Против“" keeps the recorded vote as `was`. Several names
    in one sentence each get the ballot. A name that is not exactly one seat is never guessed: its sentence
    goes to the notes (once), and the names of that sentence that did resolve still count.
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
        names = [_resolve(segment, seats) for segment in _NAME_SPLIT.split(text[start:verb.start()]) if segment.strip()]
        for name in names:
            if name:
                ballots.append({'name': name, 'vote': _vote(ballot),
                                'was': _vote(was) if was else None, 'quote': quote})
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
