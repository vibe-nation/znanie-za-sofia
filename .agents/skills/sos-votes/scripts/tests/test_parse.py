"""Tests of parse.py on a made-up protocol: pages, outcome, announced counts and what is verified."""

import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parent.parent / 'parse.py'

PAGE_1 = '''Протокол № 1
Точка 1 (Първа)
Доклад № СОА24-ВК66-1 от г-жа Х. Петрова, относно
предоставяне на имот
за нуждите на детска градина.
Постоянната комисия по образование, като водеща, подкрепя доклада.
                                   1
'''
PAGE_2 = '''Гласуване по основен въпрос:
Резултат от гласуването: 'за' - 2, 'против' - 1 и 'въздържали се' - 0. Г-н Р.
Александров казва, че не е успял да гласува и гласът му да се зачете „За“.
Приема се.
Общо гласували: 3
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Против

Прегласуване на точка 1
Резултат от гласуването: 'за' - П, 'против' - 1 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Против
                                   2
'''
# A closing-debate vote whose result is followed within a few lines by the next vote's result, and a vote that
# decided nothing for want of quorum.
LATER = '''Резултат от гласуването: 'за' - 2, 'против' - 0 и 'въздържали се' - 0. Предложението за прекратяване
на разискванията е прието.
Гласуване по основен въпрос:
Оспорено гласуване: 'за' - 1, 'против' - 2 и 'въздържали се' - 0. Не се приема.
     1. Анна Стойкова: За
     2. Борис Бонев: Против
     3. Радослав Александров: Против

Окончателно гласуване:
Резултат от гласуването: 'за' - 1, 'против' - 0 и 'въздържали се' - 1. Няма взето решение, тъй като няма
кворум.
     1. Анна Стойкова: За
     2. Борис Бонев: Въздържал се
'''
# Headings whose committee paragraph or debate starts mid-line, once behind OCR noise, and roll calls whose
# header OCR misspells.
RUN_ON = '''Точка 1 (Първа)
Доклад № СОА24-ВК66-2 от г-н Б. Бонев, относно
определяне на представители в областния съвет. Изказвания:
Резултат от гласуването: 'за' - 1, 'против' - 0 и 'въздържали се' - 0. Приема се.
Обшо гласували: 1
     1. Анна Стойкова: За

Точка 2 (Втора)
Доклад № СОА24-ВК66-3 от г-н Б. Бонев, относно
учредяване на право на строеж в бъдеща сграда. Постоянната комисия по
икономика, като водеща, подкрепя доклада.
Резултат от гласуването: 'за' - 1, 'против' - 0 и 'въздържали се' - 0. Приема се.
Общшо гласували: 1
     1. Анна Стойкова: За

Точка 3 (Трета)
Доклад № СОА24-ВК66-4 от г-н Б. Бонев, относно
разпоредителна сделка на болница „св. Йоан Кръстител” и КАД. па Постоянната комисия по
икономика, като водеща, подкрепя доклада.
Резултат от гласуването: 'за' - 1, 'против' - 0 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За

Точка 4 (Четвърта)
Доклад № СОА24-ВК66-5 от г-н Б. Бонев, относно
отчет за 2024 г. на Постоянната комисия по екология.
Постоянната комисия по екология, като водеща, подкрепя доклада.
Резултат от гласуването: 'за' - 1, 'против' - 0 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
'''

# A result line whose middle count OCR did not read (№ 66 p.81), right after a vote of the same item: it starts a
# vote of its own and takes its own roll call. Then a revote called after that roll call but not right above the
# result ("Прегласуване, колеги." … "Окончателно гласуване:"), a revote under its heading, and a vote after it
# that is none, though "Прегласуване" stands above the vote before it. The first vote's declared ballot names a
# councillor whose surname OCR damaged and who has no ballot in its roll call.
UNREAD = """Точка 1 (Първа)
Доклад № СОА24-ВК66-6 от г-н Б. Бонев, относно
първото.
Постоянната комисия по икономика, като водеща, подкрепя доклада.
Гласуване по основен въпрос:
Резултат от гласуването: 'за' - 2, 'против' - 0 и 'въздържали се' - 0. Г-н Р.
1лександров казва, че не е успял да гласува и гласът му да се зачете „За“. Г-жа А.
1тойкова казва, че не е успяла да гласува и гласът й да се зачете „Против“. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За

Оспорено гласуване: за" - 1, против" - Г и въздържали се - 1. Не се приема.
     1. Анна Стойкова: За
     2. Борис Бонев: Против
     3. Радослав Александров: Въздържал се

Господин Председател: Прегласуване, колеги.
Като имате право на изказвания, взимате изказванията.
Окончателно гласуване:
Общинският съвет гласува и със за - 3, против - 0 и въздържали се - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: За

Прегласуване:
Резултат от гласуването: 'за' - 3, 'против' - 0 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: За
Окончателно гласуване:
Резултат от гласуването: 'за' - 2, 'против' - 1 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Против
Господин Председател: Прегласуваме, колеги.
Точка 2 (Втора)
Доклад № СОА24-ВК66-7 от г-н Б. Бонев, относно
второто.
Постоянната комисия по икономика, като водеща, подкрепя доклада.
Гласуване по основен въпрос:
Оспорено гласуване: 'за' - 1, 'против' - 2 и 'въздържали се' - 0. Не се приема.
     1. Анна Стойкова: За
     2. Борис Бонев: Против
     3. Радослав Александров: Против
Господин Председател: Прегласуваме. Режим на прегласуване.
                                   7
\x0cОкончателно гласуване:
Общинският съвет гласува и със 'за' - 2, 'против' - 1 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Против

Резултат от гласуването: 'за' - 1, 'против' - 2 и 'въздържали се' - 0. Не се приема
предложението.
Има предложение за прегласуване, колеги.
Прегласуване
Резултат от гласуването: 'за' - 2, 'против' - 1 и 'въздържали се' - 0. Приема се
предложението.
Прегласуване - от господин Бонев. Прегласуваме, колеги.
Гласували: 'за' - 3, 'против' - 0 и 'въздържали се' - 0. Предложението е прието.
Следващото предложение. Режим на гласуване.
Резултат от гласуването: 'за' - 1, 'против' - 0 и 'въздържали се' - 2. Приема се.

Точка 3 Трета)
Доклад № СОА24-ВК66-8 от г-н Б. Бонев, относно
третото.
(Поради объркване на гласуването се наложи прегласуване)
Прегласуваме становището на водещата комисия.
Резултат от гласуването: 'за' - 3, 'против' - 0 и 'въздържали се' - 0. Приема се.

Точка 4 (Четвърта)
Доклад № СОА24-ВК66-9 от г-н Б. Бонев, относно
четвъртото.
Прегласуване:
Резултат от гласуването: 'за' - 0, 'против' - 3 и 'въздържали се' - 0. Не се приема.
"""

# A returned report put to a new vote, a revote under the head "Резултат от прегласуването:", a head with a comma, and
# two results under heads the parser does not read: one with a roll call of its own, one (a secret ballot) without.
HEADS = """Точка 1 (Първа)
Доклад № СОА24-ВК66-10 от г-н Б. Бонев, относно
първото.
Гласуване по основен въпрос:
Резултат от гласуването: 'за' - 2, 'против' - 1 и 'въздържали се' - 0. Не се приема.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Против
Колеги, други предложения има ли?
Подлагам на прегласуване доклада, както е върнат в цялост. Прегласуване искат колегите.
Окончателно гласуване:
Резултат от гласуването: 'за' - 3, 'против' - 0 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: За
Колеги, още веднъж.
Резултат от прегласуването: 'за' - 2, 'против' - 1 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Против
Следващото предложение.
Резултат от гласуването, за - 1, против' - 2 и 'въздържали се' — 0. Не се приема.
     1. Анна Стойкова: За
     2. Борис Бонев: Против
     3. Радослав Александров: Против
Следващото предложение.
Гласували: 'за' - 3, 'против' - 0 и 'въздържали се' - 0. Приема се.
Общо гласували: 3
За 3
Против 0
Въздържали се 0
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: За
Следващото предложение.
Резултат от гласуването: 'за' - 1, 'против' - 1 и 'въздържали се' - 1. Не се приема.
Общо гласували: 3
За 1
Против 1
Въздържали се 1
Прегласуване, колеги.
РеРз7лтатХласуването: 'за' - 2, 'против' - 1 и 'въздържали се' - 0. Не се приема.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Против

Точка 2 (Втора)
таекуондо - „За“ - 55, „Против“ - 1, „Въздържали се“ - 1, недействителни - няма. Приема се.
"""

# An unread result right under a result: the vote above must not take its names. Then, past the next point's
# heading, a head OCR garbled whose abstentions are no figure ("против - (и! али се - 1", 2025-06-12-40 p.219),
# with a roll call no vote took; and counts with no dash after „за“ whose head OCR moved below them (2024-06-13-13
# p.141).
UNDER = """Точка 1 (Първа)
Доклад № СОА24-ВК66-11 от г-н Б. Бонев, относно
първото.
Резултат от гласуването: 'за' - 1, 'против' - 0 и 'въздържали се' - 0. Приема се.
Гласували: 'за' - 3, 'против' - 0 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: За

Точка 2 (Втора)
Доклад № СОА24-ВК66-12 от г-н Б. Бонев, относно
второто.
06 ск съвет гласува и със за - 2, против - (и! али се - 1. Приема се
Общо гласували: 3
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Въздържал се

Точка 3 (Трета)
Доклад № СОА24-ВК66-13 от г-н Б. Бонев, относно
третото.
'за'. 2, 'против' - 0 и 'въздържали се' - 1. Приема се
Общинският съвет гласува и със
предложението на вносителя.
Общо гласували: 3
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Въздържал се
"""

# A heading whose words are a slip ("Точка 17 (Десета)" after point 16, 2024-06-27-14), a heading whose digit OCR
# damaged ("Точка 21) (двадесета)", 2025-12-18-53 p.69, point 20 on the page), the real point 21 after it, and a
# heading whose digits and words are both unreadable: a point of unknown number.
DAMAGED = """Точка 16 (шестнадесета)
Доклад № СОА24-ВК66-18 от г-н Б. Бонев, относно
шестнадесетото.
Резултат от гласуването: 'за' - 3, 'против' - 0 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: За

Точка 17 (Десета)
Доклад № СОА24-ВК66-19 от г-н Б. Бонев, относно
седемнадесетото.
Резултат от гласуването: 'за' - 3, 'против' - 0 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: За

Точка 19 (деветнадесета)
Доклад № СОА24-ВК66-14 от г-н Б. Бонев, относно
деветнадесетото.
Постоянната комисия по транспорт, като водеща, подкрепя доклада.
Резултат от гласуването: 'за' - 3, 'против' - 0 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: За

Точка 21) (двадесета)
Доклад № СОА24-ВК66-15 от г-н Б. Бонев, относно
двадесетото.
Постоянната комисия по финанси, като водеща, подкрепя доклада.
Резултат от гласуването: 'за' - 2, 'против' - 1 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Против

Точка 21 (двадесет и първа)
Доклад № СОА24-ВК66-16 от г-н Б. Бонев, относно
двадесет и първото.
Резултат от гласуването: 'за' - 1, 'против' - 2 и 'въздържали се' - 0. Не се приема.
     1. Анна Стойкова: За
     2. Борис Бонев: Против
     3. Радослав Александров: Против

Точка 2О (двадссета)
Доклад № СОА24-ВК66-17 от г-н Б. Бонев, относно
неизвестното.
Резултат от гласуването: 'за' - 3, 'против' - 0 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: За
"""

# A vote on the leading committee's negative opinion, called by the chairman, and its revote, which revotes the same
# motion; a plain rejection of the report with the committee's supporting opinion (2026-11-05-71-6); a negation the
# text layer garbled in an opinion vote and in a plain one; and motions: the call alone, and a space before a comma
# (a speech between a roll call and the next call, as the motion is read from where the search for names stopped).
OPINION = """Точка 1 (Първа)
Доклад № СОА24-ВК66-20 от г-н Б. Бонев, относно
първото.
Постоянната комисия по икономика, като водеща, не подкрепя доклада.
Господин Председател: Гласуваме негативното становище на водещата комисия. Режим на гласуване.
Гласуване по основен въпрос:
Окончателно гласуване:
Резултат от гласуването: 'за' - 2, 'против' - 1 и 'въздържали се' - 0. Не се приема предложението на
вносителя, съгласно становището на водещата Постоянна комисия по икономика.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Против
Господин Председател: Прегласуване, колеги.
Прегласуване:
Резултат от гласуването: 'за' - 2, 'против' - 0 и 'въздържали се' - 1. Не се приема предложението на
вносителя, съгласно становището на водещата Постоянна комисия по икономика.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Въздържал се

Точка 2 (Втора)
Доклад № СОА24-ВК66-21 от г-н Б. Бонев, относно
второто.
Господин Председател: Гласуваме със становището на Комисията по икономика, която приема новия проект за
решение. Тук ни трябват 41 гласа. Режим на гласуване.
Гласуване по основен въпрос:
Окончателно гласуване:
Резултат от гласуването: 'за' - 2, 'против' - 1 и 'въздържали се' - 0. Не се приема предложения нов
проект за решение, съгласно становището на водещата Постоянна комисия по икономика.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Против

Точка 3 (Трета)
Доклад № СОА24-ВК66-22 от г-н Б. Бонев, относно
третото.
Господин Председател: Колеги. Преминаваме към гласуване .
Резултат от гласуването: 'за' - 2, 'против' - 1 и 'въздържали се' - 0. Jle се приема предложението на
вносителя, съгласно становището на водещата Постоянната комисия по икономика, която не подкрепя доклада.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Против
Борис Бонев - Изказване - Благодаря.
Това е важно.
Моля да подкрепите.
Благодаря.
Господин Председател: Гласуваме , колеги.
Резултат от гласуването: 'за' - 1, 'против' - 2 и 'въздържали се' - 0. Ие се приема предложението.
     1. Анна Стойкова: За
     2. Борис Бонев: Против
     3. Радослав Александров: Против
Борис Бонев - Изказване - Благодаря.
Това е важно.
Моля да подкрепите.
Благодаря.
Господин Председател: Подлагам на гласуване предложението на господин Бонев , направено в зала.
Резултат от гласуването: 'за' - 3, 'против' - 0 и 'въздържали се' - 0. Приема се.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: За

Точка 4 (Четвърта)
Доклад № СОА24-ВК66-23 от г-н Б. Бонев, относно
четвъртото.
Господин Председател: Гласуваме становището на Комисията по финанси. Подкрепяме го. Режим на гласуване.
Гласуване по основен въпрос:
Окончателно гласуване:
Резултат от гласуването: 'за' - 3, 'против' - 0 и 'въздържали се' - 0. Приема се становището на водещата
Постоянна комисия по финанси и бюджет.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: За
Господин Председател: Прегласуване, колеги.
Прегласуване:
Резултат от гласуването: 'за' - 2, 'против' - 0 и 'въздържали се' - 1. Приема се становището на водещата
Постоянна комисия по финанси и бюджет.
     1. Анна Стойкова: За
     2. Борис Бонев: За
     3. Радослав Александров: Въздържал се
"""


class Parse(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            (tmp / 'texts').mkdir()
            (tmp / 'sessions.json').write_text(json.dumps(
                [{'id': '2024-01-01-01', 'no': 1, 'date': '2024-01-01'},
                 {'id': '2024-01-15-02', 'no': 2, 'date': '2024-01-15'},
                 {'id': '2024-01-29-03', 'no': 3, 'date': '2024-01-29'},
                 {'id': '2024-02-12-04', 'no': 4, 'date': '2024-02-12'},
                 {'id': '2024-03-01-05', 'no': 5, 'date': '2024-03-01'},
                 {'id': '2024-03-15-06', 'no': 6, 'date': '2024-03-15'},
                 {'id': '2024-03-29-07', 'no': 7, 'date': '2024-03-29'},
                 {'id': '2024-04-12-08', 'no': 8, 'date': '2024-04-12'},
                 {'id': '2024-04-26-09', 'no': 9, 'date': '2024-04-26'}]), encoding='utf-8')
            (tmp / 'councillors.json').write_text(json.dumps({'councillors': [
                {'name': n, 'term': '2023'} for n in ('Анна Стойкова', 'Борис Бонев', 'Радослав Александров')]},
                ensure_ascii=False), encoding='utf-8')
            (tmp / 'texts' / 'protokol-2024-01-01-01.layer.txt').write_text(PAGE_1 + '\x0c' + PAGE_2,
                                                                            encoding='utf-8')
            # text.py writes each OCR'd page and then a line with its number; the scan's own printed number,
            # the same, comes just before it
            (tmp / 'texts' / 'protokol-2024-01-15-02.ocr.txt').write_text(PAGE_1 + '1\n' + PAGE_2 + '2\n',
                                                                          encoding='utf-8')
            (tmp / 'texts' / 'protokol-2024-01-29-03.layer.txt').write_text(LATER, encoding='utf-8')
            (tmp / 'texts' / 'protokol-2024-02-12-04.layer.txt').write_text(RUN_ON, encoding='utf-8')
            (tmp / 'texts' / 'protokol-2024-03-01-05.layer.txt').write_text(UNREAD, encoding='utf-8')
            (tmp / 'texts' / 'protokol-2024-03-15-06.layer.txt').write_text(HEADS, encoding='utf-8')
            (tmp / 'texts' / 'protokol-2024-03-29-07.layer.txt').write_text(UNDER, encoding='utf-8')
            (tmp / 'texts' / 'protokol-2024-04-12-08.ocr.txt').write_text(DAMAGED, encoding='utf-8')
            (tmp / 'texts' / 'protokol-2024-04-26-09.layer.txt').write_text(OPINION, encoding='utf-8')
            run = subprocess.run([sys.executable, '-I', str(SCRIPT), tmp / 'sessions.json', tmp / 'texts',
                                  tmp / 'councillors.json', tmp / 'votes.json'], capture_output=True, text=True)
            if run.returncode:
                raise AssertionError(run.stderr)
            cls.votes = json.loads((tmp / 'votes.json').read_text(encoding='utf-8'))
            cls.missed = json.loads((tmp / 'missed-results.json').read_text(encoding='utf-8'))

    def test_clean_vote_is_verified_on_its_page(self):
        first = self.votes[0]
        self.assertEqual(first['page'], 2)
        self.assertEqual(first['printed_page'], 2)
        self.assertFalse(first['scanned'])
        self.assertEqual(first['result'], 'passed')
        self.assertTrue(first['passed'])
        self.assertEqual(first['announced'], {'for': 2, 'against': 1, 'abstain': 0})
        self.assertTrue(first['verified'])
        self.assertEqual(first['reasons'], [])
        self.assertTrue(first['quote'].startswith('Резултат от гласуването'))
        self.assertLessEqual(len(first['quote']), 120)

    def test_outcome_is_read_after_the_declarations(self):
        first = self.votes[0]
        self.assertTrue(first['outcome'].endswith('Приема се.'))
        self.assertEqual([(d['name'], d['vote']) for d in first['declared']], [('Радослав Александров', 'for')])
        self.assertEqual(first['notes'], [])

    def test_subject_and_heading_come_from_the_item(self):
        first = self.votes[0]
        self.assertEqual(first['subject'], 'Предоставяне на имот за нуждите на детска градина')
        self.assertEqual(first['heading'], 'Доклад № СОА24-ВК66-1 от г-жа Х. Петрова, относно')

    def test_unreadable_count_is_not_verified(self):
        second = self.votes[1]
        self.assertEqual(second['announced']['for'], None)
        self.assertFalse(second['verified'])
        self.assertEqual(second['reasons'], ['count-unread'])

    def test_scanned_protocol_gives_the_page_but_no_printed_number(self):
        scanned = self.votes[2]
        self.assertEqual(scanned['session_id'], '2024-01-15-02')
        self.assertTrue(scanned['scanned'])
        self.assertEqual(scanned['page'], 2)
        self.assertIsNone(scanned['printed_page'])
        self.assertTrue(scanned['verified'])

    def later(self):
        return [v for v in self.votes if v['session_id'] == '2024-01-29-03']

    def test_a_roll_call_belongs_to_the_result_right_before_it(self):
        closing, disputed, _ = self.later()
        self.assertEqual(closing['votes'], {})
        self.assertEqual(closing['result'], 'passed')
        self.assertEqual(disputed['named_totals'], {'for': 1, 'against': 2, 'abstain': 0})
        self.assertEqual((disputed['result'], disputed['verified']), ('failed', True))

    def test_no_decision_for_want_of_quorum(self):
        no_quorum = self.later()[2]
        self.assertEqual(no_quorum['result'], 'no-quorum')
        self.assertFalse(no_quorum['passed'])
        self.assertFalse(no_quorum['verified'])
        self.assertEqual(no_quorum['reasons'], ['no-quorum'])

    def run_on(self):
        return [v for v in self.votes if v['session_id'] == '2024-02-12-04']

    def test_subject_ends_where_the_committee_or_the_debate_starts_mid_line(self):
        self.assertEqual([v['subject'] for v in self.run_on()],
                         ['Определяне на представители в областния съвет',
                          'Учредяване на право на строеж в бъдеща сграда',
                          'Разпоредителна сделка на болница „св. Йоан Кръстител” и КАД',
                          'Отчет за 2024 г. на Постоянната комисия по екология'])

    def test_outcome_stops_at_a_misspelt_roll_call_header(self):
        self.assertEqual([v['outcome'] for v in self.run_on()], ['Приема се.'] * 4)

    def unread(self):
        return [v for v in self.votes if v['session_id'] == '2024-03-01-05']

    def test_a_result_line_with_an_unreadable_count_starts_its_own_vote(self):
        first, disputed = self.unread()[:2]
        self.assertEqual(disputed['seq'], 2)
        self.assertEqual(disputed['announced'], {'for': 1, 'against': None, 'abstain': 1})
        self.assertEqual(disputed['named_totals'], {'for': 1, 'against': 1, 'abstain': 1})
        self.assertEqual((disputed['result'], disputed['verified'], disputed['reasons']),
                         ('failed', False, ['count-unread']))
        self.assertEqual(disputed['outcome'], 'Не се приема.')
        # the vote before it keeps its own roll call, which the unread line's names would otherwise overwrite
        self.assertEqual(first['votes'], {'Анна Стойкова': 'for', 'Борис Бонев': 'for'})
        self.assertTrue(first['verified'])

    def test_a_damaged_surname_declares_only_for_a_seat_without_a_ballot(self):
        first = self.unread()[0]
        self.assertEqual(first['declared'], [{'name': 'Радослав Александров', 'vote': 'for', 'was': None,
                                              'quote': first['declared'][0]['quote'], 'read': 'Г-н Р. 1лександров'}])
        # Анна Стойкова has a ballot in this roll call: "А. 1тойкова" stays a note
        self.assertEqual(len(first['notes']), 1)
        self.assertIn('1тойкова', first['notes'][0])

    def test_a_revote_called_anywhere_after_the_roll_call_before(self):
        kinds = [v['kind'] for v in self.unread()]
        self.assertEqual(kinds[:9], ['main', 'disputed', 'revote', 'revote', 'main', 'main', 'revote', 'other',
                                     'revote'])

    def test_a_revote_called_right_after_a_vote_without_a_roll_call(self):
        # the last vote: "Прегласуване" stands under the chairman's words of a vote that printed no names
        without, revote = self.unread()[7:9]
        self.assertEqual((without['votes'], without['kind'], revote['kind']), ({}, 'other', 'revote'))

    def test_a_revote_called_before_the_previous_roll_call_is_none(self):
        # "Прегласуване:" heads the fourth vote; the fifth, under "Окончателно гласуване:", is its own
        self.assertEqual(self.unread()[4]['kind'], 'main')

    def test_a_revote_called_above_a_result_the_parser_does_not_read_is_none(self):
        # "Гласували: …" was the revote; the vote after it is the next proposal, and the vote before it stays
        self.assertEqual(self.unread()[9]['kind'], 'other')

    def test_the_first_vote_of_an_item_is_no_revote(self):
        # "Точка 3 Трета)": OCR lost the opening bracket, and the words still say point 3; the vote revoted one
        # that the protocol does not print, and the vote before it is of another point. Point 4's first vote, under
        # "Прегласуване:", has no vote before it in the point either.
        third, fourth = self.unread()[10:12]
        self.assertEqual((third['item'], third['kind']), (3, 'other'))
        self.assertTrue(third['subject'].startswith('Третото'))
        self.assertEqual((fourth['item'], fourth['kind']), (4, 'other'))

    def test_a_revote_called_in_the_item_before_is_none(self):
        # "Прегласуваме, колеги." stands after the fifth vote, but the next vote is the first of point 2
        sixth = self.unread()[5]
        self.assertEqual((sixth['item'], sixth['kind']), (2, 'main'))

    def heads(self):
        return [v for v in self.votes if v['session_id'] == '2024-03-15-06']

    def test_a_returned_report_voted_again_is_no_revote(self):
        first, returned = self.heads()[:2]
        self.assertEqual((first['kind'], returned['kind']), ('main', 'main'))

    def test_the_head_of_a_revote_and_a_head_with_a_comma(self):
        revote, comma = self.heads()[2:4]
        self.assertEqual((revote['kind'], revote['announced'], revote['verified']),
                         ('revote', {'for': 2, 'against': 1, 'abstain': 0}, True))
        self.assertEqual((comma['announced'], comma['named_totals'], comma['result']),
                         ({'for': 1, 'against': 2, 'abstain': 0}, {'for': 1, 'against': 2, 'abstain': 0}, 'failed'))
        self.assertEqual(len(self.heads()), 5)

    def test_a_roll_call_under_a_result_the_parser_does_not_read_is_nobodys(self):
        # 2024-11-28-24 p.21: a vote with no names printed, then the revote under a head OCR garbled; the search for
        # the first vote's roll call ran on into the revote's names
        self.assertEqual(self.heads()[4]['votes'], {})

    def test_a_result_under_another_head_with_a_roll_call_of_its_own_is_missed(self):
        # "Гласували: …" has three names nobody's; the secret ballot of point 2 has no roll call
        self.assertEqual([(m['session_id'], m['page'], m['names']) for m in self.missed
                          if m['session_id'] == '2024-03-15-06'], [('2024-03-15-06', 1, 3), ('2024-03-15-06', 1, 3)])

    def under(self):
        return [v for v in self.votes if v['session_id'] == '2024-03-29-07']

    def test_an_unread_result_right_under_a_result_keeps_its_names(self):
        [above] = self.under()
        self.assertEqual((above['votes'], above['outcome']), ({}, 'Приема се.'))

    def test_a_result_whose_counts_are_not_all_figures_is_missed_too(self):
        self.assertEqual([(m['page'], m['names'], m['line'][:10]) for m in self.missed
                          if m['session_id'] == '2024-03-29-07'],
                         [(1, 3, "Гласували:"), (1, 3, '06 ск съве'), (1, 3, "'за'. 2, '")])
        self.assertTrue(self.missed[0]['line'].startswith('Гласували:'))


    def damaged(self):
        return [v for v in self.votes if v['session_id'] == '2024-04-12-08']

    def test_a_disagreeing_heading_takes_the_number_that_continues_the_sequence(self):
        self.assertEqual([(v['item'], v['subject']) for v in self.damaged()[:5]],
                         [(16, 'Шестнадесетото'), (17, 'Седемнадесетото'), (19, 'Деветнадесетото'),
                          (20, 'Двадесетото'), (21, 'Двадесет и първото')])
        self.assertEqual(self.damaged()[3]['heading'], 'Доклад № СОА24-ВК66-15 от г-н Б. Бонев, относно')

    def test_a_heading_of_unknown_number_starts_a_point_of_its_own(self):
        unknown = self.damaged()[5]
        self.assertEqual((unknown['item'], unknown['subject'], unknown['heading']),
                         (None, 'Неизвестното', 'Доклад № СОА24-ВК66-17 от г-н Б. Бонев, относно'))
        self.assertEqual((unknown['kind'], unknown['verified']), ('other', True))

    def opinion(self):
        return [v for v in self.votes if v['session_id'] == '2024-04-26-09']

    def test_a_vote_on_the_committees_negative_opinion_is_unread_and_never_verified(self):
        # the counts agree and the words read as a rejection, but "за" was a ballot against the report
        first, revote = self.opinion()[:2]
        self.assertEqual((first['result'], first['passed'], first['verified'], first['reasons']),
                         ('unread', False, False, ['opinion-vote']))
        self.assertEqual(first['motion'], 'Гласуваме негативното становище на водещата комисия.')
        # the revote's own call says nothing of the opinion: it revotes the motion of the vote before it
        self.assertEqual((revote['kind'], revote['result'], revote['reasons']), ('revote', 'unread', ['opinion-vote']))

    def test_a_plain_rejection_in_line_with_a_supporting_opinion_stays_a_rejection(self):
        plain = self.opinion()[2]
        self.assertEqual((plain['item'], plain['result'], plain['verified'], plain['reasons']),
                         (2, 'failed', True, []))

    def test_a_garbled_negation_is_unread_with_its_own_reason_beside_the_opinion(self):
        garbled_opinion, garbled = self.opinion()[3:5]
        self.assertEqual((garbled_opinion['result'], garbled_opinion['reasons']),
                         ('unread', ['outcome-unread', 'opinion-vote']))
        self.assertEqual((garbled['result'], garbled['verified'], garbled['reasons']),
                         ('unread', False, ['outcome-unread']))

    def test_a_motion_of_the_call_alone_is_none_and_a_space_before_a_comma_is_mended(self):
        self.assertEqual([v['motion'] for v in self.opinion()[3:6]],
                         ['', '', 'Подлагам на гласуване предложението на господин Бонев, направено в зала.'])


    def test_an_opinion_called_in_support_is_the_reports_vote_and_so_is_its_revote(self):
        # the revote's own call is "Прегласуване, колеги.": the call of the vote it revotes says what was voted
        supported, revote = self.opinion()[6:8]
        self.assertEqual((supported['result'], supported['verified'], supported['reasons']), ('passed', True, []))
        self.assertEqual((revote['kind'], revote['result'], revote['verified']), ('revote', 'passed', True))


if __name__ == '__main__':
    unittest.main()
