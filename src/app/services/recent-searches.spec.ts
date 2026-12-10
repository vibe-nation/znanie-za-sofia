import { MAX_RECENT_SEARCHES, readRecentSearches, storeRecentSearches, withRecentSearch } from './recent-searches';

describe('recent searches', () => {
  const KEY = 'znanie-za-sofia.test.recentSearches';
  afterEach(() => localStorage.removeItem(KEY));

  it('puts the latest first, each name once, and forgets the oldest', () => {
    expect(withRecentSearch(['А', 'Б'], 'В')).toEqual(['В', 'А', 'Б']);
    expect(withRecentSearch(['А', 'Б'], 'Б')).toEqual(['Б', 'А']);
    const full = Array.from({ length: MAX_RECENT_SEARCHES }, (_, i) => `Име ${i}`);
    expect(withRecentSearch(full, 'Ново')).toEqual(['Ново', ...full.slice(0, -1)]);
  });

  it('keeps the names between visits', () => {
    expect(readRecentSearches(KEY)).toEqual([]);
    storeRecentSearches(KEY, ['Б', 'А']);
    expect(readRecentSearches(KEY)).toEqual(['Б', 'А']);
  });

  it('reads a value that is no list of names as nothing searched for', () => {
    localStorage.setItem(KEY, '{not json');
    expect(readRecentSearches(KEY)).toEqual([]);
    localStorage.setItem(KEY, '{"roles":["А"]}');
    expect(readRecentSearches(KEY)).toEqual([]);
    localStorage.setItem(KEY, '["А",1,null]');
    expect(readRecentSearches(KEY)).toEqual(['А']);
  });
});
