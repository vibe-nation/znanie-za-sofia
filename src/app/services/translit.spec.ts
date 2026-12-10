import { cyrillicToLatin, latinSlug, latinToCyrillic, nameKey } from './translit';

describe('cyrillicToLatin', () => {
  it('renders the multi-letter cells of the Streamlined System', () => {
    expect(cyrillicToLatin('жчшщцюя')).toBe('zhchshshttsyuya');
  });

  it('keeps the case of the source letter', () => {
    expect(cyrillicToLatin('Желязков')).toBe('Zhelyazkov');
    expect(cyrillicToLatin('Фандъкова')).toBe('Fandakova');
  });

  it('shortens word-final -ия to -ia, the law’s one general exception', () => {
    expect(cyrillicToLatin('комисия')).toBe('komisia');
    expect(cyrillicToLatin('антикорупционната комисия')).toBe('antikoruptsionnata komisia');
  });

  it('leaves -ия alone when the word continues', () => {
    expect(cyrillicToLatin('Министерския')).toBe('Ministerskia');
    expect(cyrillicToLatin('сияние')).toBe('siyanie');
  });

  it('passes non-Bulgarian characters through', () => {
    expect(cyrillicToLatin('Председател на ВКС')).toBe('Predsedatel na VKS');
    expect(cyrillicToLatin('„Пристанище Варна“ ЕАД')).toBe('„Pristanishte Varna“ EAD');
    expect(cyrillicToLatin('2013-06-14')).toBe('2013-06-14');
  });

  it('renders full names', () => {
    expect(cyrillicToLatin('Васил Терзийски')).toBe('Vasil Terziyski');
    expect(cyrillicToLatin('Александър Николов')).toBe('Aleksandar Nikolov');
    expect(cyrillicToLatin('Любен Параланов')).toBe('Lyuben Paralanov');
  });
});

describe('latinToCyrillic', () => {
  it('reads the digraphs longest-match-first', () => {
    expect(latinToCyrillic('sht')).toBe('щ');
    expect(latinToCyrillic('shte')).toBe('ще');
    expect(latinToCyrillic('tsar')).toBe('цар');
  });

  it('restores word-final -ia', () => {
    expect(latinToCyrillic('komisia')).toBe('комисия');
  });

  it('round-trips names that use no lossy cell', () => {
    for (const name of ['Терзийски', 'Параланов', 'Малинов', 'Горанов', 'комисия']) {
      expect(latinToCyrillic(cyrillicToLatin(name))).toBe(name);
    }
  });

  /* The forward map is not injective, and this is the documented consequence —
     pinned so nobody mistakes the reverse direction for an inverse and starts
     resolving names through it. */
  it('cannot recover ъ or ь, which both share a Latin letter', () => {
    expect(latinToCyrillic(cyrillicToLatin('Министър'))).toBe('Министар');
    expect(latinToCyrillic(cyrillicToLatin('Александър'))).toBe('Александар');
  });

  it('is a no-op on Cyrillic input', () => {
    expect(latinToCyrillic('Председател на ДАНС')).toBe('Председател на ДАНС');
  });
});

describe('latinSlug', () => {
  it('collapses everything that is not a letter or digit to a hyphen', () => {
    expect(latinSlug('Председател на ДАНС')).toBe('Predsedatel-na-DANS');
    expect(latinSlug('Министър-председател')).toBe('Ministar-predsedatel');
    expect(latinSlug('Народен представител - ДПС')).toBe('Naroden-predstavitel-DPS');
  });

  it('trims the hyphens punctuation leaves at the ends', () => {
    expect(latinSlug('„Пристанище Варна“ ЕАД')).toBe('Pristanishte-Varna-EAD');
  });
});

describe('nameKey', () => {
  it('folds a Cyrillic name and its own slug onto one key', () => {
    expect(nameKey('Председател на ДАНС')).toBe(nameKey('Predsedatel-na-DANS'));
  });

  it('ignores case and separator noise, so a hand-typed link still resolves', () => {
    expect(nameKey('predsedatel na dans')).toBe(nameKey('Председател на ДАНС'));
  });

  it('keeps distinct institutions distinct', () => {
    expect(nameKey('Председател на ВКС')).not.toBe(nameKey('Председател на ВАС'));
    expect(nameKey('Президент')).not.toBe(nameKey('Вицепрезидент'));
  });
});
