import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { placeTip } from '../services/tooltip';

let nextTipId = 0;

/** Distance between the anchor and the bubble, in px. */
const GAP = 10;

/** A hover/focus tooltip in the app's own dress — the browser's `title` bubble
 *  waits a second before it shows, and looks like nothing else on the page.
 *
 *  `appTip` is either plain text, worn as the `.app-tip--text` bubble, or a
 *  function returning the html of a chart tooltip card, worn as the bare
 *  `.app-tip--card` shell — the chronicle's headlines show their event line's
 *  card this way. The function runs on show, so a long list of rows builds no
 *  html until one is hovered; its html is trusted, escaped by its renderer as
 *  the chart's own tooltips are.
 *
 *  The bubble is appended to `<body>`, so no scrolling container can clip it,
 *  placed with `placeTip` — the same maths the /sources portrait card uses —
 *  and removed again on leave, blur, any scroll, or when the host is
 *  destroyed. It wears the global `.app-tip` shell (styles.scss). */
@Directive({
  selector: '[appTip]',
  exportAs: 'appTip',
  host: {
    '(mouseenter)': 'show()',
    '(mouseleave)': 'hide()',
    '(focusin)': 'show()',
    '(focusout)': 'hide()',
  },
})
export class TipDirective {
  readonly appTip = input.required<string | (() => string)>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private tip: HTMLElement | null = null;
  private readonly onScroll = (): void => this.hide();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.hide());
  }

  show(): void {
    const content = this.appTip();
    const isCard = typeof content === 'function';
    const body = (isCard ? content() : content).trim();
    if (!body) return;
    this.hide();

    const tip = this.document.createElement('div');
    tip.className = `app-tip ${isCard ? 'app-tip--card' : 'app-tip--text'}`;
    tip.id = `app-tip-${++nextTipId}`;
    tip.setAttribute('role', 'tooltip');
    if (isCard) tip.innerHTML = body;
    else tip.textContent = body;
    this.document.body.appendChild(tip);

    /* Measure once mounted, then place: the width says how close to the
       viewport's edge the centre may sit, the height whether it fits above. */
    const { width, height } = tip.getBoundingClientRect();
    const anchor = this.host.nativeElement.getBoundingClientRect();
    const placed = placeTip(anchor, height + GAP, { gap: GAP, inset: width / 2 + 8 });
    tip.style.left = `${placed.left}px`;
    tip.style.top = `${placed.top}px`;
    tip.classList.toggle('app-tip--below', placed.below);

    this.host.nativeElement.setAttribute('aria-describedby', tip.id);
    this.tip = tip;
    /* Capture phase: the detail panel's body scrolls, not the window, and a
       scroll event does not bubble. */
    this.document.addEventListener('scroll', this.onScroll, true);
  }

  hide(): void {
    if (!this.tip) return;
    this.tip.remove();
    this.tip = null;
    this.host.nativeElement.removeAttribute('aria-describedby');
    this.document.removeEventListener('scroll', this.onScroll, true);
  }
}
