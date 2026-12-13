// Readies the build for GitHub Pages: `node scripts/finish-pages.mjs <dist dir> <site url>`,
// e.g. `node scripts/finish-pages.mjs dist/znanie-za-sofia https://vibe-nation.github.io/znanie-za-sofia`
// (`siteUrl` of src/environments).
//
// - `index.html`: the build writes the timeline (`/`), which it leaves to the browser, as
//   `index.csr.html` (`app.routes.server.ts`); GitHub Pages wants an `index.html`. The
//   original goes, or it would be served as a second copy of the front page.
// - `404.html`: GitHub Pages answers an address it has no file for with this, and the
//   status 404. It is the app, so an address the router knows that the build did not write
//   still opens — and one it does not know shows the app's own "not found".
// - `sitemap.xml`: every page the build wrote, plus the timeline, for Google Search Console.
//   (GitHub Pages serves a project site under `/znanie-za-sofia/`, where a robots.txt is not read, so
//   the sitemap has to be submitted there by hand once.) Each address carries a `<lastmod>`: the
//   day of the last commit to the data files its page is made from (`SOURCES`). Not the build's
//   day: every push rebuilds every page, and a search engine stops trusting a `lastmod` that
//   always says today. Only the data counts, not the code: a change of layout is not a change of
//   what the page says. Needs the history (`fetch-depth: 0` in the deploy workflow); in a shallow
//   clone every file would date from the last commit, so there the dates are left out.

import { execFileSync } from 'node:child_process';
import { copyFile, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [dist, siteUrl] = process.argv.slice(2);
if (!dist || !siteUrl) {
  console.error('usage: node scripts/finish-pages.mjs <dist dir> <site url>');
  process.exit(1);
}

const browser = join(dist, 'browser');
await copyFile(join(browser, 'index.csr.html'), join(browser, 'index.html'));
await copyFile(join(browser, 'index.csr.html'), join(browser, '404.html'));
await rm(join(browser, 'index.csr.html'));

const { routes } = JSON.parse(await readFile(join(dist, 'prerendered-routes.json'), 'utf8'));
// The routes carry the base the build ran with (`/znanie-za-sofia/…`), which is the site's path.
const { origin, pathname } = new URL(siteUrl);
const base = pathname.replace(/\/*$/, '/');
const paths = Object.keys(routes);
if (paths.some((path) => !path.startsWith(base))) {
  console.error(`The build's pages are not under ${base}: was it built with --configuration pages?`);
  process.exit(1);
}

// The data files each page is made from, by the first segment of its path (`PATHS` in
// src/app/site.ts); '' is the timeline, which reads them all.
const CATALOG = ['public/data/events.json', 'public/data/persons.json', 'public/data/roles.json'];
const SOURCES = {
  '': ['public/data', 'src/index.html'],
  content: ['public/data/events.json'],
  sabitie: CATALOG,
  lichnosti: CATALOG,
  lichnost: CATALOG,
  'obshtinski-savetnitsi': ['public/data/councillors.json'],
  'obshtinski-druzhestva': ['public/data/companies.json'],
  'afera-toplofikacia': ['public/data/toplofikacia-cases.json'],
  'glasuvaniya-sos': ['public/data/council-votes.json'],
};

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
let shallow = true;
try {
  shallow = git('rev-parse', '--is-shallow-repository') !== 'false';
} catch {
  // Not a git checkout: no dates.
}
if (shallow) console.warn('No full git history (shallow clone?): sitemap.xml goes without <lastmod>.');

const dates = new Map();
/** `YYYY-MM-DD` of the last commit to the files a page is made from, or undefined. */
function lastModified(path) {
  if (shallow) return undefined;
  const section = path.slice(base.length).split('/')[0];
  const sources = SOURCES[section];
  if (!sources) {
    console.warn(`sitemap.xml: no data files known for ${path}, so no <lastmod>; add them to SOURCES.`);
    return undefined;
  }
  if (!dates.has(section)) dates.set(section, git('log', '-1', '--format=%cs', '--', ...sources) || undefined);
  return dates.get(section);
}

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const urls = [base, ...paths.sort().map((path) => `${path.replace(/\/+$/, '')}/`)];
const entry = (path) => {
  const date = lastModified(path);
  return `  <url><loc>${escape(origin + encodeURI(path))}</loc>${date ? `<lastmod>${date}</lastmod>` : ''}</url>`;
};
const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...urls.map(entry),
  '</urlset>',
  '',
].join('\n');
await writeFile(join(browser, 'sitemap.xml'), xml);

console.log(`index.html, 404.html, sitemap.xml (${urls.length} addresses) written to ${browser}`);
