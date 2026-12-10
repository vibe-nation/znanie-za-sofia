import { escapeHtml } from './chart/series';

/* What the passage's author did not write: a „[…]“ where words were left
   out, and words in square brackets put in place of an abbreviation. */
const EDITORIAL = /\[([^\]]+)\]/g;

/**
 * The html of a source chip's tooltip: the passage of the document that bears
 * a sentence out, then, under a rule, the document it is from. Worn inside
 * the `.app-tip--card` shell and styled by `.quote-tip` (styles.scss).
 *
 * The passage is set as reading text, not as a label: regular weight, room
 * between the lines, a rule down its left edge as a quotation has. What the
 * editor added is set apart from the document's own words — an omission
 * shrinks to a pale „…“, a written-out abbreviation loses its brackets and
 * goes grey — so the eye runs along the sentence without stopping at every
 * bracket. The quotation marks around the whole go too: the rule says it is
 * a quotation.
 */
export function quoteTipHtml(quote: string, source: string): string {
  const passage = escapeHtml(quote.replace(/^„/, '').replace(/“$/, '')).replace(EDITORIAL, (_, words: string) =>
    words === '…' ? '<span class="quote-tip-gap">…</span>' : `<span class="quote-tip-added">${words}</span>`
  );
  return `<div class="quote-tip"><p class="quote-tip-passage">${passage}</p><p class="quote-tip-source">${escapeHtml(source)}</p></div>`;
}
