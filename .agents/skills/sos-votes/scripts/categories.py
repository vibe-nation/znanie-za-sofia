"""What an agenda point of the council is about, for the tree of categories of the votes page.

Five trees, each a way to sort the points: by subject (`predmet`), by the kind of decision (`vid`), by who submitted
the report (`vnositel`), by district (`rayon`) and by company (`druzhestvo`). The labels are of the point, not of
the vote: every vote on a point is in the same categories.

Who submitted a report is read from the heading under „Точка N“ in the protocol („Доклад № … от г-н … - кмет на
район „Банкя“, относно …“); everything else from the point's subject, the words after „относно“ that the page
shows. Each label is a rule's: words the text has. What no rule recognises has no label, and nothing is guessed:
a name is a councillor's only where an office says so and it is exactly one seat's, a damaged district only where
it is one letter from exactly one. The categories enter no number of the page.

site.py writes the labels and the tree into council-votes.json.
"""
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))  # -I keeps the script's folder out of the path
from protocol import item_number, read_item, read_result  # noqa: E402

# The table of src/app/services/translit.ts (the Streamlined System), copied: the page builds the same addresses
# with personSlug, and a member whose slug differs between the two would have no page.
TO_LATIN = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k',
    'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'h',
    'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'sht', 'ъ': 'a', 'ь': 'y', 'ю': 'yu', 'я': 'ya',
}


def slug(name):
    """personSlug of slugs.ts: the name in Latin, lower case, every run of anything else a hyphen.

    Lower case from the start: the TypeScript keeps the case until its last step, which comes to the same."""
    text, out, i = name.lower(), [], 0
    while i < len(text):
        ch = text[i]
        # The law's one general exception: word-final -ия is -ia, not -iya.
        if ch == 'и' and text[i + 1:i + 2] == 'я' and text[i + 2:i + 3] not in TO_LATIN:
            out.append('ia')
            i += 2
            continue
        out.append(TO_LATIN.get(ch, ch))
        i += 1
    return re.sub(r'[^a-z0-9]+', '-', ''.join(out)).strip('-')


# ---- the heading of a point ----

# Where the heading ends, as parse.item_heading has it (parse.py is a script and cannot be imported): the
# committees' paragraph or the first speaker.
HEADING_END = re.compile(r'^\s*(?:Постоянн|Комисия|Господин|Госпожа|Г-н|Г-жа)')
PAGE_NO = re.compile(r'^\s*\d{1,3}\s*$')
HEADING_LINES = 25
REPORT = 'относно'


def heading_at(lines, i):
    """The heading under the „Точка N“ of line i, as one line: up to the committees or the first speaker."""
    block = []
    for line in lines[i + 1:i + HEADING_LINES]:
        if HEADING_END.match(line) or read_item(line) or read_result(line):
            break
        if line.strip() and not PAGE_NO.match(line):
            block.append(line.strip())
    return ' '.join(block)


def headings(text):
    """{number: heading} of the agenda points of a protocol, numbered as parse.py and lead.py number them.

    A point the council came back to has its heading more than once, the first often bare (the point was put
    off): the first that has a report („относно“) is the point's. A heading whose number cannot be told is no
    point here, as in lead.py: what it says goes to no number."""
    lines, found, previous = text.split('\n'), {}, None
    for i, line in enumerate(lines):
        m = read_item(line)
        if not m:
            continue
        previous = item_number(m[0], m[1], previous)
        # 0 is the agenda itself, which is nobody's report.
        if not previous:
            continue
        heading = heading_at(lines, i)
        if previous not in found or (REPORT in heading and REPORT not in found[previous]):
            found[previous] = heading
    return found


# ---- the districts ----

DISTRICT_NAMES = (
    'Средец', 'Красно село', 'Възраждане', 'Оборище', 'Сердика', 'Подуяне', 'Слатина', 'Изгрев', 'Лозенец',
    'Триадица', 'Красна поляна', 'Илинден', 'Надежда', 'Искър', 'Младост', 'Студентски', 'Витоша', 'Овча купел',
    'Люлин', 'Връбница', 'Нови Искър', 'Кремиковци', 'Панчарево', 'Банкя')
DISTRICTS = {slug(name): name for name in DISTRICT_NAMES}
QUOTES = '„“”"\'‘’«»'
# „район“, „райони“ or „районите“, then what stands before the name: quote marks, a dash, spaces.
_DISTRICT_WORD = re.compile(rf'(?<![а-яa-z])район(?P<plural>и(?:те)?)?(?![а-я])[\s{QUOTES},:–—-]*', re.I)
_QUOTED = re.compile(rf'[{QUOTES}]\s*([^{QUOTES}]{{3,20}}?)\s*[{QUOTES}]')
# A damaged name is taken only when long enough that one letter is not a third of it.
_DAMAGED_MIN = 6


def _fold(text):
    """Lower case, one space for any run of spaces, no spaces around a hyphen: how names are compared."""
    return re.sub(r'\s+', ' ', re.sub(r'\s*[-–—]\s*', '-', text.lower())).strip()


_BY_FOLDED = sorted(((_fold(name), key) for key, name in DISTRICTS.items()), key=lambda x: -len(x[0]))


def _district_named(name):
    """The district a name is: its own name, or one letter from exactly one district's (OCR's „Гриадица“)."""
    name = _fold(name)
    for folded, key in _BY_FOLDED:
        if name == folded:
            return key
    if len(name) < _DAMAGED_MIN:
        return None
    near = [key for folded, key in _BY_FOLDED
            if len(folded) == len(name) and sum(a != b for a, b in zip(folded, name)) == 1]
    return near[0] if len(near) == 1 else None


def districts(text):
    """The ids of the districts a text names after the word „район“ (or, after „райони“, each quoted name)."""
    found = set()
    for m in _DISTRICT_WORD.finditer(text):
        rest = text[m.end():]
        folded = _fold(rest[:24])
        exact = next((key for name, key in _BY_FOLDED
                      if folded.startswith(name) and not folded[len(name):len(name) + 1].isalpha()), None)
        if exact:
            found.add(exact)
        else:
            # The name as the quote marks hold it, where they are there to say where it ends.
            quoted = _QUOTED.match(text[max(0, m.end() - 1):m.end() + 24])
            key = quoted and _district_named(quoted.group(1))
            if key:
                found.add(key)
        if m.group('plural'):
            # „райони „Люлин“, „Красно село“ и „Подуяне““: the quoted names that follow, up to the sentence's end.
            for quoted in _QUOTED.finditer(rest[:200].split('. ')[0]):
                key = _district_named(quoted.group(1))
                if key:
                    found.add(key)
    return found


# ---- who submitted the report ----

# The words between „от“ and „относно“ name the people and, after a dash, the office of each („г-н … - кмет на
# район „Банкя““). OCR reads „от“ as „ог“ and „ат“ too.
_FROM = re.compile(r'\s(?:от|ог|ат)\s+')
# A question says whom it is to after whom it is from: „… - общински съветник до кмета на Столична община“.
_TO = re.compile(r'\sдо\s')
_MUNICIPALITY = r'(?:[СC][ОO](?![А-Яа-яA-Za-z])|Столичн\w*\s+община)'
# „вр.и.д.“ before an office is part of it, not another office.
_ACTING = r'(?:вр\.?\s*и\.?\s*д\.?\s*)?'
# OCR's forms of two words every office has: „кмег“, and „н“, „а“, „иа“, „па“, „„а“ for „на“.
_MAYOR = r'кме[тг]\w*'
_OF = rf'(?:на|н|а|иа|па|[{QUOTES}]а)'
# The district's name after „район“: to the comma, the closing quote mark or „ и “, whichever comes first.
_DISTRICT_NAME = rf'\s*[{QUOTES}]*(?:(?!\sи\s)[^,;{QUOTES}]){{0,24}}[{QUOTES}]?'
# In this order: a deputy's and a district mayor's office hold the words of the mayor's.
_OFFICES = (
    ('deputy', re.compile(rf'(?:зам\.?|заместник)\s*-?\s*{_MAYOR}(?P<district>\s+{_OF}\s+район)?', re.I)),
    ('district', re.compile(rf'{_ACTING}{_MAYOR}\s+{_OF}\s+(?:{_MUNICIPALITY}\s*[-–—]?\s*)?район\w*'
                            rf'(?P<name>{_DISTRICT_NAME})', re.I)),
    ('mayor', re.compile(rf'{_ACTING}{_MAYOR}\s+{_OF}\s+{_MUNICIPALITY}', re.I)),
    ('architect', re.compile(rf'{_ACTING}(?:гл\.|главен|главния\w*)\s*архитект\w*', re.I)),
    # The chair of the council and the chair of a standing committee are councillors: the report is theirs as one.
    ('councillor', re.compile(rf'общинск\w+\s+съветни\w+|председател\w*\s+{_OF}\s+'
                              r'(?:СОС|Столичн\w+\s+общински\s+съвет|П?остоянн\w+\s+комисия)', re.I)),
)
# Any other office: a dash after a space, then a word in lower case („ - изпълнителен директор на СОАПИ“). The
# dashes of „г-н“, „д-р“ and of a double surname have no space before them.
_OTHER = re.compile(r'\s[-–—]\s*[а-я]')


def _offices(span):
    """The offices a span names, in the order they stand: (start, end, kind, the match)."""
    found, taken = [], []
    for kind, pattern in _OFFICES:
        for m in pattern.finditer(span):
            if any(m.start() < end and start < m.end() for start, end in taken):
                continue
            taken.append((m.start(), m.end()))
            found.append((m.start(), m.end(), kind, m))
    return sorted(found, key=lambda x: x[0])


def _seat_names(text, seats):
    """The seat-holders a text names by their two names, in the order they stand in it.

    `seats` is {a form of the name: the seat-holder's name}: the roll call's own form, and the roster's where the
    two differ (groups.json's aliases)."""
    # Only the dash of a double surname is drawn to its halves (a capital follows it): the one before an office
    # keeps its spaces, so that it is not read as the middle of a name.
    folded = _fold(re.sub(r'\s*[-–—]\s*(?=[А-ЯA-Z])', '-', text).replace(' - ', ' | '))
    found = []
    for form, name in seats.items():
        # Not the first half of a double surname; a dash before the office is no part of a name.
        at = re.search(rf'(?<![а-я]){re.escape(_fold(form))}(?![а-я]|-[а-я])', folded)
        if at:
            found.append((at.start(), name))
    return list(dict.fromkeys(name for _, name in sorted(found)))


def submitters(heading, seats):
    """Who submitted the report of a heading: [(office, detail)], or None for a heading without a report.

    office   'mayor', 'deputy', 'district' (detail: the district's id, None where it does not read), 'architect',
             'councillor' (detail: the seat-holder's name, None where no name before the office is a seat's),
             'other' (an office none of these);
    seats    {a form of the name: the name} of those who held a seat at the session (_seat_names).

    A name belongs to the office that follows it: the mayor of a district may have a namesake on the council
    („г-н Димитър Петров - кмет на район „Красна поляна““), so a name with no office after it is nobody's.
    An empty list: a report, and no submitter read."""
    if REPORT not in heading:
        return None
    head = heading.split(REPORT)[0]
    start = _FROM.search(head)
    span = _TO.split(head[start.end():] if start else head)[0]
    found, at = [], 0
    for begin, end, kind, m in _offices(span):
        before, at = span[at:begin], end
        if kind == 'deputy':
            # A deputy mayor of a district is no deputy mayor of the municipality.
            found.append(('other' if m.group('district') else 'deputy', None))
        elif kind == 'district':
            named = districts('район ' + m.group('name'))
            found.append(('district', next(iter(named)) if len(named) == 1 else None))
        elif kind == 'councillor':
            # The names since the office before, less those another office took („г-н А - директор, г-н Б -
            # общински съветник“): what follows the last such dash.
            other = list(_OTHER.finditer(before))
            if other:
                found.append(('other', None))
                before = before[other[-1].end():]
                before = before[before.find(',') + 1:] if ',' in before else ''
            names = _seat_names(before, seats)
            found.extend(('councillor', name) for name in names)
            if not names:
                found.append(('councillor', None))
        else:
            found.append((kind, None))
    if _OTHER.search(span[at:]):
        found.append(('other', None))
    # Each once, in the order they stand.
    return list(dict.fromkeys(found))


# ---- the rules of the subject ----

def _words(pattern):
    """A rule of words: any of them, at the start of a word (so that „спорт“ is not found in „транспорт“), on the
    folded text."""
    return re.compile(rf'(?<![а-яa-z])(?:{pattern})')


# By the kind of decision: what the council does, by the words the subject opens with. The first rule that
# matches is the point's, so the narrower stand before the wider (money „предоставяне на средства“ before
# property „предоставяне“).
ACTS = (
    ('vid-saglasie', r'(?:даване\s+(?:на\s+)?)?(?:предварително\s+)?(?:съгласие|разрешение|мандат)|разрешаване|допускане|'
                     r'изразяване\s+на\s+(?:предварително\s+)?съгласие'),
    ('vid-imenuvane', r'именуване|наименуване|преименуване|поставяне\s+на\s+(?:паметн|бюст|мемориал|барелеф)|'
                      r'присъждане|удостояване|награждаване'),
    # „Освобождаване на … от задължението“ lets someone off a payment; it frees nobody of an office.
    ('vid-izbor', r'избор|избиране|освобождаване(?!.{0,80}\sот\s+задължени)|назначаване|смяна\s+на\s+член|'
                  r'определяне\s+на\s+(?:представител|състав|ръковод|член|управител|съдебни|временно\s+изпълняващ)|'
                  r'полагане\s+на\s+клетва|предсрочно\s+прекратяване|промян[аи]\s+в\s+(?:поименния\s+)?състав|'
                  r'промени\s+в\s+(?:поименния\s+)?състав|промяна\s+в\s+съвета\s+на\s+директорите'),
    ('vid-sredstva', r'осигуряване|отпускане|финансиране|разходване|поемане|заемообразно|пренасочване|погасяване|'
                     r'необходим\w+\s+(?:финансови\s+)?средства|разчет|'
                     r'увеличаване\s+на\s+капитала|допълнителни\s+финансови|финансово\s+подпомагане|'
                     r'предоставяне\s+на\s+(?:финансов|средств|целев|капиталов|безлихвен|нисколихвен|временен|еднократн|'
                     r'субсид|заем)'),
    ('vid-protsedura', r'процедура|откриване\s+на\s+процедура|провеждане|обявяване|конкурс|публично\s+оповестен|'
                       r'довършване|прекратяване\s+на\s+(?:административно\s+)?(?:процедура|производство)|възлагане|'
                       r'доброволно\s+прилагане'),
    # A change of what a property is for is a disposal of it, not a change of an older act.
    ('vid-imot', r'предоставяне|учредяване\s+(?!на\s+(?:сдружение|фондация|годишн|стипенди|награ))|отдаване|продажба|'
                 r'придобиване|прекратяване\s+на\s+съсобственост|безвъзмездно|изкупуване|закупуване|дарение|'
                 r'искане\s+за|определяне\s+на\s+(?:цена|имот|терен)|замяна|'
                 r'(?:промяна|смяна)\s+на\s+(?:предназначени|характера|статута|собствеността)'),
    ('vid-izmenenie', r'изменение|допълнение|отмяна|поправка|промян[аи]|промени|актуализ|удължаване|продължаване'),
    ('vid-odobryavane', r'одобряване|одобрение|утвърждаване'),
    ('vid-priemane', r'приемане|наредба|програма|отчет|правилник|стратегия|годишен'),
    ('vid-sazdavane', r'създаване|откриване|закриване|разкриване|преобразуване|учредяване'),
    ('vid-kandidatstvane', r'кандидатстване|участие|проектно\s+предложение|сключване|подписване|меморандум|споразумение|'
                           r'партньорство|членство|сътрудничество|осъществяване\s+на\s+сътрудничество'),
)
_ACTS = tuple((key, re.compile(pattern)) for key, pattern in ACTS)
# Words before the opening that say nothing of the kind: „Спешно и неотложно отпускане …“, „Предложение за …“.
_OPENING = re.compile(r'^(?:(?:спешно(?:\s+и\s+неотложно)?|предложени[ея]\s+за|проект\s+(?:за|на)|частичн\w+|възмездно|'
                      r'решение\s+(?:на\s+столич\w+\s+общински\s+съвет\s+)?за|[>\W]+)\s*)+')
AGENDA = 'predmet-protsedurni'


def act(subject, item):
    """The kind of decision of a point, one node: by the words its subject opens with; none for the agenda (item 0)
    and for a point without a subject; `vid-drugo` where no rule knows the opening."""
    if not subject or item == 0:
        return None
    opening = _OPENING.sub('', _fold(re.sub(rf'[{QUOTES}]', '', subject)))
    return next((key for key, pattern in _ACTS if pattern.match(opening)), 'vid-drugo')


# By subject: a point is in every node one of whose words its subject has. A branch's own rule (the first of
# each) labels a point with the branch itself where none of its children's does.
SUBJECTS = (
    ('predmet-imoti', r'имот|общинска\s+собственост|държавна\s+собственост|сград|терен|помещени', (
        ('prodazhba', r'продажб|продаден|купувач'),
        ('naem', r'наем|отдаване\s+под'),
        ('pravo', r'право\s+на\s+(?:строеж|ползване|надстрояване|пристрояване|преминаване|прокарване)|сервитут|'
                  r'безвъзмездно\s+(?:право|управление|ползване)|за\s+(?:безвъзмездно\s+)?управление'),
        ('pridobivane', r'придобиване|отчужд|дарение|изкупуване|закупуване\s+на\s+(?:имот|поземлен|сград|терен)|'
                        r'безвъзмездно\s+прехвърляне'),
        ('sasobstvenost', r'съсобственост|замян|делба'),
        ('zemi', r'поземлен\w*\s+фонд|земеделск|зспзз|пасища'),
        ('zhilishta', r'общинск\w+\s+жилищ|жилища|жилищн\w+\s+(?:фонд|нужди|политика|настаняване)|ведомствен\w*\s+жилищ'),
        ('privatizatsia', r'приватиз'),
    )),
    ('predmet-ustroystvo', r'устройствен|устройство\s+на\s+територията|регулаци|застрояване|градоустройств', (
        ('pup', r'пуп|подроб\w+\s+устройствен|ипр|ипрз|ипур|план\s+за\s+(?:регулация|застрояване|улична)|парцеларен'),
        ('zut', r'зут|закона\s+за\s+устройство\s+на\s+територията'),
        ('oup', r'общ\w*\s+устройствен|оуп'),
    )),
    ('predmet-finansi', r'финанс|парични\s+средства|разход', (
        ('byudzhet', r'бюджет'),
        ('sredstva', r'(?:осигуряване|отпускане|предоставяне|разходване)\s+на\s+(?:\w+\s+)?(?:финансов|средств|финансиране|'
                     r'капиталов|целев)|финансиране|финансова\s+помощ|финансови\s+средства|капиталов\w+\s+(?:трансфер|разход)|'
                     r'субсид'),
        ('zaemi', r'заем|кредит|общински\s+дълг|дълг(?:а|ът|ове)?(?![а-я])|облигаци|гаранци|лизинг'),
        ('taksi', r'данъ[кц]|такс(?:а|и|ата|ите)(?![а-я])|тариф|цени\s+на|цена\s+на\s+(?:билет|услуг|карт)'),
        ('kapital', r'капитал(?:а|ът)?(?![а-я])'),
    )),
    ('predmet-dogovori', None, (
        ('porachki', r'обществен\w+\s+поръчк|зоп(?![а-я])|възлагане'),
        ('kontsesii', r'концеси|публично-частно'),
        ('sporazumenia', r'договор|споразумени|меморандум|анекс'),
    )),
    ('predmet-transport', r'транспорт', (
        ('gradski', r'градск\w+\s+транспорт|обществен\w*\s+(?:превоз|транспорт)|метро|автобус|трамва|тролей|маршрут|'
                    r'превоз|билет|център\s+за\s+градска\s+мобилност|столичен\s+автотранспорт|'
                    r'столичен\s+електротранспорт|линия\s+№|автобусн|таксиметр'),
        ('parkirane', r'паркир|паркинг|паркомест|синя\s+зона|зелена\s+зона|гараж'),
        ('ulitsi', r'организация\s+на\s+движението|безопасност\w*\s+на\s+движението|'
                   r'пътн\w+\s+(?:инфраструктур|мрежа|настилк|безопасност|връзк)|улична\s+мрежа|велоале|велосипед|'
                   r'тротоар|кръстовищ|светофар|(?:ремонт|реконструкция|рехабилитация|изграждане)\s+на\s+'
                   r'(?:ул\.|бул\.|улиц|булевард)'),
    )),
    ('predmet-obrazovanie', r'училищ|гимнази|детск\w+\s+градин|ученич|ученици|образовани|ясл[аи]|университет|'
                            r'стипенди', ()),
    ('predmet-zdraveopazvane', r'здрав|болниц|лечебн|медицин|дкц|диагностично|мбал|сбал|дентал|стоматолог|психичн|'
                               r'хоспис|ваксин|акушер', ()),
    ('predmet-sotsialni', r'социалн|увреждани|възрастни\s+хора|пенсионер|приемна\s+грижа|личен\s+асистент|'
                          r'асистентска|патронаж|семеен\s+тип|бездомн|кризисен\s+център|еднократна\s+(?:финансова\s+)?помощ|'
                          r'защитено\s+жилище|дневен\s+център', ()),
    ('predmet-kultura', r'култур|читалищ|театър|театр|музе|галери|фестивал|библиотек|кино(?![а-я])|опер(?:а|ата|н)|'
                        r'филхармон|концерт|изкуств', ()),
    ('predmet-detsa', r'дете(?:то)?(?![а-я])|деца(?:та)?(?![а-я])|младеж|младите|лагер', ()),
    ('predmet-sport', r'спорт|стадион|плувен|басейн|футбол|физическо\s+възпитание|игрищ', ()),
    # „парк“ after a word that makes it a park: a place is often named after one („м. „Южен парк 4 част““).
    ('predmet-okolna-sreda', r'околна\w*\s+среда|отпадъ|сметосъб|сметоизвоз|въздух|зелен\w+\s+(?:система|площ|клин)|'
                             r'(?:градски|лесо|природен|нов\w*|на|за|в)\s+парк(?:а|ът|ове|овете)?(?![а-я])|паркове|'
                             r'дървет|екологи|шум(?:а|ът|ово)?(?![а-я])|бездомни\s+(?:кучета|животни)|зоо', ()),
    ('predmet-infrastruktura', r'водопровод|канализационн|водоснабдителн|улично\s+осветление|ремонт|реконструкци|'
                               r'изграждане|строителств|инженерн\w+\s+инфраструктур|строителна\s+програма|благоустро',
     ()),
    ('predmet-energetika', r'топлофикац|топлоснабд|топлинна|енерги|фотоволта|газ(?:ифик|оснабд|опровод|ов\w*)?(?![а-я])|'
                           r'електроразпред|електроснабд|трафопост|ел\.\s*кабел|електропровод|кабел', ()),
    ('predmet-imenuvane', r'именуване|наименуване|преименуване|паметн\w+\s+(?:плоч|знак)|почет|звание|награ[дж]|'
                          r'удостояване|бюст|паметник', ()),
    ('predmet-proekti', r'кандидатстване|проектно\s+предложение|безвъзмездна\s+финансова\s+помощ|оперативна\s+програма|'
                        r'план\w*\s+за\s+възстановяване|европейск\w+\s+(?:фонд|съюз|програм|комисия|инвестиционна)|'
                        r'хоризонт|интеррег|норвежки|проект\s+по\s|проект\s+[„“"]', ()),
    ('predmet-red', r'обществен\w*\s+ред|сигурност|видеонаблюд|полици|сдвр|пожар|бедстви', ()),
    ('predmet-druzhestva', r'съвет\w*\s+на\s+директорите|надзор\w+\s+съвет|управител|общо\w*\s+събрание|'
                           r'бизнес\s*-?\s*(?:план|програм)|общинск\w+\s+(?:публичн\w+\s+)?предприяти|'
                           r'търговск\w+\s+дружеств|едноличен\s+собственик|вливане|ликвидация', ()),
    ('predmet-savet', r'работна\s+група|численост|възнаграждени|заплат|постоянн\w+\s+комиси|съдебни\s+заседатели|'
                      r'областн\w+\s+управител|правилник\w*\s+за\s+организацията\s+и\s+дейността\s+на\s+столичн|'
                      r'общински\w*\s+съветни|районн\w+\s+администраци|структура\s+на', ()),
)
_SUBJECTS = tuple((key, own and _words(own), tuple((f'{key}-{child}', _words(pattern)) for child, pattern in children))
                  for key, own, children in SUBJECTS)
# What the folded text loses: abbreviations that are words in lower case („СУ“, „ДГ“). Read in the subject as
# written, by node.
_ABBREVIATIONS = (
    ('predmet-obrazovanie', re.compile(r'(?<![А-Яа-яA-Za-z])(?:ОУ|СУ|ДГ|НУ|СОУ|ПГ|ОДЗ|ЦДГ)(?![А-Яа-яA-Za-z])')),
    ('predmet-transport-gradski', re.compile(r'(?<![А-Яа-яA-Za-z])ЦГМ(?![А-Яа-яA-Za-z])')),
)


# What a subject is about stands at its head; a long one goes on with addresses, plots and what each plot is
# for („за озеленяване“, „м. „Южен парк““), whose words say nothing of the matter. And a stock phrase that has
# a rule's word in it: a building that is „паметник на културата“ is not about culture, and a flat moved out of
# the housing fund „Продажби“ is not sold.
SUBJECT_HEAD = 240
_STOCK = re.compile(rf'паметни\w+\s+на\s+културата|фонд\w*\s*[{QUOTES}]?\s*продажби', re.I)


def subjects(subject, item):
    """The nodes of the subject a point is in, the most specific: a child's where a child's rule matches, the
    branch itself where only its own does. The agenda (item 0) is procedure and nothing else."""
    if item == 0:
        return {AGENDA}
    if not subject:
        return set()
    folded, found = _fold(_STOCK.sub(' ', subject[:SUBJECT_HEAD])), set()
    for key, own, children in _SUBJECTS:
        hit = {child for child, pattern in children if pattern.search(folded)}
        found |= hit or ({key} if own and own.search(folded) else set())
    for key, pattern in _ABBREVIATIONS:
        # A branch named by an abbreviation adds nothing to a child of it already found.
        if pattern.search(subject) and not any(node.startswith(key + '-') for node in found):
            found.add(key)
    return found


# ---- the companies ----

# A company is named by its legal form: the name is in the words before it. „КАД“ is OCR's „ЕАД“, read only
# after the quote mark that closes a name: a plot may be labelled so („УПИ ГУ-КАД“).
_LEGAL = re.compile(rf'(?<![А-Яа-яA-Za-z-])(?:ЕООД|ЕАД|ООД|АД|(?<=[{QUOTES}]\s)КАД|(?<=[{QUOTES}])КАД)(?![А-Яа-яA-Za-z])')
_NAME_BEFORE = 90
# Short forms of the municipal companies' names, beside those of companies.json.
_SHORT = {'vik': ('водоснабдяване и канализация',), 'gis': ('гис софия',), 'mobilnost': ('цгм',)}
_HEALTH = (
    ('druzhestvo-lechebni-dkts', r'диагностично\s+консултативен|дкц'),
    ('druzhestvo-lechebni-bolnitsi', r'болница|мбал|сбал|сбплр|сагбал|шейново|йоан\s+кръстител|света\s+софия|св\.\s*софия|'
                                     r'княгиня\s+клементина|мушмов'),
    ('druzhestvo-lechebni-tsentrove', r'медицински\s+център|дентал|стоматолог|психично\s+здраве|шипковенски|'
                                      r'кожно\s+венерически'),
    ('druzhestvo-drugi-sofiyska-voda', r'софийска\s+вода'),
    ('druzhestvo-drugi-erm-zapad', r'[ек]лектроразпределителни\s+мрежи\s+запад|ерм\s*запад'),
)
_HEALTH = tuple((key, re.compile(pattern)) for key, pattern in _HEALTH)


def _plain(text):
    """Folded, and a hyphen a space: „Топлофикация - София“ and „Топлофикация София“ are one name."""
    return re.sub(r'[\s-]+', ' ', _fold(text)).strip()


def _company_names(municipal):
    """[(node, a folded name)] of the municipal companies: every name companies.json gives each, bare of its quote
    marks and legal form, and the short forms."""
    names = []
    for company in municipal:
        forms = {_plain(re.sub(rf'[{QUOTES}]|\b(?:ЕООД|ЕАД|ООД|АД)\b', '', n['name'])) for n in company['names']}
        forms |= set(_SHORT.get(company['id'], ()))
        names += [(f"druzhestvo-obshtinski-{company['id']}", form) for form in forms if form]
    return names


def companies(subject, municipal):
    """The nodes of the companies a subject names. Each legal form („ЕАД“) names one, by the words before it: a
    municipal company of companies.json, a hospital or a clinic by its kind, „Софийска вода“ and the power
    grid by name, any other as `druzhestvo-drugi`. Of several names before one form, the nearest to it is whose
    form it is."""
    if not subject:
        return set()
    found, previous, names = set(), 0, _company_names(municipal)
    for m in _LEGAL.finditer(subject):
        before = _plain(re.sub(rf'[{QUOTES}]', '', subject[max(previous, m.start() - _NAME_BEFORE):m.start()]))
        previous = m.end()
        ends = [(before.rfind(name) + len(name), node) for node, name in names if name in before]
        ends += [(at.end(), node) for node, pattern in _HEALTH for at in pattern.finditer(before)]
        found.add(max(ends)[1] if ends else 'druzhestvo-drugi')
    return found


# ---- the tree ----

# The fixed nodes, in the order the page lists them: (id, label, parent). The districts, the district mayors,
# the council groups, the councillors and the municipal companies are added by the points that name them.
NODES = (
    ('predmet', 'По предмет', None),
    ('predmet-imoti', 'Имоти и собственост', 'predmet'),
    ('predmet-imoti-prodazhba', 'Продажба', 'predmet-imoti'),
    ('predmet-imoti-naem', 'Наем', 'predmet-imoti'),
    ('predmet-imoti-pravo', 'Право на строеж, ползване и управление', 'predmet-imoti'),
    ('predmet-imoti-pridobivane', 'Придобиване', 'predmet-imoti'),
    ('predmet-imoti-sasobstvenost', 'Съсобственост и замени', 'predmet-imoti'),
    ('predmet-imoti-zemi', 'Земеделски земи', 'predmet-imoti'),
    ('predmet-imoti-zhilishta', 'Общински жилища', 'predmet-imoti'),
    ('predmet-imoti-privatizatsia', 'Приватизация', 'predmet-imoti'),
    ('predmet-ustroystvo', 'Устройство на територията', 'predmet'),
    ('predmet-ustroystvo-pup', 'Подробни устройствени планове', 'predmet-ustroystvo'),
    ('predmet-ustroystvo-zut', 'Процедури по ЗУТ', 'predmet-ustroystvo'),
    ('predmet-ustroystvo-oup', 'Общ устройствен план', 'predmet-ustroystvo'),
    ('predmet-finansi', 'Финанси и бюджет', 'predmet'),
    ('predmet-finansi-byudzhet', 'Бюджет', 'predmet-finansi'),
    ('predmet-finansi-sredstva', 'Отпускане на средства', 'predmet-finansi'),
    ('predmet-finansi-zaemi', 'Заеми и дълг', 'predmet-finansi'),
    ('predmet-finansi-taksi', 'Данъци, такси и цени', 'predmet-finansi'),
    ('predmet-finansi-kapital', 'Капитал на дружества', 'predmet-finansi'),
    ('predmet-dogovori', 'Договори и възлагане', 'predmet'),
    ('predmet-dogovori-porachki', 'Обществени поръчки и възлагане', 'predmet-dogovori'),
    ('predmet-dogovori-kontsesii', 'Концесии и партньорства', 'predmet-dogovori'),
    ('predmet-dogovori-sporazumenia', 'Договори и споразумения', 'predmet-dogovori'),
    ('predmet-transport', 'Транспорт', 'predmet'),
    ('predmet-transport-gradski', 'Градски транспорт', 'predmet-transport'),
    ('predmet-transport-parkirane', 'Паркиране', 'predmet-transport'),
    ('predmet-transport-ulitsi', 'Улици и движение', 'predmet-transport'),
    ('predmet-obrazovanie', 'Образование', 'predmet'),
    ('predmet-zdraveopazvane', 'Здравеопазване', 'predmet'),
    ('predmet-sotsialni', 'Социални дейности', 'predmet'),
    ('predmet-kultura', 'Култура', 'predmet'),
    ('predmet-detsa', 'Деца и младежи', 'predmet'),
    ('predmet-sport', 'Спорт', 'predmet'),
    ('predmet-okolna-sreda', 'Околна среда', 'predmet'),
    ('predmet-infrastruktura', 'Строителство и ремонти', 'predmet'),
    ('predmet-energetika', 'Енергетика и топлофикация', 'predmet'),
    ('predmet-imenuvane', 'Именуване и отличия', 'predmet'),
    ('predmet-proekti', 'Проекти с външно финансиране', 'predmet'),
    ('predmet-red', 'Обществен ред и сигурност', 'predmet'),
    ('predmet-druzhestva', 'Управление на дружествата', 'predmet'),
    ('predmet-savet', 'Съветът и администрацията', 'predmet'),
    (AGENDA, 'Процедурни: дневен ред и процедура', 'predmet'),
    ('vid', 'По вид на решението', None),
    ('vid-saglasie', 'Съгласие, разрешение и мандат', 'vid'),
    ('vid-odobryavane', 'Одобряване и утвърждаване', 'vid'),
    ('vid-priemane', 'Приемане на акт', 'vid'),
    ('vid-izmenenie', 'Изменение, отмяна и поправка', 'vid'),
    ('vid-protsedura', 'Процедура, конкурс или търг', 'vid'),
    ('vid-sredstva', 'Осигуряване на средства', 'vid'),
    ('vid-imot', 'Разпореждане с имот', 'vid'),
    ('vid-imenuvane', 'Именуване и отличия', 'vid'),
    ('vid-izbor', 'Избор и назначение', 'vid'),
    ('vid-sazdavane', 'Създаване и закриване', 'vid'),
    ('vid-kandidatstvane', 'Кандидатстване и споразумения', 'vid'),
    ('vid-drugo', 'Друго', 'vid'),
    ('vnositel', 'По вносител', None),
    ('vnositel-kmet', 'Кметът на София', 'vnositel'),
    ('vnositel-zamestnik-kmet', 'Заместник-кмет', 'vnositel'),
    ('vnositel-rayon', 'Кмет на район', 'vnositel'),
    ('vnositel-arhitekt', 'Главният архитект', 'vnositel'),
    ('vnositel-savetnitsi', 'Общински съветници', 'vnositel'),
    ('vnositel-drug', 'Друг вносител', 'vnositel'),
    ('vnositel-nerazcheten', 'Неразчетен вносител', 'vnositel'),
    ('rayon', 'По район', None),
    ('druzhestvo', 'По дружество', None),
    ('druzhestvo-obshtinski', 'Общински дружества', 'druzhestvo'),
    ('druzhestvo-lechebni', 'Лечебни заведения', 'druzhestvo'),
    ('druzhestvo-lechebni-dkts', 'Диагностично-консултативни центрове', 'druzhestvo-lechebni'),
    ('druzhestvo-lechebni-bolnitsi', 'Болници', 'druzhestvo-lechebni'),
    ('druzhestvo-lechebni-tsentrove', 'Медицински центрове', 'druzhestvo-lechebni'),
    ('druzhestvo-drugi', 'Други дружества', 'druzhestvo'),
    ('druzhestvo-drugi-sofiyska-voda', 'Софийска вода', 'druzhestvo-drugi'),
    ('druzhestvo-drugi-erm-zapad', 'Електроразпределителни мрежи Запад', 'druzhestvo-drugi'),
)
OFFICE_NODES = {'mayor': 'vnositel-kmet', 'deputy': 'vnositel-zamestnik-kmet', 'architect': 'vnositel-arhitekt',
                'other': 'vnositel-drug'}
COUNCILLORS = 'vnositel-savetnitsi'


def tags(subject, item, heading, names, groups, municipal, extra):
    """The nodes of a point, the most specific in each tree.

    subject    the point's subject, as the page shows it; item its number (0 the agenda, None unknown);
    heading    the heading under „Точка N“ (headings), None where the protocol's text gave none;
    names      {a form of a name: the seat-holder's name} of the session (submitters);
    groups     {the seat-holder's name: (group, unsure)} of the session;
    municipal  companies.json's companies;
    extra      {id: (label, parent)}: the nodes made here are added to it (a district, a group, a councillor,
               a company), for tree().

    A councillor is under their group of the day; one whose group that day rests on no dated source, and one
    whose name is no seat's, only under „Общински съветници“."""
    found = subjects(subject, item)
    kind = act(subject, item)
    if kind:
        found.add(kind)
    for key in districts(subject or ''):
        extra[f'rayon-{key}'] = (DISTRICTS[key], 'rayon')
        found.add(f'rayon-{key}')
    for node in companies(subject, municipal):
        if node.startswith('druzhestvo-obshtinski-'):
            company = next(c for c in municipal if node.endswith('-' + c['id']))
            extra[node] = (company['label'], 'druzhestvo-obshtinski')
        found.add(node)
    submitted = submitters(heading, names) if heading and item else None
    if submitted == []:
        found.add('vnositel-nerazcheten')
    for office, detail in submitted or ():
        if office == 'district':
            node = f'vnositel-rayon-{detail}' if detail else 'vnositel-rayon'
            if detail:
                extra[node] = (DISTRICTS[detail], 'vnositel-rayon')
        elif office == 'councillor':
            group, unsure = groups.get(detail, (None, True))
            if detail and not unsure:
                parent = f'{COUNCILLORS}-{slug(group)}'
                node = f'{parent}-{slug(detail)}'
                extra[parent] = (group, COUNCILLORS)
                extra[node] = (detail, parent)
            else:
                node = COUNCILLORS
        else:
            node = OFFICE_NODES[office]
        found.add(node)
    return found


def tree(used, extra, groups):
    """The nodes of the file, in pre-order: [{'id', 'label', 'parent'}], `parent` an index into the list, missing
    for a root. Only the nodes in `used` and their ancestors. The fixed nodes stand in the order of NODES; after
    them, under one parent, the ones the points made (`extra`), by their labels, the council groups in the order
    of `groups` (the file's)."""
    label = {key: text for key, text, _ in NODES} | {key: text for key, (text, _) in extra.items()}
    parent = {key: above for key, _, above in NODES} | {key: above for key, (_, above) in extra.items()}
    unknown = used - set(label)
    if unknown:
        raise ValueError(f'no such node: {sorted(unknown)}')
    kept = set()
    for key in used:
        while key and key not in kept:
            kept.add(key)
            key = parent[key]
    fixed = [key for key, _, _ in NODES]
    order = {g: i for i, g in enumerate(groups)}
    made = sorted((key for key in extra if key not in fixed),
                  key=lambda k: (order.get(label[k], len(order)) if parent[k] == COUNCILLORS else 0, label[k]))
    children = {}
    for key in fixed + made:
        if key in kept:
            children.setdefault(parent[key], []).append(key)
    out, index = [], {}

    def walk(key):
        index[key] = len(out)
        out.append({'id': key, 'label': label[key]} | ({'parent': index[parent[key]]} if parent[key] else {}))
        for child in children.get(key, ()):
            walk(child)

    for root in children.get(None, ()):
        walk(root)
    return out
