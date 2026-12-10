import { CouncilVote, proposers, voteSides } from './council-vote';

const vote: CouncilVote = {
  decision: 'Решение № 340 на Столичния общински съвет',
  date: '2024-07-11',
  report: 'Доклад вх.№ 1',
  subject: 'от съветници',
  link: 'https://council.sofia.bg/documents/d/guest/protokol-15#page=130',
  page: '130–131',
  colors: { 'ГЕРБ–СДС': '#2563eb' },
  proposedBy: ['Венци Стойчев', 'Никой Никой'],
  votes: [
    { name: 'Иван Таков', vote: 'За', party: 'БСП' },
    { name: 'Венци Стойчев', vote: 'За', party: 'Независими', electedWith: 'Възраждане' },
    { name: 'Анна Стойкова', vote: 'За', party: 'ГЕРБ–СДС', photo: 'assets/councillors/anna-stoykova.jpg' },
    { name: 'Антон Койчев', vote: 'За', party: 'ГЕРБ–СДС' },
    { name: 'Борис Бонев', vote: 'Против', party: 'ПП–ДБ–Спаси София' },
    { name: 'Войслав Тодоров', vote: 'Не гласува', party: 'БСП' },
  ],
};

describe('proposers', () => {
  it('finds who brought the report among the ballots and leaves out a name that is not there', () => {
    expect(proposers(vote)).toEqual([{ name: 'Венци Стойчев', party: 'Независими', initials: 'ВС', electedWith: 'Възраждане' }]);
  });
});

describe('voteSides', () => {
  it('orders the sides for, against, abstained, did not vote, and leaves out the empty ones', () => {
    expect(voteSides(vote).map((side) => [side.vote, side.count])).toEqual([
      ['За', 4],
      ['Против', 1],
      ['Не гласува', 1],
    ]);
  });

  it('puts the larger group first and its names in alphabetical order', () => {
    expect(voteSides(vote)[0].parties.map((party) => [party.party, party.people.map((voter) => voter.name)])).toEqual([
      ['ГЕРБ–СДС', ['Анна Стойкова', 'Антон Койчев']],
      ['БСП', ['Иван Таков']],
      ['Независими', ['Венци Стойчев']],
    ]);
  });

  it('keeps the list an independent was elected on', () => {
    expect(voteSides(vote)[0].parties[2].people[0].electedWith).toBe('Възраждане');
  });

  it('gives each councillor a portrait or initials, and each group its colour or grey', () => {
    const [gerb, bsp] = voteSides(vote)[0].parties;
    expect(gerb.color).toBe('#2563eb');
    expect(gerb.people[0]).toEqual({ name: 'Анна Стойкова', initials: 'АС', photo: 'assets/councillors/anna-stoykova.jpg' });
    expect(bsp.color).toBe('#9ca3af');
    expect(bsp.people[0]).toEqual({ name: 'Иван Таков', initials: 'ИТ' });
  });

  it('leaves the data as it was', () => {
    const before = JSON.stringify(vote);
    voteSides(vote);
    expect(JSON.stringify(vote)).toBe(before);
  });
});
