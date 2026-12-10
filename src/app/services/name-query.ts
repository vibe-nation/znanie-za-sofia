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
