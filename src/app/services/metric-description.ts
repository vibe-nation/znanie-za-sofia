import { marked } from 'marked';

import { environment } from '../../environments/environment';

/* What a line of `public/data/charts.json` measures, in plain words, is kept
   apart from the data in `public/data/metrics/<id>.md`, one file per line. The
   card finds the file by the line's id alone, so a new description needs no
   registering, and a line with no file shows no section. */

/** Where the description of a metric is served from. */
export const metricUrl = (metric: string) => `data/metrics/${metric}.md`;

/** The data of every line, at its place in the repository. */
export const chartsFileUrl = `${environment.githubUrl}/blob/main/public/data/charts.json`;

/** The file in GitHub's editor, which asks a reader without access to propose the change. */
export const metricEditUrl = (metric: string) => `${environment.githubUrl}/edit/main/public/${metricUrl(metric)}`;

/* A host that serves the app for every unknown path answers a missing file with
   200 and index.html, which must not reach the card as a description. */
const isHtmlPage = (text: string) => /^\s*<!doctype html/i.test(text);

/** The description as HTML, or nothing to show. The `[innerHTML]` binding that
 *  prints it is what sanitises it: marked does not. */
export function descriptionHtml(markdown: string | undefined): string {
  if (!markdown?.trim() || isHtmlPage(markdown)) return '';
  return marked.parse(markdown, { async: false });
}
