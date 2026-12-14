/**
 * Whether `text` answers a name search: every word of the query appears in
 * it, in any order and not necessarily side by side — so „петьо еврото“
 * reaches „Петьо Петров – Еврото“ and „борисов бойко“ reaches Бойко Борисов.
 * The one rule behind the search's list and the bars it lights, so the two
 * never disagree about who a query names.
 *
 * @param query Trimmed and lowercased with the Bulgarian locale, as the
 *   index page's `personQueryNorm` holds it.
 */
export function textMatchesQuery(text: string | undefined, query: string): boolean {
  if (!text) return false;
  const haystack = text.toLocaleLowerCase('bg');
  return query.split(/\s+/).every((word) => haystack.includes(word));
}

/* A run of letters or digits: quotes, dashes and dots part words. */
const WORD = /[\p{L}\p{N}]+/gu;

/**
 * Whether every word of `query` begins a word of `text`, in any order; a word
 * of digits alone must be a whole word. Stricter than `textMatchesQuery`, for
 * names that differ by a number: „ДКЦ 7“ is not found by „дкц 17“, nor „ДКЦ
 * 17“ by „дкц 7“, while „метро“ still finds „Метрополитен“. Both sides are
 * lowercased here, and quotes in either are left out.
 */
export function textHasQueryWords(text: string | undefined, query: string): boolean {
  const words = query.toLocaleLowerCase('bg').match(WORD);
  if (!text || !words) return false;
  const haystack = text.toLocaleLowerCase('bg').match(WORD) ?? [];
  return words.every((word) => haystack.some((h) => (/^\d+$/.test(word) ? h === word : h.startsWith(word))));
}
