import {
  RoleGroup,
  RoleOrder,
  UNTAGGED_SECTION_KEY,
  applyOrder,
  canonicalOrder,
  clearStoredOrder,
  moveRole,
  moveSection,
  ordersEqual,
  readStoredOrder,
  reconcileOrder,
  sectionKeyOf,
  storeOrder,
} from './role-order';

/* Mirrors the real roles.json shape: untagged groups first in file order,
   then Съдебна власт appearing before Спецслужби. */
function fixture(): RoleGroup[] {
  return [
    { name: 'Президент', tag: [] },
    { name: 'Министър-председател', tag: [] },
    { name: 'Главен прокурор', tag: ['Съдебна власт'] },
    { name: 'Председател на ВАС', tag: ['Съдебна власт'] },
    { name: 'Министър на вътрешните работи', tag: ['Спецслужби'] },
    { name: 'Председател на ДАНС', tag: ['Спецслужби'] },
    { name: 'Шеф на НАП', tag: [] },
  ];
}

describe('canonicalOrder', () => {
  it('puts the untagged section first, then tags alphabetically in bg', () => {
    const order = canonicalOrder(fixture());
    expect(order.sections).toEqual([UNTAGGED_SECTION_KEY, 'Спецслужби', 'Съдебна власт']);
  });

  it('keeps roles.json array order inside each section', () => {
    const order = canonicalOrder(fixture());
    expect(order.roles[UNTAGGED_SECTION_KEY]).toEqual(['Президент', 'Министър-председател', 'Шеф на НАП']);
    expect(order.roles['Съдебна власт']).toEqual(['Главен прокурор', 'Председател на ВАС']);
  });
});

describe('applyOrder', () => {
  it('emits groups section by section, contiguously', () => {
    const groups = fixture();
    const applied = applyOrder(groups, canonicalOrder(groups)).map((g) => g.name);
    expect(applied).toEqual([
      'Президент',
      'Министър-председател',
      'Шеф на НАП',
      'Министър на вътрешните работи',
      'Председател на ДАНС',
      'Главен прокурор',
      'Председател на ВАС',
    ]);
  });

  it('honours a permuted order', () => {
    const groups = fixture();
    const order = moveSection(canonicalOrder(groups), 2, 0); // Съдебна власт to the top
    expect(applyOrder(groups, order).map((g) => g.name)).toEqual([
      'Главен прокурор',
      'Председател на ВАС',
      'Президент',
      'Министър-председател',
      'Шеф на НАП',
      'Министър на вътрешните работи',
      'Председател на ДАНС',
    ]);
  });
});

describe('moveRole', () => {
  it('moves a role within its section', () => {
    const order = moveRole(canonicalOrder(fixture()), UNTAGGED_SECTION_KEY, 2, 0);
    expect(order.roles[UNTAGGED_SECTION_KEY]).toEqual(['Шеф на НАП', 'Президент', 'Министър-председател']);
  });

  it('leaves other sections untouched', () => {
    const before = canonicalOrder(fixture());
    const after = moveRole(before, UNTAGGED_SECTION_KEY, 2, 0);
    expect(after.roles['Спецслужби']).toEqual(before.roles['Спецслужби']);
    expect(after.sections).toEqual(before.sections);
  });

  it('returns the order unchanged for an out-of-range index', () => {
    const before = canonicalOrder(fixture());
    expect(ordersEqual(moveRole(before, UNTAGGED_SECTION_KEY, 0, 9), before)).toBe(true);
    expect(ordersEqual(moveRole(before, 'няма такава', 0, 1), before)).toBe(true);
  });

  /* commitRoleOrder (index.component.ts) guards a no-op drop with
     `next === this.roleOrder()` — reference identity, not value equality. That
     guard only works because moveRole returns the SAME object on a no-op or
     out-of-range move. If a future refactor swapped this for a fresh object on
     every call, every drop-where-you-started would start persisting, closing
     the open detail card, resetting the roles-grid scroll, and doing a full
     notMerge chart rebuild for nothing. */
  it('returns the same reference for a same-index move', () => {
    const before = canonicalOrder(fixture());
    expect(moveRole(before, UNTAGGED_SECTION_KEY, 1, 1)).toBe(before);
  });

  it('returns the same reference for an out-of-range index', () => {
    const before = canonicalOrder(fixture());
    expect(moveRole(before, UNTAGGED_SECTION_KEY, 0, 9)).toBe(before);
    expect(moveRole(before, 'няма такава', 0, 1)).toBe(before);
  });
});

describe('moveSection', () => {
  it("moves a section, leaving each section's roles untouched", () => {
    const before = canonicalOrder(fixture());
    const after = moveSection(before, 2, 0); // Съдебна власт to the top
    expect(after.sections).toEqual(['Съдебна власт', UNTAGGED_SECTION_KEY, 'Спецслужби']);
    expect(after.roles).toEqual(before.roles);
  });

  it('returns the same reference for a same-index move', () => {
    const before = canonicalOrder(fixture());
    expect(moveSection(before, 1, 1)).toBe(before);
  });

  it('returns the same reference for an out-of-range index', () => {
    const before = canonicalOrder(fixture());
    expect(moveSection(before, 0, 99)).toBe(before);
    expect(moveSection(before, -1, 1)).toBe(before);
  });
});

describe('reconcileOrder', () => {
  it('falls back to canonical when nothing is stored', () => {
    const groups = fixture();
    expect(ordersEqual(reconcileOrder(groups, null), canonicalOrder(groups))).toBe(true);
  });

  it('drops a stored institution that no longer exists', () => {
    const stored: RoleOrder = {
      sections: [UNTAGGED_SECTION_KEY, 'Спецслужби', 'Съдебна власт'],
      roles: {
        [UNTAGGED_SECTION_KEY]: ['Шеф на НАП', 'Закрита длъжност', 'Президент', 'Министър-председател'],
        Спецслужби: ['Министър на вътрешните работи', 'Председател на ДАНС'],
        'Съдебна власт': ['Главен прокурор', 'Председател на ВАС'],
      },
    };
    expect(reconcileOrder(fixture(), stored).roles[UNTAGGED_SECTION_KEY]).toEqual(['Шеф на НАП', 'Президент', 'Министър-председател']);
  });

  it('appends an institution missing from the stored order to the end of its own section', () => {
    const stored: RoleOrder = {
      sections: [UNTAGGED_SECTION_KEY, 'Спецслужби', 'Съдебна власт'],
      roles: {
        [UNTAGGED_SECTION_KEY]: ['Шеф на НАП', 'Президент'],
        Спецслужби: ['Председател на ДАНС'],
        'Съдебна власт': ['Главен прокурор', 'Председател на ВАС'],
      },
    };
    const order = reconcileOrder(fixture(), stored);
    expect(order.roles[UNTAGGED_SECTION_KEY]).toEqual(['Шеф на НАП', 'Президент', 'Министър-председател']);
    expect(order.roles['Спецслужби']).toEqual(['Председател на ДАНС', 'Министър на вътрешните работи']);
  });

  it('drops a stale section and appends a new one in canonical position', () => {
    const stored: RoleOrder = {
      sections: ['Съдебна власт', 'Закрито ведомство', UNTAGGED_SECTION_KEY],
      roles: {
        'Съдебна власт': ['Главен прокурор', 'Председател на ВАС'],
        'Закрито ведомство': ['Нещо'],
        [UNTAGGED_SECTION_KEY]: ['Президент', 'Министър-председател', 'Шеф на НАП'],
      },
    };
    const order = reconcileOrder(fixture(), stored);
    expect(order.sections).toEqual(['Съдебна власт', UNTAGGED_SECTION_KEY, 'Спецслужби']);
  });

  it('never loses a group: every institution appears exactly once', () => {
    const stored: RoleOrder = { sections: ['Спецслужби'], roles: { Спецслужби: ['Председател на ДАНС'] } };
    const order = reconcileOrder(fixture(), stored);
    const flat = order.sections.flatMap((s) => order.roles[s]);
    expect(flat.slice().sort()).toEqual(
      fixture()
        .map((g) => g.name)
        .sort()
    );
  });

  it('deduplicates repeated section keys, keeping the first occurrence', () => {
    const stored: RoleOrder = {
      sections: [UNTAGGED_SECTION_KEY, 'Спецслужби', UNTAGGED_SECTION_KEY, 'Съдебна власт'],
      roles: {
        [UNTAGGED_SECTION_KEY]: ['Президент', 'Министър-председател', 'Шеф на НАП'],
        Спецслужби: ['Министър на вътрешните работи', 'Председател на ДАНС'],
        'Съдебна власт': ['Главен прокурор', 'Председател на ВАС'],
      },
    };
    const order = reconcileOrder(fixture(), stored);
    expect(order.sections).toEqual([UNTAGGED_SECTION_KEY, 'Спецслужби', 'Съдебна власт']);
  });

  it('emits each institution exactly once when applyOrder is called on a deduped order', () => {
    const stored: RoleOrder = {
      sections: ['Съдебна власт', 'Съдебна власт', UNTAGGED_SECTION_KEY],
      roles: {
        'Съдебна власт': ['Главен прокурор', 'Председател на ВАС'],
        [UNTAGGED_SECTION_KEY]: ['Президент', 'Министър-председател', 'Шеф на НАП'],
      },
    };
    const order = reconcileOrder(fixture(), stored);
    const applied = applyOrder(fixture(), order).map((g) => g.name);
    expect(new Set(applied).size).toBe(applied.length); // no duplicates
    expect(applied.length).toBe(fixture().length); // all institutions present
  });

  /* groupsByTag assumes every section it is handed has at least one group —
     an empty section would emit a taxonomy header with nothing under it. */
  it('never emits a section with an empty role list, for a canonical input', () => {
    const order = reconcileOrder(fixture(), canonicalOrder(fixture()));
    order.sections.forEach((key) => expect(order.roles[key].length).toBeGreaterThan(0));
  });

  it('never emits a section with an empty role list, for a hostile stored input', () => {
    const stored: RoleOrder = {
      sections: ['Празна секция', UNTAGGED_SECTION_KEY, 'Спецслужби', 'Съдебна власт'],
      roles: {
        'Празна секция': [],
        [UNTAGGED_SECTION_KEY]: ['Президент', 'Министър-председател', 'Шеф на НАП'],
        Спецслужби: ['Министър на вътрешните работи', 'Председател на ДАНС'],
        'Съдебна власт': ['Главен прокурор', 'Председател на ВАС'],
      },
    };
    const order = reconcileOrder(fixture(), stored);
    order.sections.forEach((key) => expect(order.roles[key].length).toBeGreaterThan(0));
  });
});

describe('ordersEqual', () => {
  it('is true for equal-by-value distinct objects', () => {
    const a = canonicalOrder(fixture());
    const b = canonicalOrder(fixture());
    expect(a).not.toBe(b);
    expect(ordersEqual(a, b)).toBe(true);
  });

  it("is false when a section's role order differs", () => {
    const a = canonicalOrder(fixture());
    const b = moveRole(a, UNTAGGED_SECTION_KEY, 0, 1);
    expect(ordersEqual(a, b)).toBe(false);
  });
});

describe('sectionKeyOf', () => {
  it("returns '' for an empty tag array", () => {
    expect(sectionKeyOf({ name: 'x', tag: [] })).toBe(UNTAGGED_SECTION_KEY);
  });

  it("returns '' when tag is missing", () => {
    expect(sectionKeyOf({ name: 'x' })).toBe(UNTAGGED_SECTION_KEY);
  });

  it("returns '' when tag[0] is not a string", () => {
    expect(sectionKeyOf({ name: 'x', tag: [42 as unknown as string] })).toBe(UNTAGGED_SECTION_KEY);
  });

  it('returns the tag otherwise', () => {
    expect(sectionKeyOf({ name: 'x', tag: ['Спецслужби'] })).toBe('Спецслужби');
  });
});

describe('stored order', () => {
  afterEach(() => clearStoredOrder());

  it('round-trips through localStorage', () => {
    const order = canonicalOrder(fixture());
    storeOrder(order);
    expect(ordersEqual(readStoredOrder()!, order)).toBe(true);
  });

  it('returns null for malformed stored JSON', () => {
    localStorage.setItem('znanie-za-sofia.roleOrder', '{"sections":"nope"}');
    expect(readStoredOrder()).toBeNull();
  });

  it('returns null when localStorage throws', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('blocked');
    expect(readStoredOrder()).toBeNull();
  });

  it('does not throw when localStorage rejects a write', () => {
    spyOn(Storage.prototype, 'setItem').and.throwError('quota');
    expect(() => storeOrder(canonicalOrder(fixture()))).not.toThrow();
  });
});
