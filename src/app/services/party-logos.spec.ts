import { partyLogo } from './party-logos';

describe('partyLogo', () => {
  it('is of a party of the councillors, or of a group within one', () => {
    expect(partyLogo('gerb')?.src).toBe('assets/parties/gerb.svg');
    expect(partyLogo('group:spasi')?.src).toBe('assets/parties/spasi-sofia.svg');
  });

  it('is none of the independents', () => {
    expect(partyLogo('independent')).toBeUndefined();
  });
});
