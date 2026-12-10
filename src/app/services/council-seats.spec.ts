import { majorityOf, seatRows, totalSeats } from './council-seats';

describe('council seats', () => {
  const seats = [
    { name: 'БСП', count: 8, color: '#dc2626' },
    { name: 'ГЕРБ', count: 14, color: '#2563eb' },
    { name: 'Спаси София', count: 8, color: '#10b981' },
    { name: 'ВМРО', count: 0, color: '#111827' },
  ];

  it('sums the seats of the groups', () => {
    expect(totalSeats(seats)).toBe(30);
    expect(totalSeats([])).toBe(0);
  });

  it('takes more than half of the council for a majority', () => {
    expect(majorityOf(61)).toBe(31);
    expect(majorityOf(60)).toBe(31);
  });

  it('lists the groups largest first, equal ones in the order of the data', () => {
    expect(seatRows(seats).map((row) => row.name)).toEqual(['ГЕРБ', 'БСП', 'Спаси София']);
  });

  it('gives each group its share of the council and leaves out the empty ones', () => {
    const rows = seatRows(seats);
    expect(rows[0].share).toBeCloseTo(14 / 30);
    expect(rows.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(1);
    expect(rows.some((row) => row.name === 'ВМРО')).toBeFalse();
  });

  it('gives no share when there are no seats', () => {
    expect(seatRows([{ name: 'ГЕРБ', count: 0, color: '#2563eb' }])).toEqual([]);
  });
});
