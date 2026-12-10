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
//   the sitemap has to be submitted there by hand once.)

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

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const urls = [base, ...paths.sort().map((path) => `${path.replace(/\/+$/, '')}/`)];
const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...urls.map((path) => `  <url><loc>${escape(origin + encodeURI(path))}</loc></url>`),
  '</urlset>',
  '',
].join('\n');
await writeFile(join(browser, 'sitemap.xml'), xml);

console.log(`index.html, 404.html, sitemap.xml (${urls.length} addresses) written to ${browser}`);
