/** A short text of a page and where it is from (`page-texts.json`). */
export interface SourcedText {
  text: string;
  sources: Source[];
}

export interface Source {
  name: string;
  link: string[];
  date?: string;
  media?: string;
  /** Anything the citation itself needs to say — the gazette issue, a caveat. */
  comment?: string;
  /**
   * What the source says that bears the claim out, in its own words: „[…]“
   * for words left out, square brackets for words put in (an abbreviation
   * written out). Where it is given, a source chip shows it on hover over
   * the source's name, in place of the name alone (`services/quote-tip.ts`).
   * A video's is what is said at the moment its link opens on.
   */
  quote?: string;
}
