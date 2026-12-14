import { textHasQueryWords, textMatchesQuery } from './name-query';

describe('textHasQueryWords', () => {
  it('matches the start of a word, whatever the case and the quotes', () => {
    expect(textHasQueryWords('„Метрополитен“ ЕАД', 'метро')).toBeTrue();
    expect(textHasQueryWords('„Метрополитен“ ЕАД', '„МЕТРОПОЛИТЕН“')).toBeTrue();
  });

  it('misses a run of letters inside a word', () => {
    expect(textHasQueryWords('„Метрополитен“ ЕАД', 'политен')).toBeFalse();
  });

  it('matches every word of the query, in any order and apart', () => {
    expect(textHasQueryWords('Иван Петров Иванов', 'иванов иван')).toBeTrue();
    expect(textHasQueryWords('Иван Петров Иванов', 'иван георгиев')).toBeFalse();
  });

  it('takes a number only as a whole word', () => {
    expect(textHasQueryWords('ДКЦ 17', 'дкц 17')).toBeTrue();
    expect(textHasQueryWords('ДКЦ 17', 'дкц 1')).toBeFalse();
    expect(textHasQueryWords('ДКЦ 7', 'дкц 17')).toBeFalse();
  });

  it('misses an absent text and a query of no words', () => {
    expect(textHasQueryWords(undefined, 'метро')).toBeFalse();
    expect(textHasQueryWords('Метрополитен', ' „“ ')).toBeFalse();
  });
});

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
