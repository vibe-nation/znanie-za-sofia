"""Tests of protocol.py: the readers of the protocol text (pages, counts, outcomes, declared ballots)."""

import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from protocol import (clean_subject, declared, item_number, opinion_vote, ordinal, paged_lines,  # noqa: E402
                      printed_page, read_count, read_item, read_outcome, counts_line, read_result, revote_said,
                      three_counts)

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
                       ('l', 1), ('1I', 11)]:
            self.assertEqual(read_count(raw), n, raw)

    def test_a_lone_bar_is_a_one(self):
        # 136 times in the texts a lone "|" stands where the roll call has 1 (2025-12-18-53-6 on the page)
        self.assertEqual(read_count('|'), 1)
        self.assertEqual(read_count(' | '), 1)

    def test_zeros_damaged_by_ocr_stay_zero(self):
        # "(|" 78 times, "(" 158, "(0" 166, "()" 38, ")" 47 and "(0)" 9: all a 0 by the roll call
        for raw in ('(|', '(', '(0', '()', ')', '(0)', 'О', 'O'):
            self.assertEqual(read_count(raw), 0, raw)

    def test_a_bar_among_other_signs_is_unread(self):
        # "||" once (the roll call has 11), "|3" once (no roll call): too few to say what a bar is there
        for raw in ('||', '|3', '4|'):
            self.assertIsNone(read_count(raw), raw)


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

    def test_a_rejection_for_want_of_quorum_is_no_quorum(self):
        # 2025-07-24-43-88: 29 voted, too few for a decision; the chair's words read as a rejection before
        for text in ('Не се приема решение, тъй като няма кворум за това.',
                     'Не се приема решение, тъй като няма кворум.',
                     'Предложението не се приема поради липса на кворум.'):
            self.assertEqual(read_outcome(text), 'no-quorum', text)

    def test_a_rejection_and_quorum_in_different_sentences_stay_apart(self):
        self.assertEqual(read_outcome('Не се приема. Няма кворум.'), 'failed')
        self.assertEqual(read_outcome('Не се приема решение, тъй като няма кворум за това. Приема се.'), 'unread')
        self.assertEqual(read_outcome('Имаме кворум'), 'quorum')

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

    def test_a_negation_the_text_damaged_is_unread(self):
        # The publisher's text layer garbles "Не" at the head of the chairman's sentence ("Ие", "Пе", "Jle", Latin
        # "He", "lie"): no rejection is found, and "се приема" would read as an adoption (2025-02-13-30-59,
        # 2025-01-16-28-22, 2024-04-11-08-50, all printed "Не се приема" on the page). Never guessed to a rejection.
        for text in ('Ие се приема предложението.',
                     'Ие се приема предложението на господин Копаранов, направено в зала.',
                     'Пе се приема становището на водещата Постоянна комисия по местно самоуправление и нормативна '
                     'уредба, която не подкрепя доклада.',
                     'Jle се приема предложението на вносителя, съгласно становището на водещата Постоянната комисия '
                     'по икономика, собственост и дигитална трансформация, която не подкрепя доклада.',
                     'He се приема предложението на вносителя.',
                     'lie се приема предложението на г-н Саад Алуани, направено в зала.',
                     'Г-жа Ек. Йорданова казва, че не е успяла да гласува и гласът й да се зачете „За“. Пе се приема '
                     'предложението на вносителя.',
                     'Г-н Б. Бонев казва, че не е успял да гласува и гласът му да се зачете „За“- Ие се приема.'):
            self.assertEqual(read_outcome(text), 'unread', text)

    def test_adoptions_and_plain_negations_still_read(self):
        # The forms of an adoption in the texts: the verb first, or a noun of more than four letters before it;
        # a short word before "се приема" that begins a sentence is in the texts only "Не" and its garbles (and
        # "Тя", "Те" in speeches, never in a chairman's outcome). "Дневният\nред се приема" and "Точка 6 е
        # приета" have the short word inside the sentence.
        for text, want in (('Приема се.', 'passed'),
                           ('Предложението се приема.', 'passed'),
                           ('Дневният ред се приема с направените изменения.', 'passed'),
                           ('Г-н Р. Александров казва, че не е успял да гласува и гласът му да се зачете „За“. '
                            'Точка 6 е приета.', 'passed'),
                           ('Не се приема.', 'failed'),
                           ('НЕ СЕ ПРИЕМА.', 'failed'),
                           ('Доклад с № СОА24-ВК66-1110/08.02.2024 г. не се приема.', 'failed'),
                           ('Не е прието становището на Транспортна комисия.', 'failed')):
            self.assertEqual(read_outcome(text), want, text)

    def test_reality_after_the_outcome_is_left_to_the_opinion_vote(self):
        # "Реално …" says the motion was the committee's opinion: opinion_vote settles that, and the words of the
        # outcome are read as they are
        for text, want in (('Становището на водещата комисия е прието. Реално докладът е отхвърлен.', 'passed'),
                           ('Становището на водещата комисия е прието. Реално докладът не е приет.', 'passed'),
                           ('Не се приема предложението на вносителя, съгласно становището на водещата комисия, която '
                            'не подкрепя доклада. Реално не подкрепяме доклада.', 'failed')):
            self.assertEqual(read_outcome(text), want, text)

    def test_reality_inside_a_speakers_sentence_qualifies_nothing(self):
        self.assertEqual(read_outcome('Предложението не е прието. Колеги, няма реално да подкрепим доклада.'),
                         'failed')

    def test_outcome_across_a_line_break_and_case(self):
        self.assertEqual(read_outcome('Предложението\nсе ПРИЕМА.'), 'passed')


class OpinionVote(unittest.TestCase):
    """When the leading committee does not support a report, the chairman puts its opinion to the vote: „за“ is then
    a ballot against the report. Read from the chairman's words, the outcome's and the call's, never the counts."""

    def test_the_outcome_names_the_opinion_as_what_was_adopted_or_not(self):
        for text in ('Не се приема становището на водещата Постоянната комисия по икономика, собственост и '
                     'дигитална трансформация, която не подкрепя доклада.',
                     'Не се приема становището на водещата Постоянната комисия по икономика, собственост и '
                     'дигитална трансформация.',
                     'Становището на водещата комисия не се приема.',
                     'Становището на Комисията по икономика не е прието.',
                     'Не е прието становището на Транспортна комисия.',
                     'Становището на водещата комисия е прието.',
                     'Приема се становището на водещата Постоянна комисия по устройство на територията.'):
            self.assertTrue(opinion_vote(text, ''), text)

    def test_the_outcome_names_a_negative_opinion(self):
        for text in ('Не се приема отрицателното становище на водещата Постоянната комисия по устройство на '
                     'територията, архитектура и жилищна политика.',
                     'Негативното становище на водещата комисия не се приема.',
                     'Не се приема негативното становище на Постоянната комисия по международно сътрудничество.'):
            self.assertTrue(opinion_vote(text, ''), text)

    def test_a_rejection_in_line_with_an_opinion_that_does_not_support_the_report(self):
        for text in ('Не се приема предложението на вносителите, съгласно становището на водещата Постоянна комисия '
                     'по финанси и бюджет, която не подкрепя доклада с предложения проект за решение.',
                     'Не се приема предложения нов проект за решение, съгласно становището на водещата Постоянна '
                     'комисия по икономика, собственост и дигитална трансформация, която не подкрепя доклада.'):
            self.assertTrue(opinion_vote(text, ''), text)

    def test_an_outcome_qualified_in_effect(self):
        # session 2024-07-11-15 and 2024-09-26-20: what the ballots meant for the report is said apart
        for text in ('Становището на водещата комисия е прието. Реално не подкрепяме доклада.',
                     'Не се приема предложението на вносителя, съгласно становището на водещата комисия, която не '
                     'подкрепя доклада. Реално не подкрепяме доклада.',
                     'Предложението се приема. Реално точка 17 отпада от дневния ред.'):
            self.assertTrue(opinion_vote(text, ''), text)
        self.assertFalse(opinion_vote('Предложението не е прието. Колеги, няма реално да подкрепим доклада.', ''))

    def test_the_chairman_calls_a_negative_opinion(self):
        # 2025-02-13-30-45, 2025-10-09-49-45, 2024-12-19-26-69, 2025-01-16-28-25: the outcome says only "Не се
        # приема предложението на вносителя, съгласно становището на водещата …"
        rejected = ('Не се приема предложението на вносителя, съгласно становището на водещата Постоянна комисия по '
                    'икономика, собственост и дигитална трансформация.')
        for call in ('Няма заявени изказвания. Гласуваме негативното становище на водещата комисия. За да отхвърлим '
                     'доклада, трябва да подкрепим негативното становище с 31 гласа; в противен случай ще гласуваме '
                     'доклада в оригиналния му вид. Режим на гласуване.',
                     'Колеги, гласуваме становището на водещата комисия, което е отрицателно. Режим на гласуване.',
                     'Водещата комисия не подкрепя доклада, така че гласуваме становището на водещата Комисия по '
                     'икономика. Ако искаме да подкрепим доклада, трябва да не подкрепим становището на водещата '
                     'комисия. Режим на гласуване.',
                     'Гласуваме с негативното становище на водещата комисия. Моля, режим на гласуване.',
                     'Колеги, подлагам на гласуване становището на водещата комисия, която не подкрепя доклада. '
                     'Моля да гласуваме.',
                     'Подлагам на гласуване негативното становище.',
                     'Сега, колеги, гласуваме отново становището на водещата Постоянна комисия по финанси и бюджет, '
                     'която не подкрепя  56 доклада с предложения проект за решение.',
                     'Колеги, гласуваме становището на водещата комисия. Тук, за да подкрепим доклада, трябва да '
                     'отхвърлим становището на водещата комисия.'):
            self.assertTrue(opinion_vote(rejected, call), call)

    def test_a_plain_rejection_is_no_opinion_vote(self):
        self.assertFalse(opinion_vote('Не се приема.', ''))
        self.assertFalse(opinion_vote('Предложението на господин Борис Бонев не се приема.',
                                      'Подлагам на гласуване предложението на господин Бонев.'))
        # 2026-11-05-71-6: the report itself was put to the vote, with the committee's supporting opinion, and fell
        # short of 41 votes; the outcome's "съгласно становището" is of the new draft, not of the rejection
        self.assertFalse(opinion_vote(
            'Не се приема предложения нов проект за решение, съгласно становището на водещата Постоянна комисия по '
            'икономика, собственост и дигитална трансформация.',
            'Гласуваме със становището на Комисията по икономика, която приема новия проект за решение. Тук ни '
            'трябват 41 гласа. Няма заявени изказвания. Режим на гласуване.'))

    def test_an_opinion_the_chairman_calls_in_support_is_the_reports_vote(self):
        # 2026-05-14-61: the committee proposed to change the decision "в подкрепа на самото решение"; "Гласуваме
        # становището на Комисията по финанси. Подкрепяме го." and then "Приема се становището на водещата …"
        adopted = 'Приема се становището на водещата Постоянна комисия по финанси и бюджет.'
        call = ('Водещата комисия предлага да променим решението и решението е в подкрепа на самото решение. Гласуваме '
                'становището на Комисията по финанси. Подкрепяме го. Няма заявени изказвания. Режим на гласуване.')
        self.assertFalse(opinion_vote(adopted, call))
        self.assertFalse(opinion_vote(adopted, 'Гласуваме становището на водещата комисия, която подкрепя доклада.'))
        # words of both kinds after the call leave it an opinion vote: what „за“ meant is then not plain
        self.assertTrue(opinion_vote(adopted, 'Гласуваме становището на водещата комисия, която подкрепя доклада. '
                                              'Комисията по транспорт не подкрепя доклада.'))
        # a negative opinion named in the outcome's own sentence is one, whatever the call
        self.assertTrue(opinion_vote('Не се приема негативното становище на водещата комисия.', call))

    def test_the_last_call_is_the_votes_and_a_call_in_the_future_is_none(self):
        # 2024-06-27-14-34: the opinion was voted under a head the parser does not read ("Гласували: …"), so its call
        # stands in the same stretch of text; the last call puts the report itself
        self.assertFalse(opinion_vote(
            'Не се приема предложението на вносителя.',
            'Колеги, гласуваме първо становището на водещата комисия, което е отрицателно. Гласували: за - 18, '
            'против - 5 и въздържали се - 12. Становището на водещата комисия не е прието. Сега гласуваме доклада в '
            'цялост. Гласуваме доклада в цялост, колеги, в първоначалния му вид. Режим на гласуване.'))
        # "ще гласуваме доклада" and "трябва да гласуваме против" say what is to come, and call nothing
        self.assertTrue(opinion_vote(
            'Не се приема предложението на вносителя, съгласно становището на водещата Постоянна комисия.',
            'Гласуваме негативното становище на водещата комисия. За да отхвърлим доклада, трябва да подкрепим '
            'негативното становище с 31 гласа; в противен случай ще гласуваме доклада в оригиналния му вид. '
            'Ако искаме доклада, трябва да гласуваме против. Режим на гласуване.'))

    def test_a_report_with_the_committees_changes_is_no_opinion_vote(self):
        # "със становището": the report as the committee changed it; an opinion that supports the report, put to
        # the vote with changes, is the report too (2025-06-26-41-33, 2024-07-25-16-80); so is the confirmation of
        # a returned decision whose committee does not support the reasons for returning it (2025-03-13-32-11)
        for outcome, call in (
                ('Приема се докладът със становището на Постоянната комисия по икономика.', ''),
                ('Приема се предложения нов проект за решение, съгласно становището на водещата Постоянна комисия '
                 'по здравеопазване и социална политика.', 'Гласуваме със становището на водещата комисия.'),
                ('Приема се предложението на вносителите, изменено и допълнено от водещата Постоянна комисия по '
                 'образование.', 'Подлагам на гласуване становището на водещата Комисия по образование с '
                                 'направените предложения за изменение от господин Борисов в зала. Режим на гласуване.'),
                ('Не се приема предложението на вносителите, изменено и допълнено от водещата Постоянна комисия по '
                 'икономика.', 'Както казах, гласуваме становището на водещата комисия, която подкрепя доклада. '
                               'Режим на гласуване.'),
                ('Приеме се повторно Решение № 91 по Протокол № 30.', 'Колеги, гласуваме становището на водещата '
                 'комисия, която не подкрепя мотивите за връщането и потвърждава Решение № 91. Гласуваме '
                 'становището на водещата комисия. Режим на гласуване.')):
            self.assertFalse(opinion_vote(outcome, call), outcome)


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

    DAMAGED = 'Г-жа В. 1агарева казва, че не е успяла да гласува и гласът й да се зачете „За“. Приема се.'

    def test_a_damaged_surname_resolves_to_the_one_seat_without_a_ballot(self):
        # 2024-07-25-16-105: the text layer reads "1агарева" for "Тагарева", who has no ballot in the roll call
        seats = ['Ваня Тагарева', 'Радослав Александров']
        got, notes = declared(self.DAMAGED, seats, ['Ваня Тагарева'])
        self.assertEqual([(d['name'], d['vote'], d['was'], d['read']) for d in got],
                         [('Ваня Тагарева', 'for', None, 'Г-жа В. 1агарева')])
        self.assertEqual(notes, [])

    def test_a_name_that_resolves_exactly_carries_no_read(self):
        got, _ = declared('Г-жа В. Тагарева казва, че не е успяла да гласува и гласът й да се зачете „За“.',
                          ['Ваня Тагарева'], ['Ваня Тагарева'])
        self.assertNotIn('read', got[0])

    def test_a_damaged_surname_of_a_seat_with_a_ballot_is_a_note(self):
        got, notes = declared(self.DAMAGED, ['Ваня Тагарева', 'Радослав Александров'], ['Радослав Александров'])
        self.assertEqual((got, len(notes)), ([], 1))

    def test_without_the_seats_without_a_ballot_a_damaged_surname_is_a_note(self):
        got, notes = declared(self.DAMAGED, ['Ваня Тагарева'])
        self.assertEqual((got, len(notes)), ([], 1))

    def test_a_damaged_surname_near_two_seats_is_a_note(self):
        seats = ['Ваня Тагарева', 'Вера Нагарева']
        got, notes = declared(self.DAMAGED, seats, seats)
        self.assertEqual((got, len(notes)), ([], 1))

    def test_a_short_damaged_surname_is_a_note(self):
        # "1онев" is 4 letters once the digit is dropped: too short to rest on one edit
        got, notes = declared('Г-н Б. 1онев казва, че не е успял да гласува и гласът му да се зачете „За“.',
                              ['Борис Бонев'], ['Борис Бонев'])
        self.assertEqual((got, len(notes)), ([], 1))
        got, notes = declared('Г-н Б. Бонеb казва, че не е успял да гласува и гласът му да се зачете „За“.',
                              ['Борис Бонев'], ['Борис Бонев'])  # a Latin "b" is no Cyrillic letter: "боне", 4
        self.assertEqual((got, len(notes)), ([], 1))

    def test_the_length_boundary_of_a_damaged_surname(self):
        # 5 letters as read is too short to rest on one edit; 6 letters is enough
        missed = 'Г-н П. {} казва, че не е успял да гласува и гласът му да се зачете „За“.'
        got, notes = declared(missed.format('Попоб'), ['Петър Попов'], ['Петър Попов'])
        self.assertEqual((got, len(notes)), ([], 1))
        got, notes = declared(missed.format('Петкоб'), ['Петър Петков'], ['Петър Петков'])
        self.assertEqual(([(d['name'], d['read']) for d in got], notes), ([('Петър Петков', 'Г-н П. Петкоб')], []))

    def test_a_correction_with_a_damaged_surname_is_a_note(self):
        got, notes = declared('Г-жа В. 1агарева казва, че е гласувала „За“, но гласът й да се зачете „Против“.',
                              ['Ваня Тагарева'], ['Ваня Тагарева'])
        self.assertEqual((got, len(notes)), ([], 1))

    def test_a_damaged_surname_whose_initial_disagrees_is_a_note(self):
        got, notes = declared(self.DAMAGED.replace('В.', 'К.'), ['Ваня Тагарева'], ['Ваня Тагарева'])
        self.assertEqual((got, len(notes)), ([], 1))

    def test_the_initial_is_checked_behind_a_damaged_title(self):
        # 2024-09-26-20-21: "г-ж Л. Радева", the title cut short; "Л." is still the initial to agree
        text = 'Г-н Б. Бонев и г-ж {} Радева казват, че не са успели да гласуват и гласовете им да се зачетат „За“.'
        seats = ['Борис Бонев', 'Лорита Радева']
        got, notes = declared(text.format('Л.'), seats, seats)
        self.assertEqual([(d['name'], d.get('read')) for d in got],
                         [('Борис Бонев', None), ('Лорита Радева', 'г-ж Л. Радева')])
        got, notes = declared(text.format('К.'), seats, seats)
        self.assertEqual(([d['name'] for d in got], len(notes)), (['Борис Бонев'], 1))

    def test_a_damaged_surname_beside_a_clean_one_in_the_plural(self):
        seats = ['Ваня Тагарева', 'Радослав Александров']
        got, notes = declared('Г-н Р. Александров и г-жа В. 1агарева казват, че не са успели да гласуват и '
                              'гласовете им да се зачетат „За“.', seats, seats)
        self.assertEqual([(d['name'], d.get('read')) for d in got],
                         [('Радослав Александров', None), ('Ваня Тагарева', 'г-жа В. 1агарева')])
        self.assertEqual(notes, [])

    def test_text_without_declarations(self):
        self.assertEqual(declared('Приема се.', SEATS), ([], []))


class Result(unittest.TestCase):
    def test_a_clean_result_line(self):
        got = read_result("x Резултат от гласуването: 'за' - 2, 'против' - 1 и 'въздържали се' - 0. Приема се.")
        self.assertEqual((got['start'], got['head'], got['counts'], got['rest']),
                         (2, 'Резултат от гласуването:', ('2', '1', '0'), 'Приема се.'))

    def test_look_alikes_are_kept_for_read_count(self):
        got = read_result('Общинският съвет гласува и със за - 40, против - Зи "въздържали се" - 9. Приема се')
        self.assertEqual(got['counts'], ('40', 'З', '9'))

    def test_a_count_that_is_no_number_leaves_it_unread_and_the_line_a_result(self):
        # protocol № 66, p.81: OCR reads the "1" against as "Г"
        got = read_result('Оспорено гласуване: за" - 30, против" - Г и въздържали се - 1. Не се приема')
        self.assertEqual((got['head'], got['counts'], got['rest']),
                         ('Оспорено гласуване:', ('30', '', '1'), 'Не се приема'))
        self.assertEqual([read_count(c) for c in got['counts']], [30, None, 1])

    def test_a_count_glued_to_its_word_or_cut_off_is_unread(self):
        got = read_result("Общинският съвет гласува и със 'за' - 52, 'против' - 0 и 'въздържали се111")
        self.assertEqual((got['counts'], got['rest']), (('52', '0', ''), ''))
        got = read_result("Общинският съвет гласува и със 'за' - 33, 'против' - 13 и 'въздържали се")
        self.assertEqual((got['counts'], got['rest']), (('33', '13', ''), ''))

    def test_a_count_without_its_dash_is_unread(self):
        # 2025-01-30-29 p.12: "'въздържали се' 1." The figure may well be 1, but the line is not as printed
        # elsewhere, and a count is read only in the form the strict reading knows
        got = read_result("Резултат от гласуването: 'за' - 46, 'против' - 0 и 'въздържали се' 1. Дневният ред")
        self.assertEqual((got['counts'], got['rest']), (('46', '0', ''), 'Дневният ред'))
        got = read_result("Резултат от гласуването: 'за' - 44, 'против' 0 и въздържали се - 3. Приема се")
        self.assertEqual(got['counts'], ('44', '', '3'))

    def test_two_plain_variants_of_the_head(self):
        got = read_result("Резултат от прегласуването: 'за' - 27, 'против' - 18 и 'въздържали се' - 0. Приема се")
        self.assertEqual((got['head'], got['counts'], got['rest']),
                         ('Резултат от прегласуването:', ('27', '18', '0'), 'Приема се'))
        got = read_result("Резултат от гласуването, за - 45, против' - 0 и 'въздържали се' — 1. Разискванията се")
        self.assertEqual((got['counts'], got['rest']), (('45', '0', '1'), 'Разискванията се'))

    def test_lines_that_are_no_result(self):
        for line in ('Резултат от гласуването ще обявя след малко.',
                     "Резултат от гласуването: 'за' - 27, с гласа на г-н Румен Александров, който се",
                     'на Столичен общински съвет, защото е ясен точният резултат от гласуването. Така че',
                     'Общинският съвет гласува и със',
                     "Гласували: 'за' - 30, 'против' -17 и 'въздържали се’ - 0.",
                     "^зултатТт гласуването: 'за'-22, 'против'-21 и 'въздържалисе'-15."):
            self.assertIsNone(read_result(line), line)


class Revote(unittest.TestCase):
    def test_the_chairs_words_for_a_revote(self):
        for text in ('Прегласуване:', 'Господин Цветомир Петров - председател на СОС: Прегласуване, колеги.',
                     'Прегласуваме, колеги. Режим на гласуване.', 'Колеги, режим на прегласуване.'):
            self.assertTrue(revote_said(text), text)

    def test_other_words_are_no_revote(self):
        for text in ('Окончателно гласуване:', 'Режим на гласуване.', 'няма да предлагам да прегласуваме'):
            self.assertFalse(revote_said(text), text)

    def test_a_returned_act_voted_again_is_no_revote(self):
        # 2024-03-28-07: the report the mayor returned is put to a new vote; the vote before it, on a proposal,
        # was not taken again. A call in the same breath is the same new vote.
        self.assertFalse(revote_said('Колеги, други предложения има ли? Подлагам на прегласуване доклада, както е '
                                     'върнат в цялост. Прегласуване искат колегите.'))
        self.assertFalse(revote_said('Прегласуваме върнатото решение.'))
        self.assertTrue(revote_said('Прегласуване, колеги.'))

    def test_three_counts_with_figures_under_any_head(self):
        self.assertTrue(three_counts("Гласували: 'за' - 30, 'против' -17 и 'въздържали се’ - 0. Г-жа В. Тагарева"))
        self.assertTrue(three_counts("и със 'за' - 21, 'против' - 23 и 'въздържа.™ се’ - 7"))
        self.assertFalse(three_counts("Гласували: 'за' - 30, 'против' -Ни 'въздържали се' - 9."))
        self.assertFalse(three_counts("Колеги, гласуваме за точка 5, против кой е?"))

    def test_a_quorum_checked_again_is_no_revote(self):
        for text in ('Прегласуване на кворума. Присъстват 38 от общо 61.', 'Прегласуваме кворума:'):
            self.assertFalse(revote_said(text), text)

    def test_counts_under_any_head(self):
        # results the parser does not start a vote at: they still end the vote before
        for line in ("Гласували: 'за' - 30, 'против' -17 и 'въздържали се’ - 0. Г-жа В. Тагарева казва",
                     "^зултатТт гласуването: 'за'-22, 'против'-21 и 'въздържалисе'-15. Г-н Пр. Прашков",
                     "Резултат от прегласуването: 'за' - 27, 'против' - 18 и 'въздържали се' - 0.",
                     "Оспорено гласуване: за\" - 30, против\" - Г и въздържали се - 1. Не се приема"):
            self.assertTrue(counts_line(line), line)
        for line in ('За                  30', 'Против              17', 'Обявявам край на гласуването:',
                     'Колеги, гласуваме за - против кой е?'):
            self.assertFalse(counts_line(line), line)


class Subject(unittest.TestCase):
    def test_subject(self):
        self.assertEqual(clean_subject('предоставяне на имот.\n 83\n'), 'Предоставяне на имот.')
        self.assertIsNone(clean_subject('Госпожа Грети Стефанова - председателстваща заседанието'))

    def test_subject_joins_lines_and_rejects_empty(self):
        self.assertEqual(clean_subject('отпускане на\nсредства'), 'Отпускане на средства')
        self.assertIsNone(clean_subject('  \n'))
        self.assertIsNone(clean_subject('Г-н Х. Петров'))



class Ordinal(unittest.TestCase):
    def test_ordinals_in_words(self):
        for words, n in [('първа', 1), ('единадесета', 11), ('деветнадесета', 19), ('двадесета', 20),
                         ('двадесет и първа', 21), ('деветдесет и девета', 99), ('стотна', 100), ('сто и първа', 101),
                         ('сто и десета', 110), ('сто двадесет и първа', 121), ('сто и двадесет и трета', 123),
                         ('сто', 100),
                         ('сто и тринадесета', 113), ('нулева', 0)]:
            self.assertEqual(ordinal(words), n, words)

    def test_case_and_spaces_do_not_matter(self):
        self.assertEqual(ordinal(' Двадесет  и Пета '), 25)
        self.assertEqual(ordinal('Десета'), 10)

    def test_words_that_are_no_ordinal_give_none(self):
        for words in ('', 'двадесет', 'двадесет първа', 'двадесет и', 'и първа', 'първа и втора', 'двадесет и десета',
                      'десет и първа', 'сто и сто', 'първа, подточка първа', '5-та допълнителна', 'двадесет и шеста.',
                      'дваддесета', 'край', 'Доклад'):
            self.assertIsNone(ordinal(words), words)


class ReadItem(unittest.TestCase):
    def test_a_clean_heading(self):
        self.assertEqual(read_item('Точка 20 (двадесета)'), (20, 20, 'двадесета'))
        self.assertEqual(read_item('  Точка 113 (сто и тринадесета)  '), (113, 113, 'сто и тринадесета'))
        self.assertEqual(read_item('Точка 0 (нулева)'), (0, 0, 'нулева'))

    def test_digits_and_words_that_disagree_are_both_given(self):
        # 2025-12-18-53 p.69, OCR: the page has "Точка 20 (двадесета)"; 2024-06-27-14, a text layer: point 17
        self.assertEqual(read_item('Точка 21) (двадесета)'), (21, 20, 'двадесета'))
        self.assertEqual(read_item('Точка 17 (Десета)'), (17, 10, 'Десета'))

    def test_stray_signs_after_the_digits(self):
        self.assertEqual(read_item('Точка 20) (двадесета)'), (20, 20, 'двадесета'))
        self.assertEqual(read_item('Точка 35. (тридесет и пета)'), (35, 35, 'тридесет и пета'))
        self.assertEqual(read_item('Точка 3 {трета)'), (3, 3, 'трета'))

    def test_what_is_not_read_is_none(self):
        self.assertEqual(read_item('Точка 35 (тридесет и пзта)'), (35, None, 'тридесет и пзта'))
        self.assertEqual(read_item('Точка 7 (Доклад)'), (7, None, 'Доклад'))
        self.assertEqual(read_item('Точка 2О (двадесета)'), (None, 20, 'двадесета'))
        self.assertEqual(read_item('Точка 2О (двадссета)'), (None, None, 'двадссета'))

    def test_a_lost_opening_bracket_is_read_only_through_the_words(self):
        # "Точка 10 Десета)" (2024-09-26-20), "Точка 7 седма)", "Точка 13 тринадесета)"
        self.assertEqual(read_item('Точка 10 Десета)'), (10, 10, 'Десета'))
        self.assertEqual(read_item('Точка 13 тринадесета)'), (13, 13, 'тринадесета'))
        self.assertIsNone(read_item('Точка 10 от дневния ред)'))

    def test_a_damaged_head_word_only_when_digits_and_words_agree(self):
        # "Тока 54 (петдесет и четвърта)" (2025-10-23-50)
        self.assertEqual(read_item('Тока 54 (петдесет и четвърта)'), (54, 54, 'петдесет и четвърта'))
        self.assertIsNone(read_item('Тока 53 (петдесет и четвърта)'))
        self.assertIsNone(read_item('Тока 54 (Доклад)'))
        self.assertIsNone(read_item('Тачки 54 (петдесет и четвърта)'))

    def test_lines_of_speech_and_of_draft_decisions_are_no_heading(self):
        for line in ('Точка 5 от дневния ред беше отложена (до следващото заседание)',
                     'Точка 5 от дневния ред…', 'Точка 2. от проекта за решение да придобие следното съдържание:',
                     'Точка 52(1 допълн.) от проекта за дневен ред, да стане съответно точка 2 след клетвата',
                     'Точка II (втора) да придобие следното съдържание: „Възлага на Кмета на Столична',
                     'Точка II (втора)', 'Точка П. да придобие следното съдържание:', 'Точката е направена (така)',
                     'Точка 25 става първа.', 'Точка 10 (десета) от проекта за решение да отпадне.', 'Точка 10', ''):
            self.assertIsNone(read_item(line), line)

    def test_a_sub_point_is_no_point_of_its_own(self):
        # 2026-08-20-67: "Точка 1.1 (първа, подточка първа)" stands under "Точка 1 (първа)", whose votes they are
        self.assertIsNone(read_item('Точка 1.1 (първа, подточка първа)'))


class ItemNumber(unittest.TestCase):
    def test_digits_and_words_that_agree(self):
        self.assertEqual(item_number(20, 20, 19), 20)
        # the sequence is not asked: a point taken out of order that reads cleanly is right as it reads
        self.assertEqual(item_number(40, 40, 12), 40)
        self.assertEqual(item_number(20, 20, None), 20)

    def test_only_the_digits(self):
        self.assertEqual(item_number(35, None, 3), 35)

    def test_only_the_words(self):
        self.assertEqual(item_number(None, 20, 3), 20)

    def test_neither(self):
        self.assertIsNone(item_number(None, None, 19))

    def test_a_disagreement_the_digits_settle_by_continuing_the_sequence(self):
        # "Точка 17 (Десета)" after point 16 (2024-06-27-14)
        self.assertEqual(item_number(17, 10, 16), 17)

    def test_a_disagreement_the_words_settle_by_continuing_the_sequence(self):
        # "Точка 21) (двадесета)" after point 19 (2025-12-18-53 p.69)
        self.assertEqual(item_number(21, 20, 19), 20)

    def test_a_disagreement_neither_continues_is_unknown(self):
        self.assertIsNone(item_number(21, 20, 25))

    def test_a_disagreement_with_no_heading_before_is_unknown(self):
        self.assertIsNone(item_number(21, 20, None))

if __name__ == '__main__':
    unittest.main()
