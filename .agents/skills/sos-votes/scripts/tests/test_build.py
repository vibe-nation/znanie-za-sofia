"""Tests of build.py on a made-up protocol: what it remembers of a build whose checks failed."""

import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parent.parent / 'build.py'

# Twenty of one list, so that the vote has the 20 names a roll call needs.
NAMES = [f'Член{chr(0x430 + i)} Гербов' for i in range(20)]
WITH_VOTE = ('Точка 1 (първа)\nДоклад относно първото.\n'
             "Резултат от гласуването: 'за' - 20, 'против' - 0 и 'въздържали се' - 0. Приема се.\n"
             + ''.join(f'     {i + 1}. {n}: За\n' for i, n in enumerate(NAMES)))
WITHOUT_VOTE = 'Точка 1 (първа)\nКлетва на новите съветници.\n'


def build(data, roster, *extra):
    return subprocess.run([sys.executable, '-I', str(SCRIPT), data, roster, *extra], capture_output=True, text=True)


class State(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        tmp = pathlib.Path(self.tmp.name)
        self.data, texts, self.roster = tmp / 'data', tmp / 'data' / 'protocols-text', tmp / 'councillors.json'
        texts.mkdir(parents=True)
        self.roster.write_text(json.dumps({'councillors': [
            {'name': n, 'fullName': n, 'party': 'gerb', 'term': '2023', 'value': ['2023-11-13', None]}
            for n in NAMES]}, ensure_ascii=False), encoding='utf-8')
        sessions = [{'id': '2024-02-08-02', 'no': 2, 'date': '2024-02-08', 'protocol': 'https://x/protokol-2'}]
        (self.data / 'sessions.json').write_text(json.dumps(sessions), encoding='utf-8')
        (texts / 'protokol-2024-02-08-02.layer.txt').write_text(WITH_VOTE, encoding='utf-8')
        first = build(self.data, self.roster)
        self.assertEqual(first.returncode, 0, first.stdout + first.stderr)
        # a new protocol with text and no roll-call vote
        sessions.append({'id': '2024-02-22-03', 'no': 3, 'date': '2024-02-22', 'protocol': 'https://x/protokol-3'})
        (self.data / 'sessions.json').write_text(json.dumps(sessions), encoding='utf-8')
        (texts / 'protokol-2024-02-22-03.layer.txt').write_text(WITHOUT_VOTE, encoding='utf-8')

    def tearDown(self):
        self.tmp.cleanup()

    def state(self):
        return json.loads((self.data / 'build-state.json').read_text(encoding='utf-8'))['protocols']

    def test_a_failed_check_is_not_forgotten_by_the_next_run(self):
        for _ in range(2):
            done = build(self.data, self.roster)
            self.assertEqual(done.returncode, 1)
            self.assertIn('new protocol without any roll-call vote (2024-02-22-03)', done.stdout)
        self.assertEqual(self.state(), ['2024-02-08-02'])

    def test_a_protocol_read_and_acknowledged_passes_and_is_remembered(self):
        done = build(self.data, self.roster, '--no-roll-call', '2024-02-22-03')
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn('acknowledged as without a roll-call vote: 2024-02-22-03', done.stdout)
        self.assertEqual(self.state(), ['2024-02-08-02', '2024-02-22-03'])
        later = build(self.data, self.roster)
        self.assertEqual(later.returncode, 0, later.stdout + later.stderr)

    def test_an_id_that_is_no_new_protocol_without_votes_stops(self):
        for wrong in ('2024-02-22-30', '2024-02-08-02'):
            done = build(self.data, self.roster, '--no-roll-call', '2024-02-22-03', wrong)
            self.assertNotEqual(done.returncode, 0)
            self.assertIn(f'--no-roll-call {wrong}: not a new protocol without a roll-call vote', done.stderr)
            self.assertEqual(self.state(), ['2024-02-08-02'])


def roll(ballots):
    """A numbered roll call of NAMES with these ballots, in order."""
    return ''.join(f'     {i + 1}. {n}: {b}\n' for i, (n, b) in enumerate(zip(NAMES, ballots)))


# Three votes: a plain adoption; an adoption the chairman announced with fewer „за“ than the rest, which the audit
# lists for a person to read; and a vote on the leading committee's opinion, which the audit counts by its reason.
AUDITED = ('Точка 1 (първа)\nДоклад относно първото.\n'
           "Резултат от гласуването: 'за' - 20, 'против' - 0 и 'въздържали се' - 0. Приема се.\n"
           + roll(['За'] * 20)
           + 'Господин Председател: Благодаря.\nИзказване.\nИзказване.\nИзказване.\nИзказване.\n'
           "Резултат от гласуването: 'за' - 9, 'против' - 10 и 'въздържали се' - 1. Г-н Член Гербов казва, че "
           "не е успял да гласува и гласът му да се зачете „За“. Г-н Член Гербов казва, че не е успял да гласува "
           'и гласът му да се зачете „За“. Приема се предложението.\n'
           + roll(['За'] * 9 + ['Против'] * 10 + ['Въздържал се'])
           + 'Господин Председател: Благодаря.\nИзказване.\nИзказване.\nИзказване.\nИзказване.\n'
           "Резултат от гласуването: 'за' - 12, 'против' - 8 и 'въздържали се' - 0. Не се приема становището на "
           'водещата Постоянна комисия по финанси.\n'
           + roll(['За'] * 12 + ['Против'] * 8))


class Audit(unittest.TestCase):
    def test_the_audit_counts_opinion_votes_and_lists_adoptions_to_read(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            data, roster = tmp / 'data', tmp / 'councillors.json'
            (data / 'protocols-text').mkdir(parents=True)
            roster.write_text(json.dumps({'councillors': [
                {'name': n, 'fullName': n, 'party': 'gerb', 'term': '2023', 'value': ['2023-11-13', None]}
                for n in NAMES]}, ensure_ascii=False), encoding='utf-8')
            (data / 'sessions.json').write_text(json.dumps(
                [{'id': '2024-02-08-02', 'no': 2, 'date': '2024-02-08', 'protocol': 'https://x/protokol-2'}]),
                encoding='utf-8')
            (data / 'protocols-text' / 'protokol-2024-02-08-02.layer.txt').write_text(AUDITED, encoding='utf-8')
            done = build(data, roster)
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            self.assertRegex(done.stdout, r'\n  opinion-vote +1\n')
            self.assertRegex(done.stdout, r'\n  verified +2\n')
            listed = done.stdout.split('for reading, never for deciding', 1)[1].splitlines()
            self.assertIn('(1)', listed[0])
            # the outcome's end, where the chairman's verdict stands, after the declarations that open it
            line = listed[1].strip()
            self.assertTrue(line.startswith('2024-02-08-02-2 p.1 9/10/1: '), line)
            self.assertTrue(line.endswith('гласът му да се зачете „За“. Приема се предложението.'), line)
            self.assertEqual(len(line) - len('2024-02-08-02-2 p.1 9/10/1: '), 120)


if __name__ == '__main__':
    unittest.main()
