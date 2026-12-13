import { methodTexts, type MethodInput } from './method';

/* The file of December 2026, as its summary gives it. */
const REAL: MethodInput = {
  from: { no: 2, date: '2024-02-08' },
  asOf: { no: 72, date: '2026-11-19' },
  protocols: 72,
  audit: {
    votes: 3090,
    verified: 2853,
    reasons: { 'count-mismatch': 28, 'count-unread': 93, 'outcome-unread': 31, 'opinion-vote': 90, 'no-quorum': 4 },
    declared: 1222,
    scanned: 1013,
    missed: 9,
    checkedByHand: { date: '2026-12-13', votes: 49, protocols: 11 },
  },
  tiles: { votes: 3090, verified: 2853, contested: 490, failed: 236, sessions: 64 },
  roster: [
    { kind: 'group', heading: 'ГЕРБ–СДС', group: 0, members: [{ name: 'Анна Стойкова', slug: 'anna-stoykova' }] },
    { kind: 'substitute', heading: 'Временно заместващ', members: [{ name: 'Антон Бранков', slug: 'anton-brankov' }] },
  ],
};

/* Other numbers everywhere, one vote with two reasons, nothing checked by hand, no substitute. */
const OTHER: MethodInput = {
  from: { no: 5, date: '2025-01-30' },
  asOf: { no: 9, date: '2025-06-12' },
  protocols: 1,
  audit: {
    votes: 120,
    verified: 117,
    reasons: { 'count-mismatch': 1, 'outcome-unread': 2 },
    declared: 3,
    scanned: 1,
    missed: 1,
    checkedByHand: null,
  },
  tiles: { votes: 120, verified: 117, contested: 20, failed: 4, sessions: 1 },
  roster: [{ kind: 'group', heading: 'БСП', group: 0, members: [{ name: 'Борис Бонев', slug: 'boris-bonev' }] }],
};

describe('methodTexts', () => {
  const all = (input: MethodInput) => methodTexts(input).join('\n');

  it('starts with where the votes come from, with the protocols the data names', () => {
    const [first] = methodTexts(REAL);
    expect(first).toContain('протоколите на заседанията на Столичния общински съвет');
    expect(first).toContain('PDF');
    expect(first).toContain('Прочетени са 72 протокола');
    expect(first).toContain('на страницата има гласувания от 64 от тях');
    expect(first).toContain('на всеки гласувал съветник');
    expect(first).toContain('от протокол № 2 от 08.02.2024 г. до протокол № 72 от 19.11.2026 г.');
  });

  it('says how many votes are verified, and that only they are counted', () => {
    const text = all(REAL);
    expect(text).toContain('От 3090 гласувания 2853 са сверени.');
    expect(text).toContain('несверено');
  });

  it('gives the reasons with their counts, and why they add up to more than the unverified votes', () => {
    const text = all(REAL);
    expect(text).toContain('(28)');
    expect(text).toContain('(93)');
    expect(text).toContain('(31)');
    expect(text).toContain('(4)');
    expect(text).toContain('гласувано е становището на водещата комисия, а не докладът (90)');
    // 246 reasons on 237 unverified votes: some votes have two.
    expect(text).toContain('сборът им (246) е по-голям от броя на несверените (237)');
  });

  it('says why a vote on the leading committee’s opinion is in the list and in no number', () => {
    const [, , , , , , , reports] = methodTexts(REAL);
    expect(reports).toContain(
      'Когато съветът гласува становището на водещата комисия, а не самия доклад (най-често защото комисията не го подкрепя), гласуването е в списъка, но не в числата: „за“ в него е глас за становището, не за доклада.'
    );
  });

  it('leaves out a reason no vote has, and the sum when the reasons add up', () => {
    const text = all({ ...REAL, audit: { ...REAL.audit, verified: 2934, reasons: { 'count-mismatch': 156 } } });
    expect(text).toContain('(156)');
    expect(text).not.toContain('становището на водещата комисия, а не докладът (');
    expect(text).not.toContain('кворум (');
    expect(text).not.toContain('сборът им');
  });

  it('counts the votes of scanned protocols', () => {
    expect(all(REAL)).toContain('1013 гласувания са от протоколи, в чийто PDF файл няма годен текст');
    expect(all(OTHER)).toContain('1 гласуване е от протокол, в чийто PDF файл няма годен текст');
    // The other protocols' text is the PDF file's own, which has slips of letters too.
    expect(all(REAL)).toContain(
      'В останалите протоколи текстът е този от самия PDF файл. И в него има грешки в отделни букви, затова понякога име се чете от повреден текст.'
    );
  });

  it('says that the page is that of the PDF file, with or without scans', () => {
    const page = 'Страницата при всяко гласуване е страницата на PDF файла; където на самата страница е отпечатан друг номер, картончето дава и двата.';
    expect(all(REAL)).toContain(page);
    const none = all({ ...REAL, audit: { ...REAL.audit, scanned: 0 } });
    expect(none).toContain(page);
    expect(none).not.toContain('В останалите');
    expect(none).toContain('Текстът на протоколите е този от самия PDF файл. И в него има грешки в отделни букви');
  });

  it('says what was checked by hand, and when', () => {
    expect(methodTexts(REAL)).toContain(
      'До 13.12.2026 г. на ръка са сравнени 49 сверени гласувания от 11 протокола със страниците на протоколите: страницата, обявените числа, изходът, по пет гласа от поименния списък, заявените след гласуването гласове и точката от дневния ред.'
    );
  });

  it('says the hand check in the singular where it is one vote of one protocol', () => {
    const one = all({ ...REAL, audit: { ...REAL.audit, checkedByHand: { date: '2026-12-20', votes: 1, protocols: 1 } } });
    expect(one).toContain('До 20.12.2026 г. на ръка е сравнено 1 сверено гласуване от 1 протокол със страниците на протоколите:');
  });

  it('leaves the hand check out when there was none', () => {
    expect(all(OTHER)).not.toContain('на ръка');
    expect(methodTexts(OTHER).length).toBe(methodTexts(REAL).length - 1);
  });

  it('opens with what the page does not have, of which the votes found by a search are one kind', () => {
    const [, , , , , missing] = methodTexts(REAL);
    expect(missing.startsWith('На страницата няма: гласуванията без поименен списък или с по-малко от 20 разчетени имена в него; ')).toBeTrue();
    expect(missing).toContain('проверките на кворума, които не са гласувания по предложение; ');
    expect(missing).toContain(
      'гласуване, след което съветът е прегласувал (на страницата е само последното, а ако то е отпечатано без поименен списък, няма нито едното); '
    );
    /* The two causes are examples, not the whole account: the search finds such votes, it does not say why each was missed. */
    expect(missing).toContain(
      'и гласуванията, чийто резултат е отпечатан във вид, който автоматичното четене не разпознава (например под друго заглавие, или с повреден при машинното разчитане ред). '
    );
    // The 9 are what a search found of the last kind, not the sum of what is missing.
    expect(missing).toContain('Търсене в текста на протоколите е намерило 9 гласувания от последния вид, отпечатани с поименен списък.');
    expect(missing).not.toMatch(/^Намерен/);
    expect(all(OTHER)).toContain('Търсене в текста на протоколите е намерило 1 гласуване от последния вид, отпечатано с поименен списък.');
    expect(all(REAL)).toContain('от ноември 2023 до януари 2024 г.');
  });

  it('says nothing of missed votes the file does not count', () => {
    const text = all({ ...REAL, audit: { ...REAL.audit, missed: undefined } });
    expect(text).not.toContain('търсене в текста');
    expect(text).toContain('На страницата няма: ');
    expect(text).toContain('от ноември 2023 до януари 2024 г.');
  });

  it('explains the substitute only where there is one', () => {
    expect(all(REAL)).toContain('Временно заместващ');
    expect(all(OTHER)).not.toContain('Временно заместващ');
  });

  it('ends with the protocol the data reaches', () => {
    const texts = methodTexts(REAL);
    expect(texts[texts.length - 1]).toBe('Данни до протокол № 72 от 19.11.2026 г.');
    const other = methodTexts(OTHER);
    expect(other[other.length - 1]).toBe('Данни до протокол № 9 от 12.06.2025 г.');
  });

  it('follows the numbers of the data, in the singular where there is one', () => {
    const text = all(OTHER);
    expect(text).toContain('Прочетен е 1 протокол');
    expect(text).toContain('От 120 гласувания 117 са сверени.');
    expect(text).not.toContain('3090');
  });

  it('says what is counted where a councillor declared a ballot and the roll call has one', () => {
    expect(all(REAL)).toContain('когато в списъка има глас на съветник, направил такова изявление, не се брои нито записаният, нито заявеният');
  });

  it('says the deciding vote of a report as the code takes it', () => {
    expect(all(REAL)).toContain('последното по основния въпрос, или прегласуването след него, ако има такова');
    expect(all(REAL)).not.toContain('прегласуването му');
  });

  it('says the independents are compared one by one, for the time they are independent, and where their earlier ballots are', () => {
    const text = all(REAL);
    expect(text).toContain(
      'сравнява се само там, където общите гласувания са поне 10. ' +
        'Независимите съветници са сравнени с групите един по един, само в гласуванията от времето, в което са независими; ' +
        'гласовете им отпреди това са в числата на тогавашната им група. ' +
        'В таблицата „Независими“ стоят и заедно: като мнозинството от независимите, гласували в съответното гласуване, макар да не са група и да нямат обща позиция.'
    );
  });

  it('gives a group a position from one ballot, and never compares a councillor with their own', () => {
    const text = all(REAL);
    expect(text).toContain(
      'Позицията на група в едно гласуване е гласът („за“, „против“ или „въздържал се“), който са дали най-много от гласувалите ѝ членове, ' +
        'и когато е гласувал само един: и един глас може да е решаващ. При равенство групата няма позиция в това гласуване. ' +
        'Съветник не се сравнява със собствения си глас: където от групата е гласувал само съветникът, това гласуване не се брои в сравнението със своята група.'
    );
    expect(text).toContain('делът ѝ е от всички доклади на комисията, така че доклад, по който не е гласувал никой от групата, не е подкрепен от нея.');
    expect(text).not.toMatch(/двама/);
  });

  it('says nothing of the unity of a group, which the page no longer shows', () => {
    expect(all(REAL)).not.toMatch(/[Ее]динств|единн/);
  });

  it('never prints a missing number, nor the words the page does not use', () => {
    const bare: MethodInput = {
      ...OTHER,
      audit: { votes: 0, verified: 0, reasons: {}, declared: 0, scanned: 0, checkedByHand: null },
      tiles: { votes: 0, verified: 0, contested: 0, failed: 0, sessions: 0 },
    };
    for (const input of [REAL, OTHER, bare]) {
      const text = all(input);
      expect(text).not.toMatch(/NaN|undefined|null|кохезия|спорн|роля/);
    }
  });

  it('says how the categories were set, that they may err, and that they are in no number but the list’s own', () => {
    const text = all(REAL);
    expect(text).toContain('Категориите в списъка (по предмет, по вид на решението, по вносител, по район и по дружество) са определени с правила');
    expect(text).toContain('Правилата четат думи, а не смисъл');
    expect(text).toContain('Категориите само стесняват списъка и броя на гласовете над него');
  });
});
