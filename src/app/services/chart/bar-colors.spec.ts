import { BAR_PALETTE, assignBarColors, hexToOklab } from './bar-colors';
import { needsDarkText } from './utils';

const NOW = Date.UTC(2026, 11, 1);

const item = (name: string, from: string, to: string | null, extra: object = {}) => ({ name, value: [from, to], ...extra });

function distance(a: string, b: string): number {
  const [x, y] = [hexToOklab(a), hexToOklab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

describe('BAR_PALETTE', () => {
  it('takes the white name on every swatch', () => {
    for (const swatch of BAR_PALETTE) expect(needsDarkText(swatch, 1)).withContext(swatch).toBeFalse();
  });

  it('holds no two swatches that look alike', () => {
    for (let i = 0; i < BAR_PALETTE.length; i++) {
      for (let j = i + 1; j < BAR_PALETTE.length; j++) {
        expect(distance(BAR_PALETTE[i], BAR_PALETTE[j])).withContext(`${BAR_PALETTE[i]} ${BAR_PALETTE[j]}`).toBeGreaterThan(0.05);
      }
    }
  });
});

describe('assignBarColors', () => {
  it('tells apart the people who sit on one board together', () => {
    const board = {
      name: 'Надзорен съвет',
      items: [
        item('Сашо Чакалски', '2018-12-20', null),
        item('Георги Балабанов', '2024-07-11', null),
        item('Миглена Иванова', '2024-07-11', null),
        item('Десислава Билева', '2018-12-20', '2020-04-16'),
        item('Валентин Терзийски', '2018-12-20', '2024-07-11'),
        item('Милена Ценова', '2020-04-16', '2024-07-11'),
      ],
    };
    const colors = assignBarColors([board], NOW);
    const names = board.items.map((member) => member.name);

    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        /* Further apart than two neighbouring hues of the palette are. */
        expect(distance(colors.get(names[i])!, colors.get(names[j])!))
          .withContext(`${names[i]} / ${names[j]}`)
          .toBeGreaterThan(0.09);
      }
    }
  });

  it('gives as many colours as there are people while the palette lasts', () => {
    const items = Array.from({ length: BAR_PALETTE.length }, (_, i) => item(`Член ${i}`, '2006-06-23', '2007-03-06'));
    const colors = assignBarColors([{ name: 'Съвет', items }], NOW);

    expect(new Set(colors.values()).size).toBe(BAR_PALETTE.length);
  });

  it('keeps successors in one row apart', () => {
    const colors = assignBarColors(
      [{ name: 'Кмет', items: [item('А', '1991-10-21', '1995-11-18'), item('Б', '1995-11-19', '2005-06-29'), item('В', '2005-11-10', null)] }],
      NOW
    );

    expect(distance(colors.get('А')!, colors.get('Б')!)).toBeGreaterThan(0.09);
    expect(distance(colors.get('Б')!, colors.get('В')!)).toBeGreaterThan(0.09);
  });

  it('gives a person one colour in every row', () => {
    const colors = assignBarColors(
      [
        { name: 'Директор', items: [item('Петър Петров', '2024-08-02', null)] },
        { name: 'Управителен съвет', items: [item('Петър Петров', '2024-08-02', null), item('Михаела Иванова', '2024-08-02', null)] },
      ],
      NOW
    );

    expect(colors.size).toBe(2);
    expect(BAR_PALETTE).toContain(colors.get('Петър Петров')!);
  });

  it('leaves alone the bars that bring their own colour or carry no name', () => {
    const colors = assignBarColors(
      [{ name: 'Собственост', items: [item('Общината', '1992-10-07', null, { color: '#1f6f8b' }), item('', '1990-01-01', '1991-01-01')] }],
      NOW
    );

    expect(colors.size).toBe(0);
  });

  it('does not depend on the order of the rows', () => {
    const a = {
      name: 'А',
      items: [item('Първи', '2000-01-01', '2004-01-01'), item('Втори', '2004-01-01', '2008-01-01'), item('Трети', '2002-01-01', '2006-01-01')],
    };
    const b = { name: 'Б', items: [item('Втори', '2001-01-01', '2003-01-01'), item('Четвърти', '2003-01-01', null)] };

    expect([...assignBarColors([a, b], NOW)].sort()).toEqual([...assignBarColors([b, a], NOW)].sort());
  });
});
