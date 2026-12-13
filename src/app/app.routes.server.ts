import { RenderMode, ServerRoute } from '@angular/ssr';

import { loadRawData } from './server-data';
import { buildCatalog } from './services/catalog';
import { PATHS } from './site';

/**
 * What the build writes to HTML (`outputMode: static` in angular.json): the
 * two lists and a page for every event and person, each into its own
 * `index.html`, so a crawler that runs no scripts reads its title, tags and
 * text. `scripts/finish-pages.mjs` lists them for the sitemap afterwards.
 *
 * The timeline (`/`) is left to the browser: it is a chart, and there is
 * nothing in it to write out. Its tags are those of `src/index.html`.
 */
export const serverRoutes: ServerRoute[] = [
  { path: PATHS.events, renderMode: RenderMode.Prerender },
  { path: PATHS.persons, renderMode: RenderMode.Prerender },
  /* The heading and the names in text; the charts are drawn in the browser. */
  { path: PATHS.councillors, renderMode: RenderMode.Prerender },
  { path: PATHS.companies, renderMode: RenderMode.Prerender },
  { path: PATHS.cases, renderMode: RenderMode.Prerender },
  /* The title, the lead and the term's numbers; the votes themselves are listed in the browser. */
  { path: PATHS.votes, renderMode: RenderMode.Prerender },
  {
    path: `${PATHS.event}/:slug`,
    renderMode: RenderMode.Prerender,
    getPrerenderParams: async () => buildCatalog(await loadRawData()).events.map(({ slug }) => ({ slug })),
  },
  {
    path: `${PATHS.person}/:slug`,
    renderMode: RenderMode.Prerender,
    getPrerenderParams: async () => buildCatalog(await loadRawData()).persons.map(({ slug }) => ({ slug })),
  },
  { path: '**', renderMode: RenderMode.Client },
];
