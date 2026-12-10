// Draws the link-preview image, public/images/og-cover.png (1200×630): the site's name,
// address and, under them, the timeline in small — every row of public/data/roles.json
// (the mayors, the council's largest group, the owners and boards of „Топлофикация
// София“) as coloured bars from 1990 to today. `npm run og-cover`; run it again when the
// address changes or the roles have moved on enough that the picture looks out of date.
//
// The bars are drawn from the data rather than invented, so the cover is the site in
// miniature: the colours are those of the chart (BAR_PALETTE in
// src/app/services/chart/bar-colors.ts, read from that file so the two cannot drift),
// one colour a person, and the council's groups and the owners keep the colours
// roles.json gives them.
//
// Needs `rsvg-convert` (librsvg). The text is set in the site's own Sofia Sans, from
// src/assets/fonts/ttf, which a private fontconfig file points rsvg at.

import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const SITE_ADDRESS = 'vibenation.cc/znanie-za-sofia';
const TITLE = 'Знание за София';
const SUBTITLE = ['Кой управлява „Топлофикация София“'];

const W = 1200;
const H = 630;
const BG = '#0f1115';
/* The strip of rows: from the first mayor to the end of the current term. */
const STRIP = { x0: 60, x1: 1140, top: 352, rowHeight: 26, gap: 7 };
const FROM = Date.parse('1990-01-01');
const TO = Date.parse('2027-12-31');
const NOW = Date.now();
const YEARS = [1990, 2000, 2010, 2020];

const palette = [
  ...(await readFile(join(root, 'src/app/services/chart/bar-colors.ts'), 'utf8'))
    .split('export const BAR_PALETTE')[1]
    .split('];')[0]
    .matchAll(/'(#[0-9a-f]{6})'/gi),
].map((match) => match[1]);
if (palette.length < 8) throw new Error('BAR_PALETTE not found in bar-colors.ts');

/* The chart's swatches are set for bars with white labels; on a picture this small,
   with no labels, they read better a step lighter. */
const lighten = (hex, share = 0.18) =>
  '#' +
  [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16))
    .map((c) =>
      Math.round(c + (255 - c) * share)
        .toString(16)
        .padStart(2, '0')
    )
    .join('');

const roles = JSON.parse(await readFile(join(root, 'public/data/roles.json'), 'utf8'));
const colorOfPerson = new Map();
const personColor = (name) => {
  if (!colorOfPerson.has(name)) colorOfPerson.set(name, lighten(palette[(colorOfPerson.size * 5) % palette.length]));
  return colorOfPerson.get(name);
};

const xOf = (time) => STRIP.x0 + ((Math.min(Math.max(time, FROM), TO) - FROM) / (TO - FROM)) * (STRIP.x1 - STRIP.x0);

/* Members of a board overlap: like the chart, give each its own lane within the row. */
function lanes(items) {
  const ends = [];
  return items.map((item) => {
    let lane = ends.findIndex((end) => end <= item.from);
    if (lane < 0) lane = ends.push(0) - 1;
    ends[lane] = item.to;
    return { ...item, lane };
  });
}

const bars = [];
roles.forEach((group, row) => {
  const items = (group.items ?? [])
    .filter((item) => item?.value?.[0])
    .map((item) => ({
      from: Date.parse(item.value[0]),
      to: item.value[1] ? Date.parse(item.value[1]) : NOW,
      color: item.color ? lighten(item.color, 0.12) : personColor(item.name ?? item.title ?? ''),
    }))
    .filter((item) => Number.isFinite(item.from) && item.to > FROM)
    .sort((a, b) => a.from - b.from);
  const laid = lanes(items);
  const count = Math.max(1, ...laid.map((item) => item.lane + 1));
  const top = STRIP.top + row * (STRIP.rowHeight + STRIP.gap);
  const laneHeight = STRIP.rowHeight / count;
  for (const item of laid) {
    const x = xOf(item.from);
    const width = Math.max(2, xOf(item.to) - x - 1.5);
    const y = top + item.lane * laneHeight;
    bars.push(
      `<rect x="${x.toFixed(1)}" y="${(y + 0.5).toFixed(1)}" width="${width.toFixed(1)}" height="${Math.max(2, laneHeight - 1).toFixed(1)}" rx="${Math.min(4, laneHeight / 3).toFixed(1)}" fill="${item.color}"/>`
    );
  }
});
const stripBottom = STRIP.top + roles.length * (STRIP.rowHeight + STRIP.gap) - STRIP.gap;

const ticks = YEARS.map((year) => {
  const x = xOf(Date.parse(`${year}-01-01`)).toFixed(1);
  return `<line x1="${x}" x2="${x}" y1="${STRIP.top - 8}" y2="${stripBottom + 6}" stroke="#ffffff" stroke-opacity="0.08"/>
  <text x="${x}" y="${stripBottom + 30}" font-family="Sofia Sans" font-weight="600" font-size="20" fill="#8b919e">${year}</text>`;
});
const now = xOf(NOW).toFixed(1);

const favicon = (await readFile(join(root, 'public/favicon.svg'), 'utf8')).replace('<svg ', '<svg x="60" y="50" width="44" height="44" ');
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="glow-blue" cx="0.92" cy="0.05" r="0.6"><stop offset="0" stop-color="#4c6ebd" stop-opacity="0.55"/><stop offset="1" stop-color="#4c6ebd" stop-opacity="0"/></radialGradient>
    <radialGradient id="glow-violet" cx="0.55" cy="-0.1" r="0.45"><stop offset="0" stop-color="#7e5db1" stop-opacity="0.4"/><stop offset="1" stop-color="#7e5db1" stop-opacity="0"/></radialGradient>
    <radialGradient id="glow-red" cx="0.02" cy="1.05" r="0.5"><stop offset="0" stop-color="#d32f2f" stop-opacity="0.35"/><stop offset="1" stop-color="#d32f2f" stop-opacity="0"/></radialGradient>
    <linearGradient id="title" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#c9d6ff"/></linearGradient>
    <linearGradient id="accent" x1="0" x2="1" y1="0" y2="0">${palette
      .slice(0, 10)
      .map((color, i, all) => `<stop offset="${(i / (all.length - 1)).toFixed(2)}" stop-color="${lighten(color, 0.25)}"/>`)
      .join('')}</linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="${BG}"/>
  <rect width="${W}" height="${H}" fill="url(#glow-blue)"/>
  <rect width="${W}" height="${H}" fill="url(#glow-violet)"/>
  <rect width="${W}" height="${H}" fill="url(#glow-red)"/>
  <rect x="0" y="0" width="${W}" height="8" fill="url(#accent)"/>
  <rect x="59" y="49" width="46" height="46" rx="8" fill="none" stroke="#3a3f4b" stroke-width="2"/>
  ${favicon}
  <text x="122" y="81" font-family="Sofia Sans" font-weight="600" font-size="24" fill="#d1d5db">${escape(SITE_ADDRESS)}</text>
  <text x="56" y="196" font-family="Sofia Sans" font-weight="700" font-size="96" fill="url(#title)">${escape(TITLE)}</text>
  ${SUBTITLE.map((line, i) => `<text x="60" y="${248 + i * 36}" font-family="Sofia Sans" font-size="28" fill="#c7cad1">${escape(line)}</text>`).join('\n  ')}
  ${ticks.join('\n  ')}
  ${bars.join('\n  ')}
  <line x1="${now}" x2="${now}" y1="${STRIP.top - 12}" y2="${stripBottom + 6}" stroke="#ff2a2a" stroke-width="2"/>
</svg>
`;

const work = await mkdtemp(join(tmpdir(), 'og-cover-'));
try {
  const fontsConf = join(work, 'fonts.conf');
  await writeFile(
    fontsConf,
    `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${join(root, 'src/assets/fonts/ttf')}</dir><cachedir>${join(work, 'cache')}</cachedir></fontconfig>`
  );
  const svgFile = join(work, 'og-cover.svg');
  await writeFile(svgFile, svg);
  const out = join(root, 'public/images/og-cover.png');
  execFileSync('rsvg-convert', ['-w', String(W), '-h', String(H), '-o', out, svgFile], {
    env: { ...process.env, FONTCONFIG_FILE: fontsConf },
    stdio: 'inherit',
  });
  console.log(`${out}: ${bars.length} bars in ${roles.length} rows`);
} finally {
  await rm(work, { recursive: true, force: true });
}
