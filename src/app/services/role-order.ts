/* The order of institutions in the roles grid, as data.
 *
 * Row order in this app is produced by `groupsByTag` (services/chart/utils.ts)
 * straight from the order of the array it is handed, so reordering that array
 * is the whole mechanism: labels, bars and the side panel all follow. This
 * module owns what that array order should be — the canonical default, the
 * reader's stored permutation, and the moves that get from one to the other.
 *
 * Moves are confined to a single section. That is not a UI nicety: `tagAt`
 * assumes every tag's groups are contiguous, and the `isGroupStart` array
 * derived beside it drives the row separators (`buildRowSeparators`). */

/** The key of the bucket holding groups with no `tag`. */
export const UNTAGGED_SECTION_KEY = '';

/** The subset of a roles.json group this module cares about. */
export interface RoleGroup {
  name: string;
  tag?: string[];
  [key: string]: unknown;
}

export interface RoleOrder {
  /** Taxonomy keys in display order; `''` is the untagged bucket. */
  sections: string[];
  /** Section key -> institution names in display order. */
  roles: Record<string, string[]>;
}

/* Whether a group's `items[].name` are people. A group whose bars are bodies
   rather than office-holders — the owners of „Топлофикация София“: the
   municipality, the state — says `"people": false` in roles.json, and its names
   then get no person page, no entry in the search and no portrait lookup that
   could match a namesake. */
export function listsPeople(group: RoleGroup): boolean {
  return group['people'] !== false;
}

const STORAGE_KEY = 'znanie-za-sofia.roleOrder';

export function sectionKeyOf(group: RoleGroup): string {
  return typeof group?.tag?.[0] === 'string' ? group.tag[0] : UNTAGGED_SECTION_KEY;
}

function bucketize(groups: readonly RoleGroup[]): Map<string, string[]> {
  const buckets = new Map<string, string[]>();
  groups.forEach((group) => {
    const key = sectionKeyOf(group);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(group.name);
  });
  return buckets;
}

/* Today's ordering rules, preserved exactly so an untouched install looks the
   same after this feature ships as before it. */
export function canonicalOrder(groups: readonly RoleGroup[]): RoleOrder {
  const buckets = bucketize(groups);
  const tagged = [...buckets.keys()].filter((key) => key !== UNTAGGED_SECTION_KEY).sort((a, b) => a.localeCompare(b, 'bg'));
  const sections = buckets.has(UNTAGGED_SECTION_KEY) ? [UNTAGGED_SECTION_KEY, ...tagged] : tagged;
  const roles: Record<string, string[]> = {};
  sections.forEach((key) => (roles[key] = [...buckets.get(key)!]));
  return { sections, roles };
}

function isRoleOrder(value: unknown): value is RoleOrder {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<RoleOrder>;
  if (!Array.isArray(candidate.sections)) return false;
  if (!candidate.sections.every((s) => typeof s === 'string')) return false;
  if (typeof candidate.roles !== 'object' || candidate.roles === null) return false;
  return Object.values(candidate.roles).every((names) => Array.isArray(names) && names.every((n) => typeof n === 'string'));
}

/* Bring a possibly-stale stored order back in line with what roles.json offers
   today. Anything the file no longer has is dropped; anything the file has that
   the stored order missed is appended to the end of its own section. The result
   is always a total ordering of exactly the groups that exist — a new
   institution can never become invisible to a reader with a saved order. */
export function reconcileOrder(groups: readonly RoleGroup[], stored: RoleOrder | null): RoleOrder {
  const canonical = canonicalOrder(groups);
  if (!stored) return canonical;

  const buckets = bucketize(groups);
  const seenSections = new Set<string>();
  const sections: string[] = [];

  stored.sections.forEach((key) => {
    if (buckets.has(key) && !seenSections.has(key)) {
      seenSections.add(key);
      sections.push(key);
    }
  });

  canonical.sections.forEach((key) => {
    if (!seenSections.has(key)) {
      sections.push(key);
    }
  });

  const roles: Record<string, string[]> = {};
  sections.forEach((key) => {
    const available = buckets.get(key)!;
    const seen = new Set<string>();
    const ordered = (stored.roles[key] ?? []).filter((name) => {
      if (!available.includes(name) || seen.has(name)) return false;
      seen.add(name);
      return true;
    });
    available.forEach((name) => {
      if (!seen.has(name)) ordered.push(name);
    });
    roles[key] = ordered;
  });

  return { sections, roles };
}

/** Rearrange `groups` to match `order`. Returns a new array; input untouched. */
export function applyOrder(groups: readonly RoleGroup[], order: RoleOrder): RoleGroup[] {
  const byName = new Map(groups.map((group) => [group.name, group]));
  const out: RoleGroup[] = [];
  order.sections.forEach((key) => {
    (order.roles[key] ?? []).forEach((name) => {
      const group = byName.get(name);
      if (group) out.push(group);
    });
  });
  return out;
}

function moved<T>(list: readonly T[], from: number, to: number): T[] | null {
  if (from === to) return null;
  if (from < 0 || from >= list.length) return null;
  if (to < 0 || to >= list.length) return null;
  const next = [...list];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

export function moveRole(order: RoleOrder, section: string, from: number, to: number): RoleOrder {
  const names = order.roles[section];
  if (!names) return order;
  const next = moved(names, from, to);
  if (!next) return order;
  return { sections: [...order.sections], roles: { ...order.roles, [section]: next } };
}

export function moveSection(order: RoleOrder, from: number, to: number): RoleOrder {
  const next = moved(order.sections, from, to);
  if (!next) return order;
  return { sections: next, roles: { ...order.roles } };
}

export function ordersEqual(a: RoleOrder, b: RoleOrder): boolean {
  if (a.sections.length !== b.sections.length) return false;
  if (a.sections.some((key, i) => key !== b.sections[i])) return false;
  return a.sections.every((key) => {
    const left = a.roles[key] ?? [];
    const right = b.roles[key] ?? [];
    return left.length === right.length && left.every((name, i) => name === right[i]);
  });
}

/* localStorage throws rather than returning null when it is unavailable
   (private mode, blocked site data), so every access is guarded — the same
   pattern the dim slider and institution filter already use. */
export function readStoredOrder(): RoleOrder | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    return isRoleOrder(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function storeOrder(order: RoleOrder): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(order));
  } catch {
    /* Order is lost on reload; nothing else depends on it. */
  }
}

export function clearStoredOrder(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* Nothing to do — the next read simply returns whatever is there. */
  }
}
