import { dayWindowOf, formatDayWindow, parseDayWindow, percentWindow, readStoredWindow, storeWindow, zoomedDays } from './zoom-window';

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

describe('zoom window', () => {
  it('reads two days, in order, and nothing else', () => {
    expect(parseDayWindow('1995-11-18..2027-11-14')).toEqual({ from: '1995-11-18', to: '2027-11-14' });
    expect(parseDayWindow(null)).toBeNull();
    expect(parseDayWindow('')).toBeNull();
    expect(parseDayWindow('1995-11-18')).toBeNull();
    expect(parseDayWindow('2027-11-14..1995-11-18')).toBeNull();
    expect(parseDayWindow('1995-11-18..1995-11-18')).toBeNull();
    expect(parseDayWindow('1995-11-18..2025-02-30')).toBeNull();
    expect(parseDayWindow('1995..2027')).toBeNull();
    expect(parseDayWindow('1995-11-18..2000-01-01..2027-11-14')).toBeNull();
  });

  it('writes what it reads', () => {
    expect(formatDayWindow({ from: '1995-11-18', to: '2027-11-14' })).toBe('1995-11-18..2027-11-14');
  });

  it('turns per cent into days and back', () => {
    const min = day('2000-01-01');
    const max = day('2000-01-11');
    const days = dayWindowOf({ start: 30, end: 70 }, min, max);
    expect(days).toEqual({ from: '2000-01-04', to: '2000-01-08' });
    expect(percentWindow(days, min, max)).toEqual({ start: 30, end: 70 });
  });

  it('keeps the days when the axis grows', () => {
    const days = { from: '2000-01-01', to: '2020-01-01' };
    const wider = percentWindow(days, day('1990-01-01'), day('2050-01-01'))!;
    expect(dayWindowOf(wider, day('1990-01-01'), day('2050-01-01'))).toEqual(days);
  });

  it('holds days past the axis at its ends, and gives up on none left', () => {
    const min = day('2000-01-01');
    const max = day('2010-01-01');
    expect(percentWindow({ from: '1980-01-01', to: '2030-01-01' }, min, max)).toEqual({ start: 0, end: 100 });
    expect(percentWindow({ from: '1980-01-01', to: '1990-01-01' }, min, max)).toBeNull();
    expect(percentWindow({ start: 10, end: 20 }, min, max)).toEqual({ start: 10, end: 20 });
  });

  it('keeps a window in the browser', () => {
    const key = 'znanie-za-sofia.test-zoom';
    storeWindow(key, { from: '1995-11-18', to: '2027-11-14' });
    expect(readStoredWindow(key)).toEqual({ from: '1995-11-18', to: '2027-11-14' });
    localStorage.setItem(key, 'garbage');
    expect(readStoredWindow(key)).toBeNull();
    localStorage.removeItem(key);
  });

  it('opens a stored window no earlier than the day given', () => {
    const key = 'znanie-za-sofia.test-zoom';
    storeWindow(key, { from: '1992-01-10', to: '2024-01-06' });
    expect(readStoredWindow(key, '1995-11-18')).toEqual({ from: '1995-11-18', to: '2024-01-06' });
    storeWindow(key, { from: '2003-11-11', to: '2024-01-06' });
    expect(readStoredWindow(key, '1995-11-18')).toEqual({ from: '2003-11-11', to: '2024-01-06' });
    /* All of it before that day: nothing left to open on. */
    storeWindow(key, { from: '1990-10-01', to: '1995-11-18' });
    expect(readStoredWindow(key, '1995-11-18')).toBeNull();
    localStorage.removeItem(key);
  });

  it('hands on the window once the years stop moving', () => {
    jasmine.clock().install();
    try {
      const emitted: unknown[] = [];
      const onDestroy = (): void => undefined;
      const handOn = zoomedDays({ onDestroy }, (days) => emitted.push(days));
      const chart = { getOption: () => ({ dataZoom: [{ start: 30, end: 70 }] }) };
      const xAxis = { min: new Date(day('2000-01-01')), max: new Date(day('2000-01-11')) };
      handOn(chart, xAxis);
      handOn(chart, xAxis);
      jasmine.clock().tick(100);
      expect(emitted).toEqual([]);
      jasmine.clock().tick(400);
      expect(emitted).toEqual([{ from: '2000-01-04', to: '2000-01-08' }]);
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
