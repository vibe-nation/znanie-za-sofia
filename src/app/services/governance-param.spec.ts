import { readGovernanceParam, writeGovernanceParam } from './governance-param';

const SHUT = { management: false, responsibility: false, retrospective: false };

describe('writeGovernanceParam', () => {
  it('names the open parts in the band order', () => {
    expect(writeGovernanceParam({ management: true, responsibility: false, retrospective: true })).toBe('management,retrospective');
  });

  it('is null with every part shut, so the param leaves the URL', () => {
    expect(writeGovernanceParam(SHUT)).toBeNull();
  });
});

describe('readGovernanceParam', () => {
  it('is null without the param, so the remembered parts stand', () => {
    expect(readGovernanceParam(null)).toBeNull();
  });

  it('reads back what was written', () => {
    const parts = { management: false, responsibility: true, retrospective: true };
    expect(readGovernanceParam(writeGovernanceParam(parts))).toEqual(parts);
  });

  it('takes any order and casing, and passes over a word it does not know', () => {
    expect(readGovernanceParam('Retrospective,nothing,management')).toEqual({ management: true, responsibility: false, retrospective: true });
  });

  it('shuts every part for a param that names none', () => {
    expect(readGovernanceParam('')).toEqual(SHUT);
  });
});
