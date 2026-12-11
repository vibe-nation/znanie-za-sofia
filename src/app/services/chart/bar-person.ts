/* Apart from the charts' own files, so that the page can tell whose a bar is
   without taking the charts' code into its first download. */

/** Whose the bar is, of the councillors' chart (`council|<three names>|<start>`)
    or of the committees' (`committee|<committee>|<role>|<three names>|<start>`)
    or the companies' (`company|…`, the same). */
export function personOfBar(id: string | null | undefined): string | null {
  return id?.match(/^(?:council|(?:committee|company)\|[^|]*\|[^|]*)\|([^|]+)\|[^|]+$/)?.[1] ?? null;
}

/** The same, of a councillor alone: a mayor's bar, which is no committee's,
    is none. */
export function councillorOfBar(id: string | null | undefined): string | null {
  return id?.startsWith('committee||') ? null : personOfBar(id);
}
