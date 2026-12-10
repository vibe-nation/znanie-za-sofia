import type { PersonPageData } from './catalog';
import { humanDate } from './utils';

/* The search-result texts of a person page (`/lichnost/<slug>`). */

/* The name and the latest office, which is what a reader searches for
   („кмет на София“): „Васил Терзиев, кмет на София“. */
export function titleOf(person: Pick<PersonPageData, 'name' | 'offices'>): string {
  const office = person.offices[0];
  return office ? `${person.name}, ${office.charAt(0).toLocaleLowerCase('bg')}${office.slice(1)}` : person.name;
}

/* A description this short leaves a search result half empty: say what the page holds. */
const SHORT_DESCRIPTION = 110;

/* What search results print under the name: the offices with their years,
   then the events they are tagged on. */
export function describePerson(person: PersonPageData): string {
  const parts: string[] = [];
  if (person.tenures.length) {
    const offices = [...person.tenures].reverse().map((tenure) => `${tenure.office} (${year(tenure.from)}–${tenure.to ? year(tenure.to) : 'днес'})`);
    parts.push([...new Set(offices)].join(', '));
  }
  if (person.events.length) {
    const first = person.events[0];
    parts.push(person.events.length === 1 ? `${first.title}, ${humanDate(first.date)}` : `${person.events.length} събития, от ${humanDate(first.date)}`);
  }
  const text = `${person.name}: ${parts.join('. ')}.`;
  return text.length < SHORT_DESCRIPTION ? `${text} Длъжностите по дати и събитията, с източници.` : text;
}

function year(date: string): string {
  return date.slice(0, 4);
}
