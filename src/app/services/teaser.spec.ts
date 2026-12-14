import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TEASER_INTERVAL_MS, shuffled, teaserTurn } from './teaser';

describe('shuffled', () => {
  it('keeps every item once, and leaves the list it was given alone', () => {
    const items = ['а', 'б', 'в', 'г'];
    expect(shuffled(items).sort()).toEqual(items);
    expect(items).toEqual(['а', 'б', 'в', 'г']);
  });
});

describe('teaserTurn', () => {
  @Component({ template: '' })
  class Host {
    readonly turn = teaserTurn(() => undefined);
  }

  beforeEach(() => jasmine.clock().install());
  afterEach(() => jasmine.clock().uninstall());

  it('counts up once a turn, once the page is drawn, and stops with its component', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    expect(fixture.componentInstance.turn()).toBe(0);
    jasmine.clock().tick(TEASER_INTERVAL_MS * 2 + 10);
    expect(fixture.componentInstance.turn()).toBe(2);
    const turn = fixture.componentInstance.turn;
    fixture.destroy();
    jasmine.clock().tick(TEASER_INTERVAL_MS * 3);
    expect(turn()).toBe(2);
  });
});
