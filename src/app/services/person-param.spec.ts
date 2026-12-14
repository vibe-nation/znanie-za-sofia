import {
  isPostParam,
  readCouncillorParam,
  readMandateParam,
  readPersonsParam,
  writeCouncillorParam,
  writeMandateParam,
  writePersonsParam,
} from './person-param';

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

describe('the councillor param', () => {
  const COUNCILLORS = [
    { name: 'Лорита Радева', fullName: 'Лорита Георгиева Радева' },
    { name: 'Лорита Радева', fullName: 'Лорита Георгиева Радева' },
    { name: 'Петър Иванов', fullName: 'Петър Атанасов Иванов' },
    { name: 'Петър Иванов', fullName: 'Петър Христов Иванов' },
  ];

  it('writes the three names as a Latin slug, and nothing with no card open', () => {
    expect(writeCouncillorParam('Лорита Георгиева Радева')).toBe('Lorita-Georgieva-Radeva');
    expect(writeCouncillorParam(null)).toBeNull();
  });

  it('reads back the three names, in any script and casing', () => {
    expect(readCouncillorParam('Lorita-Georgieva-Radeva', COUNCILLORS)).toBe('Лорита Георгиева Радева');
    expect(readCouncillorParam('Лорита Георгиева Радева', COUNCILLORS)).toBe('Лорита Георгиева Радева');
    expect(readCouncillorParam('petar-hristov-ivanov', COUNCILLORS)).toBe('Петър Христов Иванов');
  });

  it('takes a short name only one councillor has, however many mandates', () => {
    expect(readCouncillorParam('Lorita-Radeva', COUNCILLORS)).toBe('Лорита Георгиева Радева');
    expect(readCouncillorParam('Petar-Ivanov', COUNCILLORS)).toBeNull();
  });

  it('names nobody without the param, or with a name the data does not hold', () => {
    expect(readCouncillorParam(null, COUNCILLORS)).toBeNull();
    expect(readCouncillorParam('Nyakoy-Drug', COUNCILLORS)).toBeNull();
  });
});

describe('the mandate param', () => {
  const mandate = { id: 'council|Лорита Георгиева Радева|2011-11-08', from: Date.parse('2011-11-08') };
  const post = { id: `committee|territory|vice|Лорита Георгиева Радева|${Date.parse('2017-05-18')}`, from: Date.parse('2017-05-18') };

  it('names a mandate by its first day, and a post by its committee, role and first day', () => {
    expect(writeMandateParam(mandate)).toBe('2011-11-08');
    expect(writeMandateParam(post)).toBe('territory-vice-2017-05-18');
    expect(writeMandateParam(undefined)).toBeNull();
  });

  it('tells a post from a mandate', () => {
    expect(isPostParam('2011-11-08')).toBeFalse();
    expect(isPostParam('territory-vice-2017-05-18')).toBeTrue();
  });

  it('reads back the row it names, and none it does not', () => {
    expect(readMandateParam('territory-vice-2017-05-18', [mandate, post])).toBe(post);
    expect(readMandateParam('2011-11-08', [mandate, post])).toBe(mandate);
    expect(readMandateParam('2015-11-12', [mandate, post])).toBeUndefined();
    expect(readMandateParam(null, [mandate, post])).toBeUndefined();
  });
});
