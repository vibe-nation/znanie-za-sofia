import { decode, type Votes, type VotesFile } from './model';
import { agreement, cohesion, committeeRows, groupTables, inPeriod, profile, shownGroups, tiles } from './stats';

/* The page's numbers against what `site.py` of the `sos-votes` skill wrote
   into the file's `check`, counted in Python by `stats.summarize` over the same
   verified votes and sure seats. The two are written apart on purpose: if they
   ever part, one of them has a definition wrong, and this says where.

   Python rounds to three places, half to even, and JavaScript would round a
   half up: a share is therefore held to within half a thousandth, a count to
   the exact number. */

const TOLERANCE = 0.0005 + 1e-9;

describe('the numbers of council-votes.json', () => {
  let votes: Votes;

  beforeAll(async () => {
    // Karma serves `public/` at the root, as the build does (`assets` of the `test` target)
    const response = await fetch('/data/council-votes.json');
    expect(response.ok).withContext('fetch /data/council-votes.json').toBeTrue();
    votes = decode((await response.json()) as VotesFile);
  });

  it('has a check for all and for every year', () => {
    const years = [...new Set(votes.votes.map((v) => v.year))].sort();
    expect(Object.keys(votes.file.check).sort()).toEqual(['all', ...years].sort());
  });

  it('give the same tiles, cohesion and agreement as check, for all and every year', () => {
    for (const [period, check] of Object.entries(votes.file.check)) {
      const of = inPeriod(votes, period);
      const names = votes.file.groups.map((g) => g.name);

      const t = tiles(of);
      expect([t.verified, t.contested, t.failed]).withContext(`${period}: verified, contested, failed`).toEqual([check.votes, check.contested, check.failed]);

      const mine = new Map(cohesion(votes, of).map((c) => [names[c.group], c.share]));
      expect([...mine.keys()].sort())
        .withContext(`${period}: cohesion groups`)
        .toEqual(Object.keys(check.cohesion).sort());
      for (const [name, share] of Object.entries(check.cohesion)) {
        expect(Math.abs((mine.get(name) ?? NaN) - share))
          .withContext(`${period}: cohesion of ${name}, ${mine.get(name)} against ${share}`)
          .toBeLessThanOrEqual(TOLERANCE);
      }

      // Python names a pair by the two names in code-point order, which is the default sort of JavaScript too
      const pairs = new Map(agreement(votes, of).map((p) => [[names[p.a], names[p.b]].sort().join('|'), [p.share, p.votes] as const]));
      expect([...pairs.keys()].sort())
        .withContext(`${period}: agreement pairs`)
        .toEqual(Object.keys(check.agreement).sort());
      for (const [pair, [share, n]] of Object.entries(check.agreement)) {
        const [myShare, myN] = pairs.get(pair) ?? [NaN, NaN];
        expect(myN).withContext(`${period}: agreement votes of ${pair}`).toBe(n);
        expect(Math.abs(myShare - share))
          .withContext(`${period}: agreement of ${pair}, ${myShare} against ${share}`)
          .toBeLessThanOrEqual(TOLERANCE);
      }
    }
  });

  it('show ВМРО, of one councillor, as a group, and „Независими“ as a whole in the table of the groups only', () => {
    const of = inPeriod(votes, 'all');
    const names = votes.file.groups.map((g) => g.name);
    const vmro = names.indexOf('ВМРО');
    const independent = names.indexOf('Независими');
    const tables = groupTables(votes, of);
    expect(tables.shown).toContain(vmro);
    expect(tables.shown).not.toContain(independent);
    expect(tables.table[tables.table.length - 1]).toBe(independent);
    expect(tables.agreement.filter((p) => p.a === vmro || p.b === vmro).length).toBe(tables.table.length - 1);
    expect(committeeRows(votes, of, false).every((r) => r.groups.some((g) => g.group === vmro) && !r.groups.some((g) => g.group === independent))).toBeTrue();
    expect(shownGroups(votes, of)).not.toContain(independent);
    // Карлос Контрера, its one councillor, is compared with every other group and never with his own ballots
    const kontrera = votes.file.members.findIndex((m) => m.slug === 'karlos-kontrera');
    const groups = profile(votes, of, kontrera, false).withGroups.map((g) => g.group);
    expect(groups).not.toContain(vmro);
    expect(groups.length).toBeGreaterThan(0);
  });
});
