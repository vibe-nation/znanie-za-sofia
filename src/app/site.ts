import { environment } from '../environments/environment';

/* What search results and link previews say about the site, and where its
   pages live. `src/index.html` carries the same texts for the timeline (`/`),
   which the build does not render (see `app.routes.server.ts`): change them
   together. */

export const SITE_NAME = 'Знание за София';

/** The timeline's title: the site's name, then what it is about, in the words people search with. */
export const SITE_TITLE = 'Знание за София – кметовете, „Топлофикация София“ и общинският съвет';

export const SITE_DESCRIPTION =
  'Кметовете на София от 1990 г., ръководството и финансите на „Топлофикация София“, делата по аферата от 2006 г. и общинските съветници, с източници.';

/** The site's address without a trailing slash: `https://vibe-nation.github.io/znanie-za-sofia`. */
export const SITE_URL = environment.siteUrl.replace(/\/+$/, '');

/** The preview image of the pages that have no picture of their own (1200×630), drawn by `scripts/og-cover.mjs`. */
export const SITE_IMAGE = `${SITE_URL}/images/og-cover.png`;

/** What the cover shows, for those who cannot see it. `src/index.html` carries the same. */
export const SITE_IMAGE_ALT = 'Знание за София: Столична община в данни';

/** The path segments of the pages, without slashes. */
export const PATHS = {
  events: 'content',
  event: 'sabitie',
  persons: 'lichnosti',
  person: 'lichnost',
  councillors: 'obshtinski-savetnitsi',
  companies: 'obshtinski-druzhestva',
} as const;

/**
 * The full address of a page of the site: `absoluteUrl('sabitie/x')` →
 * `…/znanie-za-sofia/sabitie/x/`. With the slash, because GitHub Pages serves each page
 * as `sabitie/x/index.html` and answers the address without it by a redirect;
 * the router writes its links the same way (`TrailingSlashPathLocationStrategy`).
 * A file (`images/og-cover.png`) is given by `fileUrl`.
 */
export function absoluteUrl(path: string): string {
  const clean = path.replace(/^\/+|\/+$/g, '');
  return clean ? `${SITE_URL}/${clean}/` : `${SITE_URL}/`;
}

/** The address readers are given when they share the site, as the cover
    (`scripts/og-cover.mjs`) names it: the same pages under the site's own
    domain, rather than the GitHub Pages address the site is built for. */
export const SHARE_SITE_URL = 'https://vibenation.cc/znanie-za-sofia';

/** The address a share of a page gives: `shareUrl('sabitie/x')` → `https://vibenation.cc/znanie-za-sofia/sabitie/x/`. */
export function shareUrl(path: string): string {
  const clean = path.replace(/^\/+|\/+$/g, '');
  return clean ? `${SHARE_SITE_URL}/${clean}/` : `${SHARE_SITE_URL}/`;
}

/** The full address of a file of the site: `fileUrl('assets/persons/x.jpg')`. */
export function fileUrl(path: string): string {
  return `${SITE_URL}/${path.replace(/^\/+/, '')}`;
}

/** The day the data was last brought up to date, as an ISO day: the line
    „Последна актуализация“ at the end of the timeline, `/obshtinski-savetnitsi` and
    `/obshtinski-druzhestva` (`component/last-updated`).
    Set by hand when the data changes. */
export const LAST_UPDATED = '2026-12-10';
