import type { Source } from '../../models';
import { type CommitteesData, type CurrentChair, currentChairs } from './committees';
import type { CouncillorsData } from './councillors';

/** The money in a committee's field for a year, written in by hand from the budget. */
export interface CommitteeMoney {
  /** In millions of euro. */
  amount: number;
  /** What the sum is of. */
  note: string;
  sources: Source[];
}

/**
 * `committee-work.json`: what the standing committees did with the reports
 * that came before the council in the running term, counted from the council's
 * protocols by a script of the `sos-votes` skill, and the money of their fields.
 */
export interface CommitteeWork {
  description?: string;
  /** The month of the last protocol counted, and of the first: `YYYY-MM`. */
  asOf: string;
  from: string;
  protocols: number;
  /** The reports that had a leading committee: what the shares are of. */
  reports: number;
  /** By `Committee.id`: the reports the committee led, and those it gave an opinion on without leading. */
  committees: Record<string, { lead: number; opinions: number }>;
  money?: { year: number; committees: Record<string, CommitteeMoney> };
  /** What the committees are for, in a sentence or two with its sources: under
      the heading „Комисии“. Kept by hand, as the money is. */
  about?: { text: string; sources: Source[] };
  /** What a chair does and what a vice-chair: the paragraph after it, by hand too. */
  posts?: { text: string; sources: Source[] };
}

/** A committee's row in the table of the work. */
export interface WorkRow {
  id: string;
  label: string;
  lead: number;
  /** Of all the reports with a leading committee, 0 to 1. */
  leadShare: number;
  opinions: number;
  /** Of the same reports; as several committees give an opinion on one, these add up to more than 1. */
  opinionShare: number;
  money?: CommitteeMoney;
  chair?: CurrentChair;
}

/**
 * The committees with their work and who chairs each today, the one that led
 * the most reports first; those level on it stay as they came.
 */
export function committeeWork(data: CommitteesData, council: CouncillorsData, work: CommitteeWork): WorkRow[] {
  const chairs = currentChairs(data, council);
  const shareOf = (count: number) => (work.reports ? count / work.reports : 0);
  const rows = data.committees.map(({ id, label }): WorkRow => {
    const { lead = 0, opinions = 0 } = work.committees[id] ?? {};
    return {
      id,
      label,
      lead,
      leadShare: shareOf(lead),
      opinions,
      opinionShare: shareOf(opinions),
      money: work.money?.committees[id],
      chair: chairs.get(id),
    };
  });
  return rows.sort((a, b) => b.lead - a.lead);
}

/** A share as the table writes it: whole per cent, and of a small one a tenth, so that it is not a nought. */
export function shareLabel(share: number): string {
  if (share === 0) return '–';
  const percent = share * 100;
  return `${percent < 1 ? percent.toFixed(1).replace('.', ',') : Math.round(percent)}%`;
}

/** Millions of euro in words: „559,7 млн. евро“, „1,54 млрд. евро“. */
export function moneyLabel(millions: number): string {
  const [value, unit] = millions >= 1000 ? [millions / 1000, 'млрд.'] : [millions, 'млн.'];
  const digits = millions >= 1000 ? 2 : 1;
  return `${value
    .toFixed(digits)
    .replace(/\.?0+$/, '')
    .replace('.', ',')} ${unit} евро`;
}

const MONTHS = ['януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];

/** A month of the file (`YYYY-MM`) in words: „ноември 2026 г.“. */
export function monthLabel(month: string): string {
  const [year, number] = month.split('-');
  return `${MONTHS[Number(number) - 1]} ${year} г.`;
}
