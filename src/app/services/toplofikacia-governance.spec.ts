import { RoleGroup } from './role-order';
import { GOVERNANCE_GROUPS, currentHolders, seatedNames, toplofikaciaGovernance } from './toplofikacia-governance';

const board: RoleGroup = {
  name: GOVERNANCE_GROUPS.supervisory,
  items: [
    { name: 'Сашо Чакалски', value: ['2018-12-20', '2024-07-11'] },
    { name: 'Сашо Чакалски', value: ['2024-07-11', '2026-11-19'], status: 'временно' },
    { name: 'Сашо Чакалски', value: ['2026-11-19', null] },
    { name: 'Валентин Терзийски', value: ['2018-12-20', '2024-07-11'] },
    { name: 'Миглена Иванова', value: ['2024-07-11', '2026-11-19'], status: 'временно' },
  ],
};

describe('currentHolders', () => {
  it('lists the people whose tenure runs on the day, each once', () => {
    expect(currentHolders(board, '2026-12-08')).toEqual([{ name: 'Сашо Чакалски', acting: false }]);
  });

  it('gives the day of a handover to the incoming tenure', () => {
    expect(currentHolders(board, '2024-07-11').map((seat) => seat.name)).toEqual(['Сашо Чакалски', 'Миглена Иванова']);
  });

  it('marks a seat held for the time being', () => {
    expect(currentHolders(board, '2025-01-01')).toContain({ name: 'Миглена Иванова', acting: true });
  });

  it('leaves out a tenure that has not started', () => {
    expect(currentHolders(board, '2018-01-01')).toEqual([]);
  });

  it('copes with a missing row', () => {
    expect(currentHolders(undefined, '2026-12-08')).toEqual([]);
  });
});

describe('toplofikaciaGovernance', () => {
  it('fills each link of the chain from its row and links the person page', () => {
    const governance = toplofikaciaGovernance([board], [], '2026-12-08');
    expect(governance.supervisory.seats.map((seat) => seat.slug)).toEqual(['sasho-chakalski']);
    expect(governance.director).toEqual({ seats: [] });
  });
});

describe('seatedNames', () => {
  it('names only those who sit at the link today, not everyone who ever did', () => {
    const governance = toplofikaciaGovernance([board], [], '2025-01-01');
    expect(seatedNames(governance.supervisory)).toEqual(['Сашо Чакалски', 'Миглена Иванова']);
  });

  it('is empty for a link nobody holds', () => {
    expect(seatedNames({ seats: [] })).toEqual([]);
  });
});
