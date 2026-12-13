"""The definitions behind every number of the votes: a contested vote, a group's position, cohesion, agreement.

analyze.py (summary.json, the dashboard) and site.py (the site's own check) both count with these, so the two
cannot drift apart. The site's page counts in TypeScript and must repeat them exactly: its numbers are checked
against what site.py writes.

Pure functions, standard library only. A vote here is {'totals': {for, against, abstain}, 'passed': bool,
'ballots': [(group, vote), ...]}: the caller decides which ballots are sure enough to count.
"""
import collections
import itertools

KEYS = ('for', 'against', 'abstain')

# Unity (cohesion) of a group is counted only over the votes in which at least two of its members cast a ballot:
# one ballot is always united with itself. Unity alone keeps this floor. A group's position has none: the owner
# decided that a group whose one member voted has that ballot for its position, as one vote can be decisive and
# the parties with one councillor are to be compared too.
UNITY_MIN_BALLOTS = 2


def majority(counts):
    """The single most frequent of for/against/abstain, or None on a tie for first or with no ballots.

    This is a group's position in a vote, from the ballots of its members who voted, also when only one did. A tie
    is no position: the old code let the roll call's order decide, which made a group's "position" depend on whose
    name comes first in the alphabet.
    """
    top = max((counts.get(k, 0) for k in KEYS), default=0)
    winners = [k for k in KEYS if counts.get(k, 0) == top]
    return winners[0] if top and len(winners) == 1 else None


def is_contested(totals, passed):
    """The minority (the smaller of "for" and "against + abstain") is at least a fifth of the votes cast, or the
    motion was not adopted. Counted in integers, so that exactly a fifth is never lost to rounding."""
    cast = sum(totals[k] for k in KEYS)
    minority = min(totals['for'], totals['against'] + totals['abstain'])
    return not passed or (cast > 0 and 5 * minority >= cast)


def summarize(votes):
    """{'votes', 'contested', 'failed', 'cohesion': {group: share}, 'agreement': {'A|B': [share, n]}}.

    Cohesion of a group: on contested votes where at least two of its members voted, the share of their ballots
    that match the group's most frequent vote; a tie counts its larger half, as it is the most any one position
    got. Agreement of two groups: the share of contested votes, among those where both have a position, on which
    the two positions are the same; a group's position in a vote is the `majority` of its members who voted in it,
    one ballot included, a tie being none. Only pairs with at least 10 such votes, among the groups that have a
    position in some contested vote: a one-member group is paired too, though it has no cohesion.
    """
    contested = [v for v in votes if is_contested(v['totals'], v['passed'])]
    counts = []
    for v in contested:
        by = collections.defaultdict(collections.Counter)
        for group, x in v['ballots']:
            by[group][x] += 1
        counts.append(by)
    cohesion = {}
    for g in {g for by in counts for g in by}:
        num = den = 0
        for by in counts:
            c = by.get(g)
            if c and sum(c.values()) >= UNITY_MIN_BALLOTS:
                num += max(c.values())
                den += sum(c.values())
        if den:
            cohesion[g] = round(num / den, 3)
    positions = [{g: majority(c) for g, c in by.items()} for by in counts]
    agreement = {}
    for a, b in itertools.combinations(sorted({g for p in positions for g, x in p.items() if x}), 2):
        both = [(p.get(a), p.get(b)) for p in positions]
        both = [(x, y) for x, y in both if x and y]
        if len(both) >= 10:
            agreement[f'{a}|{b}'] = [round(sum(x == y for x, y in both) / len(both), 3), len(both)]
    return {'votes': len(votes), 'contested': len(contested), 'failed': sum(not v['passed'] for v in votes),
            'cohesion': dict(sorted(cohesion.items(), key=lambda x: (-x[1], x[0]))), 'agreement': agreement}
