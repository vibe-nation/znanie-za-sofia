/* Bulgarian ⇄ Latin transliteration, in the Streamlined System — the scheme the
   2009 Закон за транслитерацията puts on passports and road signs, so the Latin
   form of a name is the one a Bulgarian reader already expects to see.

   Written for the query string on `/`: a role or a person named in Cyrillic
   percent-encodes to six characters per letter, which turns a shareable link
   into unreadable soup. `latinSlug` is what goes in the URL.

   The two directions are not symmetric, and only one of them is exact:

   - `cyrillicToLatin` is a total function — every Cyrillic letter has a Latin
     rendering.
   - `latinToCyrillic` cannot be its inverse, because the forward map is not
     injective: both `а` and `ъ` become `a`, both `й` and `ь` become `y`, and
     `ц` becomes `ts` which is also what `тс` would give. So "Пълномощник"
     round-trips to "Палномощник". It is a best-effort reading of Latin input,
     not a way back.

   Which is why nothing here resolves a URL by reversing it. `nameKey` folds
   both sides through the *forward* direction and compares — exact for any name
   the dataset actually holds, and it accepts a Cyrillic param unchanged, so
   links shared before the switch to Latin still open. */

/* Streamlined System. `ь` is `y` here (its only living use in Bulgarian is `ьо`,
   which the system renders `yo`), and `ъ` is `a` — the two lossy cells. */
const TO_LATIN: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sht',
  ъ: 'a',
  ь: 'y',
  ю: 'yu',
  я: 'ya',
};

/* Longest match first, or `sht` would be read as `sh` + `t` and `ya` as `y` + `a`. */
const TO_CYRILLIC: readonly (readonly [string, string])[] = [
  ['sht', 'щ'],
  ['zh', 'ж'],
  ['ch', 'ч'],
  ['sh', 'ш'],
  ['ts', 'ц'],
  ['yu', 'ю'],
  ['ya', 'я'],
  ['a', 'а'],
  ['b', 'б'],
  ['v', 'в'],
  ['g', 'г'],
  ['d', 'д'],
  ['e', 'е'],
  ['z', 'з'],
  ['i', 'и'],
  ['y', 'й'],
  ['k', 'к'],
  ['l', 'л'],
  ['m', 'м'],
  ['n', 'н'],
  ['o', 'о'],
  ['p', 'п'],
  ['r', 'р'],
  ['s', 'с'],
  ['t', 'т'],
  ['u', 'у'],
  ['f', 'ф'],
  ['h', 'х'],
];

function isCyrillic(ch: string): boolean {
  return ch !== '' && Object.prototype.hasOwnProperty.call(TO_LATIN, ch.toLowerCase());
}

function endsWord(text: string, index: number): boolean {
  return index >= text.length || !isCyrillic(text[index]);
}

/** Applies the source letter's case to its Latin rendering: `Ж` → `Zh`. */
function matchCase(source: string, mapped: string): string {
  if (source === source.toLowerCase()) return mapped;
  return mapped.charAt(0).toUpperCase() + mapped.slice(1);
}

/**
 * Cyrillic → Latin, Streamlined System. Anything that is not a Bulgarian letter
 * — digits, punctuation, Latin text already there — passes through untouched.
 */
export function cyrillicToLatin(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const lower = ch.toLowerCase();
    const mapped = TO_LATIN[lower];
    if (mapped === undefined) {
      out += ch;
      continue;
    }
    /* The one general exception the law carries: word-final `-ия` is `-ia`, not
       `-iya`, which is why "комисия" reads "komisia". (Its *other* exception —
       that the country is spelled "Bulgaria", not "Balgaria" — is a special
       case for one proper noun, and no name in this dataset needs it.) */
    if (lower === 'и' && text[i + 1]?.toLowerCase() === 'я' && endsWord(text, i + 2)) {
      out += matchCase(ch, 'ia');
      i++; // the `я` is spoken for
      continue;
    }
    out += matchCase(ch, mapped);
  }
  return out;
}

/**
 * Latin → Cyrillic, best effort. Not an inverse of `cyrillicToLatin` — see the
 * note at the top of this file — so use it to read what a person typed, never
 * to recover a name the dataset already holds. Non-Latin characters pass
 * through untouched, which makes it a no-op on Cyrillic input.
 */
export function latinToCyrillic(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    /* Word-final `-ia` is the `-ия` the forward direction shortened. */
    if (text.slice(i, i + 2).toLowerCase() === 'ia' && !/[a-z]/i.test(text[i + 2] ?? '')) {
      out += matchCase(text[i], 'ия');
      i += 2;
      continue;
    }
    const hit = TO_CYRILLIC.find(([latin]) => text.slice(i, i + latin.length).toLowerCase() === latin);
    if (!hit) {
      out += text[i];
      i++;
      continue;
    }
    const [latin, cyrillic] = hit;
    out += matchCase(text[i], cyrillic);
    i += latin.length;
  }
  return out;
}

/**
 * The URL form of a name: transliterated, with every run of anything else
 * collapsed to a hyphen. `Председател на ДАНС` → `Predsedatel-na-DANS`.
 * Case is kept — it costs nothing in a URL and the name stays readable.
 */
export function latinSlug(text: string): string {
  return cyrillicToLatin(text)
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Comparison key for a name arriving from outside — a query param, say. Folds
 * both sides through `latinSlug`, so a Cyrillic name, its Latin slug and a
 * differently-cased hand-typed version all land on the same key.
 */
export function nameKey(text: string): string {
  return latinSlug(text).toLowerCase();
}
