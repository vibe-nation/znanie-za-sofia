import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { SITE_DESCRIPTION, SITE_IMAGE, SITE_IMAGE_ALT, SITE_NAME, SITE_TITLE, absoluteUrl } from '../site';

export interface PageSeo {
  /** The page's own title; the site's name is added after it. Absent on the timeline, which is the site. */
  title?: string;
  description?: string;
  /** The page's path without the base: `sabitie/…`; '' for the timeline. */
  path: string;
  /** A full address. Absent: the site's cover. */
  image?: string;
  /** `og:type`: `article` for an event, `profile` for a person. */
  type?: 'website' | 'article' | 'profile';
  /** schema.org data for search engines, written into the page as JSON-LD. */
  jsonLd?: object;
  noindex?: boolean;
}

const JSON_LD_ID = 'page-json-ld';
const DESCRIPTION_MAX = 160;

/** Shortens a text to what search results print, at a word. */
export function snippet(text: string, max = DESCRIPTION_MAX): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:–-]+$/, '')}…`;
}

/**
 * The document head for each page: title, description, canonical address,
 * link-preview tags and JSON-LD. The pages call it as they open — in the
 * browser, and in the build that renders them to HTML, so a crawler that runs
 * no scripts reads the same tags.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly document = inject(DOCUMENT);

  set(page: PageSeo): void {
    const title = page.title ? `${page.title} – ${SITE_NAME}` : SITE_TITLE;
    const description = snippet(page.description ?? SITE_DESCRIPTION);
    const url = absoluteUrl(page.path);
    const image = page.image ?? SITE_IMAGE;

    this.title.setTitle(title);
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ property: 'og:title', content: page.title ?? SITE_TITLE });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:url', content: url });
    this.meta.updateTag({ property: 'og:type', content: page.type ?? 'website' });
    this.meta.updateTag({ property: 'og:image', content: image });
    /* The cover's size is known; a portrait's is not, and a wrong size is worse than none. */
    if (image === SITE_IMAGE) {
      this.meta.updateTag({ property: 'og:image:width', content: '1200' });
      this.meta.updateTag({ property: 'og:image:height', content: '630' });
      this.meta.updateTag({ property: 'og:image:alt', content: SITE_IMAGE_ALT });
    } else {
      this.meta.removeTag('property="og:image:width"');
      this.meta.removeTag('property="og:image:height"');
      this.meta.removeTag('property="og:image:alt"');
    }
    this.meta.updateTag({ name: 'twitter:card', content: image === SITE_IMAGE ? 'summary_large_image' : 'summary' });
    if (page.noindex) this.meta.updateTag({ name: 'robots', content: 'noindex' });
    else this.meta.removeTag('name="robots"');

    this.setCanonical(url);
    this.setJsonLd(page.jsonLd);
  }

  private setCanonical(url: string): void {
    const head = this.document.head;
    let link = head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = this.document.createElement('link');
      link.setAttribute('rel', 'canonical');
      head.appendChild(link);
    }
    link.setAttribute('href', url);
  }

  private setJsonLd(data: object | undefined): void {
    const head = this.document.head;
    head.querySelector(`#${JSON_LD_ID}`)?.remove();
    if (!data) return;
    const script = this.document.createElement('script');
    script.id = JSON_LD_ID;
    script.setAttribute('type', 'application/ld+json');
    /* `<` escaped, so no text in the data can close the script element. */
    script.textContent = JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c');
    head.appendChild(script);
  }
}
