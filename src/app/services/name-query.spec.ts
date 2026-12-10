import { textMatchesQuery } from './name-query';

describe('textMatchesQuery', () => {
  it('matches a run of letters inside the text', () => {
    expect(textMatchesQuery('Бойко Борисов', 'борис')).toBeTrue();
  });

  it('matches every word of the query, in any order', () => {
    expect(textMatchesQuery('Бойко Борисов', 'борисов бойко')).toBeTrue();
  });

  it('matches words that are not side by side — a first name with a company', () => {
    expect(textMatchesQuery('Петър Петров – „Топлофикация София“', 'петър топлофикация')).toBeTrue();
  });

  it('misses when any one word is missing', () => {
    expect(textMatchesQuery('Петър Петров – „Топлофикация София“', 'петър булгаргаз')).toBeFalse();
  });

  it('misses an absent text', () => {
    expect(textMatchesQuery(undefined, 'петьо')).toBeFalse();
  });
});
