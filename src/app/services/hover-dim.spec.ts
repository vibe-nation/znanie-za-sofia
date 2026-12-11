import { TestBed } from '@angular/core/testing';
import { HOVER_DIM_STORAGE_KEY, HoverDim, readHoverDim, storeHoverDim } from './hover-dim';

describe('whether the hover dims the rest', () => {
  const KEY = 'znanie-za-sofia.test.hoverDim';
  afterEach(() => localStorage.removeItem(KEY));

  it('has a key of the site’s own', () => {
    expect(HOVER_DIM_STORAGE_KEY.startsWith('znanie-za-sofia.')).toBe(true);
  });

  it('does, until it is turned off', () => {
    expect(readHoverDim(KEY)).toBe(true);
  });

  it('is kept between visits, off and on again', () => {
    storeHoverDim(false, KEY);
    expect(readHoverDim(KEY)).toBe(false);
    storeHoverDim(true, KEY);
    expect(readHoverDim(KEY)).toBe(true);
  });

  it('is one for every chart of the page, and kept as it is turned', () => {
    const before = localStorage.getItem(HOVER_DIM_STORAGE_KEY);
    try {
      localStorage.removeItem(HOVER_DIM_STORAGE_KEY);
      const here = TestBed.inject(HoverDim);
      const there = TestBed.inject(HoverDim);
      expect(here.on()).toBe(true);
      here.toggle();
      expect(there.on()).toBe(false);
      expect(readHoverDim()).toBe(false);
    } finally {
      if (before === null) localStorage.removeItem(HOVER_DIM_STORAGE_KEY);
      else localStorage.setItem(HOVER_DIM_STORAGE_KEY, before);
    }
  });

  it('reads a value something else wrote as never turned off', () => {
    localStorage.setItem(KEY, '{not json');
    expect(readHoverDim(KEY)).toBe(true);
  });
});
