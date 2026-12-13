/* The words of a councillor's view on the page of the council's votes, as
   pure functions over what `stats.profile` gives: the groups they sat in, how
   often they voted, their ballots, the groups they vote with, and the line
   over the list when a number of those was pressed.

   The page's rule holds here as in `stats.ts`: a count or a share is of the
   verified votes only (`profile` gives no other), and nothing uncertain is
   said as certain: a stretch whose group rests on no dated source is marked,
   and a ballot nobody can tell apart is not given to anyone. The words do not
   change with the councillor's gender (half the council are women): „Не
   гласува“, „различно от своята група“, „е в състава на съвета“. */

import type { Vote, VotesFile } from './model';
import { dayLabel } from './list';
import type { Position, Profile } from './stats';

/** The votes behind a number of „С кои групи гласува“ the reader pressed: with which group, and whether the ones together or apart. */
export interface GroupPick {
  group: number;
  /** The entry of the votes cast while in the group, or of those cast outside it (`Profile.withGroups`). */
  own: boolean;
  together: boolean;
  ids: ReadonlySet<string>;
}

/* Lower case in Bulgarian, so that „Бонев“ and „БОНЕВ“ are one name. */
function fold(text: string): string {
  return text.toLocaleLowerCase('bg').replace(/\s+/g, ' ').trim();
}

/**
 * Whether a councillor answers what the reader typed into the picker's
 * search: every word typed is the start of one of their names (the two the
 * protocols give, the three of the full name, or the Latin ones of the
 * address, for a reader without a Cyrillic keyboard), or what was typed is
 * part of the full name. Blind to case; nothing typed matches everyone.
 */
export function nameMatches(member: { name: string; fullName?: string; slug: string }, query: string): boolean {
  const typed = fold(query);
  if (!typed) return true;
  const full = fold(member.fullName ?? member.name);
  if (full.includes(typed)) return true;
  const names = [...fold(member.name).split(' '), ...full.split(' '), ...member.slug.toLowerCase().split('-')];
  return typed.split(' ').every((word) => names.some((name) => name.startsWith(word)));
}

/** A share in whole percent, „88%“; none of nothing, so that no page ever says „NaN%“. */
export function percent(part: number, whole: number): string | null {
  return whole > 0 ? `${Math.round((100 * part) / whole)}%` : null;
}

/**
 * How often the councillor voted: of the verified votes of the sittings at
 * which they held a seat, those in which the roll call recorded a ballot of
 * theirs. A ballot declared wrong afterwards (`corrected`) was recorded; one
 * declared by one who did not manage to vote (`declared`) was not.
 */
export function participation(profile: Profile): { text: string; share: string | null } {
  const { counts, seatVotes } = profile;
  const cast = counts.for + counts.against + counts.abstain + counts.corrected;
  return {
    text: `Глас в ${cast} от ${seatVotes} сверени гласувания от заседанията, на които е в състава на съвета`,
    share: percent(cast, seatVotes),
  };
}

export interface BallotButton {
  ballot: 'for' | 'against' | 'abstain' | 'none';
  label: string;
  count: number;
}

const BUTTON_LABELS: readonly [BallotButton['ballot'], string][] = [
  ['for', 'За'],
  ['against', 'Против'],
  ['abstain', 'Въздържал се'],
  ['none', 'Не гласува'],
];

/**
 * The four buttons of the councillor's ballots, each a count and a filter of
 * the list, and the ballots said after the roll call, declared or declared
 * wrong, as one count apart: those are in none of the four, so the five add
 * up to the verified votes of their sittings.
 */
export function ballotButtons(profile: Profile): { buttons: BallotButton[]; declared: number } {
  const { counts } = profile;
  return {
    buttons: BUTTON_LABELS.map(([ballot, label]) => ({ ballot, label, count: counts[ballot] })),
    declared: counts.declared + counts.corrected,
  };
}

export interface Stretch {
  group: number;
  name: string;
  color: string;
  /** The group of these seats rests on no dated source. */
  unsure: boolean;
  /** „от 24.04.2025“, „08.02.2024 – 10.04.2025“, or one day. */
  when: string;
  /** All of it in a line: „Спаси София (от 24.04.2025)“, with „?“ after the name of an unsure one. */
  label: string;
}

/**
 * The councillor's groups in time, the latest first, for the head of their
 * view. Stretches of one group and one sureness are joined across a time
 * without a seat (`profile` starts a new one there): that time is not the
 * reader's question, the group is. The days are those of the first and the
 * last sitting of the stretch; a stretch that runs to the file's last sitting
 * is still held, and says only when it began.
 */
export function groupStretches(file: VotesFile, groups: Profile['groups']): Stretch[] {
  const joined: { group: number; from: string; to: string; unsure: boolean }[] = [];
  for (const g of groups) {
    const last = joined[joined.length - 1];
    if (last && last.group === g.group && last.unsure === g.unsure) last.to = g.to;
    else joined.push({ ...g });
  }
  const lastSitting = file.sessions[file.sessions.length - 1]?.date;
  return joined.reverse().map(({ group, from, to, unsure }) => {
    const when = to === lastSitting ? `от ${dayLabel(from)}` : from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`;
    const { name, color } = file.groups[group];
    return { group, name, color, unsure, when, label: `${name}${unsure ? ' ?' : ''} (${when})` };
  });
}

export interface WithGroupRow {
  group: number;
  name: string;
  color: string;
  /** The votes cast while the councillor sat in this group (`Profile.withGroups`). */
  own: boolean;
  /**
   * What the row says beside the group's name: „своята група“ for the votes
   * cast in it, with the day they left or joined it where that falls within
   * the period shown („своята група до 28.03.2024“, „… от 24.04.2025“), and
   * „извън групата“ for the votes cast outside a group they sat in at another
   * time. Nothing for a group they never sat in.
   */
  tag: string | null;
  together: number;
  apart: number;
  /** `together + apart`: what the share is of. */
  of: number;
  /** Of `of`, the part together, from 0 to 1: the length of the bar. */
  share: number;
  /** The share beside the count it is of: „88% от 219“. */
  label: string;
}

const OWN = 'своята група';
const OUTSIDE = 'извън групата';

/* When, within the votes of the period at which they held a seat, the
   councillor sat in a group: the stretches of it that overlap those days. */
function ownTag(profile: Profile, group: number): string {
  const span = profile.seats;
  if (!span) return OWN;
  const parts = profile.groups.filter((s) => s.group === group && s.to >= span.from && s.from <= span.to);
  if (parts.length === 0) return OWN;
  const from = parts.reduce((d, s) => (s.from < d ? s.from : d), parts[0].from);
  const to = parts.reduce((d, s) => (s.to > d ? s.to : d), parts[0].to);
  const joined = from > span.from;
  const left = to < span.to;
  if (joined && left) return `${OWN} от ${dayLabel(from)} до ${dayLabel(to)}`;
  if (left) return `${OWN} до ${dayLabel(to)}`;
  if (joined) return `${OWN} от ${dayLabel(from)}`;
  return OWN;
}

/** The rows of „С кои групи гласува“, in the order of `profile.withGroups` (own entries first). */
export function withGroupRows(file: VotesFile, profile: Profile): WithGroupRow[] {
  const satIn = new Set(profile.groups.map((g) => g.group));
  return profile.withGroups.map((g) => {
    const together = g.together.length;
    const apart = g.apart.length;
    const of = together + apart;
    const { name, color } = file.groups[g.group];
    return {
      group: g.group,
      name,
      color,
      own: g.own,
      tag: g.own ? ownTag(profile, g.group) : satIn.has(g.group) ? OUTSIDE : null,
      together,
      apart,
      of,
      share: of > 0 ? together / of : 0,
      label: `${percent(together, of)} от ${of}`,
    };
  });
}

/** The line over the list while it shows the votes behind „заедно в N“ or „различно в N“. */
export function pickLine(count: number, groupName: string, together: boolean): string {
  const how = together ? 'съвпада с' : 'е различен от';
  const tail = `гласът ${how} мнозинството на „${groupName}“.`;
  if (count === 0) return `Няма показани гласувания, в които ${tail}`;
  if (count === 1) return `Показано е 1 гласуване, в което ${tail}`;
  return `Показани са ${count} гласувания, в които ${tail}`;
}

/** A committee's row of the councillor's ballots: „За 640 · Против 120 · Въздържал се 60“. */
export function committeeCounts(counts: Record<Position, number>): string {
  return `За ${counts.for} · Против ${counts.against} · Въздържал се ${counts.abstain}`;
}

/* A sentence of the protocol in which someone says they did not manage to
   vote and asks for a ballot to be counted: „Г-н … казва, че не е успял да
   гласува и гласът му да се зачете „За““. One who says their recorded ballot
   was wrong („… казва, че е гласувал „Против“, но …“) had a ballot, and is
   not one of those without. */
const SAYS = /каз(?:ва|ват)\s*,?\s*че\s+([\s\S]*?)да\s+се\s+зачет/u;
const RECORDED = /^(?:е|са)\s+гласувал/u;

/**
 * The vote's notes hold a ballot declared after the roll call whose name
 * could not be read (`model.ts` keeps such sentences as notes): a councillor
 * with no ballot in it may be the one it names. Nothing is counted
 * otherwise for it; the list only marks the ballot „Не гласува*“.
 */
export function unreadDeclared(vote: Vote): boolean {
  return vote.notes.some((note) => {
    const said = SAYS.exec(note);
    return said !== null && !RECORDED.test(said[1]);
  });
}
