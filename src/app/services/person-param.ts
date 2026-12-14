import type { RelatedTenureRow } from './chart/utils';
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

/* The councillor whose card is open on the councillors' page, in the query
   string: `?councillor=Lorita-Georgieva-Radeva`. By the three names, as
   councillors share the short ones; a link that gives a short name finds
   the one councillor who has it. */

/** The param's value: the slug of the three names; null with no card open. */
export function writeCouncillorParam(fullName: string | null): string | null {
  return fullName ? latinSlug(fullName) : null;
}

/** The councillor the param spells, by the three names: the one whose three
    names it is, else the one councillor whose short name it is; null where
    it names nobody, or a short name two people share. */
export function readCouncillorParam(param: string | null, councillors: readonly { name: string; fullName: string }[]): string | null {
  if (!param) return null;
  const key = nameKey(param);
  const full = councillors.find((m) => nameKey(m.fullName) === key);
  if (full) return full.fullName;
  const short = new Set(councillors.filter((m) => nameKey(m.name) === key).map((m) => m.fullName));
  return short.size === 1 ? [...short][0] : null;
}

/* The open card's mandate or post, beside the councillor:
   `?councillor=…&mandate=2019-11-12`, a mandate in the council by its first
   day, or `&mandate=territory-vice-2017-05-18`, a post in a committee by the
   committee, the role and the post's first day. One person never holds two of
   either from the same day. */

/** The param's value for a row of the card's list (`RelatedTenureRow`); null
    without one. */
export function writeMandateParam(row: Pick<RelatedTenureRow, 'id' | 'from'> | undefined): string | null {
  if (!row?.id) return null;
  const day = new Date(row.from).toISOString().slice(0, 10);
  const [kind, committee, role] = row.id.split('|');
  return kind === 'committee' ? `${committee}-${role}-${day}` : day;
}

/** Whether the param names a post in a committee, whose rows come from the
    committees' file, rather than a mandate. */
export function isPostParam(param: string): boolean {
  return !/^\d{4}-\d{2}-\d{2}$/.test(param);
}

/** The row the param names, of the councillor's; none for one they do not have. */
export function readMandateParam<T extends Pick<RelatedTenureRow, 'id' | 'from'>>(param: string | null, rows: readonly T[]): T | undefined {
  return param ? rows.find((row) => writeMandateParam(row) === param) : undefined;
}
