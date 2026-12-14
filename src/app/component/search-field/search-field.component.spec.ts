import { TestBed } from '@angular/core/testing';
import { SearchFieldComponent } from './search-field.component';

const KEY = 'znanie-za-sofia.test.recentSearches';

describe('SearchFieldComponent', () => {
  afterEach(() => localStorage.removeItem(KEY));

  const create = (recentKey: string | null = KEY) => {
    const fixture = TestBed.createComponent(SearchFieldComponent);
    fixture.componentRef.setInput('label', 'Търсене');
    fixture.componentRef.setInput('recentKey', recentKey);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const field = el.querySelector('input')!;
    const run = (act: () => void) => {
      act();
      fixture.detectChanges();
    };
    const type = (text: string) =>
      run(() => {
        field.value = text;
        field.dispatchEvent(new Event('input'));
      });
    const key = (name: string) => {
      const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
      run(() => field.dispatchEvent(event));
      return event;
    };
    const recent = () => [...el.querySelectorAll('.search-field-list [role="option"]')].map((option) => option.textContent?.trim());
    const focus = () => run(() => field.dispatchEvent(new Event('focus')));
    const blur = () => run(() => field.dispatchEvent(new Event('blur')));
    return { fixture, el, field, type, key, recent, focus, blur };
  };

  it('looks like the councillors’ search, and turns red on a miss of something typed', () => {
    const { fixture, el, type } = create();
    expect(el.querySelector('.person-search-field input.person-search-input')).not.toBeNull();
    fixture.componentRef.setInput('miss', true);
    fixture.detectChanges();
    expect(el.querySelector('.person-search-field.is-miss')).toBeNull();
    type('булгаргаз');
    expect(el.querySelector('.person-search-field.is-miss')).not.toBeNull();
  });

  it('remembers on Enter and on leaving the field, the latest first, the same words in any case once', () => {
    const { type, key, blur, focus, recent } = create();
    type('Метро');
    key('Enter');
    type('клементина');
    blur();
    type('метро ');
    key('Enter');
    type('');
    focus();
    expect(recent()).toEqual(['метро', 'клементина']);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['метро', 'клементина']);
  });

  it('remembers neither a miss nor a letter alone, and nothing without a key', () => {
    const miss = create();
    miss.fixture.componentRef.setInput('miss', true);
    miss.type('булгаргаз');
    miss.key('Enter');
    miss.fixture.componentRef.setInput('miss', false);
    miss.type('м');
    miss.blur();
    expect(localStorage.getItem(KEY)).toBeNull();

    const keyless = create(null);
    keyless.type('метро');
    keyless.key('Enter');
    keyless.type('');
    keyless.focus();
    expect(keyless.recent()).toEqual([]);
    expect(keyless.field.getAttribute('role')).toBeNull();
  });

  it('offers the recent searches over an empty field only, and a pick, by the arrows or the pointer, fills it', () => {
    localStorage.setItem(KEY, JSON.stringify(['метро', 'клементина']));
    const { fixture, el, type, key, recent, focus } = create();
    focus();
    expect(recent()).toEqual(['метро', 'клементина']);
    key('ArrowDown');
    key('ArrowDown');
    key('Enter');
    expect(fixture.componentInstance.query()).toBe('клементина');
    expect(recent()).toEqual([]);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['клементина', 'метро']);

    type('');
    (el.querySelector('.search-field-list [role="option"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.query()).toBe('клементина');
  });

  it('forgets the recent searches on „Изчисти“', () => {
    localStorage.setItem(KEY, JSON.stringify(['метро']));
    const { fixture, el, focus, recent } = create();
    focus();
    (el.querySelector('.person-suggestions-head-clear') as HTMLElement).click();
    fixture.detectChanges();
    focus();
    expect(recent()).toEqual([]);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([]);
  });

  it('on Escape shuts the list, then empties the field, and only then lets the page have it', () => {
    localStorage.setItem(KEY, JSON.stringify(['метро']));
    const { fixture, el, type, key, recent, focus } = create();
    let reached = 0;
    el.addEventListener('keydown', () => reached++);
    focus();
    key('Escape');
    expect([recent(), reached]).toEqual([[], 0]);
    type('клементина');
    key('Escape');
    expect([fixture.componentInstance.query(), reached]).toEqual(['', 0]);
    /* The field, emptied and focused, offers the recent searches again. */
    key('Escape');
    expect([recent(), reached]).toEqual([[], 0]);
    key('Escape');
    expect(reached).toBe(1);
  });

  it('empties the field with its ✕', () => {
    const { fixture, el, type } = create();
    type('метро');
    (el.querySelector('.person-search-clear') as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.query()).toBe('');
    expect(el.querySelector('.person-search-clear')).toBeNull();
  });
});
