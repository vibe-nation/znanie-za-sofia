/* „Как са изчислени числата“, the text at the foot of the page of the
   council's votes: where the votes come from, what „сверено“ means and how
   many are, why the rest are not, what the page leaves out, the words of the
   page, and how far the data goes.

   Built from the summary the build prerenders (`VotesSummary`), so that the
   build writes the text into the page too, and every number in it is the
   data's: a sentence whose number is nought, or that the file does not give,
   is left out rather than printed with a gap. Each sentence says only what
   the scripts of `sos-votes` do (their docstrings: `parse.py`, `protocol.py`,
   `analyze.py`, `site.py`) and what the page's own numbers do (`stats.ts`).
   The words are those of the page: never „кохезия“, „спорно“ or „роля“, and
   none that change with a councillor's gender. */

import { dayLabel } from './list';
import type { Reason } from './model';
import type { VotesSummary } from './stats';

/** What the text is built from: the summary's, so that the build has it. */
export type MethodInput = Pick<VotesSummary, 'audit' | 'from' | 'asOf' | 'protocols' | 'tiles' | 'roster'>;

/* Each reason a vote is not verified, as the page says it, in the order the
   checks of `parse.py` run. */
const REASONS: readonly [Reason, string][] = [
  ['count-mismatch', 'поименният списък дава други числа от обявените'],
  ['count-unread', 'обявено число не се чете в протокола'],
  ['outcome-unread', 'от думите на председателя не се разбира дали предложението е прието'],
  ['opinion-vote', 'гласувано е становището на водещата комисия, а не докладът'],
  ['no-quorum', 'решение не е взето поради липса на кворум'],
];

/** „1 гласуване“, „12 гласувания“. */
function votesOf(n: number): string {
  return n === 1 ? '1 гласуване' : `${n} гласувания`;
}

/** „1 протокол“, „12 протокола“: the counting form after a numeral. */
function protocolsOf(n: number): string {
  return n === 1 ? '1 протокол' : `${n} протокола`;
}

function day(iso: string): string {
  return `${dayLabel(iso)} г.`;
}

function sources(input: MethodInput): string {
  const { protocols, from, asOf, tiles } = input;
  const read = protocols === 1 ? 'Прочетен е 1 протокол' : `Прочетени са ${protocols} протокола`;
  return (
    'Гласуванията са взети от протоколите на заседанията на Столичния общински съвет, които съветът публикува на сайта си като PDF файлове. ' +
    'При всяко поименно гласуване протоколът дава обявените от председателя числа („за“, „против“, „въздържали се“) ' +
    'и номериран списък с името и гласа на всеки гласувал съветник. ' +
    /* `tiles.sessions` counts the sittings with a vote on the page, not
       those with a roll call: № 1 has one, among the votes the reading
       missed (`audit.missed`). */
    `${read}; на страницата има гласувания от ${tiles.sessions} от тях, ` +
    `от протокол № ${from.no} от ${day(from.date)} до протокол № ${asOf.no} от ${day(asOf.date)}`
  );
}

function verified(input: MethodInput): string {
  const { votes, verified: sure } = input.audit;
  return (
    'Гласуване е „сверено“, когато преброените гласове от поименния списък дават точно числата, които е обявил председателят на заседанието, ' +
    'а от думите на председателя се разбира дали предложението е прието. ' +
    'Изходът се взема само от тези думи, никога от числата: нужното мнозинство е различно за различните решения. ' +
    `От ${votesOf(votes)} ${sure} ${sure === 1 ? 'е сверено' : 'са сверени'}. ` +
    'Освен в общия брой гласувания, само сверените влизат в числата и сравненията на страницата. Останалите са в списъка със знак „несверено“ и причината.'
  );
}

function reasons(input: MethodInput): string | null {
  const { votes, verified: sure, reasons: counts } = input.audit;
  const given = REASONS.map(([reason, words]) => [counts[reason] ?? 0, words] as const).filter(([n]) => n > 0);
  if (given.length === 0) return null;
  const sum = given.reduce((s, [n]) => s + n, 0);
  const unverified = votes - sure;
  const more = sum > unverified ? `, затова сборът им (${sum}) е по-голям от броя на несверените (${unverified})` : '';
  return (
    `Гласуване остава несверено, когато ${given.map(([n, words]) => `${words} (${n})`).join('; ')}. ` +
    `В скобите е броят на гласуванията с тази причина. Едно гласуване може да има повече от една причина${more}.`
  );
}

/* What the reader is told of the text the votes were read from: for some
   protocols the PDF file has no usable text, and they were read by OCR for
   the page; the others' text is the file's own, which has slips of letters
   too. Who made that text is not said: nobody checked it. */
function scanned(input: MethodInput): string {
  const n = input.audit.scanned;
  const page = 'Страницата при всяко гласуване е страницата на PDF файла; където на самата страница е отпечатан друг номер, картончето дава и двата.';
  if (n === 0) {
    return 'Текстът на протоколите е този от самия PDF файл. И в него има грешки в отделни букви, затова понякога име се чете от повреден текст. ' + page;
  }
  const which = n === 1 ? '1 гласуване е от протокол, в чийто PDF файл няма годен текст' : `${n} гласувания са от протоколи, в чийто PDF файл няма годен текст`;
  return (
    `${which}: страниците са само изображения, или текстът под тях не се чете. ` +
    'Такива протоколи са разчетени машинно (OCR) за тази страница, затова в PDF файловете им не може да се търси, ' +
    'а цитатът при гласуването може да се различава от отпечатаното с някоя буква; страницата, която картончето посочва, води до мястото. ' +
    'Машината понякога чете цифра като подобен знак (буквата „О“ вместо 0, чертата „|“ вместо 1). ' +
    'Заменят се само такива познати знаци, и обявените числа пак трябва да са равни на преброените от списъка. ' +
    'В останалите протоколи текстът е този от самия PDF файл. И в него има грешки в отделни букви, затова понякога име се чете от повреден текст. ' +
    page
  );
}

function byHand(input: MethodInput): string | null {
  const checked = input.audit.checkedByHand;
  if (!checked) return null;
  /* The record adds up every round of the check (`site.py --checked`): what
     was compared by the day of the latest round. */
  const what = checked.votes === 1 ? '1 сверено гласуване' : `${checked.votes} сверени гласувания`;
  const done = checked.votes === 1 ? 'е сравнено' : 'са сравнени';
  return (
    `До ${day(checked.date)} на ръка ${done} ${what} от ${protocolsOf(checked.protocols)} със страниците на протоколите: ` +
    'страницата, обявените числа, изходът, по пет гласа от поименния списък, заявените след гласуването гласове и точката от дневния ред.'
  );
}

function missing(input: MethodInput): string {
  const n = input.audit.missed ?? 0;
  /* What the page does not have, kind by kind; the votes an automatic search
     found (`audit.missed`) are some of the last kind only, and said as found,
     not as a count of everything missing. „разчетени имена“: a roll call is
     kept by the names read from it, which OCR can cut short. */
  const found =
    n === 0
      ? ''
      : n === 1
        ? 'Търсене в текста на протоколите е намерило 1 гласуване от последния вид, отпечатано с поименен списък. '
        : `Търсене в текста на протоколите е намерило ${n} гласувания от последния вид, отпечатани с поименен списък. `;
  return (
    'На страницата няма: гласуванията без поименен списък или с по-малко от 20 разчетени имена в него; ' +
    'проверките на кворума, които не са гласувания по предложение; ' +
    'гласуване, след което съветът е прегласувал (на страницата е само последното, а ако то е отпечатано без поименен списък, няма нито едното); ' +
    'и гласуванията, чийто резултат е отпечатан във вид, който автоматичното четене не разпознава (например под друго заглавие, или с повреден при машинното разчитане ред). ' +
    found +
    'Гласуване, отпечатано в протокола два пъти (най-често това по дневния ред), е броено веднъж. ' +
    'За заседанията от ноември 2023 до януари 2024 г. съветът не е публикувал протоколи.'
  );
}

const GROUP_WORDS =
  '„С разделен съвет“ е гласуване, в което поне една пета от гласувалите не са подкрепили предложението, или то не е прието. ' +
  'Позицията на група в едно гласуване е гласът („за“, „против“ или „въздържал се“), който са дали най-много от гласувалите ѝ членове, ' +
  'и когато е гласувал само един: и един глас може да е решаващ. При равенство групата няма позиция в това гласуване. ' +
  'Съветник не се сравнява със собствения си глас: където от групата е гласувал само съветникът, това гласуване не се брои в сравнението със своята група. ' +
  'Две групи гласуват „заедно“, когато позициите им са еднакви, а съветник и група – когато гласът на съветника е като позицията на групата; ' +
  'сравнява се само там, където общите гласувания са поне 10. ' +
  'Независимите съветници са сравнени с групите един по един, само в гласуванията от времето, в което са независими; ' +
  'гласовете им отпреди това са в числата на тогавашната им група. ' +
  'В таблицата „Независими“ стоят и заедно: като мнозинството от независимите, гласували в съответното гласуване, макар да не са група и да нямат обща позиция.';

const REPORT_WORDS =
  'Доклад е точка от дневния ред с водеща комисия: тази, която протоколът назовава „като водеща“. ' +
  'Където името на комисията пред тези думи не се разпознава, точката е без комисия. ' +
  'Брои се решаващото му гласуване: последното по основния въпрос, или прегласуването след него, ако има такова; докладът е в таблицата само ако то е сверено. ' +
  'Когато съветът гласува становището на водещата комисия, а не самия доклад (най-често защото комисията не го подкрепя), гласуването е в списъка, но не в числата: „за“ в него е глас за становището, не за доклада. ' +
  'С „само с разделен съвет“ остават докладите, чието решаващо гласуване е с разделен съвет. ' +
  'Група подкрепя доклад, когато „за“ са повече от половината от гласувалите нейни членове; ' +
  'делът ѝ е от всички доклади на комисията, така че доклад, по който не е гласувал никой от групата, не е подкрепен от нея. ' +
  '„Независими“ стоят и тук заедно, като мнозинството от независимите, гласували по доклада.';

const BALLOT_WORDS =
  '„Не гласува“: съветникът е в състава на съвета на заседанието, а в поименния списък на гласуването няма глас на съветника. ' +
  'Протоколът не казва дали това е отсъствие от заседанието или от залата, или присъствие без глас. ' +
  '„Заявено след гласуването“: в протокола е записано изявление на съветник какъв глас да се зачете, защото в списъка гласът липсва или е записан грешно. ' +
  'Такъв глас е показан при гласуването и при съветника, но не влиза в нито едно сравнение и не променя обявения резултат; ' +
  'когато в списъка има глас на съветник, направил такова изявление, не се брои нито записаният, нито заявеният. ' +
  'Където името в изявлението е разчетено от повреден текст, картончето дава изречението така, както е в текста на протокола. ' +
  'Изявление, чието име не сочи точно един съветник, стои като бележка към гласуването.';

function groups(input: MethodInput): string {
  const substitute = input.roster.find((s) => s.kind === 'substitute');
  const instead = substitute
    ? ` Човек, който по гласовете изглежда да гласува на мястото на друг съветник, стои под „${substitute.heading}“ със същия знак; ` +
      'гласовете на такъв човек са в списъка, но не и в числата на групите.'
    : '';
  return (
    'Всеки глас се отнася към групата на съветника в деня на гласуването. ' +
    'Където смяната на група няма източник с дата, периодът е отбелязан със „?“, а гласовете от него не влизат в числата на нито една група.' +
    instead
  );
}

/**
 * The paragraphs of „Как са изчислени числата“, in the order a reader asks
 * them: where from, what is verified, why not, the scans, the hand check,
 * what is missing, the words, the groups, and how far the data goes.
 */
/* The list's dropdown „Категория“ (`categories.ts`; the rules are `categories.py` of the `sos-votes` skill). */
const CATEGORY_WORDS =
  'Категориите в списъка (по предмет, по вид на решението, по вносител, по район и по дружество) са определени с правила по думите в темата на точката, ' +
  'а вносителят е взет от реда „Доклад … от …“ под заглавието на точката в протокола. ' +
  'Категориите са на точката, затова всички гласувания по нея са в едни и същи категории. ' +
  'Една точка може да е в няколко категории, така че числата до тях не се събират до броя на гласуванията. ' +
  'Правилата четат думи, а не смисъл: може да пропуснат точка или да я сложат в категория, в която не е. ' +
  'Точка, в чиято тема правилата не разпознават нищо, няма категория, а доклад, чийто вносител не се чете, е в „Неразчетен вносител“. ' +
  'Съветник вносител стои при групата, в която е бил в деня на заседанието. ' +
  'Категориите само стесняват списъка и броя на гласовете над него; останалите числа на страницата не зависят от тях';

export function methodTexts(input: MethodInput): string[] {
  return [
    sources(input),
    verified(input),
    reasons(input),
    scanned(input),
    byHand(input),
    missing(input),
    GROUP_WORDS,
    REPORT_WORDS,
    BALLOT_WORDS,
    CATEGORY_WORDS,
    groups(input),
    `Данни до протокол № ${input.asOf.no} от ${day(input.asOf.date)}`,
  ].filter((text): text is string => text !== null);
}
