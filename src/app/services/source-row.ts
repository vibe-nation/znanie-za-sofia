/** Sources as the detail card prints them.
 *
 *  A source in the data is `{ name, link[], media?, date?, quote?, quoteOriginal?,
 *  comment? }`. The card resolves each one once into a `SourceRow` — the kind of
 *  document it is, its publisher label, its excerpt split from the locator the
 *  dataset appends to it, and its mirror copies — so the template prints fields
 *  rather than re-deriving them on every change-detection pass. */

/** What kind of document a source is. The entry's icon names it, so a reader
 *  can tell a decree from a news clip before reading the title. */
export type SourceKind = 'official' | 'video' | 'reference' | 'pdf' | 'document';

/** A quote split into what the source says and where in it to look. */
export interface Excerpt {
  text: string;
  locator?: string;
}

/** Another copy of a source: an archive snapshot, the wire story as run by
 *  another outlet, a re-upload of the same clip. The card numbers the copies
 *  and shows `label` — the publisher alias or the host — on hover. */
export interface Mirror {
  url: string;
  label: string;
}

export interface SourceRow {
  name: string;
  /** Empty when the source has no link — a printed work, say. */
  url: string;
  kind: SourceKind;
  /** Publisher label: the source's own `media` alias, else its hostname. */
  media: string;
  date?: string;
  excerpt: Excerpt | null;
  original: Excerpt | null;
  comment?: string;
  mirrors: Mirror[];
}

const MEDIA_ALIASES: Record<string, string> = {
  'bntnews.bg': 'БНТ',
  'bg.wikipedia.org': 'wikipedia',
  'gospodari.com': 'Господари на Ефира',
  'btvnovinite.bg': 'btv',
  'svobodnaevropa.bg': 'Свободна Европа',
  'capital.bg': 'Капитал',
  'bnr.bg': 'БНР',
};

/* Institutions whose own publications are primary acts — the gazette, the
   Council of Ministers' act archive, parliament, the presidency, the courts.
   Matched as hostname suffixes on a label boundary,
   so `dv.parliament.bg`, `iisda.government.bg` and `m.president.bg` fall in
   with their parents while `notgov.bg` does not. */
const OFFICIAL_HOST_SUFFIXES = [
  'government.bg',
  'parliament.bg',
  'president.bg',
  'justice.bg',
  'gov.bg',
  'gov.uk',
  'europa.eu',
  'dans.bg',
  'mvr.bg',
  'prb.bg',
  'bnb.bg',
  'nso.bg',
];

/* The dataset ends a quote with a bracketed locator — "… [Указ № 95, издаден в
   София на 15 юни 2023 г.]", "… [PDF стр. 4]" — so a reader can re-find the
   passage. That is citation apparatus, not speech, and the card prints it after
   the closing quote mark in the metadata style. Only the trailing bracket is
   split off; brackets earlier in the text are the quote's own. */
const TRAILING_LOCATOR = /\s*\[([^[\]]+)\]\s*$/;

function hostnameOf(url: string): string {
  try {
    let host = new URL(url).hostname;
    if (host.startsWith('www.')) host = host.slice(4);
    return host;
  } catch {
    return url;
  }
}

/** The publisher label for a URL: the alias the card knows, else the bare host. */
export function mediaLabel(url: string): string {
  if (!url) return '';
  const host = hostnameOf(url);
  return MEDIA_ALIASES[host] ?? host;
}

/** True when the URL's path names a PDF. Only the path counts, so a viewer page
 *  taking the file as a query parameter stays the web page it is. */
function isPdf(url: string): boolean {
  try {
    return new URL(url).pathname.toLowerCase().endsWith('.pdf');
  } catch {
    return false;
  }
}

function hasSuffix(host: string, suffix: string): boolean {
  return host === suffix || host.endsWith('.' + suffix);
}

export function sourceKind(url: string): SourceKind {
  if (!url) return 'document';
  /* Before the hosts: the reader's next step is a file, even from an institution. */
  if (isPdf(url)) return 'pdf';
  if (url.includes('youtube.com') || url.includes('youtu.be')) return 'video';
  const host = hostnameOf(url);
  if (hasSuffix(host, 'wikipedia.org')) return 'reference';
  if (OFFICIAL_HOST_SUFFIXES.some((suffix) => hasSuffix(host, suffix))) return 'official';
  return 'document';
}

/** Split a quote into text and trailing locator. Returns null for an empty
 *  quote, and for one that merely repeats the source's title — a video's
 *  "quote" is often its own headline, which the entry's heading already says. */
export function toExcerpt(quote: string | undefined, title?: string): Excerpt | null {
  const text = quote?.trim();
  if (!text) return null;
  if (title && text === title.trim()) return null;
  const match = TRAILING_LOCATOR.exec(text);
  if (!match) return { text };
  const body = text.slice(0, match.index).trim();
  return body ? { text: body, locator: match[1].trim() } : { text };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- sources are untyped JSON
export function toSourceRow(src: any): SourceRow {
  const links: string[] = src?.link ?? [];
  const url = links[0] ?? '';
  const excerpt = toExcerpt(src?.quote, src?.name);
  let original = toExcerpt(src?.quoteOriginal);
  /* The original usually carries the same locator as its translation; print it once. */
  if (original?.locator && original.locator === excerpt?.locator) original = { text: original.text };
  return {
    name: src?.name ?? '',
    url,
    kind: sourceKind(url),
    media: src?.media ?? mediaLabel(url),
    date: src?.date,
    excerpt,
    original,
    comment: src?.comment,
    mirrors: mirrorLinks(links),
  };
}

/** Mirrors after the first link, in order, with exact duplicates dropped —
 *  the data has the same URL pasted several times — and a mirror that repeats
 *  the first link dropped with them. */
export function mirrorLinks(links: string[]): Mirror[] {
  const seen = new Set<string>(links.slice(0, 1));
  const mirrors: Mirror[] = [];
  for (const url of links.slice(1)) {
    if (seen.has(url)) continue;
    seen.add(url);
    mirrors.push({ url, label: mediaLabel(url) });
  }
  return mirrors;
}
