/* Whether a word about a person takes the feminine form: „Избрана“,
   „Независима“, „Вписана“. Bulgarian women's surnames end in „-а“ (Петрова,
   Николова, Радева) and men's do not, so the three names' last letter tells
   them apart. The data holds no one's sex, and the rule is checked against
   everyone in councillors.json: these are the names it gets wrong, by the
   three names. Neither the patronymic nor the first name does better: some
   patronymics are cut short in the sources („Цв.“) or missing, and men are
   called Никола, Коста or Тома. */

/* Men whose surname ends in „-а“. */
const MEN: ReadonlySet<string> = new Set(['Карлос Арналдо Контрера']);

/* Women whose surname does not. */
const WOMEN: ReadonlySet<string> = new Set(['Малина Едрева Одоен', 'Цветелина Калинова Симеонова-Заркин']);

/** Whether the person, by their names, is a woman. */
export function isWoman(fullName: string): boolean {
  const name = fullName.trim();
  if (MEN.has(name)) return false;
  if (WOMEN.has(name)) return true;
  return name.endsWith('а');
}
