/* The colours of the roles bars: one swatch a person, handed out so that the
   people a reader sees side by side never look alike.

   A hue hashed from the name alone cannot promise that: three members of one
   board landed within thirty degrees of each other and read as one red. So the
   colours are assigned, not hashed — from a fixed palette, by who sits next to
   whom on the chart. */

/* Seventeen swatches in two tones, laid out in OKLCH so that each tone has one
   lightness and one strength, and the chart reads as one set rather than as
   seventeen unrelated colours:

   - ten clear ones (L 0.55, C 0.13), every 30–40° of hue;
   - seven deep ones (L 0.43, C 0.115), at hues between those. The yellows and
     the olives are left out of this tone: that dark they turn to mud.

   Every swatch holds 4.5:1 against the white name inside the bar, and none is
   as saturated as the event lines and the figures' lines, which have to stay
   the loudest marks on the page. */
export const BAR_PALETTE: readonly string[] = [
  '#b14e49', // red
  '#aa5910', // orange
  '#8f6b02', // ochre
  '#588021', // leaf green
  '#028758', // emerald
  '#008282', // teal
  '#037bab', // cerulean
  '#4c6ebd', // blue
  '#7e5db1', // violet
  '#a25089', // magenta
  '#812f47', // wine
  '#81360c', // rust
  '#1b5f23', // forest
  '#005c60', // deep teal
  '#0c528c', // navy
  '#4b448b', // indigo
  '#6b3776', // plum
];

/* A bar with no name on it: a post nobody holds takes no person's colour. */
export const UNNAMED_BAR_COLOR = '#8a919b';

/* The OKLab distance at which two swatches score a likeness of 1. The score
   falls with the square of the distance — 4 at half of it, a quarter at twice —
   so one pair of look-alikes costs more than several pairs that are merely not
   far apart, and it is the closest pair that gets pulled apart first. Two
   neighbouring hues of one tone are about 0.07 apart. */
const LIKENESS_REACH = 0.1;

/* How long two bars of one row go on counting as neighbours once they no
   longer overlap: the pull falls to 1/e four years after the first one ends.
   Successors touch, so they pull at full strength; a mayor of the nineties
   barely matters to one of today. */
const FADE_MS = 4 * 365.25 * 24 * 3600 * 1000;

/* Bars of different rows that run at the same time are near each other too,
   but a row's separator stands between them: a fraction of the pull. */
const OTHER_ROW_PULL = 0.15;

/* The price of taking a swatch once more, against one that has been used
   less: only ever a tie-breaker, far under what a real neighbour costs. */
const REUSE_COST = 0.02;

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** OKLab coordinates of a `#rrggbb` colour: the space distances are taken in,
 * because equal steps in it look equal. */
export function hexToOklab(hex: string): [number, number, number] {
  const r = srgbToLinear(parseInt(hex.slice(1, 3), 16));
  const g = srgbToLinear(parseInt(hex.slice(3, 5), 16));
  const b = srgbToLinear(parseInt(hex.slice(5, 7), 16));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/* How much of a difference in lightness counts when two swatches are compared.
   A deep and a clear swatch of one hue are far apart by the numbers, yet read
   as two shades of the same colour — plum beside magenta, navy beside blue —
   so the hue has to do most of the telling apart. */
const LIGHTNESS_SHARE = 0.5;

/* What the very same swatch scores, where the distance is zero and the square
   law has no answer: the most any pair can score, well over a free swatch
   squeezed between two taken ones (about 2 each), so two neighbours share a
   colour only once the palette has none to spare. */
const SAME_SWATCH = 8;

/* likeness[i][j]: how alike two swatches look, from `SAME_SWATCH` for one and
   the same down towards 0 as they part. The palette is fixed, so the table is
   worked out once. */
const LIKENESS: number[][] = (() => {
  const labs = BAR_PALETTE.map(hexToOklab);
  const apart = (a: number[], b: number[]) => Math.hypot((a[0] - b[0]) * LIGHTNESS_SHARE, a[1] - b[1], a[2] - b[2]);
  return labs.map((a, i) => labs.map((b, j) => (i === j ? SAME_SWATCH : Math.min(SAME_SWATCH, (LIKENESS_REACH / apart(a, b)) ** 2))));
})();

interface Span {
  row: number;
  from: number;
  to: number;
}

/* How strongly two people's colours have to differ, from 0 (never seen
   together) to 1 (overlapping or touching bars in one row). */
function pull(a: readonly Span[], b: readonly Span[]): number {
  let strongest = 0;
  for (const x of a) {
    for (const y of b) {
      const gap = Math.max(0, Math.max(x.from, y.from) - Math.min(x.to, y.to));
      const strength = (x.row === y.row ? 1 : OTHER_ROW_PULL) * Math.exp(-gap / FADE_MS);
      if (strength > strongest) strongest = strength;
    }
  }
  return strongest;
}

/* The most times everyone is asked again whether they would rather hold
   another swatch. The asking ends by itself, usually within three or four
   rounds; this only bounds it. */
const REFINE_ROUNDS = 20;

/* Where the search for a person's swatch starts, so that ties fall to a
   different swatch for each name instead of always to the palette's first. */
function nameHash(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = ((hash << 5) - hash + name.charCodeAt(i)) | 0;
  }
  return hash & 0x7fffffff;
}

/**
 * One colour a name, for every named bar that carries no `color` of its own.
 * A person keeps their colour in every row they appear in, so a career can be
 * followed down the chart by it.
 *
 * Each person gets the swatch least like their neighbours': the people whose
 * bars overlap theirs or follow closely in the same row, and, far more weakly,
 * those in office at the same time in other rows. They are taken in the order
 * they first appear in time, then asked again until nobody would rather
 * change. The same rows always give the same colours; a new appointee can
 * move a few of the people around them.
 *
 * @param groups The rows, as `roles.json` holds them. Pass every row there is,
 *   not only the ones on screen, or hiding a row would repaint the others.
 * @param now Where a bar with no end date stops.
 */
export function assignBarColors(groups: readonly any[], now: number = Date.now()): Map<string, string> {
  const spans = new Map<string, Span[]>();
  groups.forEach((group, row) => {
    for (const item of group.items ?? []) {
      const name: string = item.name ?? '';
      if (!name || item.color) continue;
      const from = new Date(item.value[0]).getTime();
      const to = item.value[1] === null ? now : new Date(item.value[1]).getTime();
      const own = spans.get(name);
      if (own) own.push({ row, from, to });
      else spans.set(name, [{ row, from, to }]);
    }
  });

  const firstSeen = (name: string) => Math.min(...spans.get(name)!.map((span) => span.from));
  const names = [...spans.keys()].sort((a, b) => firstSeen(a) - firstSeen(b) || (a < b ? -1 : a > b ? 1 : 0));

  const size = BAR_PALETTE.length;
  const count = names.length;
  const pulls: number[][] = names.map((a) => names.map((b) => (a === b ? 0 : pull(spans.get(a)!, spans.get(b)!))));
  const swatches: number[] = new Array(count).fill(-1);
  const uses: number[] = new Array(size).fill(0);

  /* The cheapest swatch for one person, given what everyone else holds now. */
  const cheapest = (person: number): number => {
    const cost = uses.map((taken) => taken * REUSE_COST);
    for (let other = 0; other < count; other++) {
      const strength = pulls[person][other];
      if (!strength || swatches[other] < 0) continue;
      for (let c = 0; c < size; c++) cost[c] += strength * LIKENESS[c][swatches[other]];
    }
    /* The search starts at the person's own place in the palette, so ties
       fall to a different swatch for each name. */
    const start = nameHash(names[person]) % size;
    let best = start;
    for (let step = 1; step < size; step++) {
      const c = (start + step) % size;
      /* A margin, so that rounding in the sums cannot move a tie. */
      if (cost[c] < cost[best] - 1e-9) best = c;
    }
    return best;
  };

  for (let person = 0; person < count; person++) {
    swatches[person] = cheapest(person);
    uses[swatches[person]] += 1;
  }

  /* Taken once through in order of time, the latest arrivals — the people in
     office now, the ones a reader looks at first — are left to pick among
     whatever their predecessors did not take. So everyone is asked again, with
     the whole chart coloured, until nobody would rather change. Each change
     lowers the total likeness between neighbours, so the rounds end. */
  for (let round = 0; round < REFINE_ROUNDS; round++) {
    let changed = false;
    for (let person = 0; person < count; person++) {
      const held = swatches[person];
      uses[held] -= 1;
      swatches[person] = -1;
      const best = cheapest(person);
      swatches[person] = best;
      uses[best] += 1;
      if (best !== held) changed = true;
    }
    if (!changed) break;
  }

  const colors = new Map<string, string>();
  names.forEach((name, person) => colors.set(name, BAR_PALETTE[swatches[person]]));
  return colors;
}
