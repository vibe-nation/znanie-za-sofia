import { PersonEntry } from '../models';
import { councillorPhoto, exactNameKey, indexPeople, personByExactName, personByName, shortNameOf, toPersonRoster } from './person-photo';

const registry: PersonEntry[] = [
  { name: 'Йорданка Фандъкова', fullName: 'Йорданка Асенова Фандъкова', photo: 'assets/persons/yordanka-fandakova.jpg', aliases: ['Yordanka Fandakova'] },
  { name: 'Бойко Борисов', fullName: 'Бойко Методиев Борисов', photo: 'assets/persons/boyko-borisov.jpg', dateOfBirth: '1959-06-13' },
  { name: 'Без снимка', photo: '' },
];

describe('toPersonRoster', () => {
  it('holds the people that have a photo, once each', () => {
    const roster = toPersonRoster([...registry, { name: 'Бойко Борисов', photo: 'assets/persons/other.jpg' }]);

    expect(roster.map((person) => person.name)).toEqual(['Йорданка Фандъкова', 'Бойко Борисов']);
    expect(personByName('Бойко Борисов', roster)?.photo).toBe('assets/persons/boyko-borisov.jpg');
  });

  it('matches the full name and the aliases', () => {
    const roster = toPersonRoster(registry);

    expect(personByName('Бойко Методиев Борисов', roster)?.photo).toBe('assets/persons/boyko-borisov.jpg');
    expect(personByName('Yordanka Fandakova', roster)?.photo).toBe('assets/persons/yordanka-fandakova.jpg');
  });

  it('does not match a bare surname', () => {
    expect(personByName('Борисов', toPersonRoster(registry))).toBeUndefined();
  });

  it('carries the date of birth when persons.json gives it', () => {
    const roster = toPersonRoster(registry);

    expect(roster[1].dateOfBirth).toBe('1959-06-13');
    expect(roster[0].dateOfBirth).toBeUndefined();
  });
});

describe('personByExactName', () => {
  /* How the roles grid resolves its bars: two people who share a surname. */
  const namesakes: PersonEntry[] = [
    { name: 'Росен Желязков', photo: 'assets/persons/rosen-zhelyazkov.jpg' },
    { name: 'Илко Желязков', photo: 'assets/persons/ilko-zhelyazkov.jpg' },
  ];

  it('gives each namesake their own portrait', () => {
    const roster = toPersonRoster(namesakes);

    expect(personByExactName('Росен Желязков', roster)?.photo).toBe('assets/persons/rosen-zhelyazkov.jpg');
    expect(personByExactName('Илко Желязков', roster)?.photo).toBe('assets/persons/ilko-zhelyazkov.jpg');
  });

  it('leaves an unregistered name without a portrait rather than guessing', () => {
    expect(personByExactName('Георги Николов', toPersonRoster(namesakes))).toBeUndefined();
  });

  it('ignores casing and repeated whitespace', () => {
    expect(personByExactName('  росен   ЖЕЛЯЗКОВ ', toPersonRoster(namesakes))?.photo).toBe('assets/persons/rosen-zhelyazkov.jpg');
  });
});

describe('indexPeople', () => {
  /* The same answers as personByExactName, from one normalisation per roster
     entry: what the bar builder uses to resolve hundreds of names per rebuild. */
  const roster = toPersonRoster([{ name: 'Росен Желязков', photo: 'assets/persons/rosen-zhelyazkov.jpg' }, ...registry]);

  it('resolves an exact name, ignoring casing and repeated whitespace', () => {
    const index = indexPeople(roster);

    expect(index.get(exactNameKey('  росен   ЖЕЛЯЗКОВ '))?.photo).toBe('assets/persons/rosen-zhelyazkov.jpg');
    expect(index.get(exactNameKey('Бойко Борисов'))?.photo).toBe('assets/persons/boyko-borisov.jpg');
  });

  it('never matches a bare surname', () => {
    expect(indexPeople(roster).get(exactNameKey('Желязков'))).toBeUndefined();
  });

  it('lets the first roster entry win a name collision, as personByExactName does', () => {
    const twice = [...roster, ...toPersonRoster([{ name: 'Бойко Борисов', photo: 'assets/persons/other.jpg' }])];
    const index = indexPeople(twice);

    expect(index.get(exactNameKey('Бойко Борисов'))?.photo).toBe(personByExactName('Бойко Борисов', twice)?.photo);
    expect(index.get(exactNameKey('Бойко Борисов'))?.photo).toBe('assets/persons/boyko-borisov.jpg');
  });
});

describe('councillorPhoto', () => {
  const index = indexPeople(
    toPersonRoster([
      { name: 'Николай Милчев Николов', photo: 'assets/councillors/nikolay-milchev-nikolov.jpg' },
      { name: 'Александър Атанасов Александров', photo: 'assets/councillors/aleksandar-aleksandrov.jpg' },
      { name: 'Александър Александров', fullName: 'Александър Славчев Александров', photo: 'assets/persons/aleksandar-aleksandrov.jpg' },
      { name: 'Димитър Вучев', photo: 'assets/persons/dimitar-vuchev.jpg' },
    ])
  );

  it('keeps apart councillors who share the short name', () => {
    expect(councillorPhoto(index, { name: 'Николай Николов', fullName: 'Николай Милчев Николов' })).toBe('assets/councillors/nikolay-milchev-nikolov.jpg');
    expect(councillorPhoto(index, { name: 'Николай Николов', fullName: 'Николай Симеонов Николов' })).toBeUndefined();
  });

  it('takes the three names before the short one, which falls back on the same three names', () => {
    expect(councillorPhoto(index, { name: 'Александър Александров', fullName: 'Александър Атанасов Александров' })).toBe(
      'assets/councillors/aleksandar-aleksandrov.jpg'
    );
    expect(councillorPhoto(index, { name: 'Александър Александров', fullName: 'Александър Славчев Александров' })).toBe(
      'assets/persons/aleksandar-aleksandrov.jpg'
    );
    expect(councillorPhoto(index, { name: 'Александър Александров', fullName: 'Александър Друг Александров' })).toBeUndefined();
  });

  it('takes nothing by the short name from an entry without three names, which may be anyone of that name', () => {
    expect(councillorPhoto(index, { name: 'Димитър Вучев', fullName: 'Димитър Бойков Вучев' })).toBeUndefined();
  });
});

describe('councillorPhoto of a namesake', () => {
  const index = indexPeople(toPersonRoster([{ name: 'Атанас Атанасов', fullName: 'Атанас Ангелов Атанасов', photo: 'assets/persons/atanas-atanasov.jpg' }]));

  it('leaves out a portrait whose three names are another person’s', () => {
    expect(councillorPhoto(index, { name: 'Атанас Атанасов', fullName: 'Атанас Петров Атанасов' })).toBeUndefined();
  });

  it('takes it for the person of those three names', () => {
    expect(councillorPhoto(index, { name: 'Атанас Атанасов', fullName: 'Атанас Ангелов Атанасов' })).toBe('assets/persons/atanas-atanasov.jpg');
  });
});

describe('shortNameOf', () => {
  it('keeps the first letter and the family name', () => {
    expect(shortNameOf('Бойко Борисов')).toBe('Б. Борисов');
    expect(shortNameOf('Ирина Йорданова-Колева')).toBe('И. Йорданова-Колева');
    expect(shortNameOf('Сашо')).toBe('Сашо');
  });
});
