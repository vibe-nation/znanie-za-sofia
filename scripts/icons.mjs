// Draws the site's raster icons from its one drawing, public/favicon.svg: favicon.ico
// (16 and 32 px), apple-touch-icon.png (180) and the manifest's icon-192.png and
// icon-512.png. `npm run icons`; run it again whenever favicon.svg changes. The header
// carries its own inline copy of the mark (navigation.component.html), and the link
// preview embeds favicon.svg (`npm run og-cover`), so update those as well.
//
// Needs `rsvg-convert` (librsvg).

import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const pub = join(root, 'public');
const svg = await readFile(join(pub, 'favicon.svg'), 'utf8');

const render = (source, size) => execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), '-f', 'png'], { input: source });

/* iOS rounds the corners of a touch icon itself and paints transparency black, so
   that one gets the tile square and edge to edge; the others keep the rounded tile. */
const square = svg.replace(/(<rect width="32" height="32") rx="[^"]*"/, '$1');

await writeFile(join(pub, 'apple-touch-icon.png'), render(square, 180));
await writeFile(join(pub, 'icon-192.png'), render(svg, 192));
await writeFile(join(pub, 'icon-512.png'), render(svg, 512));

/* An .ico may hold PNG images as they are: a 6-byte header, a 16-byte entry per
   image, then the images. */
const images = [16, 32].map((size) => ({ size, png: render(svg, size) }));
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = header.length;
images.forEach(({ size, png }, i) => {
  const at = 6 + 16 * i;
  header.writeUInt8(size, at);
  header.writeUInt8(size, at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(png.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += png.length;
});
await writeFile(join(pub, 'favicon.ico'), Buffer.concat([header, ...images.map(({ png }) => png)]));

console.log('public/: favicon.ico, apple-touch-icon.png, icon-192.png, icon-512.png');
