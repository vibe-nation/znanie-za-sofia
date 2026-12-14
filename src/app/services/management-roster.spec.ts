import { MANAGEMENT_BODIES, managementRoster, partyMarks, stintYears, stintsOf } from './management-roster';
import { RoleGroup } from './role-order';
import { GOVERNANCE_GROUPS } from './toplofikacia-governance';

const supervisory: RoleGroup = {
  name: GOVERNANCE_GROUPS.supervisory,
  items: [
    { name: 'Иван Шишков', value: ['1992-10-08', '1996-05-08'] },
    { name: 'Сашо Чакалски', value: ['2018-12-20', '2024-07-11'] },
    { name: 'Сашо Чакалски', value: ['2024-07-11', '2026-11-19'], status: 'временно' },
    { name: 'Сашо Чакалски', value: ['2026-11-19', null] },
    { name: 'Милена Ценова', value: ['2020-04-16', '2024-07-11'] },
    { name: 'Миглена Иванова', value: ['2024-07-11', null], status: 'временно' },
  ],
};

const director: RoleGroup = {
  name: GOVERNANCE_GROUPS.director,
  items: [
    { name: 'Георги Беловски', value: ['2014-07-24', '2017-09-28'], status: 'временно' },
    { name: 'Георги Беловски', value: ['2017-09-28', '2018-02-22'] },
    { name: 'Сашо Чакалски', value: ['2018-02-22', '2019-01-31'], status: 'временно' },
    { name: 'Васил Ковачев', value: ['2024-06-13', '2024-08-02'] },
    { name: 'Петър Петров', value: ['2024-08-02', null] },
  ],
};

const management: RoleGroup = {
  name: GOVERNANCE_GROUPS.management,
  items: [
    { name: 'Валентин Димитров', value: ['1996-06-24', '2002-07-23'] },
    { name: 'Петър Петров', value: ['2024-08-02', null] },
    { name: 'Михаела Иванова', fullName: 'Михаела Атанасова Иванова', value: ['2024-08-02', '2025-01-01'] },
    { name: 'Розалина Георгиева', value: ['2026-02-27', null] },
  ],
};

const TODAY = '2026-12-14';

describe('stintsOf', () => {
  it('joins tenures that follow one another into one stay', () => {
    const stints = stintsOf(supervisory).filter((stint) => stint.name === 'Сашо Чакалски');
    expect(stints).toEqual([{ name: 'Сашо Чакалски', from: '2018-12-20', to: null, acting: false }]);
  });

  it('keeps a stay acting only while its running tenure is', () => {
    expect(stintsOf(supervisory)).toContain({ name: 'Миглена Иванова', from: '2024-07-11', to: null, acting: true });
  });

  it('calls a past stay acting only if every tenure of it was', () => {
    const stints = stintsOf(director);
    expect(stints).toContain({ name: 'Георги Беловски', from: '2014-07-24', to: '2018-02-22', acting: false });
    expect(stints).toContain({ name: 'Сашо Чакалски', from: '2018-02-22', to: '2019-01-31', acting: true });
  });

  it('keeps a return after a gap as a second stay', () => {
    const group: RoleGroup = {
      name: 'x',
      items: [
        { name: 'А Б', value: ['2000-01-01', '2001-01-01'] },
        { name: 'А Б', value: ['2005-01-01', '2006-01-01'] },
      ],
    };
    expect(stintsOf(group).length).toBe(2);
  });

  it('reads a missing row as empty', () => {
    expect(stintsOf(undefined)).toEqual([]);
  });
});

describe('stintYears', () => {
  it('gives both years, or the one', () => {
    expect(stintYears('2019-11-18', '2024-06-12')).toBe('2019–2024');
    expect(stintYears('2006-04-11', '2006-12-29')).toBe('2006');
  });
});

describe('managementRoster', () => {
  const roster = managementRoster([supervisory, management, director], [], TODAY);

  it('lists today’s people by body, the director first, someone with two posts under both', () => {
    expect(roster.current.map((body) => `${body.heading}: ${body.seats.map((seat) => seat.name).join(', ')}`)).toEqual([
      'Изпълнителен директор: Петър Петров',
      'Управителен съвет: Петър Петров, Розалина Георгиева',
      'Надзорен съвет: Сашо Чакалски, Миглена Иванова',
    ]);
  });

  it('dates a seat from the start of the unbroken stay, and marks one held for the time being', () => {
    const seats = roster.current[2].seats;
    expect(seats[0]).toEqual(jasmine.objectContaining({ name: 'Сашо Чакалски', from: '2018-12-20', acting: false }));
    expect(seats[1]).toEqual(jasmine.objectContaining({ name: 'Миглена Иванова', acting: true }));
  });

  it('leaves out of today a body nobody sits in', () => {
    expect(roster.current.map((body) => body.heading)).not.toContain(MANAGEMENT_BODIES[3].todayHeading);
  });

  it('lists the former holders by row, latest first, and leaves out a row with none', () => {
    expect(roster.former.map((body) => body.heading)).toEqual(['Изпълнителни директори', 'Управителен съвет', 'Надзорен съвет']);
    expect(roster.former[0].seats.map((seat) => `${seat.name} ${seat.years}`)).toEqual([
      'Васил Ковачев 2024',
      'Сашо Чакалски 2018–2019',
      'Георги Беловски 2014–2018',
    ]);
  });

  it('keeps someone who sits today out of the former holders of the same row', () => {
    expect(roster.former[2].seats.map((seat) => seat.name)).toEqual(['Милена Ценова', 'Иван Шишков']);
  });

  it('gives the day of a handover to the newcomer', () => {
    const onTheDay = managementRoster([director], [], '2024-08-02');
    expect(onTheDay.current[0].seats.map((seat) => seat.name)).toEqual(['Петър Петров']);
    expect(onTheDay.former[0].seats[0].name).toBe('Васил Ковачев');
  });

  it('gives initials where there is no portrait', () => {
    expect(roster.current[1].seats[1].pill).toEqual(jasmine.objectContaining({ initials: 'РГ', photo: undefined }));
  });
});

describe('partyMarks', () => {
  const parties = {
    people: {
      'Михаела Атанасова Иванова': [{ party: 'ГЕРБ', roles: ['общинска съветничка, 2015–2019 г.'], sources: [] }],
      'А Б В': [{ party: 'Съюз на свободните демократи (ССД)', short: 'ССД', roles: ['член'], sources: [] }],
    },
  };

  it('gives a party its logo, at the height of a line, and what the person was in it', () => {
    expect(partyMarks('Михаела Атанасова Иванова', parties)).toEqual([
      { party: 'ГЕРБ', tip: 'ГЕРБ – общинска съветничка, 2015–2019 г.', logo: { src: 'assets/parties/gerb.svg', width: 46, height: 22 }, label: 'ГЕРБ' },
    ]);
  });

  it('names a party that has no logo, by its short name', () => {
    const [mark] = partyMarks('А Б В', parties);
    expect(mark.label).toBe('ССД');
    expect(mark.logo).toBeUndefined();
  });

  it('ties nobody without their three names, or without the file', () => {
    expect(partyMarks(undefined, parties)).toEqual([]);
    expect(partyMarks('Михаела Атанасова Иванова', null)).toEqual([]);
  });

  it('reaches the lists by the three names of the tenure', () => {
    const roster = managementRoster([management], [], TODAY, parties);
    const former = roster.former[0].seats.find((seat) => seat.name === 'Михаела Иванова');
    expect(former?.parties.map((mark) => mark.party)).toEqual(['ГЕРБ']);
    expect(roster.current.every((body) => body.seats.every((seat) => seat.parties.length === 0))).toBeTrue();
  });
});
