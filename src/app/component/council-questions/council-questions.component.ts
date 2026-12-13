import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  NgZone,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TipDirective } from '../../directives/tip.directive';
import { type SourceRef, sourceRefs } from '../../services/highlights';
import { type CardTarget, type CouncilQuestion, type QuestionPart, isLink, questionOf } from '../../services/council-questions';

/** How long a question stays before the next takes its place, while the reader has pressed nothing. */
export const ROTATE_MS = 8000;

/* Keys that move the caret in a field: there the arrows are the field's. */
const TEXT_FIELDS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/* The section „Познаваш ли СОС“ on the council's page: a card with one
   question at a time, the answer under it once asked for, and, while that
   answer lights the charts and the card is scrolled away, a strip at the top
   of the window that says what is lit and how to let it go.

   The component only shows: which question or clause is lit is the page's
   (`lit`), which it hears of through `litChange` and hands to the charts.

   The questions turn by themselves, to show there is more than one, but only
   until the reader does anything in the section: from the first press on,
   the order is theirs. They hold still while the pointer or the focus is in
   the section (the reader is reading), while the tab is hidden or the card is
   scrolled out of sight (nobody is), while something is lit (the charts speak
   of the question shown), and never start under `prefers-reduced-motion`. A
   turn moves nothing on the page: the card keeps the height of the tallest
   question (see the template). All of that is the browser's: on the
   server, where the page is prerendered, nothing is started, and the first
   question is what the saved HTML holds. */
@Component({
  selector: 'app-council-questions',
  templateUrl: './council-questions.component.html',
  styleUrl: './council-questions.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, TipDirective],
  host: {
    '(pointerenter)': 'pointerInside.set(true)',
    '(pointerleave)': 'pointerInside.set(false)',
    '(focusin)': 'focusInside.set(true)',
    '(focusout)': 'leaveFocus($event)',
    '(click)': 'pressed.set(true)',
    '(keydown)': 'onKey($event)',
  },
})
export class CouncilQuestionsComponent {
  readonly questions = input<readonly CouncilQuestion[]>([]);
  /** The id lit, a question's or a clause's; null for none. */
  readonly lit = input<string | null>(null);
  /** Whether a chart has a bar lit, which the way down to the charts needs. */
  readonly canReveal = input(false);
  readonly litChange = output<string | null>();
  /** Take the reader to what is lit in the charts. */
  readonly reveal = output<void>();
  /** Open the card of a chair's or a vice-chair's post. */
  readonly card = output<CardTarget>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  private readonly cardBox = viewChild<ElementRef<HTMLElement>>('card');
  private readonly answerBox = viewChild<ElementRef<HTMLElement>>('answer');
  private readonly toggle = viewChild<ElementRef<HTMLButtonElement>>('toggle');
  private readonly stripBox = viewChild<ElementRef<HTMLElement>>('strip');

  private readonly index = signal(0);
  /** Pressed anything in the section: the questions turn by themselves no more. */
  protected readonly pressed = signal(false);
  protected readonly pointerInside = signal(false);
  protected readonly focusInside = signal(false);
  /* Set in the browser only, after the first render. */
  private readonly browser = signal(false);
  private readonly reducedMotion = signal(false);
  private readonly tabHidden = signal(false);
  private readonly cardInView = signal(true);
  /** Moved from the first question at least once: from then on a question comes in with the transition. */
  protected readonly turned = signal(false);
  /** What a screen reader is told of a change the reader made; a change by itself says nothing. */
  protected readonly announcement = signal('');

  protected readonly count = computed(() => this.questions().length);
  protected readonly position = computed(() => Math.min(this.index(), Math.max(this.count() - 1, 0)));
  protected readonly shown = computed<CouncilQuestion | null>(() => this.questions()[this.position()] ?? null);
  /* A list of the one question shown, so that its block is made anew on a
     change and comes in with the transition. */
  protected readonly shownList = computed(() => {
    const shown = this.shown();
    return shown ? [shown] : [];
  });
  /** The question whose answer is lit, whichever is shown. */
  protected readonly litQuestion = computed(() => questionOf(this.questions(), this.lit()));
  /** The answer is out while the question shown, or a clause of it, is lit. */
  protected readonly open = computed(() => {
    const shown = this.shown();
    return shown !== null && this.litQuestion() === shown;
  });
  protected readonly stripShown = computed(() => this.litQuestion() !== null && !this.cardInView());

  /* Each question's sources as its chips and its linked clauses take them. */
  private readonly refs = computed(() => new Map(this.questions().map((question) => [question.id, sourceRefs(question.sources)])));

  private readonly rotates = computed(
    () =>
      this.browser() &&
      !this.reducedMotion() &&
      !this.pressed() &&
      this.lit() === null &&
      this.count() > 1 &&
      !this.pointerInside() &&
      !this.focusInside() &&
      !this.tabHidden() &&
      this.cardInView()
  );

  protected readonly isLink = isLink;

  constructor() {
    const destroyRef = inject(DestroyRef);

    /* The next question, ROTATE_MS after this one came or after the last
       pause ended. The timer goes with the effect's run, so any pause or a
       press clears it. It runs outside Angular's zone: a timer always
       pending in it keeps the app from ever being stable, and hydration,
       which waits for that, gives up with a warning (NG0506). The turn
       itself comes back into the zone, to be drawn. */
    const zone = inject(NgZone);
    effect((onCleanup) => {
      if (!this.rotates()) return;
      this.index();
      const timer = zone.runOutsideAngular(() => setTimeout(() => zone.run(() => this.turn(1, false)), ROTATE_MS));
      onCleanup(() => clearTimeout(timer));
    });

    /* A question lit from elsewhere is the one shown. Only on a change of what
       is lit: a press on an arrow while the old question is still lit must not
       be undone before the page lets it go. */
    effect(() => {
      const lit = questionOf(this.questions(), this.lit());
      if (lit) untracked(() => this.index.set(this.questions().indexOf(lit)));
    });

    /* Whether the card is on the screen, for the strip and the rotation. The
       card comes and goes with the questions, so the observer follows it. */
    effect((onCleanup) => {
      const card = this.cardBox()?.nativeElement;
      if (!this.browser() || !card) return;
      const observer = new IntersectionObserver((entries) => this.cardInView.set(entries[entries.length - 1].isIntersecting));
      observer.observe(card);
      onCleanup(() => observer.disconnect());
    });

    afterNextRender(() => {
      const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onMotion = () => this.reducedMotion.set(motion.matches);
      const onVisibility = () => this.tabHidden.set(this.document.hidden);
      onMotion();
      onVisibility();
      motion.addEventListener('change', onMotion);
      this.document.addEventListener('visibilitychange', onVisibility);
      destroyRef.onDestroy(() => {
        motion.removeEventListener('change', onMotion);
        this.document.removeEventListener('visibilitychange', onVisibility);
      });
      this.browser.set(true);
    });
  }

  /** The question `delta` away, round the ends; by the reader, it lets go of what is lit and is announced. */
  protected turn(delta: number, byReader = true): void {
    const count = this.count();
    if (count < 2) return;
    if (byReader) {
      this.pressed.set(true);
      if (this.lit() !== null) this.litChange.emit(null);
      /* The answer goes with the question, and the strip with what is lit: a
         focus in either would fall to the page, out of the section, where the
         arrow keys no longer reach. It goes to the card's button, without
         scrolling the page to it from the strip. */
      const active = this.document.activeElement;
      if (this.answerBox()?.nativeElement.contains(active) || this.stripBox()?.nativeElement.contains(active)) {
        this.toggle()?.nativeElement.focus({ preventScroll: true });
      }
    }
    const next = (this.position() + delta + count) % count;
    this.index.set(next);
    this.turned.set(true);
    if (byReader) this.announcement.set(`Въпрос ${next + 1} от ${count}: ${this.questions()[next].question}`);
  }

  /** „Виж отговора“ lights the question; „Скрий“ lets it go. */
  protected toggleAnswer(question: CouncilQuestion): void {
    this.pressed.set(true);
    this.litChange.emit(this.open() ? null : question.id);
  }

  /* A clause that opens a card opens it, whatever else it names. One that
     lights its own part lights it and then takes the reader to it, once the
     page has handed it to the charts (after the next render); pressed again,
     it gives the whole question back. */
  protected pickPart(question: CouncilQuestion, part: QuestionPart): void {
    this.pressed.set(true);
    if (part.card) {
      this.card.emit(part.card);
      return;
    }
    if (!part.id) return;
    if (this.lit() === part.id) {
      this.litChange.emit(question.id);
      return;
    }
    this.litChange.emit(part.id);
    afterNextRender(() => this.reveal.emit(), { injector: this.injector });
  }

  /* The strip's ✕. The strip goes with what is lit, and a focus on its ✕
     would fall to the page: it goes to the card's button instead, where the
     reader can ask for the answer again, without scrolling the page to it. */
  protected releaseFromStrip(): void {
    this.litChange.emit(null);
    this.toggle()?.nativeElement.focus({ preventScroll: true });
  }

  /** Back from the strip to the card, the focus with it for the keyboard's sake. */
  protected toQuestion(): void {
    const card = this.cardBox()?.nativeElement;
    if (!card) return;
    card.scrollIntoView({ block: 'center', behavior: this.reducedMotion() ? 'auto' : 'smooth' });
    card.focus({ preventScroll: true });
  }

  /** The sources of a question left for its chips: those a clause links to already have the clause's words. */
  protected chipsOf(question: CouncilQuestion): SourceRef[] {
    const linked = new Set((question.parts ?? []).map((part) => part.source));
    return (this.refs().get(question.id) ?? []).filter(({ no }) => !linked.has(no));
  }

  /** The source a clause links to; null for a clause that links to none. */
  protected sourceOf(question: CouncilQuestion, { source }: QuestionPart): SourceRef | null {
    return source === undefined
      ? null
      : (this.refs()
          .get(question.id)
          ?.find(({ no }) => no === source) ?? null);
  }

  protected leaveFocus(event: FocusEvent): void {
    this.focusInside.set(this.host.contains(event.relatedTarget as Node | null));
  }

  /* ArrowLeft and ArrowRight from anywhere in the section but a text field,
     and with no modifier, which belongs to the browser (Alt+← is back). */
  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || this.count() < 2) return;
    if ((event.target as Element | null)?.closest?.(TEXT_FIELDS)) return;
    event.preventDefault();
    this.turn(event.key === 'ArrowRight' ? 1 : -1);
  }
}
