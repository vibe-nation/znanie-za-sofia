"""Which standing committee leads an agenda point of a protocol of the council.

Under the heading of an agenda point the protocol gives the committees' opinions before anyone speaks:
„Постоянната комисия по финанси и бюджет, като водеща, и Постоянната комисия по … подкрепят доклада“.
The committee named just before the first „като водеща“ leads the report; the others named in that
paragraph gave an opinion. Questions to the mayor and procedural points have no such paragraph and are
not points with opinions. A point the council came back to has its heading twice: the first with opinions
counts. A leading committee is recorded only where the name is recognised, never guessed.

The headings are read by protocol.read_item and numbered by protocol.item_number, as parse.py does it, so
that a vote and its committee are under one number. A heading whose number cannot be told ends the point
before it and is no point here: its committee goes to no number.

committees.py counts from this, and the votes page quotes it.
"""
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))  # -I keeps the script's folder out of the path
from protocol import item_number, read_item  # noqa: E402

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
# Where the opinions end: the first speaker, or the vote.
SPEAKER = re.compile(r"(?:Господин|Госпожа|Г-н|Г-жа)\s[^:]{3,90}:|Общинският\s+съвет\s+гласува|Резултат\s+от\s+гласуването")
COMMITTEE = re.compile(r"(?:остоя\w{1,4}т[ае]|остоянно\s+действаща(?:та)?)\s+комиси[яи]|(?<=\sи\s)[Кк]омисия(?:та)?\s+(?=по\s|за\s)", re.I)
# Of a committee alone: a report may be about the municipality „като водещ партньор“.
LEADS = re.compile(r"като\s+водеща\b")
PARAGRAPH = 6000
QUOTE = 160


# committee_at exists beside committee() for the OCR case in leading(): the words „Постоянната комисия“
# are lost, so the name is found by its place in the window before „като водеща“, and the quote starts there.
def committee_at(text, last=False):
    """The committee a name starts with, and where: of several words that tell one, the first in the text, or the last."""
    found = [(m.start(), key) for key, pattern in NAMES.items() for m in re.finditer(pattern, text, re.I)]
    return (max(found) if last else min(found)) if found else (None, None)


def committee(text, last=False):
    """The committee a name starts with: of several words that tell one, the first in the text, or the last."""
    return committee_at(text, last)[1]


def mentions(paragraph):
    """Every committee named in the paragraph, with its place: a name runs to the next one's words, or 110 characters.

    Yields where the name starts (after „Постоянната комисия“), the committee, the name, and where the
    words „Постоянната комисия“ before it start. The name may run on into the next one's words: it is
    cut at 60 characters when the names not recognised are listed."""
    found = list(COMMITTEE.finditer(paragraph))
    for i, m in enumerate(found):
        start = m.end()
        end = min(start + 110, found[i + 1].end() if i + 1 < len(found) else len(paragraph))
        # The pattern begins after the capital: „П“ of „Постоянната“ belongs to the words.
        begin = m.start() - 1 if m.start() and paragraph[m.start() - 1] in 'Пп' and paragraph[m.start()] == 'о' else m.start()
        yield start, committee(paragraph[start:end]), paragraph[start:end], begin


def points(text):
    """The agenda points of a protocol, each once: its number and the paragraph of the opinions."""
    lines, seen, current, previous = text.split('\n'), set(), None, None
    for line in lines + ['Точка 0 (край)']:
        m = read_item(line)
        if not m:
            if current is not None:
                current[1].append(line)
            continue
        # A heading of unknown number gathers its lines like any other, so that they go to no point.
        if current is not None and current[0] is not None:
            number, body = current
            block = re.sub(r'\s+', ' ', ' '.join(body))
            cut = SPEAKER.search(block)
            paragraph = block[:cut.start() if cut else PARAGRAPH][:PARAGRAPH]
            # A point the council came back to has the heading twice: the first with opinions counts.
            if number not in seen and (COMMITTEE.search(paragraph) or LEADS.search(paragraph)):
                seen.add(number)
                yield number, paragraph
        previous = item_number(m[0], m[1], previous)
        current = (previous, [])


def shorten(quote):
    """The quote cut from the front at a word, so that it is at most QUOTE characters and still ends as it did."""
    if len(quote) <= QUOTE:
        return quote
    tail = quote[-QUOTE:]
    # Cut in the middle of a word: drop the rest of that word.
    if quote[-QUOTE - 1] == ' ' or ' ' not in tail:
        return tail
    return tail.split(' ', 1)[1]


def leading(text):
    """For each agenda point with opinions, once: {'number', 'leader', 'quote', 'named', 'unnamed'}.

    leader   the id of the committee named just before the first „като водеща“, or None;
    quote    the protocol's words from that committee's name to „като водеща“, at most QUOTE characters;
    named    every committee named in the paragraph in order, None for a name not recognised;
    unnamed  „като водеща“ stands and no committee is recognised before it;
    unknown  the names not recognised, as the check of committees.py lists them;
    context  the words around the first „като водеща“ for a person to read, None without it: 150 characters
             before and 12 after when a committee leads, 120 before and 20 after when none is recognised."""
    for number, paragraph in points(text):
        named = list(mentions(paragraph))
        word = LEADS.search(paragraph)
        leader = quote = None
        if word:
            before = [(begin, key) for place, key, _, begin in named if place < word.start() and key]
            if before:
                begin, leader = before[-1]
            else:
                # The OCR may have lost the words „Постоянната комисия“ and kept the name: it stands right before.
                window = max(0, word.start() - 110)
                at, leader = committee_at(paragraph[window:word.start()], last=True)
                begin = window + at if leader else 0
            if leader:
                quote = shorten(paragraph[begin:word.end()])
        if word:
            before_n, after_n = (150, 12) if leader else (120, 20)
            context = paragraph[max(0, word.start() - before_n):word.start() + after_n]
        else:
            context = None
        yield {
            'number': number,
            'leader': leader,
            'quote': quote,
            'named': [key for _, key, _, _ in named],
            'unnamed': bool(word) and not leader,
            'unknown': [re.sub(r'\W+$', '', name[:60]) for _, key, name, _ in named if not key],
            'context': context,
        }
