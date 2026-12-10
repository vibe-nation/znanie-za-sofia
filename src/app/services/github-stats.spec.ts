import { GITHUB_STATS_TTL_MS, githubApiUrl, parseCachedStats } from './github-stats';

describe('githubApiUrl', () => {
  it('maps a repository page to its API address', () => {
    expect(githubApiUrl('https://github.com/vibe-nation/znanie-za-sofia')).toBe(
      'https://api.github.com/repos/vibe-nation/znanie-za-sofia',
    );
  });

  it('drops a trailing slash', () => {
    expect(githubApiUrl('https://github.com/vibe-nation/znanie-za-sofia/')).toBe(
      'https://api.github.com/repos/vibe-nation/znanie-za-sofia',
    );
  });
});

describe('parseCachedStats', () => {
  const now = 1_000_000_000_000;

  it('returns a fresh count', () => {
    const raw = JSON.stringify({ stars: 5, at: now - 1000 });
    expect(parseCachedStats(raw, now)).toEqual({ stars: 5 });
  });

  it('keeps a zero count', () => {
    const raw = JSON.stringify({ stars: 0, at: now });
    expect(parseCachedStats(raw, now)).toEqual({ stars: 0 });
  });

  it('drops a count older than the TTL', () => {
    const raw = JSON.stringify({ stars: 5, at: now - GITHUB_STATS_TTL_MS - 1 });
    expect(parseCachedStats(raw, now)).toBeNull();
  });

  it('drops a count stamped in the future', () => {
    const raw = JSON.stringify({ stars: 5, at: now + 1000 });
    expect(parseCachedStats(raw, now)).toBeNull();
  });

  it('returns null for nothing, bad JSON and missing fields', () => {
    expect(parseCachedStats(null, now)).toBeNull();
    expect(parseCachedStats('{', now)).toBeNull();
    expect(parseCachedStats(JSON.stringify({ stars: 5 }), now)).toBeNull();
    expect(parseCachedStats(JSON.stringify({ stars: '5', at: now }), now)).toBeNull();
  });
});
