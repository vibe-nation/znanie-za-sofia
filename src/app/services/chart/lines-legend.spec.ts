import { LineChart } from './chart';
import { pointCard } from './lines-legend';
import { MoneyView } from './money';

const money: MoneyView = { currency: 'BGN', magnitude: 1 };

const line: LineChart = {
  id: 'debt',
  name: 'Дълг на „Топлофикация София“: към БЕХ',
  unit: 'хил. лв.',
  comment: 'Към 31 декември.',
  points: [
    { date: '2021-12-31', value: 100 },
    { date: '2022-12-31', value: 250, note: 'Няма нова цесия.' },
  ],
};

describe('pointCard', () => {
  it('shows what happened at a point that carries a note', () => {
    expect(pointCard(line, 1, money)?.description).toBe('Няма нова цесия.');
  });

  it('leaves the description out of a point with no note', () => {
    expect(pointCard(line, 0, money)?.description).toBeUndefined();
  });

  it('keeps the line’s own comment beside the note', () => {
    expect(pointCard(line, 1, money)?.comment).toBe('Към 31 декември.');
  });

  it('names the line’s group as a report’s publisher, and an article’s own media and date', () => {
    const sourced: LineChart = {
      ...line,
      points: [
        { date: '2021-12-31', value: 100, source: { name: 'Отчет', link: ['https://example.org/a'] } },
        { date: '2026-11-13', value: 250, source: { name: 'Статия', link: ['https://example.org/b'], media: 'Euronews България', date: '2026-11-13' } },
      ],
    };
    expect(pointCard(sourced, 0, money)?.sources?.[0]).toEqual({ name: 'Отчет', link: ['https://example.org/a'], media: 'Дълг на „Топлофикация София“' });
    expect(pointCard(sourced, 1, money)?.sources?.[0]).toEqual({
      name: 'Статия',
      link: ['https://example.org/b'],
      media: 'Euronews България',
      date: '2026-11-13',
    });
  });

  it('names the page printed on the paper and opens the PDF at the file’s own page', () => {
    const paged: LineChart = {
      ...line,
      points: [
        {
          date: '2016-12-31',
          value: 100,
          source: { name: 'Отчет', link: ['https://example.org/gfo.pdf'], page: 7, printedPage: 3, quote: 'Приходи от продажби […] 100' },
        },
        { date: '2017-12-31', value: 100, source: { name: 'Отчет', link: ['https://example.org/gfo.pdf'], page: 5 } },
      ],
    };
    expect(pointCard(paged, 0, money)?.sources?.[0]).toEqual(
      jasmine.objectContaining({ name: 'Отчет, стр. 3', link: ['https://example.org/gfo.pdf#page=7'], quote: 'Приходи от продажби […] 100' })
    );
    expect(pointCard(paged, 1, money)?.sources?.[0]).toEqual(jasmine.objectContaining({ name: 'Отчет, стр. 5', link: ['https://example.org/gfo.pdf#page=5'] }));
  });
});
