"""Tests of analyze.py on made-up votes: what it leaves out, the columns it adds and the ballots it marks unsure."""

import csv
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parent.parent / 'analyze.py'

# Twenty of one list, so that every vote has the 20 names a roll call needs, and four whose groups are the point.
GERB = [f'Член{chr(0x430 + i)} Гербов' for i in range(20)]
GROUPS = {
    'by_list': {'gerb': 'ГЕРБ–СДС', 'vaz': 'Възраждане'},
    'joint': {'party': 'ppdb', 'name_before': 'ПП–ДБ–Спаси София', 'split': '2030-01-01', 'name_after': 'ПП–ДБ',
              'breakaway_name': 'Спаси София', 'breakaway': []},
    'moves': [
        # left the list's group: shown in it until 2024-04-23, as independent from 2024-05-21
        {'name': 'Благо Тестов', 'from': '2024-04-11', 'group': 'Независими', 'unsureFrom': '2024-04-11',
         'sureFrom': '2024-05-21', 'source': 'test'},
        # left with no dated source of the new group: unsure to the end
        {'name': 'Второ Тестово', 'from': '2024-04-11', 'group': 'Независими', 'unsureFrom': '2024-04-11',
         'source': 'test'},
    ],
    'aliases': {'_': 'test', 'Петър Бащин': 'Петър Тестов'},
    'substitutes': {'_': 'test', 'Антон Временен': {'for': 'Иван Заменен', 'label': 'Временен (за Иван Заменен)',
                                                     'unsure': True, 'source': 'test'}},
}
ROSTER = ([{'name': n, 'party': 'gerb', 'term': '2023', 'value': ['2023-11-13', None]} for n in GERB]
          + [{'name': 'Петър Тестов', 'party': 'gerb', 'term': '2023', 'value': ['2023-11-13', None]},
             {'name': 'Благо Тестов', 'party': 'ppdb', 'term': '2023', 'value': ['2023-11-13', None]},
             {'name': 'Второ Тестово', 'party': 'ppdb', 'term': '2023', 'value': ['2023-11-13', None]},
             {'name': 'Иван Заменен', 'party': 'vaz', 'term': '2023', 'value': ['2023-11-13', None]}])


def vote(session_id, seq, ballots, result='passed', declared=(), kind='main', context='', outcome='Приема се.',
         item=1):
    counts = {k: sum(x == k for x in ballots.values()) for k in ('for', 'against', 'abstain')}
    return {'session': int(session_id[-2:]), 'session_id': session_id, 'date': session_id[:10], 'seq': seq,
            'item': item, 'subject': 'Предмет', 'heading': None, 'kind': kind, 'motion': '', 'outcome': outcome,
            'context': context, 'announced': counts,
            'result': result, 'passed': result == 'passed', 'verified': result == 'passed',
            'reasons': [] if result == 'passed' else ['outcome-unread', 'count-unread'], 'page': 7 + seq,
            'totals': counts, 'named_totals': counts, 'votes': ballots, 'declared': list(declared), 'notes': []}


def everyone(two='for', **rest):
    ballots = {n: 'for' for n in GERB}
    ballots.update({'Благо Тестов': two, 'Второ Тестово': two}, **rest)
    return ballots


VOTES = [
    vote('2024-04-01-01', 1, everyone(**{'Иван Заменен': 'for'})),
    vote('2024-05-01-02', 1, everyone(), result='quorum'),                       # a quorum check: left out
    vote('2024-05-01-02', 2, everyone(two='against', **{'Антон Временен': 'abstain'}), result='failed',
         declared=[{'name': 'Петър Бащин', 'vote': 'for', 'was': None, 'quote': 'Г-н П. Бащин казва …',
                    'read': 'Г-н П. 1ащин'},
                   {'name': 'Петър Тестов', 'vote': 'against', 'was': 'for', 'quote': 'Г-н П. Тестов казва …'},
                   {'name': 'Иван Заменен', 'vote': 'for', 'was': None, 'quote': 'Г-н И. Заменен казва …'}]),
    vote('2024-06-01-03', 1, everyone(**{'Иван Заменен': 'for'})),
    # no decision for want of quorum, a quorum check, then the revote: the check does not shield the first vote
    vote('2024-07-01-04', 1, everyone(**{'Иван Заменен': 'for'}), result='no-quorum'),
    vote('2024-07-01-04', 2, everyone(), result='quorum', kind='other'),
    vote('2024-07-01-04', 3, everyone(**{'Иван Заменен': 'for'}), kind='revote'),
    # a quorum check the protocol heads "Прегласуване" revotes nothing: the vote before it stays
    vote('2024-08-01-05', 1, everyone(**{'Иван Заменен': 'for'})),
    vote('2024-08-01-05', 2, everyone(), result='quorum', kind='revote'),
    # the agenda vote printed twice (№ 57, pp.19-20): the first print is dropped
    vote('2024-09-01-06', 1, everyone(), kind='other', context='Режим на гласуване. / Гласуване на дневния ред:',
         outcome='Дневният ред се приема  с направените изменения.'),
    vote('2024-09-01-06', 2, everyone(), context='51. Цветомир Петров: За / Окончателно гласуване на дневен ред:',
         outcome='Дневният ред се приема с направените\nизменения.'),
    # the same twice, but OCR read the two outcomes apart, and a second vote under another heading: all stay
    vote('2024-10-01-07', 1, everyone(), kind='other', context='Гласуване на дневния ред:',
         outcome='Дневният ред се приема е направените изменения.'),
    vote('2024-10-01-07', 2, everyone(), context='Окончателно гласуване на дневен ред:',
         outcome='Дневният ред се приема с направените изменения.'),
    vote('2024-10-01-07', 3, everyone(), context='Гласуване по основен въпрос:',
         outcome='Дневният ред се приема с направените изменения.'),
    # the agenda (point 0) printed twice: the roll call decides, whatever OCR made of the words and the counts
    vote('2024-11-01-08', 1, everyone(), kind='other', item=0, context='Гласуване па дневния ред:',
         outcome='Дневният ред е приет е всички изменения. (Ръкопляскания.)'),
    vote('2024-11-01-08', 2, everyone(), item=0, context='Окончателно гласуване на дневен ред:',
         outcome='Дневният ред се приема с направените изменения.'),
    # the same headings, but one name voted otherwise: two votes
    vote('2024-12-01-09', 1, everyone(), kind='other', item=0, context='Гласуване на дневния ред:'),
    vote('2024-12-01-09', 2, everyone(two='against'), item=0, context='Окончателно гласуване на дневен ред:'),
]
VOTES[-4]['announced'] = {'for': 21, 'against': None, 'abstain': 0}


class Analyze(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            for name, data in [('votes.json', VOTES), ('councillors.json', {'councillors': ROSTER}),
                               ('groups.json', GROUPS),
                               ('sessions.json', [{'id': v['session_id'], 'protocol': 'https://x/p'} for v in VOTES])]:
                (tmp / name).write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
            run = subprocess.run([sys.executable, '-I', str(SCRIPT), tmp / 'votes.json', tmp / 'sessions.json',
                                  tmp / 'councillors.json', tmp / 'out', tmp / 'groups.json'],
                                 capture_output=True, text=True)
            if run.returncode:
                raise AssertionError(run.stderr)
            cls.printed = run.stdout

            def rows(name):
                with open(tmp / 'out' / name, encoding='utf-8', newline='') as f:
                    return list(csv.DictReader(f))
            cls.decisions, cls.ballots, cls.seats, cls.declared = (
                rows(n) for n in ('decisions.csv', 'ballots.csv', 'seats.csv', 'declared.csv'))
            cls.summary = json.loads((tmp / 'out' / 'summary.json').read_text(encoding='utf-8'))

    def ballot(self, vote_id, name):
        return next(b for b in self.ballots if b['vote_id'] == vote_id and b['name'] == name)

    def test_quorum_checks_are_left_out(self):
        self.assertEqual([d['vote_id'] for d in self.decisions][:5], ['2024-04-01-01-1', '2024-05-01-02-2',
                                                                       '2024-06-01-03-1', '2024-07-01-04-3',
                                                                       '2024-08-01-05-1'])

    def test_a_vote_printed_twice_is_counted_once(self):
        self.assertEqual([d['vote_id'] for d in self.decisions][5:9], ['2024-09-01-06-2', '2024-10-01-07-1',
                                                                        '2024-10-01-07-2', '2024-10-01-07-3'])

    def test_the_agenda_printed_twice_is_known_by_its_roll_call(self):
        self.assertEqual([d['vote_id'] for d in self.decisions][9:], ['2024-11-01-08-2', '2024-12-01-09-1',
                                                                       '2024-12-01-09-2'])
        self.assertIn('printed twice (the first print left out): 2', self.printed)

    def test_decisions_say_how_sure_they_are(self):
        failed = self.decisions[1]
        self.assertEqual((failed['result'], failed['verified'], failed['reasons'], failed['page']),
                         ('failed', '0', 'outcome-unread;count-unread', '9'))
        self.assertEqual((self.decisions[0]['verified'], self.decisions[0]['reasons']), ('1', ''))
        self.assertEqual(failed['contested'], '1')

    def test_a_group_is_unsure_between_the_last_old_and_the_first_new_source(self):
        before, during, after = (self.ballot(v, 'Благо Тестов')
                                 for v in ('2024-04-01-01-1', '2024-05-01-02-2', '2024-06-01-03-1'))
        self.assertEqual((before['group'], before['unsure']), ('ПП–ДБ–Спаси София', ''))
        self.assertEqual((during['group'], during['unsure']), ('Независими', '1'))
        self.assertEqual((after['group'], after['unsure']), ('Независими', ''))

    def test_a_move_without_a_sure_date_stays_unsure(self):
        self.assertEqual(self.ballot('2024-06-01-03-1', 'Второ Тестово')['unsure'], '1')

    def test_an_unsure_substitute_is_unsure_and_holds_the_seat(self):
        self.assertEqual(self.ballot('2024-05-01-02-2', 'Антон Временен')['unsure'], '1')
        seats = {s['name']: s for s in self.seats if s['session_id'] == '2024-05-01-02'}
        self.assertEqual(seats['Антон Временен']['unsure'], '1')
        self.assertEqual(seats['Благо Тестов']['unsure'], '1')
        self.assertEqual(seats[GERB[0]]['unsure'], '')
        self.assertNotIn('Иван Заменен', seats)

    def test_declared_ballots_take_the_roster_name_and_need_a_seat(self):
        self.assertEqual([(d['vote_id'], d['name'], d['vote'], d['was'], d['group'], d['unsure'])
                          for d in self.declared],
                         [('2024-05-01-02-2', 'Петър Тестов', 'За', '', 'ГЕРБ–СДС', ''),
                          ('2024-05-01-02-2', 'Петър Тестов', 'Против', 'За', 'ГЕРБ–СДС', '')])
        self.assertEqual(self.declared[0]['quote'], 'Г-н П. Бащин казва …')
        # a name read through OCR damage keeps the text's form of it
        self.assertEqual([d['read'] for d in self.declared], ['Г-н П. 1ащин', ''])
        # Иван Заменен gave his seat to the substitute at that session: his declaration is counted, not written
        self.assertIn('declared ballots: 2 written, 1 left out', self.printed)

    def test_summary_leaves_out_unsure_ballots(self):
        # the two who left vote together only while unsure (2024-05-01) or not at all on a contested vote
        self.assertEqual(self.summary['all']['votes'], 12)
        self.assertEqual(self.summary['all']['contested'], 1)
        self.assertNotIn('Независими', self.summary['all']['cohesion'])
        self.assertEqual(self.summary['all']['cohesion'], {'ГЕРБ–СДС': 1.0})


if __name__ == '__main__':
    unittest.main()
