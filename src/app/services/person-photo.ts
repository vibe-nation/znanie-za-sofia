import { PersonEntry } from '../models';

/** A person who has a portrait, together with the pattern that finds their name in text. */
export interface PersonPhoto {
  name: string;
  photo: string;
  matcher: RegExp;
  /** The three names, when the file gives them: they tell namesakes apart. */
  fullName?: string;
  /** ISO `YYYY-MM-DD`, when `persons.json` gives it. */
  dateOfBirth?: string;
}

// `\b` is ascii-only in JS, which would break on Cyrillic — use letter/digit lookarounds instead.
const BOUNDARY_BEFORE = '(?<![\\p{L}\\p{N}])';
const BOUNDARY_AFTER = '(?![\\p{L}\\p{N}])';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* Every spelling of the name, never a bare surname: ~200 people share a handful
   of surnames, and a wrong portrait would be worse than none. */
function buildMatcher(spellings: readonly (string | undefined)[]): RegExp {
  const variants = new Set(spellings.filter((value): value is string => !!value));

  // Longest first, so a full name wins over a shorter spelling inside it.
  const alternatives = [...variants]
    .filter((variant) => variant.length > 1)
    .sort((a, b) => b.length - a.length)
    .map((variant) => escapeRegExp(variant).replace(/\s+/g, '\\s+'));

  return new RegExp(`${BOUNDARY_BEFORE}(?:${alternatives.join('|')})${BOUNDARY_AFTER}`, 'giu');
}

/** The portrait roster: the people of `persons.json` that have a photo, the first entry of a name winning. */
export function toPersonRoster(persons: readonly PersonEntry[]): PersonPhoto[] {
  const roster: PersonPhoto[] = [];
  const covered = new Set<string>();

  for (const entry of persons) {
    if (!entry.photo || covered.has(entry.name)) continue;
    covered.add(entry.name);
    roster.push({
      name: entry.name,
      photo: entry.photo,
      matcher: buildMatcher([entry.fullName, entry.name, ...(entry.aliases ?? [])]),
      ...(entry.fullName ? { fullName: entry.fullName } : {}),
      ...(entry.dateOfBirth ? { dateOfBirth: entry.dateOfBirth } : {}),
    });
  }

  return roster;
}

/**
 * Resolves a bare person name (as carried by an event's `persons[]`) to a portrait,
 * so a short name, a full name or a transliteration all land on the same person.
 */
export function personByName(name: string, people: readonly PersonPhoto[]): PersonPhoto | undefined {
  const text = name.trim();
  if (!text) return undefined;
  return people.find((person) => {
    person.matcher.lastIndex = 0;
    return person.matcher.test(text);
  });
}

/**
 * Resolves a name that is known to be written out in full, as the office-holder names
 * in `roles.json` are.
 *
 * Deliberately not {@link personByName}, which finds a name anywhere inside another:
 * full names are unambiguous, so nothing is gained by matching them loosely.
 */
export function personByExactName(name: string, people: readonly PersonPhoto[]): PersonPhoto | undefined {
  const text = exactNameKey(name);
  if (!text) return undefined;
  return people.find((person) => exactNameKey(person.name) === text);
}

/** The form two names are compared in by {@link personByExactName}: trimmed,
    single-spaced, lowercased for Bulgarian. */
export function exactNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('bg');
}

/** The roster keyed by {@link exactNameKey}. */
export type PersonIndex = ReadonlyMap<string, PersonPhoto>;

/**
 * The roster as a lookup, for a loop that resolves hundreds of names — the
 * bar builder, once per rebuild. `personByExactName` normalises every roster
 * entry on every call, and the Bulgarian-locale lowercasing is slow enough
 * that 370 bars against 330 names cost tens of milliseconds; this does each
 * entry once. The first entry wins a collision, as `find` does.
 */
export function indexPeople(people: readonly PersonPhoto[]): PersonIndex {
  const index = new Map<string, PersonPhoto>();
  for (const person of people) {
    const key = exactNameKey(person.name);
    if (!index.has(key)) index.set(key, person);
  }
  return index;
}

/**
 * A councillor's portrait. Their three names are tried first: councillors share
 * the short ones with each other and with the people of the timeline, so a
 * portrait kept under `fullName` (`councillor-photos.json`) is surely theirs.
 * One found by the short name is taken only where the entry gives the same
 * three names: an entry without them may be anyone of that name, and
 * persons.json once held, under the short names of three councillors, the
 * portraits of men killed in the gang wars of the 1990s.
 */
export function councillorPhoto(index: PersonIndex, councillor: { name: string; fullName: string }): string | undefined {
  const own = index.get(exactNameKey(councillor.fullName));
  if (own) return own.photo;
  const namesake = index.get(exactNameKey(councillor.name));
  const same = namesake?.fullName && exactNameKey(namesake.fullName) === exactNameKey(councillor.fullName);
  return same ? namesake.photo : undefined;
}

/** Monogram shown in place of a portrait for people we have no photo of. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

/** „Бойко Борисов“ → „Б. Борисов“, for a row short of room. Two people can share
    one, so it never stands alone where it has to tell them apart. */
export function shortNameOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.length < 2 ? name : `${parts[0].charAt(0)}. ${parts[parts.length - 1]}`;
}
