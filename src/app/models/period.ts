import { Source } from './source';

/* One entry of `public/data/periods.json`: a stretch of time — the pandemic, a
   crisis — drawn as a shaded band behind both grids. Not an event: it has no
   page, no row in the chronicle and no name in the search, which is why it
   lives in a file of its own rather than in `events.json`. */
export interface TimelinePeriod {
  /** Stable key: the band's series ids and its card id are made from it. */
  id: string;
  title: string;
  /** ISO day the period starts. */
  from: string;
  /** ISO day it ends; null while it is still going. */
  to: string | null;
  /** The band's fill — translucent, so the bars and lines read through it. */
  color: string;
  description?: string;
  sources: Source[];
}
