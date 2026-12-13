import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';

import type { CardTarget, CouncilQuestion } from '../../services/council-questions';
import { CouncilQuestionsComponent, ROTATE_MS } from './council-questions.component';

/* The section „Познаваш ли СОС“ on its own: the card, its rotation, the
   answer with its links and chips, and the strip that follows the reader.
   The page that holds what is lit is left out: `lit` is set here by hand, as
   the page would set it on `litChange`. The browser's `matchMedia` and
   `IntersectionObserver` are stood in for, so the reader's settings and where
   the card is on the screen are the test's to say. */
describe('CouncilQuestionsComponent', () => {
  const FIRST: CouncilQuestion = {
    id: 'q1',
    question: 'Първи въпрос?',
    parts: [
      { text: 'Иван Иванов', strong: true },
      { text: ' е ' },
      { text: 'независим', id: 'q1-link', strong: true, councillors: [{ fullName: 'Иван Петров Иванов' }] },
      { text: ' и ' },
      { text: 'гласува', id: 'q1-card', card: { committee: 'finance', role: 'chair', fullName: 'Димитър Бойков Вучев' } },
      { text: ' според ' },
      { text: 'решението', source: 2 },
      { text: '.' },
    ],
    councillors: [{ fullName: 'Иван Петров Иванов' }],
    sources: [
      { name: 'Списък на съветниците', link: ['https://example.org/list'], quote: 'Независим' },
      { name: 'Решение № 4', link: ['https://example.org/r4'] },
      { name: 'Протокол', link: ['https://example.org/p2'] },
    ],
  };
  const SECOND: CouncilQuestion = {
    id: 'q2',
    question: 'Втори въпрос?',
    text: 'Втори отговор.',
    posts: [{ committee: 'economy' }],
    sources: [{ name: 'Решение № 7', link: ['https://example.org/r7'] }],
  };
  const THIRD: CouncilQuestion = {
    id: 'q3',
    question: 'Трети въпрос?',
    text: 'Трети отговор.',
    posts: [{ committee: 'finance' }],
    sources: [{ name: 'Решение № 6', link: ['https://example.org/r6'] }],
  };
  const ALL = [FIRST, SECOND, THIRD];

  /* The reader's settings: motion as usual unless a test says otherwise. */
  let reducedMotion: boolean;
  /* The observers the component makes, to say the card left the screen. */
  let observers: { callback: IntersectionObserverCallback; disconnected: boolean }[];

  beforeEach(() => {
    reducedMotion = false;
    observers = [];
    spyOn(window, 'matchMedia').and.callFake(
      (query: string) =>
        ({
          matches: query === '(prefers-reduced-motion: reduce)' && reducedMotion,
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList
    );
    class FakeObserver {
      private readonly entry: { callback: IntersectionObserverCallback; disconnected: boolean };
      constructor(callback: IntersectionObserverCallback) {
        this.entry = { callback, disconnected: false };
        observers.push(this.entry);
      }
      observe(): void {
        /* Nothing is measured: the test says where the card is. */
      }
      disconnect(): void {
        this.entry.disconnected = true;
      }
    }
    window.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver;
  });
  const RealObserver = window.IntersectionObserver;
  afterEach(() => (window.IntersectionObserver = RealObserver));

  interface Rendered {
    fixture: ComponentFixture<CouncilQuestionsComponent>;
    host: HTMLElement;
    lits: (string | null)[];
    reveals: number[];
    cards: CardTarget[];
    render: () => void;
    set: (name: 'questions' | 'lit' | 'canReveal', value: unknown) => void;
  }

  const create = (questions: readonly CouncilQuestion[] = ALL): Rendered => {
    const fixture = TestBed.createComponent(CouncilQuestionsComponent);
    const host = fixture.nativeElement as HTMLElement;
    const lits: (string | null)[] = [];
    const reveals: number[] = [];
    const cards: CardTarget[] = [];
    fixture.componentInstance.litChange.subscribe((id) => lits.push(id));
    fixture.componentInstance.reveal.subscribe(() => reveals.push(lits.length));
    fixture.componentInstance.card.subscribe((target) => cards.push(target));
    /* Twice: the browser's part starts after the first render. */
    const render = () => {
      fixture.detectChanges();
      fixture.detectChanges();
    };
    const set = (name: 'questions' | 'lit' | 'canReveal', value: unknown) => {
      fixture.componentRef.setInput(name, value);
      render();
    };
    fixture.componentRef.setInput('questions', questions);
    render();
    return { fixture, host, lits, reveals, cards, render, set };
  };

  const questionText = (host: HTMLElement) => host.querySelector('.cq-question')?.textContent?.trim();
  const answer = (host: HTMLElement) => host.querySelector('.cq-card .cq-answer');
  const buttonNamed = (host: HTMLElement, name: string) =>
    Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      (button.getAttribute('aria-label') ?? button.textContent ?? '').includes(name)
    );
  const press = (button: HTMLElement | null | undefined, rendered: Rendered) => {
    expect(button).withContext('the button to press').toBeTruthy();
    button!.click();
    rendered.render();
  };
  const passTime = (rendered: Rendered, ms: number) => {
    /* A step at a time, rendering between, as the zone would after each timer. */
    for (let left = ms; left > 0; left -= ROTATE_MS / 4) {
      tick(Math.min(ROTATE_MS / 4, left));
      rendered.render();
    }
  };

  /* The card leaves the screen, or with `inView` comes back, as the observer would say. */
  const cardLeaves = (rendered: Rendered, inView = false) => {
    const observer = observers.find((candidate) => !candidate.disconnected)!;
    expect(observer).withContext('an observer on the card').toBeTruthy();
    observer.callback([{ isIntersecting: inView } as IntersectionObserverEntry], {} as IntersectionObserver);
    rendered.render();
  };

  /* A clause that plays a button in the running text, by its words. */
  const clause = (within: Element, words: string) =>
    Array.from(within.querySelectorAll<HTMLElement>('[role="button"].cq-link')).find((link) => link.textContent?.trim() === words);
  /* A key pressed on an element, as the keyboard would send it; whether the page kept the key's default. */
  const keyOn = (target: HTMLElement, key: string, rendered: Rendered) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    rendered.render();
    return event.defaultPrevented;
  };

  it('waits eight seconds a question', () => {
    expect(ROTATE_MS).toBe(8000);
  });

  it('shows the first question with its button and without its answer', fakeAsync(() => {
    const rendered = create();
    expect(rendered.host.querySelector('h2.pg-section')?.textContent?.trim()).toBe('Познаваш ли СОС');
    const region = rendered.host.querySelector('[role="region"]');
    expect(region?.getAttribute('aria-labelledby')).toBe(rendered.host.querySelector('h2')?.id);
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    expect(buttonNamed(rendered.host, 'Виж отговора')).toBeTruthy();
    expect(answer(rendered.host)).toBeNull();
    expect(rendered.host.querySelector('.cq-counter')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('1 / 3');
    rendered.fixture.destroy();
  }));

  it('moves on to the next question by itself, and round to the first', fakeAsync(() => {
    const rendered = create();
    passTime(rendered, ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Втори въпрос?');
    passTime(rendered, 2 * ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    expect(rendered.lits).toEqual([]);
    rendered.fixture.destroy();
  }));

  it('does not announce a change it makes by itself, and announces one the reader makes', fakeAsync(() => {
    const rendered = create();
    const status = () => rendered.host.querySelector('[aria-live="polite"]')?.textContent?.trim() ?? '';
    passTime(rendered, ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Втори въпрос?');
    expect(status()).toBe('');
    press(buttonNamed(rendered.host, 'Следващ въпрос'), rendered);
    expect(questionText(rendered.host)).toBe('Трети въпрос?');
    expect(status()).toContain('Трети въпрос?');
    rendered.fixture.destroy();
  }));

  it('stops for good once the answer is asked for', fakeAsync(() => {
    const rendered = create();
    press(buttonNamed(rendered.host, 'Виж отговора'), rendered);
    expect(rendered.lits).toEqual(['q1']);
    passTime(rendered, 3 * ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    /* Nor once what was lit is let go again. */
    rendered.set('lit', 'q1');
    rendered.set('lit', null);
    passTime(rendered, 3 * ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    expect(rendered.lits).toEqual(['q1']);
    rendered.fixture.destroy();
  }));

  it('stops for good after an arrow is pressed', fakeAsync(() => {
    const rendered = create();
    press(buttonNamed(rendered.host, 'Следващ въпрос'), rendered);
    expect(questionText(rendered.host)).toBe('Втори въпрос?');
    passTime(rendered, 3 * ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Втори въпрос?');
    rendered.fixture.destroy();
  }));

  it('never moves under prefers-reduced-motion', fakeAsync(() => {
    reducedMotion = true;
    const rendered = create();
    passTime(rendered, 3 * ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    rendered.fixture.destroy();
  }));

  it('waits while the pointer is in the section, and goes on once it leaves', fakeAsync(() => {
    const rendered = create();
    rendered.host.dispatchEvent(new PointerEvent('pointerenter'));
    rendered.render();
    passTime(rendered, 3 * ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    rendered.host.dispatchEvent(new PointerEvent('pointerleave'));
    rendered.render();
    passTime(rendered, ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Втори въпрос?');
    rendered.fixture.destroy();
  }));

  it('waits while the focus is in the section', fakeAsync(() => {
    const rendered = create();
    document.body.append(rendered.host);
    buttonNamed(rendered.host, 'Виж отговора')!.focus();
    rendered.render();
    passTime(rendered, 3 * ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    rendered.fixture.destroy();
    rendered.host.remove();
  }));

  it('waits while the tab is hidden', fakeAsync(() => {
    const rendered = create();
    const hidden = spyOnProperty(document, 'hidden').and.returnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    rendered.render();
    passTime(rendered, 3 * ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    hidden.and.returnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    rendered.render();
    passTime(rendered, ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Втори въпрос?');
    rendered.fixture.destroy();
  }));

  it('waits while something is lit', fakeAsync(() => {
    const rendered = create();
    rendered.set('lit', 'q1-link');
    passTime(rendered, 3 * ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    rendered.fixture.destroy();
  }));

  it('waits while the card is out of view, and goes on once it is back', fakeAsync(() => {
    const rendered = create();
    cardLeaves(rendered);
    /* Two turns' time, not three, which would come round to the first again. */
    passTime(rendered, 2 * ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    cardLeaves(rendered, true);
    passTime(rendered, ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Втори въпрос?');
    rendered.fixture.destroy();
  }));

  it('keeps the height of the tallest question, so that a turn moves nothing under the card', fakeAsync(() => {
    /* A narrow card, where the long question takes several lines and the short ones one. */
    const long: CouncilQuestion = { ...SECOND, question: `Втори въпрос, ${'много дълъг, '.repeat(12)}?` };
    const rendered = create([FIRST, long, THIRD]);
    const frame = document.createElement('div');
    frame.style.width = '320px';
    frame.append(rendered.host);
    document.body.append(frame);
    rendered.render();
    const card = rendered.host.querySelector<HTMLElement>('.cq-card')!;
    const shownHeight = () => rendered.host.querySelector('.cq-question')!.getBoundingClientRect().height;
    const height = card.getBoundingClientRect().height;
    const short = shownHeight();
    passTime(rendered, ROTATE_MS);
    expect(questionText(rendered.host)).toContain('много дълъг');
    /* The test means something only if the long question is the taller. */
    expect(shownHeight()).toBeGreaterThan(1.5 * short);
    expect(card.getBoundingClientRect().height).toBe(height);
    passTime(rendered, ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Трети въпрос?');
    expect(card.getBoundingClientRect().height).toBe(height);
    rendered.fixture.destroy();
    frame.remove();
  }));

  it('holds the questions not shown out of the text, the reading order and the tab order', fakeAsync(() => {
    const rendered = create();
    document.body.append(rendered.host);
    rendered.render();
    const sizers = Array.from(rendered.host.querySelectorAll<HTMLElement>('.cq-question-sizer'));
    expect(sizers.map((sizer) => sizer.dataset['question'])).toEqual(ALL.map(({ question }) => question));
    for (const sizer of sizers) {
      expect(sizer.getAttribute('aria-hidden')).toBe('true');
      expect(getComputedStyle(sizer).visibility).toBe('hidden');
      expect(sizer.textContent).toBe('');
      expect(sizer.querySelector('a, button, [tabindex]')).toBeNull();
    }
    /* The only question in the section's text is the one shown. */
    const text = rendered.host.querySelector('.cq-card')!.textContent ?? '';
    expect(text).toContain('Първи въпрос?');
    expect(text).not.toContain('Втори въпрос?');
    expect(text).not.toContain('Трети въпрос?');
    rendered.fixture.destroy();
    rendered.host.remove();
  }));

  it('has no arrows, no counter and no rotation with one question', fakeAsync(() => {
    const rendered = create([SECOND]);
    expect(questionText(rendered.host)).toBe('Втори въпрос?');
    expect(buttonNamed(rendered.host, 'Следващ въпрос')).toBeUndefined();
    expect(buttonNamed(rendered.host, 'Предишен въпрос')).toBeUndefined();
    expect(rendered.host.querySelector('.cq-counter')).toBeNull();
    passTime(rendered, 3 * ROTATE_MS);
    expect(questionText(rendered.host)).toBe('Втори въпрос?');
    rendered.fixture.destroy();
  }));

  it('renders nothing without questions', fakeAsync(() => {
    const rendered = create([]);
    expect(rendered.host.children.length).toBe(0);
    expect(rendered.host.textContent?.trim()).toBe('');
    passTime(rendered, ROTATE_MS);
    rendered.fixture.destroy();
  }));

  it('shows the answer of the question lit, its chips and the way down to the charts', fakeAsync(() => {
    const rendered = create();
    rendered.set('lit', 'q1');
    const shown = answer(rendered.host);
    expect(shown?.textContent).toContain('Иван Иванов е независим и гласува според решението.');
    expect(shown?.querySelector('strong')?.textContent).toBe('Иван Иванов');
    /* The second source is the clause's link, so it has no chip of its own. */
    expect(Array.from(shown!.querySelectorAll('.cq-ref')).map((chip) => chip.textContent?.trim())).toEqual(['1', '3']);
    expect(Array.from(shown!.querySelectorAll<HTMLAnchorElement>('a.cq-source-link')).map((link) => [link.textContent, link.href])).toEqual([
      ['решението', 'https://example.org/r4'],
    ]);
    expect(buttonNamed(rendered.host, 'Скрий')?.getAttribute('aria-expanded')).toBe('true');
    expect(buttonNamed(rendered.host, 'Покажи в графиките')).toBeUndefined();
    rendered.set('canReveal', true);
    press(buttonNamed(rendered.host, 'Покажи в графиките'), rendered);
    expect(rendered.reveals.length).toBe(1);
    rendered.fixture.destroy();
  }));

  it('shows the answer while a clause of it is lit', fakeAsync(() => {
    const rendered = create();
    rendered.set('lit', 'q1-link');
    expect(answer(rendered.host)).not.toBeNull();
    expect(rendered.host.querySelector('.cq-card .cq-link.is-picked')?.textContent?.trim()).toBe('независим');
    rendered.fixture.destroy();
  }));

  it('lets go of what is lit on „Скрий“', fakeAsync(() => {
    const rendered = create();
    rendered.set('lit', 'q1');
    press(buttonNamed(rendered.host, 'Скрий'), rendered);
    expect(rendered.lits).toEqual([null]);
    rendered.fixture.destroy();
  }));

  it('lets go of what is lit on the next arrow, and shows the next question without its answer', fakeAsync(() => {
    const rendered = create();
    rendered.set('lit', 'q1');
    press(buttonNamed(rendered.host, 'Следващ въпрос'), rendered);
    expect(rendered.lits).toEqual([null]);
    rendered.set('lit', null);
    expect(questionText(rendered.host)).toBe('Втори въпрос?');
    expect(answer(rendered.host)).toBeNull();
    expect(rendered.host.querySelector('.cq-counter')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('2 / 3');
    press(buttonNamed(rendered.host, 'Предишен въпрос'), rendered);
    press(buttonNamed(rendered.host, 'Предишен въпрос'), rendered);
    expect(questionText(rendered.host)).toBe('Трети въпрос?');
    /* Nothing lit, nothing to let go. */
    expect(rendered.lits).toEqual([null]);
    rendered.fixture.destroy();
  }));

  it('moves on with ArrowRight and back with ArrowLeft while the focus is in the section, but not from a text field', fakeAsync(() => {
    const rendered = create();
    document.body.append(rendered.host);
    const key = (target: HTMLElement, name: string) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
      rendered.render();
    };
    const pick = buttonNamed(rendered.host, 'Виж отговора')!;
    pick.focus();
    key(pick, 'ArrowRight');
    expect(questionText(rendered.host)).toBe('Втори въпрос?');
    key(buttonNamed(rendered.host, 'Виж отговора')!, 'ArrowLeft');
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    const field = document.createElement('input');
    rendered.host.querySelector('.cq-card')!.append(field);
    field.focus();
    key(field, 'ArrowRight');
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    /* And not from outside the section. */
    const outside = document.createElement('button');
    document.body.append(outside);
    outside.focus();
    key(outside, 'ArrowRight');
    expect(questionText(rendered.host)).toBe('Първи въпрос?');
    outside.remove();
    rendered.fixture.destroy();
    rendered.host.remove();
  }));

  it('keeps the focus in the section when the answer it was in goes with its question', fakeAsync(() => {
    const rendered = create();
    document.body.append(rendered.host);
    rendered.set('lit', 'q1');
    const link = rendered.host.querySelector<HTMLElement>('.cq-answer [role="button"].cq-link')!;
    link.focus();
    link.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    rendered.set('lit', null);
    expect(questionText(rendered.host)).toBe('Втори въпрос?');
    expect(rendered.host.contains(document.activeElement)).toBeTrue();
    expect(document.activeElement?.textContent?.trim()).toBe('Виж отговора');
    rendered.fixture.destroy();
    rendered.host.remove();
  }));

  it('lights a clause apart and goes to it, and a second press lights the whole question again', fakeAsync(() => {
    const rendered = create();
    rendered.set('lit', 'q1');
    const link = () => clause(rendered.host.querySelector('.cq-card')!, 'независим');
    press(link(), rendered);
    expect(rendered.lits).toEqual(['q1-link']);
    /* After what is lit is out to the charts. */
    expect(rendered.reveals).toEqual([1]);
    rendered.set('lit', 'q1-link');
    expect(link()?.getAttribute('aria-pressed')).toBe('true');
    press(link(), rendered);
    expect(rendered.lits).toEqual(['q1-link', 'q1']);
    expect(rendered.reveals).toEqual([1]);
    rendered.fixture.destroy();
  }));

  it('opens the card a clause names, in place of lighting it', fakeAsync(() => {
    const rendered = create();
    rendered.set('lit', 'q1');
    press(clause(rendered.host.querySelector('.cq-card')!, 'гласува'), rendered);
    expect(rendered.cards).toEqual([{ committee: 'finance', role: 'chair', fullName: 'Димитър Бойков Вучев' }]);
    expect(rendered.lits).toEqual([]);
    rendered.fixture.destroy();
  }));

  it('sets a clause with `strong` in bold, in the card and in the strip, and leaves the others as they are', fakeAsync(() => {
    const rendered = create();
    document.body.append(rendered.host);
    rendered.set('lit', 'q1');
    const weights = (within: Element) => ['независим', 'гласува'].map((words) => getComputedStyle(clause(within, words)!).fontWeight);
    expect(weights(rendered.host.querySelector('.cq-card')!)).toEqual(['700', '400']);
    cardLeaves(rendered);
    expect(weights(rendered.host.querySelector('.cq-strip')!)).toEqual(['700', '400']);
    rendered.fixture.destroy();
    rendered.host.remove();
  }));

  it('flows the clauses with their sentence, as the retrospective does: spans that play a button, reached by Tab', fakeAsync(() => {
    const rendered = create();
    rendered.set('lit', 'q1');
    const card = rendered.host.querySelector('.cq-card')!;
    expect(card.querySelector('button.cq-link')).toBeNull();
    for (const words of ['независим', 'гласува']) {
      const link = clause(card, words)!;
      expect(link.tagName).toBe('SPAN');
      expect(link.tabIndex).toBe(0);
      expect(getComputedStyle(link).display).toBe('inline');
    }
    rendered.fixture.destroy();
  }));

  it('does on Enter and on Space what a press does, Space without scrolling the page', fakeAsync(() => {
    const rendered = create();
    rendered.set('lit', 'q1');
    const card = rendered.host.querySelector('.cq-card')!;
    keyOn(clause(card, 'независим')!, 'Enter', rendered);
    expect(rendered.lits).toEqual(['q1-link']);
    rendered.set('lit', 'q1-link');
    expect(keyOn(clause(card, 'независим')!, ' ', rendered)).toBeTrue();
    expect(rendered.lits).toEqual(['q1-link', 'q1']);
    keyOn(clause(card, 'гласува')!, 'Enter', rendered);
    expect(keyOn(clause(card, 'гласува')!, ' ', rendered)).toBeTrue();
    expect(rendered.cards.length).toBe(2);
    expect(rendered.lits).toEqual(['q1-link', 'q1']);
    rendered.fixture.destroy();
  }));

  describe('the strip', () => {
    const strip = (host: HTMLElement) => host.querySelector('.cq-strip');

    it('stands at the top while something is lit and the card is out of view', fakeAsync(() => {
      const rendered = create();
      cardLeaves(rendered);
      expect(strip(rendered.host)).withContext('nothing lit').toBeNull();
      rendered.set('lit', 'q1-link');
      const shown = strip(rendered.host);
      expect(shown).not.toBeNull();
      expect(rendered.host.contains(shown)).toBeTrue();
      expect(getComputedStyle(shown!).position).toBe('fixed');
      expect(shown?.textContent).toContain('Иван Иванов е независим и гласува според решението.');
      cardLeaves(rendered, true);
      expect(strip(rendered.host)).withContext('the card back in view').toBeNull();
      rendered.fixture.destroy();
    }));

    it('lets go on ✕, and its links work as in the card', fakeAsync(() => {
      const rendered = create();
      document.body.append(rendered.host);
      rendered.set('lit', 'q1');
      cardLeaves(rendered);
      press(clause(strip(rendered.host)!, 'независим'), rendered);
      expect(rendered.lits).toEqual(['q1-link']);
      press(buttonNamed(strip(rendered.host) as HTMLElement, 'Скрий отговора'), rendered);
      expect(rendered.lits).toEqual(['q1-link', null]);
      /* The focus, off the ✕ that goes with the strip, to the card's button. */
      expect(document.activeElement?.textContent?.trim()).toBe('Скрий');
      rendered.fixture.destroy();
      rendered.host.remove();
    }));

    it('keeps the focus in the section when an arrow key pressed in it changes the question', fakeAsync(() => {
      const rendered = create();
      document.body.append(rendered.host);
      rendered.set('lit', 'q1');
      cardLeaves(rendered);
      const link = clause(strip(rendered.host)!, 'независим')!;
      link.focus();
      keyOn(link, 'ArrowRight', rendered);
      expect(rendered.lits).toEqual([null]);
      rendered.set('lit', null);
      expect(strip(rendered.host)).toBeNull();
      expect(questionText(rendered.host)).toBe('Втори въпрос?');
      expect(document.activeElement?.textContent?.trim()).toBe('Виж отговора');
      rendered.fixture.destroy();
      rendered.host.remove();
    }));

    it('takes the reader back to the question', fakeAsync(() => {
      const rendered = create();
      rendered.set('lit', 'q1');
      cardLeaves(rendered);
      const card = rendered.host.querySelector<HTMLElement>('.cq-card')!;
      const scrolled = spyOn(card, 'scrollIntoView');
      press(buttonNamed(strip(rendered.host) as HTMLElement, 'Към въпроса'), rendered);
      expect(scrolled).toHaveBeenCalled();
      rendered.fixture.destroy();
    }));

    it('lies under an open side panel, and on a wide screen stops at its edge', fakeAsync(() => {
      const panel = document.createElement('div');
      panel.className = 'detail-panel open';
      document.body.append(panel);
      const rendered = create();
      document.body.append(rendered.host);
      rendered.set('lit', 'q1');
      cardLeaves(rendered);
      const shown = strip(rendered.host) as HTMLElement;
      expect(Number(getComputedStyle(shown).zIndex)).toBeLessThan(Number(getComputedStyle(panel).zIndex));
      /* The test's window is the width it is: each width has its own answer. */
      const wide = window.innerWidth >= 1000;
      expect(getComputedStyle(shown).right !== '0px')
        .withContext(`${window.innerWidth}px wide`)
        .toBe(wide);
      panel.remove();
      expect(getComputedStyle(shown).right).toBe('0px');
      rendered.fixture.destroy();
      rendered.host.remove();
    }));

    it('stops watching the card when the section goes', fakeAsync(() => {
      const rendered = create();
      expect(observers.some((observer) => !observer.disconnected)).toBeTrue();
      rendered.fixture.destroy();
      expect(observers.every((observer) => observer.disconnected)).toBeTrue();
    }));
  });
});
