"""Tests of committees.py: the stop on too many leading committees not recognised comes before any write."""

import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parent.parent / 'committees.py'
sys.path.insert(0, str(SCRIPT.parent))
from lead import NAMES  # noqa: E402


class Committees(unittest.TestCase):
    def test_too_many_unrecognised_leaders_stop_before_the_file_is_written(self):
        # one point of two names its leading committee in words lead.py does not know: 50% unrecognised, far over
        # the 1% the script allows. The file must be as it was, not rewritten and then left for a person to restore.
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            (tmp / 'protocols-text').mkdir()
            (tmp / 'protocols-text' / 'protokol-2024-01-01-01.layer.txt').write_text(
                'Точка 1 (Първа)\nПостоянната комисия по финанси и бюджет, като водеща, подкрепя доклада.\n'
                'Точка 2 (Втора)\nПостоянната комисия по нещо непознато, като водеща, подкрепя доклада.\n',
                encoding='utf-8')
            (tmp / 'committees.json').write_text(json.dumps({'committees': [{'id': key} for key in NAMES]}),
                                                 encoding='utf-8')
            work = tmp / 'committee-work.json'
            before = json.dumps({'description': 'kept', 'reports': 7, 'money': {'year': 2026}}, indent=2) + '\n'
            work.write_text(before, encoding='utf-8')
            run = subprocess.run([sys.executable, '-I', str(SCRIPT), tmp, tmp / 'committees.json', work],
                                 capture_output=True, text=True)
            self.assertNotEqual(run.returncode, 0)
            self.assertIn('too many leading committees not recognised', run.stderr)
            self.assertEqual(work.read_text(encoding='utf-8'), before)


if __name__ == '__main__':
    unittest.main()
