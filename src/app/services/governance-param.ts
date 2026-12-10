/* The open parts of the „Топлофикация“ band under the header, in the query
   string: `?open=management,responsibility,retrospective`, so a link opens the
   band as it stood for whoever shared it. Words, not flags, so the link says
   what it opens; in the band's order, whatever order they were opened in. */

/** The band's parts, each opened by its own button: who runs the company, whom a failure belongs to, the retrospective. */
export interface GovernanceParts {
  readonly management: boolean;
  readonly responsibility: boolean;
  readonly retrospective: boolean;
}

const PARTS: readonly (keyof GovernanceParts)[] = ['management', 'responsibility', 'retrospective'];
const SEPARATOR = ',';

/** The param's value; null with every part shut, which takes it out of the URL. */
export function writeGovernanceParam(parts: GovernanceParts): string | null {
  const open = PARTS.filter((part) => parts[part]);
  return open.length ? open.join(SEPARATOR) : null;
}

/**
 * The parts the param opens, every other one shut; null without the param, so
 * the reader's own remembered parts stand. A word it does not know is passed
 * over, and a param of none it knows shuts them all, as a link that names no
 * part asks for.
 */
export function readGovernanceParam(param: string | null): GovernanceParts | null {
  if (param === null) return null;
  const named = new Set(param.split(SEPARATOR).map((word) => word.trim().toLowerCase()));
  return { management: named.has('management'), responsibility: named.has('responsibility'), retrospective: named.has('retrospective') };
}
