import type { LineChart } from './chart';

/* How the lines' grid states an amount: the currency and the magnitude the
   reader picked. The lines in charts.json keep the
   unit their source published them in („хил. лв.“); they are converted here. */

/* The irrevocably fixed rate the lev entered the euro area at. */
const EUR_TO_BGN = 1.95583;
const MONEY_STORAGE_KEY = 'znanie-za-sofia.money';
const LABELS_STORAGE_KEY = 'znanie-za-sofia.lineLabels';

export type Currency = 'EUR' | 'BGN';
export type Magnitude = 1_000_000_000 | 1_000_000 | 1;

/** How the lines' grid states an amount. */
export interface MoneyView {
  readonly currency: Currency;
  readonly magnitude: Magnitude;
}

/** The magnitude the reader picked, or `auto`, the starting choice, for the one the lines on fit. */
export type Scale = Magnitude | 'auto';

/** What the reader chose; the chart draws in the `MoneyView` it resolves to. */
export interface MoneyChoice {
  readonly currency: Currency;
  readonly magnitude: Scale;
}

export const DEFAULT_MONEY_CHOICE: MoneyChoice = { currency: 'EUR', magnitude: 'auto' };
const FALLBACK_MAGNITUDE: Magnitude = 1_000_000_000;

export interface MoneyOption<T> {
  readonly value: T;
  /** The text on the button. */
  readonly label: string;
  readonly disabled?: boolean;
  readonly title?: string;
  /** The button's accessible name, when its label is only a sign. */
  readonly ariaLabel?: string;
}

const CURRENCY_NAMES: Readonly<Record<Currency, string>> = { EUR: 'евро', BGN: 'лева' };

export const CURRENCIES: readonly MoneyOption<Currency>[] = [
  { value: 'EUR', label: '€', title: CURRENCY_NAMES.EUR, ariaLabel: CURRENCY_NAMES.EUR },
  { value: 'BGN', label: 'лв.', title: CURRENCY_NAMES.BGN, ariaLabel: CURRENCY_NAMES.BGN },
];

export const MAGNITUDES: readonly { readonly value: Magnitude; readonly label: string }[] = [
  { value: 1_000_000_000, label: 'млрд' },
  { value: 1_000_000, label: 'млн' },
  { value: 1, label: 'единици' },
];

/** The chart's choice of magnitude. `auto` has no button: it is only where a reader starts. */
export const SCALES: readonly MoneyOption<Magnitude>[] = MAGNITUDES;

/* The units the lines come in, as one amount of a currency. A price (`per`)
   is money for one of something, such as a MWh of gas: it converts between
   currencies but keeps its own scale, and is read on an axis of its own. */
const MONEY_UNITS: Readonly<Record<string, { currency: Currency; factor: number; per?: string }>> = {
  'лв.': { currency: 'BGN', factor: 1 },
  'хил. лв.': { currency: 'BGN', factor: 1_000 },
  'млн. лв.': { currency: 'BGN', factor: 1_000_000 },
  'млрд. лв.': { currency: 'BGN', factor: 1_000_000_000 },
  '€': { currency: 'EUR', factor: 1 },
  'хил. €': { currency: 'EUR', factor: 1_000 },
  'млн. €': { currency: 'EUR', factor: 1_000_000 },
  'млрд. €': { currency: 'EUR', factor: 1_000_000_000 },
  'лв./MWh': { currency: 'BGN', factor: 1, per: 'MWh' },
  '€/MWh': { currency: 'EUR', factor: 1, per: 'MWh' },
};

const moneyUnit = (line: LineChart) => MONEY_UNITS[line.unit.trim()];

export const isMoney = (line: LineChart): boolean => !!moneyUnit(line);

/** What a price line is the price of („MWh“); `undefined` for any other line. */
export const pricePer = (line: LineChart): string | undefined => moneyUnit(line)?.per;

/** Whether a line is a price, drawn on the price axis. */
export const isPrice = (line: LineChart): boolean => !!pricePer(line);

/* The unit of a line that is a share of a whole, such as the heat lost on the
   way to the customers out of the heat sent into the network. */
export const SHARE_UNIT = '%';

/** Whether a line is a share in percent, drawn on the shares' axis. */
export const isShare = (line: LineChart): boolean => line.unit.trim() === SHARE_UNIT;

/* An amount, as opposed to a price: the lines the magnitude is picked for. */
const isAmount = (line: LineChart): boolean => isMoney(line) && !isPrice(line);

/** A line's stored value, as the reader's money states it; a line not in money keeps its value. */
export function displayValue(line: LineChart, value: number, { currency, magnitude }: MoneyView): number {
  const unit = moneyUnit(line);
  if (!unit) return value;
  const amount = value * unit.factor;
  const eur = unit.currency === 'BGN' ? amount / EUR_TO_BGN : amount;
  return (currency === 'BGN' ? eur * EUR_TO_BGN : eur) / (unit.per ? 1 : magnitude);
}

/* „единици“ names the button, not the amount: a plain figure takes no prefix. */
const magnitudePrefix = (magnitude: Magnitude) => (magnitude === 1 ? '' : `${MAGNITUDES.find(({ value }) => value === magnitude)?.label}. `);

/** What follows a line's amount, in words: „млрд. евро“; a line not in money keeps its unit. */
export const unitSuffix = (line: LineChart, money: MoneyView): string => {
  const per = pricePer(line);
  if (per) return priceSuffix(money.currency, per);
  return isMoney(line) ? `${magnitudePrefix(money.magnitude)}${CURRENCY_NAMES[money.currency]}` : line.unit;
};

/** What follows the change between two points of a line. A share moves by
 *  percentage points: „+1,5 %“ after a share would read as its relative
 *  change, which the tooltip prints beside it. */
export const changeSuffix = (line: LineChart, money: MoneyView): string => (isShare(line) ? 'пр. п.' : unitSuffix(line, money));

const CURRENCY_SIGNS: Readonly<Record<Currency, string>> = { EUR: '€', BGN: 'лв.' };

/** What follows a price, on its axis and in its card: „€/MWh“. */
export const priceSuffix = (currency: Currency, per: string): string => `${CURRENCY_SIGNS[currency]}/${per}`;

/** What follows a figure on the value axis, short: „млрд. €“. */
export const axisSuffix = ({ currency, magnitude }: MoneyView): string => `${magnitudePrefix(magnitude)}${CURRENCY_SIGNS[currency]}`;

const number = new Intl.NumberFormat('bg-BG', { maximumFractionDigits: 2 });
/* A true minus and a plain space: `Intl` prints a hyphen and a no-break space. */
export const formatNumber = (value: number): string => number.format(value).replace('-', '−').replace(/\u00a0/g, ' ');

/* Coarser than the tooltip's: a label has to fit beside its neighbours. Adding
   zero turns the -0 of a small negative into 0, which prints no sign. */
const labelNumber = new Intl.NumberFormat('bg-BG', { maximumFractionDigits: 1 });
export const formatLabel = (value: number): string =>
  labelNumber
    .format(Math.round(value * 10) / 10 + 0)
    .replace('-', '−')
    .replace(/\u00a0/g, ' ');

/**
 * The largest magnitude the biggest of the amounts, in units of a currency, reads at least 1 in:
 * so the line's figures are not all „0“. Plain units for amounts under 1, `null` for none.
 */
export function fittingMagnitude(amounts: readonly number[]): Magnitude | null {
  const finite = amounts.map(Math.abs).filter(Number.isFinite);
  if (!finite.length) return null;
  const largest = Math.max(...finite);
  return MAGNITUDES.find(({ value }) => largest >= value)?.value ?? 1;
}

const moneyLinesOn = (lines: readonly LineChart[], hidden: ReadonlySet<string>) => lines.filter((line) => isAmount(line) && !hidden.has(line.id));

function fittedMagnitude(currency: Currency, lines: readonly LineChart[]): Magnitude | null {
  return fittingMagnitude(lines.flatMap((line) => line.points.map(({ value }) => displayValue(line, value, { currency, magnitude: 1 }))));
}

/** The largest magnitude the chart will draw in: the one a lone money line fits, else any. */
export function largestMagnitude(currency: Currency, lines: readonly LineChart[], hidden: ReadonlySet<string>): Magnitude | null {
  const on = moneyLinesOn(lines, hidden);
  return on.length === 1 ? fittedMagnitude(currency, on) : null;
}

/**
 * The money the chart draws in. `auto` takes the largest magnitude the lines on read at least 1
 * in, over all their years, so a zoom does not change it. A fixed magnitude holds, except that a
 * line alone steps down to the one it fits, when that is smaller: it would read „0“ at every
 * point. It never steps up, so a reader who asked for millions keeps them.
 */
export function moneyInView(choice: MoneyChoice, lines: readonly LineChart[], hidden: ReadonlySet<string>): MoneyView {
  const { currency, magnitude } = choice;
  if (magnitude === 'auto') return { currency, magnitude: fittedMagnitude(currency, moneyLinesOn(lines, hidden)) ?? FALLBACK_MAGNITUDE };
  const cap = largestMagnitude(currency, lines, hidden);
  return { currency, magnitude: cap !== null && cap < magnitude ? cap : magnitude };
}

/**
 * The scales on offer, those above `largestMagnitude` disabled: picked, they would step down
 * to it anyway, and a lit button the chart does not draw in would mislead.
 */
export function scaleOptions(largest: Magnitude | null): readonly MoneyOption<Magnitude>[] {
  return SCALES.map((option) =>
    largest !== null && option.value > largest
      ? { ...option, disabled: true, title: `Включената линия не достига 1 ${option.label}. и би се показала като нули` }
      : option
  );
}

/** Whether two views draw the same: a recomputed one that matches leaves the chart alone. */
export const sameMoney = (a: MoneyView, b: MoneyView): boolean => a.currency === b.currency && a.magnitude === b.magnitude;

function isMoneyChoice(value: unknown): value is MoneyChoice {
  const { currency, magnitude } = (value ?? {}) as Partial<MoneyChoice>;
  return CURRENCIES.some((option) => option.value === currency) && (magnitude === 'auto' || SCALES.some((option) => option.value === magnitude));
}

/* localStorage throws when it is unavailable (and is missing on the server),
   and what it holds may predate the options on offer: a bad read falls back
   to the default. */
export function readStoredMoney(): MoneyChoice {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(MONEY_STORAGE_KEY) ?? 'null');
    return isMoneyChoice(stored) ? stored : DEFAULT_MONEY_CHOICE;
  } catch {
    return DEFAULT_MONEY_CHOICE;
  }
}

export function storeMoney(money: MoneyChoice): void {
  try {
    localStorage.setItem(MONEY_STORAGE_KEY, JSON.stringify(money));
  } catch {
    /* Lost on reload; nothing else depends on it. */
  }
}

/* The numbers show until the reader turns them off. */
export function readStoredLabels(): boolean {
  try {
    return localStorage.getItem(LABELS_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function storeLabels(shown: boolean): void {
  try {
    localStorage.setItem(LABELS_STORAGE_KEY, String(shown));
  } catch {
    /* Lost on reload. */
  }
}
