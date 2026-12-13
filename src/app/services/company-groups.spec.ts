import { COMPANY_GROUPS_STORAGE_KEY, readHiddenGroups, writeHiddenGroups } from './company-groups';

describe('the kinds of company the reader hid', () => {
  afterEach(() => localStorage.removeItem(COMPANY_GROUPS_STORAGE_KEY));

  it('has a key of the site’s own', () => {
    expect(COMPANY_GROUPS_STORAGE_KEY).toBe('znanie-za-sofia.companies-groups');
  });

  it('hides none until one is chosen', () => {
    expect(readHiddenGroups(['a', 'b']).size).toBe(0);
  });

  it('is kept between visits', () => {
    writeHiddenGroups(new Set(['a', 'b']));
    expect([...readHiddenGroups(['a', 'b', 'c'])].sort()).toEqual(['a', 'b']);
  });

  it('reads what is not JSON as none hidden', () => {
    localStorage.setItem(COMPANY_GROUPS_STORAGE_KEY, 'not json');
    expect(readHiddenGroups(['a']).size).toBe(0);
  });

  it('reads what is not a list as none hidden', () => {
    localStorage.setItem(COMPANY_GROUPS_STORAGE_KEY, '{}');
    expect(readHiddenGroups(['a']).size).toBe(0);
  });

  it('drops a kind the data no longer has', () => {
    localStorage.setItem(COMPANY_GROUPS_STORAGE_KEY, '["gone","a"]');
    expect([...readHiddenGroups(['a', 'b'])]).toEqual(['a']);
  });

  it('reads as none hidden where storage throws', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('off');
    expect(readHiddenGroups(['a']).size).toBe(0);
  });

  it('does not throw where storage refuses', () => {
    spyOn(Storage.prototype, 'setItem').and.throwError('full');
    expect(() => writeHiddenGroups(new Set(['a']))).not.toThrow();
  });
});
