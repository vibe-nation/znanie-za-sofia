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
                 {'id': '2024-02-12-04', 'no': 4, 'date': '2024-02-12'}]), encoding='utf-8')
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
            run = subprocess.run([sys.executable, '-I', str(SCRIPT), tmp / 'sessions.json', tmp / 'texts',
                                  tmp / 'councillors.json', tmp / 'votes.json'], capture_output=True, text=True)
            if run.returncode:
                raise AssertionError(run.stderr)
            cls.votes = json.loads((tmp / 'votes.json').read_text(encoding='utf-8'))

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


if __name__ == '__main__':
    unittest.main()
