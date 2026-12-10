import { TimelineEvent } from '../models';
import { RoleGroup } from './role-order';
import { collectPersonRoster, searchRoster } from './person-roster';

function event(title: string, date: string, persons?: string[]): TimelineEvent {
  return { title, date, persons, sources: [] };
}

/* Mirrors roles.json: one item per tenure, so a person with two mandates
   appears twice. */
const ROLES: RoleGroup[] = [
  { name: 'Президент', items: [{ name: 'Петър Стоянов' }, { name: 'Георги Първанов' }, { name: 'Георги Първанов' }] },
  { name: 'Министър-председател', items: [{ name: 'Андрей Луканов' }, { name: 'Андрей Луканов' }, { name: 'Бойко Борисов' }] },
  { name: 'Министър на вътрешните работи', items: [{ name: 'Ангел Петров' }] },
  { name: 'Собственост и управление на Топлофикация София', people: false, items: [{ name: 'Общината · двустепенно' }, { name: 'Държавата · едностепенно' }] },
];

const LUKANOV = event('Андрей Луканов подава оставка', '1990-12-07', ['Андрей Луканов']);
const PETROV = event('Петър Петров става изпълнителен директор на „Топлофикация София“', '2024-08-02', ['Петър Петров']);
/* A title that does not name the person. */
const BOARD = event('„Топлофикация София“ сменя съвета на директорите', '2018-12-20', ['Иван Тодоров']);
const ILIEV = event('Георги Илиев поема поста', '2005-08-25', ['Георги Илиев']);
/* Newest in the file but listed first, to show the roster sorts by date itself. */
const EVENTS = [PETROV, ILIEV, LUKANOV, BOARD];

const ROSTER = collectPersonRoster(ROLES, EVENTS);
const names = (entries: readonly { name: string }[]) => entries.map((entry) => entry.name);
const entry = (name: string) => ROSTER.find((candidate) => candidate.name === name)!;

describe('collectPersonRoster', () => {
  it('holds one entry per name, in Bulgarian alphabetical order', () => {
    expect(names(ROSTER)).toEqual([
      'Ангел Петров',
      'Андрей Луканов',
      'Бойко Борисов',
      'Георги Илиев',
      'Георги Първанов',
      'Иван Тодоров',
      'Петър Петров',
      'Петър Стоянов',
    ]);
  });

  it('counts tenures per office-holder', () => {
    expect(entry('Георги Първанов').tenures).toBe(2);
    expect(entry('Бойко Борисов').tenures).toBe(1);
  });

  it('skips a group marked "people": false — its bars are owners, not people', () => {
    expect(names(ROSTER)).not.toContain('Общината · двустепенно');
    expect(names(ROSTER)).not.toContain('Държавата · едностепенно');
  });

  it('gives a tagged person their events, oldest first', () => {
    expect(entry('Петър Петров').events).toEqual([PETROV]);
    expect(entry('Петър Петров').tenures).toBe(0);
  });

  it('merges an office-holder who is also tagged on an event into one entry', () => {
    expect(entry('Андрей Луканов').tenures).toBe(2);
    expect(entry('Андрей Луканов').events).toEqual([LUKANOV]);
  });
});

describe('searchRoster', () => {
  it('lists only office-holders in the roles scope on an empty query', () => {
    expect(names(searchRoster(ROSTER, 'roles', ''))).toEqual(['Ангел Петров', 'Андрей Луканов', 'Бойко Борисов', 'Георги Първанов', 'Петър Стоянов']);
  });

  it('lists only tagged people in the events scope on an empty query', () => {
    expect(names(searchRoster(ROSTER, 'events', ''))).toEqual(['Андрей Луканов', 'Георги Илиев', 'Иван Тодоров', 'Петър Петров']);
  });

  it('reaches a tagged person through an event title that does not name them', () => {
    expect(names(searchRoster(ROSTER, 'events', 'съвета'))).toEqual(['Иван Тодоров']);
  });

  it('finds a person who is both, in either scope', () => {
    expect(names(searchRoster(ROSTER, 'roles', 'луканов'))).toEqual(['Андрей Луканов']);
    expect(names(searchRoster(ROSTER, 'events', 'луканов'))).toEqual(['Андрей Луканов']);
  });

  it('puts a name that starts with the query ahead of one that merely contains it', () => {
    expect(names(searchRoster(ROSTER, 'roles', 'пет'))).toEqual(['Петър Стоянов', 'Ангел Петров']);
  });

  it('matches office-holders by surname in the roles scope', () => {
    expect(names(searchRoster(ROSTER, 'roles', 'първанов'))).toEqual(['Георги Първанов']);
  });

  it('matches the words of a query in any order', () => {
    expect(names(searchRoster(ROSTER, 'roles', 'борисов бойко'))).toEqual(['Бойко Борисов']);
  });
});
