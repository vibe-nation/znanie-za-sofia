import type { Source } from '../../models';
import type { Ballot } from '../council-vote';
import { textHasQueryWords } from '../name-query';
import { councillorPhoto, exactNameKey, type PersonIndex } from '../person-photo';
import { latinToCyrillic } from '../translit';
import { humanDate } from '../utils';

/* Apart from the chart (`companies.ts`): the page's resolver writes the tables
   into the HTML, and must not take ECharts into the first download. */

/* public/data/companies.json: the companies the municipality owns whole and
   who ran them since 2007. Who is whose is not said there beyond „this is the
   same person as that councillor“ (`councillors`): the party and its colour
   are councillors.json's, so a board member who never sat on the council has
   none — a party said to stand behind someone is not a party of theirs. */

/** `executive` runs a joint-stock company, `manager` one with a single
    manager; `management` is the managing board of a two-tier company, whose
    `supervisory` board is the one the council elects. */
export type CompanyRole = 'executive' | 'manager' | 'member' | 'supervisory' | 'management' | 'controller';

export interface Company {
  id: string;
  /** The short name at the left of its row. */
  label: string;
  /** Its logo, from the site's root. */
  logo?: string;
  /** Its own site, where it has one. */
  website?: string;
  /** What it does and answers for, in a sentence or two, and what bears that out. */
  about?: { text: string; sources: Source[] };
  /** What the Trade Register shows of the company before the municipality was entered as its sole owner (until the day `to`): the
      company was then an ООД shared with „Столичен медицински холдинг“ ЕАД, itself the municipality's alone, or an АД with no
      sole owner entered. Its names say „ООД“ or „АД“ for that time, and the reader has to be told whose it was, so the list
      prints this where a company that has no `about` would have its paragraph. */
  shared?: { to: string; text: string; sources: Source[] };
  /** `CompanyGroup.id`: the kind of company it is; one without stays in the chart whatever is chosen. */
  group?: string;
  /** Its full names, one after the other; the last one's end is `null`. */
  names: { name: string; from: string; to: string | null }[];
}

export interface CompanyPost {
  /** `Company.id`. */
  company: string;
  role: CompanyRole;
  /** The three names, as the Trade Register writes them. */
  fullName: string;
  /** The end is `null` while the person holds the post. */
  value: [string, string | null];
  /** On the post already when the chart opens; since when was not looked for. */
  before?: true;
  /** Which ends of `value` are the day the Trade Register entered the change,
      for want of the council's own decision. */
  registered?: ('from' | 'to')[];
  /** Key of `CompaniesData.decisions`: what elected them. */
  elected?: string;
  /** The company's own board made them its executive; `elected` then put them on the board.
      `'management'`: the managing board of a two-tier company. */
  byBoard?: true | 'management';
  /** The day the term runs out, of a post still held: the rest of it is drawn pale. */
  term?: string;
  comment?: string;
  /** Keys of `CompaniesData.sources`. */
  sources?: string[];
  /** Sources of this post's own: „Топлофикация София“, read from roles.json. */
  ownSources?: Source[];
}

export interface CompanyDecision {
  /** „Решение № 340 от 11.07.2024 г.“ */
  label: string;
  date: string;
  link?: string;
  /** What became of it: an appeal. */
  note?: string;
  /** Key of `CompaniesData.votes`. */
  vote?: string;
}

export interface CompanyVote {
  link: string;
  /** More boards than one were elected in this vote. */
  joint?: true;
  /** Name, vote, group on the day. */
  ballots: [string, Ballot, string][];
}

/** A kind of company the page lets the reader show or hide. */
export interface CompanyGroup {
  id: string;
  label: string;
  /** The healthcare companies, which the page words apart from the rest. */
  health?: true;
}

export interface CompaniesData {
  companies: Company[];
  /** The kinds the companies fall into; absent while no company has a `group`. */
  groups?: CompanyGroup[];
  posts: CompanyPost[];
  /** Stretches in which nobody is on record as running a company; `label` is what the chart prints there. */
  gaps?: { company: string; value: [string, string | null]; label?: string }[];
  decisions: Record<string, CompanyDecision>;
  votes: Record<string, CompanyVote>;
  /** The colour of each group of the ballots. */
  voteColors: Record<string, string>;
  /** Whoever of `posts` is also a councillor: their three names in
      councillors.json, and the source that ties the two where the names alone do not. */
  councillors: Record<string, { as: string; source?: string }>;
  /** Who goes by other two names than the first and the last of the three. */
  shortNames?: Record<string, string>;
  sources: Record<string, Source>;
  mayorParties?: Record<string, string>;
}

/** Where the chart and the tables start. */
export const WINDOW_FROM = '2007-11-19';

export const ROLE_NAMES: Record<CompanyRole, string> = {
  executive: 'Изпълнителен директор',
  manager: 'Управител',
  member: 'Член на Съвета на директорите',
  supervisory: 'Член на Надзорния съвет',
  management: 'Член на Управителния съвет',
  controller: 'Контрольор',
};

/** Whoever runs the company: the thick lane of the chart. */
export const RUNS: ReadonlySet<CompanyRole> = new Set(['executive', 'manager']);

/* The bodies of a company as its line in the list under the chart names them,
   from whoever runs it down. */
const BODY_NAMES: readonly (readonly [CompanyRole, string])[] = [
  ['executive', 'Изпълнителен директор'],
  ['manager', 'Управител'],
  ['management', 'Управителен съвет'],
  ['supervisory', 'Надзорен съвет'],
  ['member', 'Съвет на директорите'],
  ['controller', 'Контрольор'],
];

/** The companies of the shown groups, in the file's order. No set (or `null`)
    shows all; a company without a group is shown whatever is chosen, so that
    data that has no groups yet draws as before. */
export function shownCompanies(data: CompaniesData, groups?: ReadonlySet<string> | null): Company[] {
  return groups ? data.companies.filter((company) => !company.group || groups.has(company.group)) : data.companies;
}

const ms = (iso: string | null) => (iso === null ? Date.now() : Date.parse(iso));

/** The first and the last of a person's three names, or the two they go by. */
export function calledBy(data: CompaniesData, fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return data.shortNames?.[fullName] ?? (parts.length < 2 ? fullName : `${parts[0]} ${parts.at(-1)}`);
}

/** Where company-photos.json keeps its portraits (public/data/README.md):
    the folder tells a portrait of the companies' own from a councillor's or
    one of the timeline in the one index the page builds of all three. */
export const COMPANY_PHOTOS_DIR = 'assets/company-people/';

/** The portrait of a person of `company`. By the three names alone: the short
    ones are shared with people of the timeline. The people of „Топлофикация
    София“ are of the timeline, under the short ones; and a councillor, given by
    their three names in councillors.json, is found as on the councillors' page.
    In a healthcare company (`health`) the three names are not enough: two of
    its directors share them with councillors of 1995–2007 whom the data
    deliberately does not tie to them, so a portrait comes only through that
    tie or from company-photos.json, whose every picture names who is on it. */
export function companyPortrait(
  photos: PersonIndex,
  company: string,
  person: { name: string; fullName: string; councillor?: string },
  health = false
): string | undefined {
  const { name, fullName, councillor } = person;
  if (councillor) return councillorPhoto(photos, { name, fullName: councillor });
  if (company === 'toplofikacia') return councillorPhoto(photos, { name, fullName });
  const photo = photos.get(exactNameKey(fullName))?.photo;
  return health && !photo?.startsWith(COMPANY_PHOTOS_DIR) ? undefined : photo;
}

/** Someone who runs a company today: what they go by, and what their portrait is looked up by. */
export interface CompanyPerson {
  name: string;
  fullName: string;
  /** Their three names in councillors.json. */
  councillor?: string;
}

/** A source of a company's paragraph, as its numbered chip. */
export interface TableSource {
  label: string;
  href: string;
  title: string;
}

/** A company in the list under the chart. */
export interface CompanyTable {
  company: string;
  name: string;
  logo?: string;
  /** What stands in a missing logo's place. */
  mark: string;
  /** Its own site: where the link leads, and the address as its words. */
  site?: { href: string; label: string };
  /** `title` is the chip's: the source's name and, under it, its own words where the data quotes them. */
  about?: { text: string; sources: TableSource[] };
  /** `Company.shared`, in the shape of `about`: the row's paragraph where the company has no `about`. */
  shared?: { text: string; sources: TableSource[] };
  /** Who runs it today, a body each; one whose people are not known says why in `pending`. `runs` is on whoever runs the company, not on its boards. */
  now: { body: string; people: CompanyPerson[]; pending?: string; runs?: true }[];
  rows: { name: string; role: string; from: string; to: string; decision: string; link?: string }[];
  /** Some day of `rows` is the Trade Register's, marked with a star: the table then says what the star means. */
  starred?: true;
  /** Its group is a healthcare one: the page lists these under a heading of their own. */
  health?: true;
}

/** An ISO day in words. */
export const civilDate = (iso: string) => humanDate(Date.parse(iso));

/* „Избран от/с“, short: the council's decision, or the board's choice. */
function electedBy(post: CompanyPost, decision: CompanyDecision | undefined): string {
  if (post.byBoard === 'management') return 'Управителния съвет';
  if (post.byBoard) return 'Съвета на директорите' + (decision ? `; в него – с ${decision.label}` : '');
  return decision?.label ?? (post.role === 'management' ? 'Надзорния съвет' : '');
}

/* „Пазари Юг“ → „ПЮ“; a name that is an abbreviation already stays. A name
   in quotes is left out („МБАЛ „Княгиня Клементина““ → „МБАЛ“), and a number
   kept, so that the 21 ДКЦ, the four МБАЛ and the two САГБАЛ tell apart:
   „ДКЦ 7“, „II МБАЛ“, „МЦ 31“, „Дентален център 2“ → „Дц 2“. */
export function markOf(label: string): string {
  const [first, ...rest] = label
    .split('„')[0]
    .trim()
    .split(/[\s–-]+/);
  const abbreviation = (word = '') => /\p{Lu}.*\p{Lu}/u.test(word);
  const number = (word = '') => /^\d+$/.test(word);
  if (/^[IVX]+$/.test(first) && abbreviation(rest[0])) return `${first} ${rest[0]}`;
  if (abbreviation(first)) return number(rest[0]) ? `${first} ${rest[0]}` : first;
  const words = [first, ...rest];
  const letters = words
    .filter((word) => !number(word))
    .map((word) => word.charAt(0))
    .join('');
  const numbers = words.filter(number);
  return [letters, ...numbers].join(' ');
}

/* Whoever the board chose to run the company sits on it too, so they stand in
   both, as the board would be a member short without them. */
function bodiesNow(data: CompaniesData, company: string): CompanyTable['now'] {
  const now = Date.now();
  const posts = data.posts.filter((post) => post.company === company && post.value[1] === null);
  /* Nobody on record stands under the post the company's own heads held: a
     company with a single manager has no executive director to wait for. */
  const heads = data.posts.filter((post) => post.company === company && RUNS.has(post.role)).sort((a, b) => a.value[0].localeCompare(b.value[0]));
  const waits: CompanyRole = heads.at(-1)?.role ?? 'executive';
  const gap = data.gaps?.find((g) => g.company === company && ms(g.value[0]) <= now && now < ms(g.value[1] ?? '9999-12-31'));
  const boardOf = ({ byBoard }: CompanyPost): CompanyRole | undefined => (byBoard === true ? 'member' : byBoard);
  return BODY_NAMES.flatMap(([role, body]) => {
    const people = [...posts.filter((p) => p.role !== role && boardOf(p) === role), ...posts.filter((p) => p.role === role)].map(({ fullName }) => {
      const councillor = data.councillors[fullName]?.as;
      return { name: calledBy(data, fullName), fullName, ...(councillor ? { councillor } : {}) };
    });
    const runs = RUNS.has(role) ? ({ runs: true } as const) : {};
    if (people.length) return [{ body, people, ...runs }];
    /* „директорът още не е вписан“, beside the words „Изпълнителен директор“. */
    return role === waits && gap ? [{ body, people, pending: (gap.label ?? 'няма данни').replace(/^директорът /, ''), ...runs }] : [];
  });
}

const tableSource = ({ name, link, quote }: Source): TableSource => ({ label: name, href: link[0], title: quote ? `${name}\n${quote}` : name });

/* „https://www.metropolitan.bg/“ → „metropolitan.bg“: a site's address as one reads it out. */
const siteLabel = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

/** One hit of the name search over the companies' chart: a company, or
    someone who sat in one, as the councillors' search lists a councillor. */
export interface CompanyHit {
  /** What a pick is kept by: `company:<id>` or `person:<three names>`. */
  key: string;
  kind: 'company' | 'person';
  /** The company's short label, or the person's three names. */
  name: string;
  /** The line under the name: the company's kind, or where and when the person sat. */
  sub: string;
  /** The companies the hit stands for, in the file's order: the company itself, or every one the person sat in. */
  companies: string[];
  /** The person's three names in councillors.json, for their portrait. */
  councillor?: string;
  /** The person sat in a healthcare company first (`companies[0]`): their portrait is looked up as there. */
  health?: true;
}

/* „2012 – днес“, „2009 – 2013“, „2015“: the years of someone's posts. */
function yearSpan(from: string, to: string | null): string {
  const [a, b] = [from.slice(0, 4), to === null ? 'днес' : to.slice(0, 4)];
  return a === b ? a : `${a} – ${b}`;
}

/* The words a hit is found by: the company's label with every name it went
   by; the person's three names with the two they go by. Apart, so that
   „Иван Иванов“ is one person's name and not one board member's first name
   and another's last. */
function hitWords(data: CompaniesData, hit: CompanyHit): string {
  if (hit.kind === 'person') return `${hit.name} ${calledBy(data, hit.name)}`;
  const company = data.companies.find((c) => c.id === hit.companies[0]);
  return [company?.label, ...(company?.names.map((n) => n.name) ?? [])].join(' ');
}

/** Every hit there is among the companies of the kinds shown (`groups`, as
    `shownCompanies`), each company and each person once: the companies in
    the file's order, then the people by name. Whoever left before the chart
    begins is left out, as the tables leave them. */
export function allCompanyHits(data: CompaniesData, groups?: ReadonlySet<string> | null): CompanyHit[] {
  const start = ms(WINDOW_FROM);
  const shown = shownCompanies(data, groups);
  const order = new Map(shown.map((company, i) => [company.id, i]));
  const kinds = new Map(data.groups?.map((group) => [group.id, group]));
  const companies: CompanyHit[] = shown.map((company) => ({
    key: `company:${company.id}`,
    kind: 'company',
    name: company.label,
    sub: (company.group && kinds.get(company.group)?.label) || company.names.at(-1)?.name || '',
    companies: [company.id],
  }));
  const posts = new Map<string, CompanyPost[]>();
  for (const post of data.posts) {
    if (!order.has(post.company) || ms(post.value[1]) <= start) continue;
    posts.set(post.fullName, [...(posts.get(post.fullName) ?? []), post]);
  }
  const people: CompanyHit[] = [...posts].map(([fullName, own]) => {
    const ids = [...new Set(own.map((post) => post.company))].sort((a, b) => order.get(a)! - order.get(b)!);
    const labels = ids.map((id) => shown[order.get(id)!].label);
    const where = labels.length > 2 ? `${labels.slice(0, 2).join(', ')} и още ${labels.length - 2}` : labels.join(', ');
    const from = own.reduce((a, b) => (b.value[0] < a ? b.value[0] : a), own[0].value[0]);
    const to = own.some((post) => post.value[1] === null) ? null : own.reduce((a, b) => ((b.value[1] ?? '') > a ? b.value[1]! : a), '');
    const first = shown[order.get(ids[0])!];
    const healthy = !!first.group && !!kinds.get(first.group)?.health;
    const councillor = data.councillors[fullName]?.as;
    return {
      key: `person:${fullName}`,
      kind: 'person' as const,
      name: fullName,
      sub: `${where} · ${yearSpan(own.some((post) => post.before) ? WINDOW_FROM : from, to)}`,
      companies: ids,
      ...(councillor ? { councillor } : {}),
      ...(healthy ? { health: true as const } : {}),
    };
  });
  return [...companies, ...people.sort((a, b) => a.name.localeCompare(b.name, 'bg'))];
}

/** The hits a query finds: every word of it begins a word of the company's
    names or of the person's, in any order (`textHasQueryWords`), so „дкц 7“
    is not „ДКЦ 17“ and „терзиев“ finds Терзиева. Latin typing is read as
    Cyrillic too, so „metropoliten“ finds „Метрополитен“. */
export function companyHits(data: CompaniesData, query: string, groups?: ReadonlySet<string> | null): CompanyHit[] {
  const raw = query.trim();
  if (!/[\p{L}\p{N}]/u.test(raw)) return [];
  const cyrillic = latinToCyrillic(raw);
  return allCompanyHits(data, groups).filter((hit) => {
    const words = hitWords(data, hit);
    return textHasQueryWords(words, raw) || textHasQueryWords(words, cyrillic);
  });
}

/** Every company's people in words, the latest first: what the build writes into the page. */
export function companyTables(data: CompaniesData): CompanyTable[] {
  const start = ms(WINDOW_FROM);
  const health = new Set(data.groups?.filter((group) => group.health).map((group) => group.id));
  return data.companies.map((company) => {
    const rows = data.posts
      .filter((post) => post.company === company.id && ms(post.value[1]) > start)
      .sort((a, b) => b.value[0].localeCompare(a.value[0]) || Number(RUNS.has(b.role)) - Number(RUNS.has(a.role)))
      .map((post) => {
        const decision = post.elected ? data.decisions[post.elected] : undefined;
        return {
          name: post.fullName,
          role: ROLE_NAMES[post.role],
          from: post.before ? `преди ${civilDate(WINDOW_FROM)}` : civilDate(post.value[0]) + (post.registered?.includes('from') ? '*' : ''),
          to: post.value[1] === null ? 'днес' : civilDate(post.value[1]) + (post.registered?.includes('to') ? '*' : ''),
          decision: electedBy(post, decision),
          ...(decision?.link ? { link: decision.link } : {}),
        };
      });
    return {
      company: company.id,
      name: company.names.at(-1)?.name ?? company.label,
      ...(company.logo ? { logo: company.logo } : {}),
      mark: markOf(company.label),
      ...(company.website ? { site: { href: company.website, label: siteLabel(company.website) } } : {}),
      ...(company.about ? { about: { text: company.about.text, sources: company.about.sources.map(tableSource) } } : {}),
      ...(company.shared ? { shared: { text: company.shared.text, sources: company.shared.sources.map(tableSource) } } : {}),
      now: bodiesNow(data, company.id),
      ...(company.group && health.has(company.group) ? { health: true as const } : {}),
      rows,
      ...(rows.some((row) => row.from.endsWith('*') || row.to.endsWith('*')) ? { starred: true as const } : {}),
    };
  });
}
