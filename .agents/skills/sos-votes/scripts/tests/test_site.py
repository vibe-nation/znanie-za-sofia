"""Tests of site.py on a made-up session: the seats and ballots it writes, what it counts, and the members' slugs."""

import csv
import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parent.parent / 'site.py'
SESSION = '2024-07-11-15'
PROTOCOL = 'https://x/protokol-15'

# Three seats of one group; the third is unsure, so its ballot is to count nowhere.
SEATS = [('Анна Първа', 'ГЕРБ–СДС', ''), ('Борис Бонев', 'ГЕРБ–СДС', ''), ('Вера Трета', 'ГЕРБ–СДС', '1')]
ROSTER = [{'name': 'Анна Първа', 'fullName': 'Анна Петрова Първа', 'party': 'gerb', 'term': '2023',
           'value': ['2023-11-13', None]},
          {'name': 'Борис Бонев', 'fullName': 'Борис Николов Бонев', 'party': 'gerb', 'term': '2023',
           'value': ['2023-11-13', None]},
          # the same name in an older term: only the 2023 term is read
          {'name': 'Вера Трета', 'fullName': 'Вера Старата Трета', 'party': 'bsp', 'term': '2019',
           'value': ['2019-11-04', '2023-11-13']},
          {'name': 'Вера Трета', 'fullName': 'Вера Иванова Трета', 'party': 'gerb', 'term': '2023',
           'value': ['2023-11-13', None]}]
PARTIES = [{'id': 'gerb', 'name': 'ГЕРБ', 'color': '#2563eb'}, {'id': 'bsp', 'name': 'БСП', 'color': '#dc2626'},
           {'id': 'nogroup', 'name': 'Без група', 'color': '#9ca3af'}]
DECISIONS = [
    # verified: Анна and Борис for, Вера (unsure) against
    {'vote_id': f'{SESSION}-49', 'session_id': SESSION, 'date': '2024-07-11', 'item': '16', 'kind': 'revote',
     'result': 'passed', 'verified': '1', 'reasons': '', 'page': '130', 'for': '2', 'against': '1', 'abstain': '0'},
    # the roll call gives 2 "for", the chair announced 3: not verified
    {'vote_id': f'{SESSION}-50', 'session_id': SESSION, 'date': '2024-07-11', 'item': '0', 'kind': 'other',
     'result': 'passed', 'verified': '0', 'reasons': 'count-mismatch', 'page': '131', 'for': '2', 'against': '0',
     'abstain': '0'},
]
BALLOTS = [(f'{SESSION}-49', 'Анна Първа', 'За'), (f'{SESSION}-49', 'Борис Бонев', 'За'),
           (f'{SESSION}-49', 'Вера Трета', 'Против'),
           (f'{SESSION}-50', 'Анна Първа', 'За'), (f'{SESSION}-50', 'Вера Трета', 'За')]
DECLARED = [
    # Анна says her recorded "for" was meant "against"; Борис did not vote and declares "for", his name read through
    # OCR damage
    (f'{SESSION}-50', 'Анна Първа', 'Против', 'За', 'Г-жа А. Първа казва, че е гласувала „За“, а да се зачете „Против“',
     ''),
    (f'{SESSION}-50', 'Борис Бонев', 'За', '',
     'Г-н Б. 1онев казва, че не е успял да гласува и гласът му да се зачете „За“', 'Г-н Б. 1онев'),
]
# Вера says she did not manage to vote, yet the roll call has her "against": which side it recorded is in `recorded`
NOT_MISSED = (f'{SESSION}-49', 'Вера Трета', 'За', '',
              'Г-жа В. Трета казва, че не е успяла да гласува и гласът й да се зачете „За“', '')


def mandate_vote(seq, item, subject, heading, motion, announced, counted, printed, notes):
    return {'session': 15, 'session_id': SESSION, 'date': '2024-07-11', 'seq': seq, 'item': item,
            'subject': subject, 'heading': heading, 'kind': 'main', 'motion': motion, 'page': 129 + seq - 48,
            'printed_page': printed, 'quote': f'Резултат от гласуването: {seq}', 'scanned': False,
            'outcome': 'Приема се.', 'result': 'passed', 'announced': announced, 'named_totals': counted,
            'notes': notes, 'declared': [], 'votes': {}}


VOTES = [
    # a quorum check before the votes: not in decisions.csv, so not in the file
    mandate_vote(48, 0, None, 'Проверка на кворума', '', {'for': 40, 'against': None, 'abstain': None},
                 {'for': 40, 'against': 0, 'abstain': 0}, None, []),
    mandate_vote(49, 16, 'Избор   на надзорен съвет', 'СОА24-ВК66', '', {'for': 2, 'against': 1, 'abstain': 0},
                 {'for': 2, 'against': 1, 'abstain': 0}, 128, []),
    mandate_vote(50, 0, None, 'Дневен ред', 'Предложение за дневен ред', {'for': 3, 'against': 0, 'abstain': None},
                 {'for': 2, 'against': 0, 'abstain': 0}, 131, ['Г-н Някой казва, че не е успял да гласува']),
]
OPINIONS = ('Точка 16 (Доклад)\nДоклад № 1 от г-н Борис Бонев и г-жа Вера Трета - общински съветници, относно избор на '
            'надзорен съвет на „Топлофикация София“ ЕАД в район „Банкя“.\n'
            'Постоянната комисия по {}, като водеща, и Постоянната комисия по транспорт подкрепят доклада.\n')


def write_csv(path, header, rows):
    with open(path, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


def fixture(tmp, seats=SEATS, colors=None, declared=DECLARED, decisions=DECISIONS, votes=VOTES):
    """The data folder, committees.json and councillors.json (with supervisory-board-vote.json beside it) in tmp."""
    data = tmp / 'data'
    (data / 'protocols-text').mkdir(parents=True)
    head = ['vote_id', 'session', 'session_id', 'date', 'year', 'item', 'subject', 'kind', 'motion', 'outcome',
            'passed', 'for', 'against', 'abstain', 'contested', 'protocol', 'result', 'verified', 'reasons', 'page']
    write_csv(data / 'decisions.csv', head, [[d.get(k, '') for k in head] for d in decisions])
    write_csv(data / 'ballots.csv', ['vote_id', 'name', 'vote', 'group', 'unsure'],
              [(v, n, x, dict((s[0], s[1]) for s in seats)[n], dict((s[0], s[2]) for s in seats)[n])
               for v, n, x in BALLOTS])
    write_csv(data / 'seats.csv', ['session_id', 'name', 'group', 'unsure'], [(SESSION, *s) for s in seats])
    write_csv(data / 'declared.csv', ['vote_id', 'name', 'vote', 'was', 'group', 'unsure', 'quote', 'read'],
              [(v, n, x, was, 'ГЕРБ–СДС', '', q, read) for v, n, x, was, q, read in declared])
    (data / 'votes-mandate.json').write_text(json.dumps(votes, ensure_ascii=False), encoding='utf-8')
    # two results the protocols print, each with a roll call, that no vote of the file has
    (data / 'missed-results.json').write_text(json.dumps([
        {'session_id': SESSION, 'page': 90, 'line': "Гласували: 'за' - 30, …", 'names': 47},
        {'session_id': SESSION, 'page': 95, 'line': "Гласували: 'за' - 4, …", 'names': 47}], ensure_ascii=False),
        encoding='utf-8')
    (data / 'sessions.json').write_text(json.dumps([
        {'id': '2024-02-08-01', 'no': 1, 'date': '2024-02-08', 'protocol': 'https://x/protokol-1'},
        {'id': SESSION, 'no': 15, 'date': '2024-07-11', 'protocol': PROTOCOL},
        {'id': '2024-07-25-16', 'no': 16, 'date': '2024-07-25', 'protocol': None},
    ], ensure_ascii=False), encoding='utf-8')
    # The OCR text is read where there is one: it names another leading committee than the text layer.
    (data / 'protocols-text' / f'protokol-{SESSION}.layer.txt').write_text(OPINIONS.format('транспорт'), encoding='utf-8')
    (data / 'protocols-text' / f'protokol-{SESSION}.ocr.txt').write_text(OPINIONS.format('финанси и бюджет'), encoding='utf-8')
    # a protocol without a roll call: counted among the protocols, not a session of the file
    (data / 'protocols-text' / 'protokol-2024-02-08-01.layer.txt').write_text('Точка 1 (Клетва)\n', encoding='utf-8')
    (tmp / 'committees.json').write_text(json.dumps({'committees': [
        {'id': 'finance', 'label': 'Финанси и бюджет', 'names': []},
        {'id': 'transport', 'label': 'Транспорт', 'names': []}]}, ensure_ascii=False), encoding='utf-8')
    (tmp / 'councillors.json').write_text(json.dumps({
        'parties': PARTIES, 'groups': [{'id': 'spasi', 'name': 'Спаси София', 'color': '#F4B42B'}],
        'councillors': ROSTER}, ensure_ascii=False), encoding='utf-8')
    (tmp / 'companies.json').write_text(json.dumps({'companies': [
        {'id': 'toplofikacia', 'label': 'Топлофикация София', 'names': [{'name': '„Топлофикация София“ ЕАД'}]}]},
        ensure_ascii=False), encoding='utf-8')
    (tmp / 'supervisory-board-vote.json').write_text(json.dumps(
        {'colors': colors if colors is not None else {'Независими': '#6b7280'}}, ensure_ascii=False), encoding='utf-8')


def run(tmp, *extra):
    return subprocess.run([sys.executable, '-I', str(SCRIPT), tmp / 'data', tmp / 'committees.json',
                           tmp / 'councillors.json', tmp / 'council-votes.json', *extra], capture_output=True, text=True)


def load_site():
    """site.py as a module: under another name, as `site` is the standard library's."""
    spec = importlib.util.spec_from_file_location('site_script', SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Site(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            fixture(tmp)
            done = run(tmp)
            if done.returncode:
                raise AssertionError(done.stderr)
            cls.printed = done.stdout
            cls.raw = (tmp / 'council-votes.json').read_text(encoding='utf-8')
            cls.file = json.loads(cls.raw)
            cls.members_raw = (tmp / 'council-votes-members.json').read_text(encoding='utf-8')

    def vote(self, seq):
        return next(v for v in self.file['votes'] if v['id'] == f'{SESSION}-{seq}')

    def test_the_file_is_one_line_in_the_order_of_the_sketch(self):
        self.assertTrue(self.raw.endswith('}\n'))
        self.assertEqual(self.raw.count('\n'), 1)
        self.assertEqual(list(self.file), ['description', 'from', 'asOf', 'protocols', 'groups', 'committees',
                                           'categories', 'members', 'sessions', 'points', 'votes', 'audit', 'check'])

    def test_the_head_of_the_file(self):
        f = self.file
        self.assertEqual((f['from'], f['asOf']), ({'no': 15, 'date': '2024-07-11'}, {'no': 15, 'date': '2024-07-11'}))
        self.assertEqual(f['protocols'], 2)
        self.assertEqual(f['groups'], [{'name': 'ГЕРБ–СДС', 'color': '#2563eb'}])
        self.assertEqual(f['committees'], [{'id': 'finance', 'label': 'Финанси и бюджет'},
                                           {'id': 'transport', 'label': 'Транспорт'}])

    def test_the_members_file_holds_the_slugs_of_members_in_their_order(self):
        # beside the big file, one line with a final newline: what the councillors' page reads for its links
        self.assertEqual(self.members_raw.count('\n'), 1)
        self.assertTrue(self.members_raw.endswith(']\n'))
        self.assertEqual(json.loads(self.members_raw), [m['slug'] for m in self.file['members']])

    def test_members_by_name_with_the_full_name_of_the_term(self):
        self.assertEqual(self.file['members'], [
            {'name': 'Анна Първа', 'fullName': 'Анна Петрова Първа', 'slug': 'anna-parva'},
            {'name': 'Борис Бонев', 'fullName': 'Борис Николов Бонев', 'slug': 'boris-bonev'},
            {'name': 'Вера Трета', 'fullName': 'Вера Иванова Трета', 'slug': 'vera-treta'}])

    def test_only_sessions_with_votes_and_their_seats(self):
        self.assertEqual(self.file['sessions'], [{'id': SESSION, 'no': 15, 'date': '2024-07-11', 'protocol': PROTOCOL,
                                                  'scanned': False, 'seats': [[0, 0], [1, 0], [2, 0, 1]]}])

    def test_ballots_one_character_a_seat_in_seat_order(self):
        self.assertEqual([v['ballots'] for v in self.file['votes']], ['ffa', 'cdf'])

    def test_declared_ballots_give_d_and_c_and_an_entry(self):
        self.assertNotIn('declared', self.vote(49))
        self.assertEqual(self.vote(50)['declared'], [
            {'member': 0, 'vote': 'a', 'was': 'f', 'recorded': 'f', 'quote': DECLARED[0][4]},
            {'member': 1, 'vote': 'f', 'quote': DECLARED[1][4], 'read': 'Г-н Б. 1онев'}])

    def test_a_vote_with_empty_fields_left_out(self):
        self.assertEqual(self.vote(49), {
            'id': f'{SESSION}-49', 'point': 1, 'kind': 'revote', 'outcome': 'Приема се.', 'result': 'passed',
            'announced': [2, 1, 0], 'counted': [2, 1, 0], 'page': 130, 'printedPage': 128,
            'quote': 'Резултат от гласуването: 49', 'ballots': 'ffa'})

    def test_an_unverified_vote_carries_its_reasons_and_both_counts(self):
        v = self.vote(50)
        self.assertEqual(v['reasons'], ['count-mismatch'])
        self.assertEqual((v['announced'], v['counted']), ([3, 0, None], [2, 0, 0]))
        self.assertEqual((v['point'], v['motion'], v['notes']), (0, 'Предложение за дневен ред',
                                                                  ['Г-н Някой казва, че не е успял да гласува']))
        self.assertNotIn('printedPage', v)  # the same as the page

    def test_points_with_the_leading_committee_of_the_protocol(self):
        [procedure, point] = self.file['points']
        self.assertEqual({k: v for k, v in procedure.items() if k != 'tags'},
                         {'session': 0, 'no': 0, 'heading': 'Дневен ред'})
        self.assertEqual(point['no'], 16)
        self.assertEqual(point['subject'], 'Избор на надзорен съвет')
        self.assertNotIn('heading', point)
        self.assertEqual(point['committee'], 'finance')
        self.assertTrue(point['committeeQuote'].endswith('като водеща'))

    def test_the_categories_are_a_tree_in_pre_order_and_each_point_names_its_nodes(self):
        nodes = self.file['categories']
        for i, n in enumerate(nodes):
            self.assertLess(n.get('parent', -1), i, n)  # a parent stands before its children
        self.assertEqual([n['id'] for n in nodes if 'parent' not in n],
                         ['predmet', 'vid', 'vnositel'])  # no point of a district or a company: no such root
        self.assertEqual(len({n['id'] for n in nodes}), len(nodes))
        [procedure, point] = self.file['points']
        named = lambda p: {nodes[i]['id'] for i in p['tags']}
        self.assertEqual(named(procedure), {'predmet-protsedurni'})
        # Борис under his group of the day; Вера, whose group that day is unsure, under the councillors alone
        self.assertEqual(named(point), {
            'predmet-druzhestva', 'vid-izbor', 'vnositel-savetnitsi-gerb-sds-boris-bonev', 'vnositel-savetnitsi'})
        self.assertEqual(point['tags'], sorted(point['tags']))
        boris = next(n for n in nodes if n['id'] == 'vnositel-savetnitsi-gerb-sds-boris-bonev')
        self.assertEqual((boris['label'], nodes[boris['parent']]['label']), ('Борис Бонев', 'ГЕРБ–СДС'))

    def test_the_subject_is_the_points_own_not_the_headings(self):
        # the heading in the protocol names a company and a district; the point's subject, which the page shows
        # and the rules read, names neither
        ids = {n['id'] for n in self.file['categories']}
        self.assertFalse(any(i.startswith(('rayon-', 'druzhestvo-')) for i in ids))

    def test_check_counts_the_verified_votes_and_sure_ballots_only(self):
        check = self.file['check']
        self.assertEqual(list(check), ['all', '2024'])
        self.assertEqual(check['all']['votes'], 1)
        self.assertEqual(check['all']['contested'], 1)
        # with Вера's unsure "against" the group would hold together 2 of 3
        self.assertEqual(check['all']['cohesion'], {'ГЕРБ–СДС': 1.0})

    def test_audit(self):
        self.assertEqual(self.file['audit'], {
            'votes': 2, 'verified': 1,
            'reasons': {'count-mismatch': 1, 'count-unread': 0, 'outcome-unread': 0, 'opinion-vote': 0,
                        'no-quorum': 0},
            'declared': 2, 'scanned': 0, 'missed': 2, 'checkedByHand': None})

    def test_it_prints_the_audit_and_the_largest_fields(self):
        lines = self.printed.splitlines()
        self.assertTrue(lines[0].startswith('audit: {"votes": 2, "verified": 1'))
        size = next(i for i, line in enumerate(lines) if line.endswith('bytes'))
        # how much the rules labelled, a root a line, then the submitters not read
        self.assertEqual(lines[2:size - 1], ['  По предмет: 2 of 2 points', '  По вид на решението: 1 of 2 points',
                                             '  По вносител: 1 of 2 points'])
        self.assertTrue(lines[size - 1].startswith('  submitter not read: 0 points; '))
        self.assertEqual(len(lines[size + 1:-1]), 10)  # the ten largest fields
        self.assertTrue(lines[-1].endswith('council-votes-members.json: 3 slugs'))


class Recorded(unittest.TestCase):
    def test_a_c_seat_without_was_says_what_the_roll_call_recorded(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            fixture(tmp, declared=DECLARED + [NOT_MISSED])
            self.assertEqual(run(tmp).returncode, 0)
            votes = json.loads((tmp / 'council-votes.json').read_text(encoding='utf-8'))['votes']
        vote = next(v for v in votes if v['id'] == f'{SESSION}-49')
        self.assertEqual(vote['ballots'], 'ffc')
        self.assertEqual(vote['declared'], [{'member': 2, 'vote': 'f', 'recorded': 'a', 'quote': NOT_MISSED[4]}])
        # the sides of the card add up to the roll call once the c seats go by what was recorded
        sides = [vote['ballots'].count(x) + sum(d.get('recorded') == x for d in vote['declared']) for x in 'fas']
        self.assertEqual(sides, vote['counted'])


def unknown_point(seq, item, subject):
    """A vote under a heading whose number was not read (item None in votes-mandate.json, '' in decisions.csv)."""
    decision = {'vote_id': f'{SESSION}-{seq}', 'session_id': SESSION, 'date': '2024-07-11',
                'item': '' if item is None else str(item), 'kind': 'other', 'result': 'passed', 'verified': '0',
                'reasons': 'count-mismatch', 'page': '140', 'for': '0', 'against': '0', 'abstain': '0'}
    return decision, mandate_vote(seq, item, subject, f'Доклад {subject}', '', {'for': 1, 'against': 0, 'abstain': 0},
                                  {'for': 0, 'against': 0, 'abstain': 0}, None, [])


class UnknownNumber(unittest.TestCase):
    def test_each_heading_of_unknown_number_is_a_point_without_no_and_without_committee(self):
        # 51 and 52 stand under one heading, 53 under the next; 55, under the first's words again, comes after point 17
        extra = [unknown_point(51, None, 'Първото'), unknown_point(52, None, 'Първото'),
                 unknown_point(53, None, 'Второто'), unknown_point(54, 17, 'Седемнадесетото'),
                 unknown_point(55, None, 'Първото')]
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            fixture(tmp, decisions=DECISIONS + [d for d, _ in extra], votes=VOTES + [v for _, v in extra])
            done = run(tmp)
            self.assertEqual(done.returncode, 0, done.stderr)
            file = json.loads((tmp / 'council-votes.json').read_text(encoding='utf-8'))
        points, point = file['points'], {v['id']: v['point'] for v in file['votes']}
        unknown = [p for p in points if 'no' not in p]
        self.assertEqual([p['subject'] for p in unknown], ['Първото', 'Второто', 'Първото'])
        self.assertTrue(all('committee' not in p for p in unknown))
        self.assertEqual(point[f'{SESSION}-51'], point[f'{SESSION}-52'])
        self.assertEqual(len({point[f'{SESSION}-{n}'] for n in (51, 53, 55)}), 3)
        # in the order of the protocol: after the numbered point of the vote before them
        self.assertEqual([p.get('no') for p in points], [0, None, None, 16, 17, None])


class Runs(unittest.TestCase):
    def test_checked_by_hand_is_set_then_kept(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            fixture(tmp)
            self.assertEqual(run(tmp, '--checked', '2026-12-20', '30', '3').returncode, 0)
            self.assertEqual(run(tmp).returncode, 0)
            audit = json.loads((tmp / 'council-votes.json').read_text(encoding='utf-8'))['audit']
            self.assertEqual(audit['checkedByHand'], {'date': '2026-12-20', 'votes': 30, 'protocols': 3})

    def test_a_group_without_a_colour_stops(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            seats = SEATS[:2] + [('Вера Трета', 'Независими', '1')]
            # Вера sits as an independent: „Независими“ is no one party's, and no colour is given for it
            fixture(tmp, seats=seats, colors={})
            roster = json.loads((tmp / 'councillors.json').read_text(encoding='utf-8'))
            roster['councillors'][3]['independent'] = {'from': '2024-01-01'}
            (tmp / 'councillors.json').write_text(json.dumps(roster, ensure_ascii=False), encoding='utf-8')
            done = run(tmp)
            self.assertNotEqual(done.returncode, 0)
            self.assertIn('Независими', done.stderr)
            self.assertFalse((tmp / 'council-votes.json').exists())
            self.assertFalse((tmp / 'council-votes-members.json').exists())

    def test_a_stop_writes_neither_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            # a vote verified and with a reason at once stops the script
            fixture(tmp, decisions=[DECISIONS[0], {**DECISIONS[1], 'verified': '1'}])
            done = run(tmp)
            self.assertNotEqual(done.returncode, 0)
            self.assertFalse((tmp / 'council-votes.json').exists())
            self.assertFalse((tmp / 'council-votes-members.json').exists())

    def test_the_members_file_is_named_after_the_out_file(self):
        self.assertEqual(load_site().members_path(pathlib.Path('/a/b/votes.json')), pathlib.Path('/a/b/votes-members.json'))


class Slugs(unittest.TestCase):
    """The page builds the same addresses with translit.ts and personSlug: these three are pinned on both sides."""

    def setUp(self):
        self.site = load_site()

    def test_pinned_slugs(self):
        self.assertEqual(self.site.slug('Борис Бонев'), 'boris-bonev')
        self.assertEqual(self.site.slug('Емилия Ангелова'), 'emilia-angelova')  # word-final -ия is -ia
        self.assertEqual(self.site.slug('Красимир Гълъбов'), 'krasimir-galabov')  # ъ is a

    def test_letters_of_more_than_one_latin_letter(self):
        self.assertEqual(self.site.slug('Жечо Щерев-Юнаков'), 'zhecho-shterev-yunakov')
        self.assertEqual(self.site.slug('Ия Янкова'), 'ia-yankova')

    def test_only_recorded_sure_ballots_are_counted(self):
        groups = ['А', 'Б']
        seats = [[0, 0], [1, 0], [2, 1], [3, 0, 1], [4, 1], [5, 1]]
        self.assertEqual(self.site.sure_ballots('fcdas-', seats, groups), [('А', 'for'), ('Б', 'abstain')])


if __name__ == '__main__':
    unittest.main()
