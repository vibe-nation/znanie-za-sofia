/* Writes the row of the largest group in Столичен общински съвет into
   public/data/roles.json, from public/data/councillors.json.

   From 2007 the row is derived, not researched: every seat, oath, departure
   and change of group is already in councillors.json with its sources, and a
   hand-kept copy would drift from it. The terms before that come from
   council-early-terms.json instead, one bar a term: councillors.json has them
   too, but only as the council's undated lists (1999 and 2003 by council
   group, 1995 without its latecomers), while the early file keeps the seats
   by list on election day where ЦИК gives them. Re-run after either file
   changes:

     node scripts/council-majority.mjs

   Not through Prettier afterwards: roles.json as committed is not in
   Prettier's layout (Prettier would break every long link onto three lines),
   and this script writes the row in the file's own.

   A bar is one stretch of a term with the same largest group holding the same
   number of seats. A councillor's group on a day is the council group they
   moved to (`group`), else the independents (`independent.from`), else the list
   they were elected on. An `independent` with no date is left on their list:
   the council never said when they left it. */

import { readFileSync, writeFileSync } from 'node:fs';

const ROLES = 'public/data/roles.json';
const COUNCILLORS = 'public/data/councillors.json';
/* The terms before 2007, which councillors.json does not reach: the seats of
   each group as the council's own lists and ЦИК give them, kept by hand with
   their sources. One bar a term — nobody knows when the groups changed. */
const EARLY_TERMS = 'public/data/council-early-terms.json';
const earlyTerms = JSON.parse(readFileSync(EARLY_TERMS, 'utf8')).terms;
const ROW = 'Най-голяма група в Столичния общински съвет';
/* The row goes under this one: the mayor and the council are elected together. */
const AFTER = 'Кмет на София';
const INDEPENDENT = 'indep';
/* The independents are no party's: the grey of a bar with no name on it. */
const INDEPENDENT_COLOR = '#8a919b';

/* A bar shorter than this is a seat between a councillor who left and the
   one who takes the oath in their place, or the few days at the start of a term
   before the last councillors are sworn in. Neither is a change of who leads the
   council, so such a bar is folded into the one before it. Bars are merged
   before they are measured: the eight weeks ПП–ДБ led with 15 seats pass
   through four states, each shorter than this, and are one bar all the same. */
const MIN_BAR_DAYS = 60;

const DAY_MS = 24 * 3600 * 1000;

const roles = JSON.parse(readFileSync(ROLES, 'utf8'));
const data = JSON.parse(readFileSync(COUNCILLORS, 'utf8'));

const bodies = new Map([...data.parties, ...data.groups].map((body) => [body.id, body]));
/* „ПП–ДБ (Спаси София)“ reads wrong next to the „Спаси София“ group that left
   it, and the label of a bar has no room for the rest: the bracket goes. */
const shortName = (id) => (id === INDEPENDENT ? 'независими' : bodies.get(id).name.replace(/\s*\(.*\)\s*$/, ''));

function groupOn(councillor, day) {
  if (councillor.group && councillor.group.from <= day) return councillor.group.id;
  if (councillor.independent?.from && councillor.independent.from <= day) return INDEPENDENT;
  return councillor.party;
}

const sits = (councillor, day) => councillor.value[0] <= day && (councillor.value[1] === null || day < councillor.value[1]);

function countOn(councillors, day) {
  const counts = new Map();
  for (const councillor of councillors) {
    if (!sits(councillor, day)) continue;
    const id = groupOn(councillor, day);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

const bgDate = (day) => day.split('-').reverse().join('.');
const days = (from, to) => (+new Date(to ?? new Date().toISOString().slice(0, 10)) - +new Date(from)) / DAY_MS;

/* The council's states over one term: a state a day the seats change hands. */
function statesOf(term, councillors) {
  const [start, end] = term.value;
  const days_ = new Set([start]);
  for (const c of councillors) {
    days_.add(c.value[0]);
    if (c.value[1]) days_.add(c.value[1]);
    if (c.independent?.from) days_.add(c.independent.from);
    if (c.group) days_.add(c.group.from);
  }
  const changes = [...days_].filter((day) => day >= start && (end === null || day < end)).sort();
  return changes.map((day, i) => ({ from: day, to: changes[i + 1] ?? end, counts: countOn(councillors, day) }));
}

/* The sources that date a change to `day`: the ones saying so in `from`, or
   quoting the council's own list, which marks a move „(от 26.06.2025)“. */
function sourcesOn(day, councillors) {
  const found = new Map();
  for (const c of councillors) {
    for (const source of c.sources ?? []) {
      if (source.from?.date === day || source.quote?.includes(bgDate(day))) found.set(`${source.link?.[0]}|${source.quote}`, source);
    }
  }
  return [...found.values()];
}

/* Who moved on `day`, by where they went: „в групата „Спаси София“
   преминават Борис Бонев, … и Стефан Спасов“. */
function movesOn(day, councillors) {
  const moved = new Map();
  for (const c of councillors) {
    const to = c.group?.from === day ? c.group.id : c.independent?.from === day ? INDEPENDENT : null;
    if (!to || c.value[0] === day) continue;
    if (!moved.has(to)) moved.set(to, []);
    moved.get(to).push(c.name);
  }
  const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} и ${names.at(-1)}` : names[0]);
  return [...moved].map(
    ([id, names]) =>
      `${id === INDEPENDENT ? 'сред независимите' : `в групата „${shortName(id)}“`} ${names.length > 1 ? 'преминават' : 'преминава'} ${list(names)}`
  );
}

/* One bar a stretch with the same largest group at the same strength. */
function barsOf(states) {
  const merged = (bars) =>
    bars.reduce((out, bar) => {
      const last = out.at(-1);
      if (last && last.leader === bar.leader && last.count === bar.count) last.to = bar.to;
      else out.push({ ...bar });
      return out;
    }, []);
  let bars = merged(states.map((state) => ({ ...state, leader: state.counts[0][0], count: state.counts[0][1] })));
  for (let short; bars.length > 1 && (short = bars.findIndex((bar) => days(bar.from, bar.to) < MIN_BAR_DAYS)) >= 0;) {
    if (short > 0) bars[short - 1].to = bars[short].to;
    else bars[1].from = bars[0].from;
    bars.splice(short, 1);
    bars = merged(bars);
  }
  return bars;
}

/* The sources of a bar's two ends: the term's, for the oath that opens or
   closes it, and the councillors', for a change of group within the term.

   Each is stamped with the end it dates — `from` for the bar's start, `to` for
   its end — whatever it carried where it was taken from: a term's closing oath
   is filed there under `from`, and the council's list of independents under no
   date at all. The stamp is not a nicety: the chart takes two touching bars
   whose sources date neither the end of the one nor the start of the other for
   a guess, and moves both to the middle of the month (`adjustImpreciseOverlaps`),
   which drew the change of 26 June 2025 on the 15th. */
function sourcesOf(term, bar, councillors) {
  const dating = (day) => [
    ...term.sources.filter((source) => source.from?.date === day || source.to?.date === day),
    ...(day !== term.value[0] && day !== term.value[1] ? sourcesOn(day, councillors) : []),
  ];
  const stamped = (end, day) => (day ? dating(day).map(({ from: _from, to: _to, ...source }) => ({ ...source, [end]: { date: day } })) : []);
  return [...stamped('from', bar.from), ...stamped('to', bar.to)];
}

/* More than half of the council. */
const majorityOf = (seats) => Math.floor(seats / 2) + 1;

const items = [];
for (const term of earlyTerms) {
  const groups = [...term.seats].sort((a, b) => b.count - a.count);
  const [leader, second] = groups;
  if (second && second.count === leader.count) throw new Error(`${term.name}: two largest groups; decide by hand`);
  const seats = groups.reduce((sum, group) => sum + group.count, 0);
  /* `label` shortens a list's name for the bar; `title` replaces the line
     under it where the seats are not the election's and say nothing certain
     about a majority. */
  const name = term.label ?? leader.name;
  items.push({
    name: `${name} · ${leader.count} от ${seats}`,
    title: term.title ?? `${name} – ${leader.count} от ${seats} общински съветници, ${leader.count >= majorityOf(seats) ? 'мнозинство' : 'без мнозинство'}`,
    color: leader.color,
    value: term.value,
    comment: term.comment,
    seats: groups,
    sources: term.sources,
  });
}
/* A term the early file has is drawn from it, not again from councillors.json. */
const early = new Set(earlyTerms.map((term) => term.name));
for (const term of data.terms.filter((term) => !early.has(term.name))) {
  const councillors = data.councillors.filter((c) => c.term === term.id);
  const states = statesOf(term, councillors);
  const seats = Math.max(...states.map((state) => state.counts.reduce((sum, [, n]) => sum + n, 0)));
  const bars = barsOf(states);
  for (const bar of bars) {
    const second = bar.counts[1];
    if (second && second[1] === bar.count) throw new Error(`${term.name}: ${bar.from} has two largest groups; decide by hand`);
  }

  bars.forEach((bar, i) => {
    const majority = bar.count >= majorityOf(seats);
    const name = shortName(bar.leader);
    const moves = i ? movesOn(bar.from, councillors) : [];
    const comment = [
      i
        ? `От ${bgDate(bar.from)} г. ${moves.join('; ')}.`
        : `Мандат ${term.name}, от клетвата на ${bgDate(term.value[0])} г.; изборите са на ${bgDate(term.election)} г.`,
      majority
        ? `${name} има самостоятелно мнозинство – ${bar.count} от ${seats} места.`
        : `Никоя група няма самостоятелно мнозинство (${majorityOf(seats)} от ${seats} места); решенията минават с гласовете на няколко групи.`,
    ].join(' ');
    items.push({
      name: `${name} · ${bar.count} от ${seats}`,
      title: `${name} – ${bar.count} от ${seats} общински съветници, ${majority ? 'мнозинство' : 'без мнозинство'}`,
      color: bodies.get(bar.leader).color,
      value: [bar.from, bar.to],
      comment,
      /* Every group and its seats, largest first: the card draws them as a
         strip of the council and lists them under it. */
      seats: bar.counts.map(([id, count]) => ({ name: shortName(id), count, color: id === INDEPENDENT ? INDEPENDENT_COLOR : bodies.get(id).color })),
      sources: sourcesOf(term, bar, councillors),
    });
  });
}

const row = {
  name: ROW,
  description:
    'Групата с най-много общински съветници в Столичния общински съвет и колко места има от 61 – от мандата 1995–1999. Самостоятелно мнозинство са 31 места. До 2007 г. местата са по списъците на съвета за всеки мандат и по данните на ЦИК, по един състав за мандат. От 2007 г. са изведени от списъка на общинските съветници: група се брои по листата, от която е избран съветникът, освен ако е преминал в друга група или сред независимите; кратките празни места между напуснал съветник и заместника му не се отчитат.',
  tag: [],
  people: false,
  items,
};

/* Only the row's own text is written: the rest of roles.json is copied as it
   stands. Prettier keeps an array on several lines if it finds it so, and the
   file holds both forms, so a file re-serialised whole would come back with
   hundreds of lines changed that this script has nothing to do with. Each group
   sits between a line `  {` and a line `  }` — Prettier's layout of the file. */
const text = readFileSync(ROLES, 'utf8');
const blocks = [...text.matchAll(/^ {2}\{\n[\s\S]*?^ {2}\}/gm)].map((match) => match[0]);
if (blocks.length !== roles.length) throw new Error(`${ROLES}: found ${blocks.length} groups in the text, ${roles.length} in the data`);

/* The new row in the same layout: indented under the array, with its lists of
   dates and links on one line as Prettier would print them. */
const PLAIN = String.raw`"(?:[^"\\]|\\.)*"|-?\d[\d.eE+-]*|null|true|false`;
const rowText = JSON.stringify(row, null, 2)
  .replace(new RegExp(String.raw`\[\s+(?:${PLAIN})(?:,\s+(?:${PLAIN}))*\s+\]`, 'g'), (list) => `[${list.match(new RegExp(PLAIN, 'g')).join(', ')}]`)
  .replace(/^/gm, '  ');

const kept = blocks.filter((_, i) => roles[i].name !== ROW);
const names = roles.map((group) => group.name).filter((name) => name !== ROW);
kept.splice(names.indexOf(AFTER) + 1, 0, rowText);
writeFileSync(ROLES, `[\n${kept.join(',\n')}\n]\n`);
for (const item of items) console.log(item.value.join(' → '), item.name);
