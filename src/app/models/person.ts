/**
 * One person in `public/data/persons.json` — the portrait registry for the people
 * who hold the public offices in `roles.json`.
 *
 * `roles.json` is organised by office, so a person appears once per tenure; the
 * portrait belongs to the person, not the tenure, and therefore lives here instead.
 * {@link PersonEntry.name} is the join key and must match `items[].name` in
 * `roles.json` exactly.
 */
export interface PersonEntry {
  name: string;
  fullName?: string;
  /** Path to a portrait under `public/assets/`, relative to the app base href. */
  photo: string;
  /** Where `photo` came from — the licence on these images requires attribution. */
  photoSource?: string;
  /** ISO `YYYY-MM-DD`, when known: the pills print the person's age on an event's day. */
  dateOfBirth?: string;
  /** Extra spellings (transliterations) this person is also known by. */
  aliases?: string[];
}
