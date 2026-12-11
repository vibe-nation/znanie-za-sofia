import { escapeHtml } from './chart/series';

/**
 * The html of a tooltip that explains something, such as what a table's column
 * counts: what it is about, then a thought a paragraph. For `[appTip]`, as a
 * function: worn inside the `.app-tip--card` shell and styled by `.text-tip`
 * (styles.scss). A label of a few words needs none of it: `[appTip]` takes
 * plain text too.
 */
export function textTipHtml(title: string, paragraphs: readonly string[]): string {
  const text = paragraphs.map((paragraph) => `<p class="text-tip-text">${escapeHtml(paragraph)}</p>`).join('');
  return `<div class="text-tip"><p class="text-tip-title">${escapeHtml(title)}</p>${text}</div>`;
}
