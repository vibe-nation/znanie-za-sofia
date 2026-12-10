import type { PersonPageData } from './catalog';
import { describePerson, titleOf } from './person-seo';

const person = (over: Partial<PersonPageData>): PersonPageData => ({
  slug: 'x',
  name: 'Васил Терзиев',
  offices: [],
  eventCount: 0,
  tenures: [],
  events: [],
  timeline: {},
  ...over,
});

describe('titleOf', () => {
  it('adds the latest office, lower-cased as in a sentence', () => {
    expect(titleOf(person({ offices: ['Кмет на София', 'Директор'] }))).toBe('Васил Терзиев, кмет на София');
  });

  it('is the name alone for someone who held no office', () => {
    expect(titleOf(person({}))).toBe('Васил Терзиев');
  });
});

describe('describePerson', () => {
  it('says what the page holds when the offices alone are too short', () => {
    const text = describePerson(person({ tenures: [{ office: 'Кмет на София', from: '2023-11-13', to: null }] }));
    expect(text).toBe('Васил Терзиев: Кмет на София (2023–днес). Длъжностите по дати и събитията, с източници.');
  });

  it('leaves a long description as it is', () => {
    const tenures = ['Кмет на София', 'Директор на Топлофикация София', 'Надзорен съвет на Топлофикация София'].map((office, i) => ({
      office,
      from: `20${10 + i}-01-01`,
      to: `20${11 + i}-01-01`,
    }));
    expect(describePerson(person({ tenures }))).not.toContain('с източници');
  });
});
