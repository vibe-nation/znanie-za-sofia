import { affinityOrder, AGREEMENT_STEPS, agreementTable, agreementTint, committeeTable, INK, INK_SOFT, tint } from './tables';

const GROUPS = [
  { name: 'ГЕРБ–СДС', color: '#2563eb' },
  { name: 'ПП–ДБ', color: '#6d28d9' },
  { name: 'БСП', color: '#dc2626' },
  { name: 'Независими', color: '#6b7280' },
];

/* WCAG's contrast of two colours, from `#rrggbb` or `rgb(r, g, b)`. */
function luminance(color: string): number {
  const parts = color.startsWith('#') ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) : (color.match(/\d+/g) ?? []).map(Number);
  const [r, g, b] = parts.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('tint', () => {
  it('reads in both inks at the lightest and the darkest share', () => {
    for (const share of [0, 1]) {
      expect(contrast(INK, tint(share))).toBeGreaterThanOrEqual(7);
      expect(contrast(INK_SOFT, tint(share))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('darkens as the share grows', () => {
    expect(luminance(tint(0.9))).toBeLessThan(luminance(tint(0.4)));
  });
});

describe('agreementTint', () => {
  it('reads in both inks on every step', () => {
    for (const { color } of AGREEMENT_STEPS) {
      expect(contrast(INK, color)).toBeGreaterThanOrEqual(7);
      expect(contrast(INK_SOFT, color)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('goes by the percent the cell prints, in five steps', () => {
    const [under30, to44, mid, to69, over70] = AGREEMENT_STEPS.map((s) => s.color);
    expect(agreementTint(0)).toBe(under30);
    expect(agreementTint(0.294)).toBe(under30);
    expect(agreementTint(0.296)).toBe(to44); // printed „30%“
    expect(agreementTint(0.5)).toBe(mid);
    expect(agreementTint(0.555)).toBe(to69); // printed „56%“
    expect(agreementTint(0.7)).toBe(over70);
    expect(agreementTint(1)).toBe(over70);
  });
});

describe('affinityOrder', () => {
  const matrix = (shares: Record<string, number>) => (a: number, b: number) => shares[`${a}|${b}`] ?? shares[`${b}|${a}`];

  it('puts the groups that vote together side by side, the first given first', () => {
    // two blocs: 0, 2, 4 together; 1, 3 together; little between them
    const share = matrix({ '0|2': 0.8, '0|4': 0.7, '2|4': 0.75, '1|3': 0.85, '0|1': 0.2, '0|3': 0.3, '2|1': 0.25, '2|3': 0.2, '4|1': 0.4, '4|3': 0.35 });
    const order = affinityOrder([0, 1, 2, 3, 4], share);
    expect(order[0]).toBe(0);
    expect(order.slice(0, 3).sort()).toEqual([0, 2, 4]);
    expect(order.slice(3).sort()).toEqual([1, 3]);
    // the closer of the bloc to the other stands at the seam
    expect(order[2]).toBe(4);
  });

  it('puts the first given first even where it is in the middle of its bloc', () => {
    // 1 is close to both 0 and 2, which are far apart: 0 1 2 would be best, yet 0 leads
    const share = matrix({ '0|1': 0.8, '1|2': 0.8, '0|2': 0.3, '0|3': 0.1, '1|3': 0.2, '2|3': 0.6 });
    const order = affinityOrder([0, 1, 2, 3], share);
    expect(order).toEqual([0, 1, 2, 3]);
    expect(affinityOrder([2, 1, 0, 3], share)[0]).toBe(2);
  });

  it('keeps a pair without a share apart at a seam, and the order of a single group', () => {
    expect(affinityOrder([0, 2, 1], matrix({ '0|2': 0.61, '1|2': 0.405 }))).toEqual([0, 2, 1]);
    expect(affinityOrder([5], () => undefined)).toEqual([5]);
    expect(affinityOrder([], () => undefined)).toEqual([]);
  });
});

describe('agreementTable', () => {
  const table = agreementTable(GROUPS, {
    table: [0, 2, 1],
    agreement: [
      { a: 0, b: 2, share: 0.61, votes: 120 },
      { a: 1, b: 2, share: 0.405, votes: 37 },
    ],
  });

  it('has a row and a column for each of the table’s groups, in the order given, and no other', () => {
    expect(table.heads.map((h) => h.name)).toEqual(['ГЕРБ–СДС', 'БСП', 'ПП–ДБ']);
    expect(table.rows.map((r) => r.name)).toEqual(['ГЕРБ–СДС', 'БСП', 'ПП–ДБ']);
    expect(table.rows.every((r) => r.cells.length === 3)).toBeTrue();
  });

  it('gives a pair its share with the count it is of, the same both ways', () => {
    const [gerb, bsp] = table.rows;
    expect(gerb.cells[1]).toEqual(jasmine.objectContaining({ label: '61%', of: 'от 120', title: null }));
    expect(bsp.cells[0]).toEqual(jasmine.objectContaining({ label: '61%', of: 'от 120' }));
    expect(bsp.cells[2]).toEqual(jasmine.objectContaining({ label: '41%', of: 'от 37' }));
    expect(gerb.cells[1].tint).toBe(agreementTint(0.61));
  });

  it('leaves the diagonal empty', () => {
    expect(table.rows[0].cells[0]).toEqual(jasmine.objectContaining({ diagonal: true, label: '', of: null, tint: null }));
  });

  it('marks a pair with fewer than ten votes in common „–“, and says why', () => {
    expect(table.rows[0].cells[2]).toEqual(jasmine.objectContaining({ diagonal: false, label: '–', of: null, tint: null, title: 'под 10 общи гласувания' }));
  });
});

describe('agreementTable, the independents', () => {
  const tables = {
    table: [0, 2, 1],
    agreement: [{ a: 0, b: 2, share: 0.61, votes: 120 }],
  };
  const independents = {
    last: '2026-11-19',
    rows: [
      {
        member: 7,
        name: 'Ваня Григорова',
        slug: 'vanya-grigorova',
        from: '2025-06-12',
        to: '2026-11-19',
        // by group, not by the columns' order
        groups: [
          { group: 0, together: 40, apart: 60 },
          { group: 1, together: 9, apart: 0 },
          { group: 2, together: 75, apart: 25 },
        ],
      },
      {
        member: 3,
        name: 'Васил Драганов',
        slug: 'vasil-draganov',
        from: '2024-02-08',
        to: '2024-09-12',
        groups: [
          { group: 0, together: 10, apart: 0 },
          { group: 2, together: 0, apart: 12 },
        ],
      },
    ],
  };
  const table = agreementTable(GROUPS, tables, independents);

  it('gives a row for each independent, in the order given, with the name and the address of their view', () => {
    expect(table.independents.map((r) => [r.name, r.slug])).toEqual([
      ['Ваня Григорова', 'vanya-grigorova'],
      ['Васил Драганов', 'vasil-draganov'],
    ]);
    expect(table.independents[0].params).toEqual({ savetnik: 'vanya-grigorova' });
  });

  it('gives the days alone: „от“ while the stretch runs to the last sitting of the period, else both', () => {
    expect(table.independents.map((r) => r.when)).toEqual(['от 12.06.2025', '08.02.2024 – 12.09.2024']);
    expect(table.independents.map((r) => r.when).join(' ')).not.toMatch(/независим/);
  });

  it('puts each cell under its own group column, as a group pair’s cell: the share with its count and tint', () => {
    const [vanya] = table.independents;
    expect(vanya.cells.map((c) => c.group)).toEqual([0, 2, 1]);
    expect(vanya.cells[0]).toEqual(jasmine.objectContaining({ diagonal: false, label: '40%', of: 'от 100', title: null, tint: agreementTint(0.4) }));
    expect(vanya.cells[1]).toEqual(jasmine.objectContaining({ label: '75%', of: 'от 100', tint: agreementTint(0.75) }));
  });

  it('marks a cell under ten votes „–“, a group the row lacks too, and says why', () => {
    const [vanya, vasil] = table.independents;
    const dash = { diagonal: false, label: '–', of: null, tint: null, title: 'под 10 общи гласувания' };
    expect(vanya.cells[2]).toEqual(jasmine.objectContaining(dash));
    expect(vasil.cells[2]).toEqual(jasmine.objectContaining(dash));
    expect(vasil.cells[0]).toEqual(jasmine.objectContaining({ label: '100%', of: 'от 10' }));
    expect(vasil.cells[1]).toEqual(jasmine.objectContaining({ label: '0%', of: 'от 12' }));
  });

  it('counts an independent’s „–“ among the dashes, even where every pair of groups has its share', () => {
    const groupsOnly = agreementTable(GROUPS, { table: [0, 2], agreement: tables.agreement });
    expect(groupsOnly.dashes).toBeFalse();
    expect(groupsOnly.independents).toEqual([]);
    const few = {
      last: independents.last,
      rows: [
        {
          ...independents.rows[0],
          groups: [
            { group: 0, together: 3, apart: 1 },
            { group: 2, together: 50, apart: 50 },
          ],
        },
      ],
    };
    const withThem = agreementTable(GROUPS, { table: [0, 2], agreement: tables.agreement }, few);
    expect(withThem.dashes).toBeTrue();
  });

  it('gives one day where the stretch is one sitting', () => {
    const one = agreementTable(GROUPS, tables, { last: '2026-11-19', rows: [{ ...independents.rows[1], to: '2024-02-08' }] });
    expect(one.independents[0].when).toBe('08.02.2024');
  });
});

describe('agreementTable, „Независими“ as a whole', () => {
  // the table's groups end with „Независими“ (3); the people's rows have a cell for each shown group only
  const tables = {
    table: [0, 2, 3],
    agreement: [
      { a: 0, b: 2, share: 0.61, votes: 120 },
      { a: 0, b: 3, share: 0.25, votes: 40 },
    ],
  };
  const independents = {
    last: '2026-11-19',
    rows: [
      {
        member: 7,
        name: 'Ваня Григорова',
        slug: 'vanya-grigorova',
        from: '2025-06-12',
        to: '2026-11-19',
        groups: [
          { group: 0, together: 40, apart: 60 },
          { group: 2, together: 75, apart: 25 },
        ],
      },
    ],
  };
  const table = agreementTable(GROUPS, tables, independents);

  it('has a row and a column „Независими“ last, as a group’s, with the numbers of the pairs', () => {
    expect(table.heads.map((h) => h.name)).toEqual(['ГЕРБ–СДС', 'БСП', 'Независими']);
    expect(table.rows.map((r) => r.name)).toEqual(['ГЕРБ–СДС', 'БСП', 'Независими']);
    const [gerb, , ind] = table.rows;
    expect(gerb.cells[2]).toEqual(jasmine.objectContaining({ label: '25%', of: 'от 40', tint: agreementTint(0.25) }));
    expect(ind.cells[0]).toEqual(jasmine.objectContaining({ label: '25%', of: 'от 40' }));
    expect(ind.cells[1]).toEqual(jasmine.objectContaining({ label: '–', of: null }));
    expect(ind.cells[2]).toEqual(jasmine.objectContaining({ diagonal: true, label: '' }));
  });

  it('leaves a person’s cell under „Независими“ empty, as the diagonal, and not „–“', () => {
    const [vanya] = table.independents;
    expect(vanya.cells.map((c) => c.group)).toEqual([0, 2, 3]);
    expect(vanya.cells[2]).toEqual(jasmine.objectContaining({ diagonal: true, label: '', of: null, title: null, tint: null }));
    expect(vanya.cells[0]).toEqual(jasmine.objectContaining({ label: '40%', of: 'от 100' }));
  });
});

describe('committeeTable', () => {
  const table = committeeTable(
    GROUPS,
    [0, 2],
    [
      {
        id: 'economy',
        label: 'Икономика и собственост',
        reports: 962,
        passed: 904,
        groups: [
          { group: 0, supported: 880, of: 950 },
          { group: 2, supported: 3, of: 4 },
        ],
      },
      {
        id: 'health',
        label: 'Здравеопазване',
        reports: 1,
        passed: 0,
        groups: [
          { group: 0, supported: 0, of: 1 },
          { group: 2, supported: 0, of: 0 },
        ],
      },
    ]
  );

  it('heads a column for each shown group', () => {
    expect(table.heads.map((h) => h.name)).toEqual(['ГЕРБ–СДС', 'БСП']);
  });

  it('gives the reports and those adopted, with their share', () => {
    expect(table.rows.map((r) => [r.label, r.reports, r.passed])).toEqual([
      ['Икономика и собственост', 962, '904 · 94%'],
      ['Здравеопазване', 1, '0 · 0%'],
    ]);
  });

  it("gives a group's support with the reports it is of", () => {
    expect(table.rows[0].cells[0]).toEqual(jasmine.objectContaining({ pale: false, main: '93%', of: 'от 950', tint: tint(880 / 950) }));
  });

  it('pales a cell under five reports and gives its count, with no share', () => {
    expect(table.rows[0].cells[1]).toEqual(
      jasmine.objectContaining({
        pale: true,
        main: '4 доклада',
        of: null,
        tint: null,
        title: 'под 5 доклада, по които е гласувал член на групата',
      })
    );
    expect(table.rows[1].cells[0].main).toBe('1 доклад');
    expect(table.rows[1].cells[1].main).toBe('0 доклада');
  });
});

describe('committeeTable, cells by the shown groups', () => {
  it('puts each cell under its own group, whatever the order of the row, and a group the row lacks as none', () => {
    const table = committeeTable(
      GROUPS,
      [2, 1, 0],
      [
        {
          id: 'economy',
          label: 'Икономика и собственост',
          reports: 10,
          passed: 9,
          groups: [
            { group: 0, supported: 10, of: 10 },
            { group: 2, supported: 5, of: 10 },
          ],
        },
      ]
    );
    expect(table.heads.map((h) => h.group)).toEqual([2, 1, 0]);
    expect(table.rows[0].cells.map((c) => [c.group, c.main])).toEqual([
      [2, '50%'],
      [1, '0 доклада'],
      [0, '100%'],
    ]);
  });
});
