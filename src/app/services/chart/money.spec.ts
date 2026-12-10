import { LineChart, pointTooltip } from './chart';
import { changeSuffix, displayValue, fittingMagnitude, formatLabel, formatNumber, largestMagnitude, moneyInView, scaleOptions, unitSuffix } from './money';

const line = (id: string, values: number[], unit = 'хил. лв.'): LineChart => ({
  id,
  name: `Финансов отчет на „Топлофикация София“: ${id}`,
  unit,
  points: values.map((value, i) => ({ date: `${2013 + i}-12-31`, value })),
});

describe('displayValue', () => {
  it('states thousands of leva in the money picked', () => {
    const l = line('a', [1_955_830]);
    expect(displayValue(l, 1_955_830, { currency: 'BGN', magnitude: 1_000_000_000 })).toBeCloseTo(1.95583);
    expect(displayValue(l, 1_955_830, { currency: 'EUR', magnitude: 1_000_000 })).toBeCloseTo(1000);
    expect(displayValue(l, 1, { currency: 'BGN', magnitude: 1 })).toBe(1000);
  });

  it('leaves a line not in money as it is', () => {
    expect(displayValue(line('p', [5], '%'), 5, { currency: 'EUR', magnitude: 1_000_000 })).toBe(5);
    expect(unitSuffix(line('p', [5], '%'), { currency: 'EUR', magnitude: 1_000_000 })).toBe('%');
  });
});

describe('changeSuffix', () => {
  const money = { currency: 'EUR' as const, magnitude: 1_000_000 as const };

  it('counts the change of a share in percentage points', () => {
    expect(changeSuffix(line('p', [18, 22], '%'), money)).toBe('пр. п.');
  });

  it('keeps the unit of any other line', () => {
    expect(changeSuffix(line('a', [1, 2]), money)).toBe('млн. евро');
    expect(changeSuffix(line('gas', [60, 70], 'лв./MWh'), money)).toBe('€/MWh');
  });
});

describe('a price line', () => {
  const gas = line('gas', [60], 'лв./MWh');
  const big = line('big', [2_000_000]);

  it('converts between currencies but keeps its own scale', () => {
    expect(displayValue(gas, 195.583, { currency: 'EUR', magnitude: 1_000_000_000 })).toBeCloseTo(100);
    expect(displayValue(gas, 60, { currency: 'BGN', magnitude: 1_000_000 })).toBe(60);
    expect(unitSuffix(gas, { currency: 'EUR', magnitude: 1_000_000 })).toBe('€/MWh');
  });

  it('leaves the magnitude to the amounts', () => {
    expect(moneyInView({ currency: 'BGN', magnitude: 'auto' }, [big, gas], new Set())).toEqual({ currency: 'BGN', magnitude: 1_000_000_000 });
    expect(largestMagnitude('BGN', [big, gas], new Set())).toBe(1_000_000_000);
  });
});

describe('unitSuffix', () => {
  it('names the magnitude and the currency, and no prefix for plain units', () => {
    expect(unitSuffix(line('a', [1]), { currency: 'EUR', magnitude: 1_000_000_000 })).toBe('млрд. евро');
    expect(unitSuffix(line('a', [1]), { currency: 'BGN', magnitude: 1 })).toBe('лева');
  });
});

describe('fittingMagnitude', () => {
  it('takes the largest magnitude the biggest amount reads at least 1 in', () => {
    expect(fittingMagnitude([2_000_000_000, -5])).toBe(1_000_000_000);
    expect(fittingMagnitude([-999_999_999])).toBe(1_000_000);
    expect(fittingMagnitude([999_999])).toBe(1);
    expect(fittingMagnitude([0.5])).toBe(1);
    expect(fittingMagnitude([])).toBeNull();
  });
});

describe('moneyInView', () => {
  const big = line('big', [2_000_000]); // 2 млрд. лв.
  const small = line('small', [50_000]); // 50 млн. лв.

  it('fits `auto` to the lines on', () => {
    expect(moneyInView({ currency: 'BGN', magnitude: 'auto' }, [big, small], new Set())).toEqual({ currency: 'BGN', magnitude: 1_000_000_000 });
    expect(moneyInView({ currency: 'BGN', magnitude: 'auto' }, [big, small], new Set(['big']))).toEqual({ currency: 'BGN', magnitude: 1_000_000 });
  });

  it('steps a lone small line down to the magnitude it fits, never up', () => {
    const hidden = new Set(['big']);
    expect(moneyInView({ currency: 'BGN', magnitude: 1_000_000_000 }, [big, small], hidden).magnitude).toBe(1_000_000);
    expect(moneyInView({ currency: 'BGN', magnitude: 1 }, [big, small], hidden).magnitude).toBe(1);
    expect(moneyInView({ currency: 'BGN', magnitude: 1_000_000_000 }, [big, small], new Set()).magnitude).toBe(1_000_000_000);
  });

  it('greys out the magnitudes above a lone line', () => {
    const options = scaleOptions(largestMagnitude('BGN', [big, small], new Set(['big'])));
    expect(options.filter((o) => o.disabled).map((o) => o.label)).toEqual(['млрд']);
    expect(scaleOptions(null).some((o) => o.disabled)).toBe(false);
    expect(scaleOptions(null).map((o) => o.label)).toEqual(['млрд', 'млн', 'единици']);
  });
});

describe('number formats', () => {
  it('prints a true minus and plain spaces', () => {
    expect(formatNumber(-1234567.891)).toBe('−1 234 567,89');
    expect(formatLabel(-0.04)).toBe('0');
    expect(formatLabel(1.26)).toBe('1,3');
  });
});

describe('pointTooltip', () => {
  const l = line('загуба', [1_000_000, 1_500_000]);

  it('shows the amount in the money picked, with its change on the point before', () => {
    const html = pointTooltip(l, 1, { currency: 'BGN', magnitude: 1_000_000_000 });
    expect(html).toContain('1,5');
    expect(html).toContain('млрд. лева');
    expect(html).toContain('data-change="up"');
    expect(html).toContain('+0,5');
    expect(html).toContain('+50%');
    expect(html).toContain('Топлофикация');
  });

  it('draws no change band on the first point', () => {
    expect(pointTooltip(l, 0, { currency: 'EUR', magnitude: 1_000_000 })).not.toContain('data-change');
  });

  it('states the change of a share in percentage points, beside its relative change', () => {
    const html = pointTooltip(line('загуби', [20, 22], '%'), 1, { currency: 'EUR', magnitude: 1_000_000 });
    expect(html).toContain('+2 пр. п.');
    expect(html).toContain('+10%');
  });
});
