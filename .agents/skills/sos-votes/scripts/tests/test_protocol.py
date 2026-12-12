"""Tests of protocol.py: the readers of the protocol text (pages, counts, outcomes, declared ballots)."""

import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from protocol import clean_subject, declared, paged_lines, printed_page, read_count, read_outcome  # noqa: E402

SEATS = ['Радослав Александров', 'Анна Стойкова']


class PagedLines(unittest.TestCase):
    def test_layer_pages_split_on_form_feed(self):
        self.assertEqual(paged_lines('a\nb\n\x0cc', ocr=False), [(1, 'a'), (1, 'b'), (2, 'c')])

    def test_result_line_first_on_a_page_belongs_to_that_page(self):
        self.assertEqual(paged_lines('x\n\x0cРезултат от гласуването', ocr=False)[-1], (2, 'Резултат от гласуването'))

    def test_ocr_page_markers_are_consumed_in_sequence(self):
        # the "1" inside page 2 is text, not a marker: the next marker expected is 2
        self.assertEqual(paged_lines('a\n1\nb\n1\nc\n2\n', ocr=True), [(1, 'a'), (2, 'b'), (2, '1'), (2, 'c')])

    def test_printed_page_is_the_last_short_number(self):
        self.assertEqual(printed_page(['text', '83', '']), 83)
        self.assertIsNone(printed_page(['text', '1234']))
        self.assertIsNone(printed_page(['text', 'end']))
        self.assertIsNone(printed_page([]))


class Counts(unittest.TestCase):
    def test_counts(self):
        for raw, n in [('31', 31), ('О', 0), ('(', 0), ('З1', 31), ('б', 6), ('', None), ('би', None),
                       ('l', 1), ('|', 0), ('1I', 11)]:
            self.assertEqual(read_count(raw), n, raw)


class Outcome(unittest.TestCase):
    def test_outcome(self):
        cases = {
            'Приема се.': 'passed',
            'Предложението е прието.': 'passed',
            'Господин Х е избран за заместник-председател.': 'passed',
            'Приема предложението на вносителя.': 'passed',
            'Не се приема.': 'failed',
            'Предложението на господин Борис Бонев не се приема.': 'failed',
            'Предложението не е прието.': 'failed',
            'Имаме кворум, колеги.': 'quorum',
            'Няма кворум.': 'quorum',
            'Разглеждането на доклада се отлага.': 'unread',
            'Не се приема предложението. Приема се докладът.': 'unread',
            '': 'unread',
        }
        for text, want in cases.items():
            self.assertEqual(read_outcome(text), want, text)

    def test_not_elected_is_a_rejection(self):
        self.assertEqual(read_outcome('Господин Х не е избран.'), 'failed')
        self.assertEqual(read_outcome('Госпожа Х не е избрана за заместник-председател.'), 'failed')

    def test_decision_read_out_as_adopted(self):
        # after a vote on a decision returned by the mayor or the governor, the protocol prints the decision itself
        for text in ('Повторно приема и изменя Решение № 604 по Протокол № 66 от 23.07.2026 г.',
                     'Приема изменено и допълнено Решение № 605 по Протокол № 66.',
                     'Изменя Решение № 381 по Протокол № 62/28.05.2026 година на Столичния общински съвет.',
                     'Изменя се Решение № 383 от 29.05.2025 г. по Протокол № 39.',
                     'Потвърждава се Решение № 1090 по Протокол № 53/18.12.2025 г.'):
            self.assertEqual(read_outcome(text), 'passed', text)

    def test_no_decision_for_want_of_quorum(self):
        # a vote on a report that too few took part in: nobody rejected it, and it is no quorum check either
        for text in ('Няма взето решение, тъй като няма кворум при гласуване на доклада.',
                     'Не е взето решение, тъй като няма кворум.',
                     'Няма прието решение, тъй като няма кворум за приемането му.',
                     'Няма решение, тъй като няма кворум за вземане на решението.',
                     'Няма кворум за приемане на решение.',
                     'Няма кворум за взимане на решение'):
            self.assertEqual(read_outcome(text), 'no-quorum', text)
        self.assertEqual(read_outcome('Няма кворум. Повторна проверка на кворума.'), 'quorum')

    def test_no_decision_without_quorum_named_or_with_other_words_is_unread(self):
        self.assertEqual(read_outcome('Няма взето решение.'), 'unread')
        self.assertEqual(read_outcome('Няма взето решение, тъй като няма кворум. Приема се.'), 'unread')

    def test_past_tense_rejection(self):
        self.assertEqual(read_outcome('Колеги, не се прие това предложение.'), 'failed')

    def test_misprinted_negation_is_unread(self):
        # protocol 7 prints "на" for "не" under 21 votes for, protocol 16 "ес" for "се": neither is plain words
        self.assertEqual(read_outcome('Предложението на е прието.'), 'unread')
        self.assertEqual(read_outcome('Не ес приема предложението на вносителя.'), 'unread')
        self.assertEqual(read_outcome('Предложението на господин Бонев е прието.'), 'passed')

    def test_an_outcome_qualified_in_effect_is_unread(self):
        # session 2024-07-11-15: the committee's opinion against the report was adopted, so in effect the report
        # was not; which of the two "the motion" was is not for the parser to say
        for text in ('Становището на водещата комисия е прието. Реално не подкрепяме доклада.',
                     'Становището на водещата комисия е прието. Реално докладът е отхвърлен.',
                     'Становището на водещата комисия е прието. Реално докладът не е приет.'):
            self.assertEqual(read_outcome(text), 'unread', text)

    def test_an_outcome_qualified_the_same_way_in_effect_is_unread_too(self):
        # session 2024-09-26-20: the 42 "За" were for the committee's opinion, that is against the report
        self.assertEqual(read_outcome('Не се приема предложението на вносителя, съгласно становището на водещата '
                                      'комисия, която не подкрепя доклада. Реално не подкрепяме доклада.'), 'unread')
        self.assertEqual(read_outcome('Предложението се приема. Реално точка 17 отпада от дневния ред.'), 'unread')

    def test_reality_inside_a_speakers_sentence_qualifies_nothing(self):
        self.assertEqual(read_outcome('Предложението не е прието. Колеги, няма реално да подкрепим доклада.'),
                         'failed')

    def test_outcome_across_a_line_break_and_case(self):
        self.assertEqual(read_outcome('Предложението\nсе ПРИЕМА.'), 'passed')


class Declared(unittest.TestCase):
    def test_declared_ballot_resolves_initial_and_surname(self):
        got, notes = declared(
            'Г-н Р. Александров казва, че не е успял да гласува и гласът му да се зачете „За“. Приема се.', SEATS)
        self.assertEqual([(d['name'], d['vote'], d['was']) for d in got], [('Радослав Александров', 'for', None)])
        self.assertEqual(notes, [])
        self.assertIn('казва', got[0]['quote'])

    def test_declared_correction_keeps_what_was_recorded(self):
        got, _ = declared('Г-жа В. Григорова казва, че е гласувала „За“, но гласът й да се зачете „Против“.',
                          ['Ваня Григорова'])
        self.assertEqual((got[0]['vote'], got[0]['was']), ('against', 'for'))

    def test_declared_ambiguous_name_becomes_a_note(self):
        got, notes = declared('Г-н И. Иванов казва, че не е успял да гласува и гласът му да се зачете „За“.',
                              ['Иван Иванов', 'Ивайло Иванов'])
        self.assertEqual((got, len(notes)), ([], 1))

    def test_several_names_in_one_sentence_each_get_the_ballot(self):
        seats = ['Димитър Вучев', 'Драгомир Иванов', 'Димитър Иванов', 'Стефан Ставрев']
        got, notes = declared('Резултат: \'за\' - 10, \'против\' - 5 и \'въздържали се\' - 1. Г-н Д. Вучев, г-н Др. '
                              'Иванов и г-н С. Ставрев казват, че не са успели да гласуват и гласовете им да се '
                              'зачетат „За“. Приема се.', seats)
        self.assertEqual([(d['name'], d['vote']) for d in got],
                         [('Димитър Вучев', 'for'), ('Драгомир Иванов', 'for'), ('Стефан Ставрев', 'for')])
        self.assertEqual(notes, [])

    def test_one_unresolved_name_does_not_stop_the_others(self):
        got, notes = declared('Г-н Р. Александров и г-н Х. Непознат казват, че не са успели да гласуват и '
                              'гласовете им да се зачетат „За“.', SEATS)
        self.assertEqual([d['name'] for d in got], ['Радослав Александров'])
        self.assertEqual(len(notes), 1)
        self.assertIn('Непознат', notes[0])

    def test_two_sentences_with_different_ballots(self):
        got, _ = declared('Г-жа Т. Георгиева и г-н Кр. Гълъбов казват, че не са успели да гласуват и гласовете им '
                          'да се зачетат\n„Против“. Г-жа М. Георгиева и г-жа Гр. Стефанова казват, че не са успели '
                          'да гласуват и гласовете им да се зачетат „За“. Предложението не е прието.',
                          ['Теодора Георгиева', 'Красимир Гълъбов', 'Мария Георгиева', 'Грета Стефанова'])
        self.assertEqual([(d['name'], d['vote']) for d in got],
                         [('Теодора Георгиева', 'against'), ('Красимир Гълъбов', 'against'),
                          ('Мария Георгиева', 'for'), ('Грета Стефанова', 'for')])

    def test_names_broken_over_lines_and_glued_prefix(self):
        seats = ['Благовест Георгиев', 'Лилия Радева', 'Мартин Боршош']
        got, notes = declared('със \'за\' - 49, \'против\' - 0 и \'въздържали се\' - 0. Г-н Бл.\nГеоргиев казва, че '
                              'не е успял да гласува и гласът му да се зачете „За“. Дневният ред се\nприема. '
                              'Резултат: 1 - 2 и 3 - 4. Г-жаЛ. Радеваи г-н М. Боршош казват, че не са успели да '
                              'гласуват и гласовете им да се зачетат „За“.', seats)
        self.assertEqual([d['name'] for d in got], ['Благовест Георгиев', 'Лилия Радева', 'Мартин Боршош'])
        self.assertEqual(notes, [])

    def test_plural_correction_keeps_what_was_recorded(self):
        got, _ = declared('Г-н Р. Александров и г-жа Анна Стойкова казват, че са гласували „Против“, но гласът им '
                          'да се зачете „За“.', SEATS)
        self.assertEqual([(d['vote'], d['was']) for d in got], [('for', 'against')] * 2)

    def test_abstain_and_quote_variants(self):
        seats = ['Екатерина Йорданова']
        for tail, vote in [('„Въздържал се“', 'abstain'), ('„Въздържал се.', 'abstain'), ('„Против.“', 'against'),
                           ('“За“', 'for'), ('„За44', 'for')]:
            got, _ = declared(f'Г-жа Ек. Йорданова казва, че не е успяла да гласува и гласът й да се зачете {tail}',
                              seats)
            self.assertEqual([d['vote'] for d in got], [vote], tail)

    def test_surname_only_or_misspelt_goes_to_notes(self):
        got, notes = declared('Георгиев казва, че не е успял да гласува и гласът му да се зачете „За“.',
                              ['Благовест Георгиев'])
        self.assertEqual((got, len(notes)), ([], 1))

    def test_doctor_title_and_spaced_prefix(self):
        got, notes = declared('Д-р В. Тагарева, г- н Р. Александров казват, че не са успели да гласуват и '
                              'гласовете им да се зачетат „За“.', ['Весела Тагарева', 'Радослав Александров'])
        self.assertEqual([d['name'] for d in got], ['Весела Тагарева', 'Радослав Александров'])
        self.assertEqual(notes, [])

    def test_ballot_in_another_sentence_is_not_the_verbs(self):
        text = ('Г-н Р. Александров казва, че е прав. ' + 'Говори се за друго. ' * 30 +
                'Г-жа Анна Стойкова заявява: гласът ми да се зачете „Против“.')
        self.assertEqual(declared(text, SEATS), ([], []))

    def test_a_word_that_only_starts_with_a_vote_is_no_ballot(self):
        text = 'Г-н Р. Александров казва, че гласът му да се зачете за заседанието.'
        got, notes = declared(text, SEATS)
        self.assertEqual((got, len(notes)), ([], 1))  # nothing is guessed; a person reads the sentence

    def test_a_vote_word_followed_by_more_words_is_no_ballot(self):
        # the ballot is the whole of what is quoted: a closing quote or the sentence's end comes right after it
        for tail in ('„за заседанието“.', 'За заседанието.', '„Против решението“.'):
            got, notes = declared(f'Г-н Р. Александров казва, че гласът му да се зачете {tail}', SEATS)
            self.assertEqual((got, len(notes)), ([], 1), tail)

    def test_ballot_with_one_quote_missing(self):
        got, _ = declared('Г-н Р. Александров казва, че не е успял да гласува и гласът му да се зачете За“.', SEATS)
        self.assertEqual([(d['name'], d['vote']) for d in got], [('Радослав Александров', 'for')])

    def test_feminine_abstain(self):
        got, _ = declared('Г-жа Анна Стойкова казва, че гласът й да се зачете „Въздържала се“.', SEATS)
        self.assertEqual([d['vote'] for d in got], ['abstain'])

    def test_text_without_declarations(self):
        self.assertEqual(declared('Приема се.', SEATS), ([], []))


class Subject(unittest.TestCase):
    def test_subject(self):
        self.assertEqual(clean_subject('предоставяне на имот.\n 83\n'), 'Предоставяне на имот.')
        self.assertIsNone(clean_subject('Госпожа Грети Стефанова - председателстваща заседанието'))

    def test_subject_joins_lines_and_rejects_empty(self):
        self.assertEqual(clean_subject('отпускане на\nсредства'), 'Отпускане на средства')
        self.assertIsNone(clean_subject('  \n'))
        self.assertIsNone(clean_subject('Г-н Х. Петров'))


if __name__ == '__main__':
    unittest.main()
