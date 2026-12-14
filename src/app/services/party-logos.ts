/* The logos of the parties, for where one is told by its logo and not its
   name. From the parties' own sites, save ИТН, ВМРО, „Атака“, ДБ and the
   Реформаторски блок (from Wikipedia) and ПП–ДБ (from Wikimedia Commons). Of
   ПП–ДБ's and КОД's the mark alone is kept: the words under it are unreadable
   at this size. */

export interface PartyLogo {
  /** From the site's root. */
  src: string;
  /** In px, as drawn: set by eye so that all look of one size, and given to
      the image so that a tooltip is measured right before the file comes. */
  width: number;
  height: number;
}

const logo = (file: string, width: number, height: number): PartyLogo => ({ src: `assets/parties/${file}`, width, height });

/* By the id of the party in councillors.json, or of the group („Спаси София“). */
const LOGOS: Readonly<Record<string, PartyLogo>> = {
  gerb: logo('gerb.svg', 59, 28),
  bsp: logo('bsp.png', 20, 28),
  ppdb: logo('pp-db.svg', 53, 22),
  'group:spasi': logo('spasi-sofia.svg', 52, 22),
  db: logo('db.svg', 94, 22),
  rb: logo('rb.png', 44, 28),
  vaz: logo('vazrazhdane.png', 28, 28),
  vmro: logo('vmro.png', 61, 24),
  itn: logo('itn.svg', 27, 28),
  kod: logo('kod.svg', 46, 17),
  ataka: logo('ataka.png', 24, 28),
};

/* The same logos by the party's name, as company-parties.json writes it: that
   file names a party in words, with no id of councillors.json. */
const IDS_BY_NAME: Readonly<Record<string, string>> = {
  ГЕРБ: 'gerb',
  БСП: 'bsp',
  'ПП–ДБ': 'ppdb',
  'Спаси София': 'group:spasi',
  'Демократична България': 'db',
  'Реформаторски блок': 'rb',
  Възраждане: 'vaz',
  ВМРО: 'vmro',
  'Има такъв народ': 'itn',
  КОД: 'kod',
  Атака: 'ataka',
};

/** The logo of a party by its name („ГЕРБ“); none where the name is not one of a logo kept here. */
export function partyLogoByName(name: string): PartyLogo | undefined {
  const id = IDS_BY_NAME[name];
  return id ? LOGOS[id] : undefined;
}

/** A logo's width at another height than its own, to the nearest px: beside a line of text it is drawn smaller. */
export function logoAtHeight(logo: PartyLogo, height: number): PartyLogo {
  return { src: logo.src, width: Math.round((logo.width * height) / logo.height), height };
}

/** The logo of a party or a group; none of the independents, or of one whose logo is not here. */
export function partyLogo(id: string): PartyLogo | undefined {
  return LOGOS[id];
}
