"""Tests of lead.py: which committee leads an agenda point, and the protocol's words that say so."""

import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from lead import leading  # noqa: E402


def protocol(*points):
    """A protocol text of the (number, body) points, each under its heading as the protocols have it."""
    return '\n'.join(f'Точка {n} (Доклад)\n{body}' for n, body in points)


class Leading(unittest.TestCase):
    def test_the_committee_before_the_leading_words_leads(self):
        text = protocol((3, 'Постоянната комисия по финанси и бюджет, като водеща, и Постоянната комисия по транспорт подкрепят доклада.'))
        [point] = list(leading(text))
        self.assertEqual(point['number'], 3)
        self.assertEqual(point['leader'], 'finance')
        self.assertIn('transport', point['named'])
        self.assertEqual(point['named'], ['finance', 'transport'])
        self.assertFalse(point['unnamed'])
        self.assertTrue(point['quote'].endswith('като водеща'))
        self.assertTrue(point['quote'].startswith('Постоянната комисия по финанси'))

    def test_opinions_without_the_leading_words_have_no_leader(self):
        [point] = list(leading(protocol((4, 'Постоянната комисия по транспорт подкрепя доклада.'))))
        self.assertIsNone(point['leader'])
        self.assertIsNone(point['quote'])
        self.assertFalse(point['unnamed'])
        self.assertEqual(point['named'], ['transport'])

    def test_a_point_without_opinions_is_left_out(self):
        self.assertEqual(list(leading(protocol((5, 'Господин Иванов: Колеги, кой е за?')))), [])

    def test_a_point_the_council_came_back_to_is_yielded_once(self):
        text = protocol((6, 'Постоянната комисия по финанси, като водеща, подкрепя доклада.'), (6, 'Постоянната комисия по транспорт подкрепя доклада.'))
        points = list(leading(text))
        self.assertEqual([p['number'] for p in points], [6])
        self.assertEqual(points[0]['leader'], 'finance')

    def test_the_name_alone_before_the_leading_words_when_the_ocr_lost_the_committee_words(self):
        [point] = list(leading(protocol((7, 'Комисията по здравеопазване, като водеща, подкрепя доклада.'))))
        self.assertEqual(point['leader'], 'health')
        self.assertEqual(point['named'], [])
        self.assertTrue(point['quote'].startswith('здравеопазване'))
        self.assertTrue(point['quote'].endswith('като водеща'))

    def test_the_leading_words_with_no_committee_before_them_are_unnamed(self):
        [point] = list(leading(protocol((8, 'Постоянната комисия по нещо непознато, като водеща, подкрепя доклада.'))))
        self.assertIsNone(point['leader'])
        self.assertIsNone(point['quote'])
        self.assertTrue(point['unnamed'])
        self.assertEqual(point['named'], [None])

    def test_the_last_committee_before_the_leading_words_leads(self):
        text = protocol((9, 'Постоянната комисия по транспорт и Постоянната комисия по финанси и бюджет, като водеща, подкрепят доклада.'))
        [point] = list(leading(text))
        self.assertEqual(point['leader'], 'finance')

    def test_a_long_quote_is_cut_from_the_front_at_a_word(self):
        # The name is recognised in its first 110 characters, and the words stand far past them.
        filler = ' '.join(['дълга'] * 30)
        text = protocol((10, f'Постоянната комисия по финанси {filler} като водеща подкрепя доклада.'))
        [point] = list(leading(text))
        self.assertEqual(point['leader'], 'finance')
        self.assertLessEqual(len(point['quote']), 160)
        self.assertTrue(point['quote'].endswith('като водеща'))
        self.assertTrue(point['quote'].startswith('дълга'))
        self.assertNotIn('  ', point['quote'])

    def test_a_tail_with_no_space_is_kept_as_it_is(self):
        from lead import shorten
        quote = 'а' * 200 + ' като водеща'
        self.assertEqual(shorten('б' * 300), 'б' * 160)
        self.assertEqual(shorten('в' * 100 + quote)[-11:], 'като водеща')
        self.assertLessEqual(len(shorten('в' * 100 + quote)), 160)

    def test_unknown_lists_the_names_not_recognised(self):
        [point] = list(leading(protocol((11, 'Постоянната комисия по нещо непознато и Постоянната комисия по транспорт подкрепят доклада.'))))
        self.assertEqual(point['named'], [None, 'transport'])
        self.assertEqual(point['unknown'], [' по нещо непознато и Постоянната комисия'])

    def test_context_of_a_leader_is_150_characters_before_and_12_after(self):
        body = 'x' * 200 + ' Постоянната комисия по финанси, като водеща, и още думи след това.'
        [point] = list(leading(protocol((12, body))))
        at = body.index('като водеща')
        self.assertEqual(point['context'], body[at - 150:at + 12])

    def test_context_of_an_unnamed_leader_is_120_before_and_20_after(self):
        body = 'x' * 200 + ' Постоянната комисия по нещо непознато, като водеща, и още думи след това.'
        [point] = list(leading(protocol((13, body))))
        at = body.index('като водеща')
        self.assertEqual(point['context'], body[at - 120:at + 20])

    def test_context_is_none_without_the_leading_words(self):
        [point] = list(leading(protocol((14, 'Постоянната комисия по транспорт подкрепя доклада.'))))
        self.assertIsNone(point['context'])


    def test_a_damaged_heading_gives_the_committee_to_the_number_in_words(self):
        # 2025-12-18-53 p.69: "Точка 21) (двадесета)" is point 20, and the real point 21 keeps its own committee
        text = ('Точка 19 (деветнадесета)\nПостоянната комисия по транспорт, като водеща, подкрепя доклада.\n'
                'Точка 21) (двадесета)\nПостоянната комисия по финанси и бюджет, като водеща, подкрепя доклада.\n'
                'Точка 21 (двадесет и първа)\nПостоянната комисия по образование, като водеща, подкрепя доклада.')
        self.assertEqual([(p['number'], p['leader']) for p in leading(text)],
                         [(19, 'transport'), (20, 'finance'), (21, 'education')])

    def test_a_disagreement_the_digits_settle_by_the_sequence(self):
        # 2024-06-27-14: "Точка 17 (Десета)" stands after point 16, and point 10 came before
        text = ('Точка 10 (Десета)\nПостоянната комисия по транспорт, като водеща, подкрепя доклада.\n'
                'Точка 16 (шестнадесета)\nПостоянната комисия по образование, като водеща, подкрепя доклада.\n'
                'Точка 17 (Десета)\nПостоянната комисия по финанси и бюджет, като водеща, подкрепя доклада.')
        self.assertEqual([(p['number'], p['leader']) for p in leading(text)],
                         [(10, 'transport'), (16, 'education'), (17, 'finance')])

    def test_a_disagreement_neither_side_settles_is_a_point_of_unknown_number(self):
        text = ('Точка 19 (деветнадесета)\nПостоянната комисия по транспорт, като водеща, подкрепя доклада.\n'
                'Точка 25 (тридесета)\nПостоянната комисия по финанси и бюджет, като водеща, подкрепя доклада.')
        self.assertEqual([(p['number'], p['leader']) for p in leading(text)], [(19, 'transport')])

    def test_a_heading_of_unknown_number_ends_the_point_before_and_leads_nothing(self):
        text = ('Точка 19 (деветнадесета)\nПостоянната комисия по транспорт, като водеща, подкрепя доклада.\n'
                'Точка 2О (двадссета)\nПостоянната комисия по финанси и бюджет, като водеща, подкрепя доклада.')
        [point] = list(leading(text))
        self.assertEqual((point['number'], point['leader'], point['named']), (19, 'transport', ['transport']))


if __name__ == '__main__':
    unittest.main()
