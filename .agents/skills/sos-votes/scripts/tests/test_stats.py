"""Tests of stats.py: the definitions of a contested vote, a group's majority, cohesion and agreement."""

import collections
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from stats import is_contested, majority, summarize  # noqa: E402


def vote(ballots, passed=True):
    """A vote of summarize's shape, its totals counted from the ballots."""
    counts = collections.Counter(x for _, x in ballots)
    return {'totals': {k: counts[k] for k in ('for', 'against', 'abstain')}, 'passed': passed, 'ballots': ballots}


class Majority(unittest.TestCase):
    def test_majority(self):
        self.assertEqual(majority({'for': 3, 'against': 1}), 'for')
        self.assertIsNone(majority({'for': 2, 'against': 2}))
        self.assertIsNone(majority({}))

    def test_a_single_ballot_is_a_majority_and_zeros_are_none(self):
        self.assertEqual(majority({'abstain': 1}), 'abstain')
        self.assertIsNone(majority({'for': 0, 'against': 0, 'abstain': 0}))

    def test_a_tie_for_first_is_none_whatever_the_third(self):
        self.assertIsNone(majority({'for': 2, 'against': 2, 'abstain': 1}))
        self.assertEqual(majority({'for': 1, 'against': 1, 'abstain': 2}), 'abstain')


class Contested(unittest.TestCase):
    def test_contested(self):
        self.assertTrue(is_contested({'for': 40, 'against': 8, 'abstain': 2}, True))     # 10 of 50
        self.assertFalse(is_contested({'for': 41, 'against': 7, 'abstain': 2}, True))    # 9 of 50
        self.assertTrue(is_contested({'for': 50, 'against': 0, 'abstain': 0}, False))

    def test_the_minority_may_be_the_for_side(self):
        self.assertTrue(is_contested({'for': 10, 'against': 30, 'abstain': 10}, True))

    def test_no_ballots_is_contested_only_when_not_passed(self):
        self.assertFalse(is_contested({'for': 0, 'against': 0, 'abstain': 0}, True))
        self.assertTrue(is_contested({'for': 0, 'against': 0, 'abstain': 0}, False))


class Summarize(unittest.TestCase):
    def test_tied_group_has_no_position_in_agreement(self):
        # 10 contested votes: A all for, B split 1-1 → no pair 'A|B'; C all for agrees with A on all ten
        votes = [vote([('A', 'for'), ('A', 'for'), ('B', 'for'), ('B', 'against'), ('C', 'for'), ('C', 'for')],
                      passed=False) for _ in range(10)]
        s = summarize(votes)
        self.assertNotIn('A|B', s['agreement'])
        self.assertNotIn('B|C', s['agreement'])
        self.assertEqual(s['agreement']['A|C'], [1.0, 10])

    def test_cohesion_counts_the_tied_vote(self):
        # B split 1-1 in every vote → cohesion['B'] == 0.5: a tie has no majority, but its ballots still count
        votes = [vote([('A', 'for'), ('A', 'for'), ('B', 'for'), ('B', 'against')], passed=False) for _ in range(3)]
        s = summarize(votes)
        self.assertEqual(s['cohesion']['B'], 0.5)
        self.assertEqual(s['cohesion']['A'], 1.0)

    def test_counts_and_what_enters_cohesion(self):
        clear = vote([('A', 'for')] * 30 + [('B', 'for')] * 20)                      # not contested
        split = vote([('A', 'for')] * 30 + [('B', 'against')] * 19 + [('B', 'for')])  # 20 of 50 against
        lone = vote([('A', 'for')] * 30 + [('B', 'against')] * 2 + [('V', 'abstain')], passed=False)
        s = summarize([clear, split, lone])
        self.assertEqual((s['votes'], s['contested'], s['failed']), (3, 2, 1))
        # only contested votes count, and, for unity alone, only a group with two ballots in the vote: V has one
        self.assertEqual(s['cohesion'], {'A': 1.0, 'B': 0.955})
        self.assertEqual(list(s['cohesion']), ['A', 'B'])  # highest first

    def test_agreement_needs_ten_shared_votes(self):
        votes = [vote([('A', 'for'), ('A', 'for'), ('B', 'against'), ('B', 'against')], passed=False)] * 9
        self.assertEqual(summarize(votes)['agreement'], {})
        votes.append(vote([('A', 'for'), ('A', 'for'), ('B', 'for'), ('B', 'for')], passed=False))
        self.assertEqual(summarize(votes)['agreement'], {'A|B': [0.1, 10]})

    def test_a_group_with_one_ballot_in_a_vote_has_a_position_in_it(self):
        # 10 contested votes: A two for; B two for in 7, a single ballot against in 3. The owner decided that one
        # ballot is a group's position too (one vote can be decisive): all ten count for the pair, 7 of them alike
        both = vote([('A', 'for'), ('A', 'for'), ('B', 'for'), ('B', 'for')], passed=False)
        lone = vote([('A', 'for'), ('A', 'for'), ('B', 'against')], passed=False)
        self.assertEqual(summarize([both] * 7 + [lone] * 3)['agreement'], {'A|B': [0.7, 10]})

    def test_a_one_member_group_is_paired_but_has_no_cohesion(self):
        # V has one councillor: no cohesion (unity needs two ballots in a vote), but a position in every vote it
        # voted in, and so a pair with A and with B; a tied B (one for, one against) is still no position
        votes = [vote([('A', 'for'), ('A', 'for'), ('V', 'for'), ('B', 'against'), ('B', 'against')], passed=False)
                 for _ in range(8)]
        votes += [vote([('A', 'for'), ('A', 'for'), ('V', 'against'), ('B', 'for'), ('B', 'against')], passed=False)
                  for _ in range(2)]
        s = summarize(votes)
        self.assertNotIn('V', s['cohesion'])
        self.assertEqual(s['agreement']['A|V'], [0.8, 10])
        self.assertNotIn('B|V', s['agreement'])  # 8 votes where B has a position: under ten
        self.assertNotIn('A|B', s['agreement'])

    def test_empty(self):
        self.assertEqual(summarize([]), {'votes': 0, 'contested': 0, 'failed': 0, 'cohesion': {}, 'agreement': {}})


if __name__ == '__main__':
    unittest.main()
