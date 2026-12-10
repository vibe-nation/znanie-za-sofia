import { latinSlug } from './translit';

/* The addresses of the event and person pages: `/sabitie/<slug>` and
   `/lichnost/<slug>`. Derived from the data, not stored in it, so a new entry
   gets its page without anyone writing an address — and a renamed one moves to
   a new address, which is the price. Lower case, because search engines and
   people both treat `Todor` and `todor` as two addresses. */

/** How much of an event's title goes into its address. The interviews are
    titled with whole quotes; their first words are enough to know them by. */
const MAX_TITLE_SLUG = 60;

/** `1989-11-10-todor-zhivkov-pada-ot-vlast`: the day, then the title. The day
    keeps two events of the same title apart and sorts the addresses. */
export function eventSlug(event: { date: string; title: string }): string {
  return `${event.date}-${truncateSlug(latinSlug(event.title).toLowerCase(), MAX_TITLE_SLUG)}`;
}

/** `boyko-borisov`. */
export function personSlug(name: string): string {
  return latinSlug(name).toLowerCase();
}

/* Cut at the last hyphen that fits, so no word is left half. */
function truncateSlug(slug: string, max: number): string {
  if (slug.length <= max) return slug;
  const cut = slug.slice(0, max + 1);
  const hyphen = cut.lastIndexOf('-');
  return (hyphen > 0 ? cut.slice(0, hyphen) : slug.slice(0, max)).replace(/-+$/, '');
}
