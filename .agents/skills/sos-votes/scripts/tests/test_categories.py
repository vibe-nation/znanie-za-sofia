"""Tests of categories.py: the heading of an agenda point, who submitted its report, and what the point is about.

Every line is a protocol's own, as its text has it (the OCR's slips included), shortened where it is long."""

import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from categories import act, companies, districts, headings, subjects, submitters, tags, tree  # noqa: E402

SEATS = {name: name for name in (
    'Ваня Тагарева', 'Антон Койчев', 'Димитър Петров', 'Росица Николова', 'Иван Таков', 'Цветомир Петров',
    'Николай Велчев', 'Цветелина Симеонова-Заркин', 'Мирослав Боршош')}
# groups.json's alias: the roll call has him by his father's name, the reports by his family name.
SEATS['Драгомир Иванов'] = 'Драгомир Драгомиров'


class Headings(unittest.TestCase):
    def test_heading_stops_at_the_committees(self):
        # 2025-10-23-50
        text = '\n'.join([
            'Точка 20 (двадесета)', '', 'СО423-ВКб6-8983/16.10.2025 г.', '',
            'Доклад вхЖ СОА25-ВК66-8983/16.10.2025 г. от д-р Ваня Тагарева и д-р Антон',
            'Койчев - общински съветници, относно осигуряване на капиталови трансфери на',
            'общински лечебни заведения.', '',
            'Постоянната комисия по здравеопазване, като водеща, подкрепя доклада.',
            'Г-н ЦВЕТОМИР ПЕТРОВ: Относно доклада, колеги?'])
        self.assertEqual(headings(text), {20: (
            'СО423-ВКб6-8983/16.10.2025 г. Доклад вхЖ СОА25-ВК66-8983/16.10.2025 г. от д-р Ваня Тагарева и д-р Антон '
            'Койчев - общински съветници, относно осигуряване на капиталови трансфери на общински лечебни заведения.')})

    def test_a_point_come_back_to_keeps_its_first_heading_with_a_report(self):
        text = '\n'.join([
            'Точка 3 (трета)', 'Г-н ЦВЕТОМИР ПЕТРОВ: Отлагаме я.',
            'Точка 4 (четвърта)', 'Доклад № 1 от г-н Иван Таков - общински съветник, относно бюджета.',
            'Точка 3 (трета)', 'Доклад № 2 от г-н Антон Койчев - общински съветник, относно наредба.',
            'Точка 3 (трета)', 'Доклад № 3 от г-жа Росица Николова - общински съветник, относно друго.'])
        found = headings(text)
        self.assertIn('Антон Койчев', found[3])
        self.assertIn('Иван Таков', found[4])

    def test_a_heading_of_unknown_number_is_no_point(self):
        # digits and words disagree and neither continues the heading before
        text = '\n'.join(['Точка 5 (пета)', 'Доклад № 1, относно едно.', 'Точка 9 (дванадесета)',
                          'Доклад № 2, относно друго.'])
        self.assertEqual(list(headings(text)), [5])


class Submitters(unittest.TestCase):
    def test_councillors_by_name(self):
        heading = ('Доклад вхЖ СОА25-ВК66-8983/16.10.2025 г. от д-р Ваня Тагарева и д-р Антон Койчев - общински '
                   'съветници, относно осигуряване на капиталови трансфери')
        self.assertEqual(submitters(heading, SEATS), [('councillor', 'Ваня Тагарева'), ('councillor', 'Антон Койчев')])

    def test_the_office_is_of_the_segment_the_name_stands_in(self):
        # 2026-07-09-65: the mayor of the district has a namesake on the council
        heading = ('Доклад вх.№ СОА26-ВК08-9121/18.06.2026 г. от г-н Димитър Петров - кмет на район „Красна поляна“, '
                   'г-жа Росица Николова - общински съветник, относно продажба')
        self.assertEqual(submitters(heading, SEATS), [('district', 'krasna-polyana'), ('councillor', 'Росица Николова')])

    def test_a_question_is_not_from_whom_it_is_to(self):
        heading = ('Питане вх.№ СОА24-ВК66-1/08.02.2024 г. от г-н Иван Таков - общински съветник до кмета на Столична '
                   'община - Васил Терзиев, относно ремонта')
        self.assertEqual(submitters(heading, SEATS), [('councillor', 'Иван Таков')])

    def test_the_mayor_in_cyrillic_and_in_latin(self):
        for office in ('кмет на СО', 'кмет на CO', 'кмет на Столична община'):
            heading = f'Доклад № 1/08.02.2024 г. от г-н Васил Терзиев - {office}, относно бюджета'
            self.assertEqual(submitters(heading, SEATS), [('mayor', None)], office)

    def test_a_deputy_mayor_is_not_the_mayor(self):
        for office in ('зам.-кмет на CO', 'зам.- кмет на СО', 'заместник-кмет на Столична община', 'зам. кмет на СО'):
            heading = f'Доклад № 1/08.02.2024 г. от г-жа Надежда Бобчева - {office}, относно бюджета'
            self.assertEqual(submitters(heading, SEATS), [('deputy', None)], office)

    def test_the_chief_architect(self):
        for office in ('гл. архитект на CO', 'вр.и.д. главен архитект на CO', 'Главен архитект на Столична община'):
            heading = f'Доклад № 1/08.02.2024 г. от арх. Богдана Панайотова - {office}, относно ПУП'
            self.assertEqual(submitters(heading, SEATS), [('architect', None)], office)

    def test_a_district_mayor_written_with_the_municipality_before_the_district(self):
        heading = 'Доклад № 1 от г-жа Евгения Алексиева - кмет на CO - район „Панчарево“, относно имот'
        self.assertEqual(submitters(heading, SEATS), [('district', 'pancharevo')])

    def test_a_district_that_does_not_read_is_still_a_district_mayor(self):
        heading = 'Доклад № 1 от г-н Иван Иванов - кмет на район „Хххх“, относно имот'
        self.assertEqual(submitters(heading, SEATS), [('district', None)])

    def test_the_chair_of_the_council_is_a_councillor(self):
        heading = ('Доклад вх.№ СОА24-ВК66-7829/10.09.2024 г. от г-н Цветомир Петров - председател на СОС, г-жа Росица '
                   'Николова, г-н Николай Велчев - общински съветници, относно правилника')
        self.assertEqual(submitters(heading, SEATS), [('councillor', 'Цветомир Петров'),
                                                      ('councillor', 'Росица Николова'),
                                                      ('councillor', 'Николай Велчев')])

    def test_several_offices_in_one_line(self):
        heading = ('Доклад № 1 от г-н Васил Терзиев - кмет на СО, г-н Иван Василев - зам.-кмет на CO и г-жа '
                   'Цветелина Симеонова-Заркин - общински съветник, относно бюджета')
        self.assertEqual(submitters(heading, SEATS),
                         [('mayor', None), ('deputy', None), ('councillor', 'Цветелина Симеонова-Заркин')])

    def test_a_councillor_whose_name_is_no_seat_is_a_councillor_without_a_name(self):
        heading = 'Доклад № 1 от г-н Петър 1етров - общински съветник, относно наредба'
        self.assertEqual(submitters(heading, SEATS), [('councillor', None)])
        self.assertEqual(submitters('Доклад № 1 от група общински съветници, относно наредба', SEATS),
                         [('councillor', None)])

    def test_a_name_after_the_district_is_not_the_district(self):
        # 2024-07-25-16
        heading = ('Доклад СОА24-ВК66-4967/07.06.2024 г. от г-н Ясен Русев - кмет на район „Искър“ и г-жа Цветелина '
                   'Симеонова-Заркин - общински съветник, относно имот')
        self.assertEqual(submitters(heading, SEATS),
                         [('district', 'iskar'), ('councillor', 'Цветелина Симеонова-Заркин')])

    def test_the_offices_as_ocr_damages_them(self):
        # 2026-04-30-60, 2026-06-25-64, 2024-07-25-16, 2025-11-27-52, 2025-10-09-49
        for office, expected in (('кмег на район „Гриадица“', ('district', 'triaditsa')),
                                 ('кмет н район „Панчарево“', ('district', 'pancharevo')),
                                 ('кмет „а район „Надежда“', ('district', 'nadezhda')),
                                 ('кмет па район „Панчарево“', ('district', 'pancharevo')),
                                 ('кмет а район „Нови Искър“', ('district', 'novi-iskar')),
                                 ('зам.-кмег на CO', ('deputy', None)),
                                 ('председател иа СОС', ('councillor', None))):
            heading = f'Доклад вх.Ж СОА26-ВК08-5543/08.04.2026 г. от г-н Иван Иванов - {office}, относно имот'
            self.assertEqual(submitters(heading, SEATS), [expected], office)

    def test_a_councillor_by_the_other_form_of_their_name(self):
        heading = ('Доклад вх.№ СОА24-ВК08-14641/16.10.2024 г. от г-жа Лилия Донкова - кмет на район „Кремиковци“, '
                   'г-н Драгомир Иванов - общински съветник, относно имот')
        self.assertEqual(submitters(heading, SEATS),
                         [('district', 'kremikovtsi'), ('councillor', 'Драгомир Драгомиров')])

    def test_the_chair_of_a_committee_is_a_councillor_and_the_secretary_another_office(self):
        # 2024-09-12-18
        heading = ('Доклад № 1 от г-н Цветомир Петров - председател на СОС, г-н Мирослав Боршош - председател на '
                   'Постоянната комисия по образование, култура, наука и културно многообразие и г-жа Адриана '
                   'Попова - вр.и.д. секретар на CO, относно програма')
        self.assertEqual(submitters(heading, SEATS), [('councillor', 'Цветомир Петров'),
                                                      ('councillor', 'Мирослав Боршош'), ('other', None)])

    def test_another_office(self):
        heading = 'Доклад № 1 от г-жа Мария Иванова - изпълнителен директор на СОАПИ, относно приватизация'
        self.assertEqual(submitters(heading, SEATS), [('other', None)])

    def test_a_name_without_an_office_is_nobody(self):
        # the office is what tells a councillor from a namesake: a bare name is not taken for one
        heading = 'Доклад № 1 от г-н Димитър Петров, относно имот'
        self.assertEqual(submitters(heading, SEATS), [])

    def test_no_submitter_and_no_report(self):
        self.assertEqual(submitters('Доклад вх.№ СОА24-ВК66-11317/19.12.2024 г. относно бюджета', SEATS), [])
        self.assertIsNone(submitters('Устно предложение за избор на заместник-председател', SEATS))

    def test_the_subject_names_no_submitter(self):
        heading = ('Доклад № 1 от г-н Иван Таков - общински съветник, относно доклад на кмета на район „Банкя“ и '
                   'на г-н Антон Койчев - общински съветник')
        self.assertEqual(submitters(heading, SEATS), [('councillor', 'Иван Таков')])


class Districts(unittest.TestCase):
    def test_the_district_after_the_word(self):
        self.assertEqual(districts('Именуване на безименна улица в с. Лозен - район „Панчарево“ - Столична община'),
                         {'pancharevo'})
        self.assertEqual(districts('находящи се в CO - район “Младост” за справяне с проблема'), {'mladost'})
        self.assertEqual(districts('м. „Подлозище“, район Овча купел , Столична община'), {'ovcha-kupel'})

    def test_two_districts(self):
        subject = ('Предоставяне на имоти от общинския поземлен фонд на територията на район „Искър“ и район '
                   '„Младост“')
        self.assertEqual(districts(subject), {'iskar', 'mladost'})
        self.assertEqual(districts('в районите „Люлин“, „Красно село“ и „Подуяне“. Втора част'),
                         {'lyulin', 'krasno-selo', 'poduyane'})

    def test_iskar_is_not_novi_iskar(self):
        self.assertEqual(districts('с. Войняговци, район „Нови Искър“'), {'novi-iskar'})
        self.assertEqual(districts('с. Бусманци, СО-район „Искър“'), {'iskar'})

    def test_a_name_one_letter_from_exactly_one_district(self):
        self.assertEqual(districts('кв. 9, район „Гриадица“'), {'triaditsa'})
        self.assertEqual(districts('кв. 9, район „Надеада“'), {'nadezhda'})
        # a letter more is no single slip, and a short name one letter off could be anything
        self.assertEqual(districts('район „ЙИскър“'), set())
        self.assertEqual(districts('район „Люлиц“'), set())

    def test_a_place_named_as_a_district_without_the_word_is_none(self):
        self.assertEqual(districts('кв. 18, м. „ж.к. Люлин - 6 м.р.“'), set())
        self.assertEqual(districts('районните администрации на Столична община'), set())


MUNICIPAL = [
    {'id': 'mobilnost', 'label': 'Център за градска мобилност',
     'names': [{'name': '„Център за градска мобилност“ ЕООД'}, {'name': '„Център за градска мобилност“ ЕАД'}]},
    {'id': 'vik', 'label': 'ВиК – София', 'names': [{'name': '„Водоснабдяване и канализация – София“ ЕАД'}]},
    {'id': 'toplofikacia', 'label': 'Топлофикация София', 'names': [{'name': '„Топлофикация София“ ЕАД'}]},
    {'id': 'pazari-sever', 'label': 'Пазари Север', 'names': [{'name': '„Пазари Север“ ЕАД'}]},
]


class Companies(unittest.TestCase):
    def test_a_municipal_company_by_its_name(self):
        self.assertEqual(companies('Даване на съгласие на „Център за градска мобилност“ ЕАД да сключи договор',
                                   MUNICIPAL), {'druzhestvo-obshtinski-mobilnost'})
        self.assertEqual(companies('Утвърждаване на Бизнес план на „Топлофикация - София” ЕАД за 2025 година',
                                   MUNICIPAL), {'druzhestvo-obshtinski-toplofikacia'})

    def test_the_legal_form_as_ocr_reads_it_only_after_a_name(self):
        self.assertEqual(companies('Даване на съгласие на „Пазари Север“ КАД, за реализиране', MUNICIPAL),
                         {'druzhestvo-obshtinski-pazari-sever'})
        self.assertEqual(companies('УПИ П-СГО-Администрация“, УПИ ГУ-КАД', MUNICIPAL), set())

    def test_hospitals_and_clinics_by_their_kind(self):
        self.assertEqual(companies('Даване разрешение на „Диагностично - консултативен център XI - София“ ЕООД да '
                                   'проведе конкурс', MUNICIPAL), {'druzhestvo-lechebni-dkts'})
        self.assertEqual(companies('Прекратяване на „Четвърта МБАЛ - София” ЕАД без ликвидация, чрез вливане във '
                                   '„Втора МБАЛ - София” ЕАД', MUNICIPAL), {'druzhestvo-lechebni-bolnitsi'})
        self.assertEqual(companies('ликвидация на „Медицински център 1-Банкя“ ЕООД', MUNICIPAL),
                         {'druzhestvo-lechebni-tsentrove'})

    def test_the_nearest_name_is_whose_form_it_is(self):
        subject = ('Даване на мандат на представителя на „Водоснабдяване и канализация” ЕАД в редовното Общо '
                   'събрание на акционерите на „Софийска вода” АД')
        self.assertEqual(companies(subject, MUNICIPAL),
                         {'druzhestvo-obshtinski-vik', 'druzhestvo-drugi-sofiyska-voda'})

    def test_any_other_company(self):
        self.assertEqual(companies('Споразумение за партньорство с „А1 БЪЛГАРИЯ" ЕАД', MUNICIPAL), {'druzhestvo-drugi'})
        self.assertEqual(companies('право на строеж в полза на „Клектроразпределителни мрежи Запад“ ЕАД', MUNICIPAL),
                         {'druzhestvo-drugi-erm-zapad'})

    def test_words_of_a_name_without_a_legal_form_are_no_company(self):
        self.assertEqual(companies('ремонт на водоснабдяване и канализация на ул. „Витоша“', MUNICIPAL), set())
        self.assertEqual(companies(None, MUNICIPAL), set())


class Acts(unittest.TestCase):
    def test_a_node_by_the_opening_words(self):
        for subject, node in (
                ('Даване на съгласие за увеличаване на капитала на „Втора МБАЛ - София“ ЕАД', 'vid-saglasie'),
                ('Даване разрешение на „ДКЦ XI - София“ ЕООД да проведе конкурс', 'vid-saglasie'),
                ('Одобряване на проект за ПУП-Парцеларен план по чл. 110, ал. 1, т. 5 от ЗУТ', 'vid-odobryavane'),
                ('Приемане на Наредба за изменение и допълнение на Наредбата за общинските жилища', 'vid-priemane'),
                ('Изменение на Решение № 169 по Протокол № 9 от 25.04.2024 г. на Столичен общински съвет',
                 'vid-izmenenie'),
                ('Промяна в „НАРЕДБА за определяне и администриране на местни такси и цени на услуги“',
                 'vid-izmenenie'),
                ('Откриване на процедура за провеждане на публично оповестен конкурс', 'vid-protsedura'),
                ('Прекратяване на административно производство по одобряване на ПУП', 'vid-protsedura'),
                ('Осигуряване на средства за належащ ремонт на покрива на Народно читалище', 'vid-sredstva'),
                ('Спешно и неотложно отпускане на финансови средства на СО-район „Панчарево“', 'vid-sredstva'),
                ('Предоставяне на средства от бюджета на Столична община на Българска федерация Баскетбол',
                 'vid-sredstva'),
                ('Продажба на имот - частна общинска собственост, на собственик на законно построена сграда',
                 'vid-imot'),
                ('Предоставяне безвъзмездно за управление на 148 ОУ „Професор доктор Любомир Милетич”', 'vid-imot'),
                ('Промяна на предназначение на общинско жилище в район „Кремиковци“', 'vid-imot'),
                ('Именуване на безименна улица в с. Лозен - район „Панчарево“', 'vid-imenuvane'),
                ('Предложение за поставяне на барелеф на арх. Наум Торбов', 'vid-imenuvane'),
                ('Избор на заместник-председател на Столичния общински съвет', 'vid-izbor'),
                ('Промени в поименния състав на постоянните комисии на Столичния общински съвет', 'vid-izbor'),
                ('Създаване на работна група за анализ и изменения на нормативната уредба', 'vid-sazdavane'),
                ('Кандидатстване на Столична община с проектно предложение', 'vid-kandidatstvane'),
                ('Стратегическа визия за сигурност на Столична община 2024-2030 г', 'vid-drugo')):
            self.assertEqual(act(subject, 5), node, subject)

    def test_letting_off_a_payment_frees_nobody_of_an_office(self):
        self.assertEqual(act('Освобождаване на „Спасов Ленд София“ ЕООД от задължението за плащане на цена', 5),
                         'vid-drugo')
        self.assertEqual(act('Освобождаване на управителя на „Софинвест“ ЕАД', 5), 'vid-izbor')

    def test_the_agenda_and_a_point_without_a_subject_have_none(self):
        self.assertIsNone(act('Дневен ред и процедурни въпроси', 0))
        self.assertIsNone(act(None, 5))


class Subjects(unittest.TestCase):
    def test_a_sale_of_municipal_property(self):
        subject = ('Продажба на имот - частна общинска собственост, на собственик на законно построена в него '
                   'сграда, находящ се на бул. „Цар Борис III“ № 195, по реда на чл. 35, ал. 3 от ЗОС')
        self.assertEqual(subjects(subject, 36), {'predmet-imoti-prodazhba'})

    def test_a_point_in_several_branches(self):
        subject = ('Даване разрешение на „Диагностично - консултативен център XI - София“ ЕООД да проведе конкурс '
                   'и да сключи договор за наем на помещения, находящи се в сградата на лечебното заведение')
        self.assertEqual(subjects(subject, 8),
                         {'predmet-imoti-naem', 'predmet-zdraveopazvane', 'predmet-dogovori-sporazumenia'})

    def test_the_branch_itself_where_no_child_matches(self):
        self.assertEqual(subjects('Предприемане на действия за запазване на правото на собственост върху имот', 5),
                         {'predmet-imoti'})

    def test_a_word_inside_another_is_not_it(self):
        # „транспорт“ holds „спорт“, „паркиране“ holds „парк“
        self.assertEqual(subjects('Подобряване на транспортното обслужване в ж.к. Малинова долина', 5),
                         {'predmet-transport'})
        self.assertEqual(subjects('Въвеждане на зона за платено паркиране в кв. „Лозенец“', 5),
                         {'predmet-transport-parkirane'})

    def test_a_place_named_after_a_park_is_no_park(self):
        subject = 'Именуване на безименна улица на територията на CO район „Триадица“, м. „Южен парк 4 част“'
        self.assertEqual(subjects(subject, 5), {'predmet-imenuvane'})
        self.assertIn('predmet-okolna-sreda', subjects('Именуване на парк в район „Младост“', 5))

    def test_a_monument_of_culture_is_a_building_not_culture(self):
        subject = 'Продажба на сграда - паметник на културата от национално значение'
        self.assertEqual(subjects(subject, 5), {'predmet-imoti-prodazhba'})

    def test_a_flat_moved_out_of_the_fund_for_sales_is_not_sold(self):
        # 2026-07-23-66
        subject = ('Промяна на предназначението на общинско жилище от фонд „Продажби“ на Столична община в жилище '
                   'от фонд „Настаняване под наем на граждани с установени жилищни нужди“')
        found = subjects(subject, 52)
        self.assertNotIn('predmet-imoti-prodazhba', found)
        self.assertIn('predmet-imoti-zhilishta', found)

    def test_only_the_head_of_a_long_subject_is_read(self):
        subject = 'Одобряване на проект за подробен устройствен план ' + 'за УПИ I, ' * 30 + 'за детска градина'
        self.assertEqual(subjects(subject, 5), {'predmet-ustroystvo-pup'})

    def test_an_abbreviation_is_read_as_written(self):
        self.assertIn('predmet-obrazovanie', subjects('Спешен ремонт на покрива на 148 ОУ „Любомир Милетич“', 5))
        self.assertNotIn('predmet-obrazovanie', subjects('Ремонт на покрива на су „Х“', 5))

    def test_an_amendment_that_names_no_matter_has_no_subject(self):
        self.assertEqual(subjects('Изменение на Решение № 169 по Протокол № 9 от 25.04.2024 г. на Столичен общински '
                                  'съвет', 5), set())
        self.assertEqual(subjects(None, 5), set())

    def test_the_agenda_is_procedure_and_nothing_else(self):
        self.assertEqual(subjects('Дневен ред и процедурни въпроси', 0), {'predmet-protsedurni'})


class Tags(unittest.TestCase):
    NAMES = {'Иван Таков': 'Иван Таков', 'Вера Трета': 'Вера Трета'}
    GROUPS = {'Иван Таков': ('БСП', False), 'Вера Трета': ('ГЕРБ–СДС', True)}

    def of(self, subject, item, heading, extra):
        return tags(subject, item, heading, self.NAMES, self.GROUPS, MUNICIPAL, extra)

    def test_a_point_in_every_tree(self):
        extra = {}
        found = self.of('Продажба на имот - частна общинска собственост, находящ се в район „Банкя“, на „Пазари '
                        'Север“ ЕАД', 4,
                        'Доклад № 1 от г-н Иван Таков - общински съветник и г-н Х - кмет на район „Банкя“, относно '
                        'продажба', extra)
        self.assertEqual(found, {'predmet-imoti-prodazhba', 'vid-imot', 'rayon-bankya',
                                 'druzhestvo-obshtinski-pazari-sever', 'vnositel-savetnitsi-bsp-ivan-takov',
                                 'vnositel-rayon-bankya'})
        self.assertEqual(extra['vnositel-savetnitsi-bsp-ivan-takov'], ('Иван Таков', 'vnositel-savetnitsi-bsp'))
        self.assertEqual(extra['vnositel-savetnitsi-bsp'], ('БСП', 'vnositel-savetnitsi'))
        self.assertEqual(extra['rayon-bankya'], ('Банкя', 'rayon'))
        self.assertEqual(extra['druzhestvo-obshtinski-pazari-sever'], ('Пазари Север', 'druzhestvo-obshtinski'))

    def test_a_councillor_of_an_unsure_group_is_under_no_group(self):
        extra = {}
        found = self.of('Приемане на наредба', 4, 'Доклад № 1 от г-жа Вера Трета - общински съветник, относно наредба',
                        extra)
        self.assertIn('vnositel-savetnitsi', found)
        self.assertEqual(extra, {})

    def test_a_report_with_no_submitter_read_and_a_point_without_a_heading(self):
        self.assertIn('vnositel-nerazcheten', self.of('Приемане на наредба', 4, 'Доклад № 1, относно наредба', {}))
        self.assertFalse(any(t.startswith('vnositel') for t in self.of('Приемане на наредба', 4, None, {})))
        self.assertFalse(any(t.startswith('vnositel') for t in self.of('Приемане на наредба', None, None, {})))

    def test_the_agenda(self):
        self.assertEqual(self.of('Дневен ред и процедурни въпроси', 0, None, {}), {'predmet-protsedurni'})


class Tree(unittest.TestCase):
    def test_the_used_nodes_and_their_ancestors_in_pre_order(self):
        extra = {'rayon-bankya': ('Банкя', 'rayon')}
        nodes = tree({'rayon-bankya', 'predmet-imoti-naem'}, extra, [])
        self.assertEqual([n['id'] for n in nodes],
                         ['predmet', 'predmet-imoti', 'predmet-imoti-naem', 'rayon', 'rayon-bankya'])
        self.assertEqual([n.get('parent') for n in nodes], [None, 0, 1, None, 3])
        self.assertEqual(nodes[4]['label'], 'Банкя')
        self.assertNotIn('parent', nodes[0])

    def test_the_groups_in_the_files_order_and_the_names_by_the_alphabet(self):
        extra = {'vnositel-savetnitsi-bsp': ('БСП', 'vnositel-savetnitsi'),
                 'vnositel-savetnitsi-gerb-sds': ('ГЕРБ–СДС', 'vnositel-savetnitsi'),
                 'vnositel-savetnitsi-bsp-ivan-takov': ('Иван Таков', 'vnositel-savetnitsi-bsp'),
                 'vnositel-savetnitsi-bsp-boris-bonev': ('Борис Бонев', 'vnositel-savetnitsi-bsp'),
                 'vnositel-savetnitsi-gerb-sds-anna-parva': ('Анна Първа', 'vnositel-savetnitsi-gerb-sds')}
        nodes = tree({'vnositel-savetnitsi-bsp-ivan-takov', 'vnositel-savetnitsi-bsp-boris-bonev',
                      'vnositel-savetnitsi-gerb-sds-anna-parva', 'vnositel-kmet'}, extra, ['ГЕРБ–СДС', 'БСП'])
        self.assertEqual([n['label'] for n in nodes],
                         ['По вносител', 'Кметът на София', 'Общински съветници', 'ГЕРБ–СДС', 'Анна Първа', 'БСП',
                          'Борис Бонев', 'Иван Таков'])

    def test_a_node_nobody_defined_stops_it(self):
        with self.assertRaises(ValueError):
            tree({'rayon-nyama'}, {}, [])


if __name__ == '__main__':
    unittest.main()
