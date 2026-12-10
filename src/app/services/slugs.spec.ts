import { eventSlug, personSlug } from './slugs';

describe('slugs', () => {
  it('writes an event as its day and its title', () => {
    expect(eventSlug({ date: '1989-11-10', title: 'Тодор Живков пада от власт' })).toBe('1989-11-10-todor-zhivkov-pada-ot-vlast');
  });

  it('cuts a long title at a word', () => {
    const slug = eventSlug({
      date: '2026-11-13',
      title: 'Дълговете на „Топлофикация София“ към „Булгаргаз“ и БЕХ надхвърлят 1,3 млрд. евро',
    });
    expect(slug).toBe('2026-11-13-dalgovete-na-toplofikatsia-sofia-kam-bulgargaz-i-beh');
    expect(slug.length).toBeLessThanOrEqual('2026-11-13-'.length + 60);
    expect(slug.endsWith('-')).toBeFalse();
  });

  it('writes a person in lower case Latin', () => {
    expect(personSlug('Бойко Борисов')).toBe('boyko-borisov');
    expect(personSlug('Иван Тодоров (адвокат)')).toBe('ivan-todorov-advokat');
  });
});
