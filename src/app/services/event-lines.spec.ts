import { buildEventLines, countGroupEvents, groupsOfPersons } from './event-lines';
import { toPersonRoster } from './person-photo';
import { TimelineEvent } from '../models';

const people = toPersonRoster([
  { name: 'Бойко Борисов', fullName: 'Бойко Методиев Борисов', photo: 'assets/persons/boyko-borisov.jpg', dateOfBirth: '1959-06-13' },
]);

const events: TimelineEvent[] = [
  { title: 'Второ', date: '2003-11-29', persons: ['Бойко Борисов', 'Бойко Борисов'], sources: [] },
  { title: 'Първо', date: '2003-10-08', sources: [] },
];

describe('buildEventLines', () => {
  it('keeps every event, in input order, paired with its line input', () => {
    const lines = buildEventLines(events, people);

    expect(lines.map((line) => line.event)).toEqual(events);
    expect(lines.map((line) => line.input.name)).toEqual(['Второ', 'Първо']);
    expect(lines.map((line) => line.input.date)).toEqual(['2003-11-29', '2003-10-08']);
  });

  it('gives the tooltip a pill per tagged person, once each, with portrait and age', () => {
    const [line] = buildEventLines(events, people);

    expect(line.input.persons).toEqual(['Бойко Борисов', 'Бойко Борисов']);
    expect(line.input.personPills.map((pill) => pill.name)).toEqual(['Бойко Борисов']);
    expect(line.input.personPills[0].photo).toBe('assets/persons/boyko-borisov.jpg');
    expect(line.input.personPills[0].age).toBe(44);
  });

  it('gives an event with nobody tagged no pills', () => {
    expect(buildEventLines(events, people)[1].input.personPills).toEqual([]);
  });
});

describe('groupsOfPersons', () => {
  interface Row {
    title: string;
    persons?: string[];
  }
  const alpha: Row = { title: 'А', persons: ['Иван Иванов'] };
  const beta: Row = { title: 'Б', persons: ['Петър Петров', 'Иван Иванов'] };
  const gamma: Row = { title: 'В', persons: ['Петър Петров'] };
  const nobody: Row = { title: 'Г' };
  const groups = [
    { year: '2003', events: [alpha, nobody] },
    { year: '2004', events: [gamma] },
    { year: '2005', events: [beta] },
  ];

  it('keeps only the events carrying one of the names, in their years', () => {
    expect(groupsOfPersons(groups, new Set(['Иван Иванов']))).toEqual([
      { year: '2003', events: [alpha] },
      { year: '2005', events: [beta] },
    ]);
  });

  it('adds the people up: an event of either name stays, once', () => {
    const result = groupsOfPersons(groups, new Set(['Иван Иванов', 'Петър Петров']));

    expect(result.flatMap((group) => group.events)).toEqual([alpha, gamma, beta]);
  });

  it('leaves nothing for a name no event carries', () => {
    expect(groupsOfPersons(groups, new Set(['Бойко Борисов']))).toEqual([]);
  });
});

describe('countGroupEvents', () => {
  it('adds up the events across the years', () => {
    expect(countGroupEvents([{ events: [{}, {}] }, { events: [{}] }])).toBe(3);
  });

  it('is zero with no years', () => {
    expect(countGroupEvents([])).toBe(0);
  });
});
