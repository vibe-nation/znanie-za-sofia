/* The groups of Столичен общински съвет behind a bar of the row „Най-голяма
   група в Столичния общински съвет“: who sat in the council over that stretch
   and with how many seats. `scripts/council-majority.mjs` writes them on the
   bar (`seats` in roles.json), largest first; the card draws them as a strip of
   the council and lists them under it. */

/** One group of the council, as roles.json holds it. */
export interface SeatGroup {
  name: string;
  /** Its councillors. */
  count: number;
  color: string;
}

/** A group as the card prints it. */
export interface SeatRow extends SeatGroup {
  /** Fraction of the council, for the width of its block in the strip. */
  share: number;
}

/** Summed rather than taken as 61: a seat between two councillors is empty,
    and the strip and the total have to agree with the rows under them. */
export function totalSeats(seats: readonly SeatGroup[]): number {
  return seats.reduce((sum, group) => sum + group.count, 0);
}

/** The seats a group needs to decide alone: more than half of the council. */
export function majorityOf(total: number): number {
  return Math.floor(total / 2) + 1;
}

/** The groups largest first, each with its share of the council. Groups of
    the same size keep the order the data gives them. */
export function seatRows(seats: readonly SeatGroup[]): SeatRow[] {
  const total = totalSeats(seats);
  return seats
    .filter((group) => group.count > 0)
    .map((group, index) => ({ group, index }))
    .sort((a, b) => b.group.count - a.group.count || a.index - b.index)
    .map(({ group }) => ({ ...group, share: total ? group.count / total : 0 }));
}
