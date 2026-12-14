import { DestroyRef, type Signal, afterNextRender, inject, signal } from '@angular/core';

/* The teaser beside a name search (`.person-teaser` in styles.scss), as on
   the Prehod site: while nothing is picked and nothing typed, one example at
   a time, turning every few seconds, where the picks will go; a press picks
   it, as the list would. */

/** How long each example stays. */
export const TEASER_INTERVAL_MS = 3500;

/** `items` in a random order: each visit starts on another example. */
export function shuffled<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The turn the teaser is on, counting up every `TEASER_INTERVAL_MS` once the
 * browser has drawn the page; on the server it stays at 0. A hidden tab skips
 * the turns, and so does a pointer resting on the teaser (`button`), asked of
 * the browser at each turn rather than kept from mouseenter and mouseleave:
 * the button goes away under a resting pointer when a press picks it, and the
 * leave never comes. A touch screen keeps `:hover` on the last element tapped,
 * so it holds nothing there. Call it in a field initializer.
 */
export function teaserTurn(button: () => HTMLElement | undefined): Signal<number> {
  const turn = signal(0);
  const destroyRef = inject(DestroyRef);
  afterNextRender(() => {
    const timer = setInterval(() => {
      const el = button();
      const hovered = !!el && matchMedia('(hover: hover)').matches && el.matches(':hover');
      if (document.hidden || hovered) return;
      turn.update((i) => i + 1);
    }, TEASER_INTERVAL_MS);
    destroyRef.onDestroy(() => clearInterval(timer));
  });
  return turn.asReadonly();
}
