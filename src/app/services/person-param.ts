import { latinSlug, nameKey } from './translit';

/* The picked people in the query string: `?persons=Boyko-Borisov,Angel-Angelov`,
   in pick order. Slugs for the reason `name` is one (see `services/translit.ts`),
   and read the same way, by comparing `nameKey`s against the names the data
   holds. A slug has no comma, so a comma can part them. */
const SEPARATOR = ',';

/** The param's value; null with no picks, which takes it out of the URL. */
export function writePersonsParam(names: Iterable<string>): string | null {
  const slugs = Array.from(names, latinSlug);
  return slugs.length ? slugs.join(SEPARATOR) : null;
}

/** The roster's names the param spells; one it no longer holds is left out. */
export function readPersonsParam(param: string | null, roster: readonly string[]): readonly string[] {
  if (!param) return [];
  const byKey = new Map(roster.map((name) => [nameKey(name), name]));
  const names = param.split(SEPARATOR).flatMap((slug) => byKey.get(nameKey(slug)) ?? []);
  return [...new Set(names)];
}
