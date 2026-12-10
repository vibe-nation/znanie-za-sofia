import { readPersonsParam, writePersonsParam } from './person-param';

const ROSTER = ['Боян Петканов', 'Бойко Борисов', 'Ангел Ангелов'];

describe('writePersonsParam', () => {
  it('joins the names as Latin slugs, in pick order', () => {
    expect(writePersonsParam(new Set(['Бойко Борисов', 'Ангел Ангелов']))).toBe('Boyko-Borisov,Angel-Angelov');
  });

  it('is null with no picks, so the param leaves the URL', () => {
    expect(writePersonsParam(new Set())).toBeNull();
  });
});

describe('readPersonsParam', () => {
  it('reads back what was written, in the same order', () => {
    expect(readPersonsParam(writePersonsParam(['Ангел Ангелов', 'Бойко Борисов']), ROSTER)).toEqual(['Ангел Ангелов', 'Бойко Борисов']);
  });

  it('takes Cyrillic and any casing', () => {
    expect(readPersonsParam('Бойко Борисов,angel-angelov', ROSTER)).toEqual(['Бойко Борисов', 'Ангел Ангелов']);
  });

  it('drops a name the roster does not hold', () => {
    expect(readPersonsParam('Nyakoy-Drug,Boyko-Borisov', ROSTER)).toEqual(['Бойко Борисов']);
  });

  it('keeps a name once', () => {
    expect(readPersonsParam('Boyko-Borisov,boyko-borisov', ROSTER)).toEqual(['Бойко Борисов']);
  });

  it('reads nothing from an absent or empty param', () => {
    expect(readPersonsParam(null, ROSTER)).toEqual([]);
    expect(readPersonsParam('', ROSTER)).toEqual([]);
  });
});
