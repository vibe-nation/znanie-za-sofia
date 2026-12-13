import { LowerCasePipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { PATHS } from '../../site';
import { CouncilVote, Proposer, VoteSide, proposers, voteSides } from '../../services/council-vote';
import { GoverningBody, OWNER_HIGHLIGHT, ToplofikaciaGovernance, seatedNames } from '../../services/toplofikacia-governance';
import { TipDirective } from '../../directives/tip.directive';
import { chipRefs, Highlight, highlightText, holdsHighlight, partSource } from '../../services/highlights';
import { quoteTipHtml } from '../../services/quote-tip';
import { eventSlug } from '../../services/slugs';
import { civilDay, humanDateDiff } from '../../services/utils';

/* The band under the header that says who answers for „Топлофикация
   София“, in two parts that open apart, each by its title, one under the
   other: the chain from the voters to the executive director, with who sits
   at each link today (from roles.json, so it follows the data without an
   edit here) — open or shut as the page keeps it (`open`) — and under it the
   table of whom a given failure belongs to. With both shut the band is the
   two titles alone, and the chart keeps the rest. A press on the card of a
   board or of the director — or on its name in the table — lights on the
   chart the people the card shows, who sit there today, and no one else:
   not everyone who ever held the post, whose bars the row already shows,
   nor anyone lit before; a second press lets them go. A press on one
   portrait lights that person alone.

   The text is the site's own explanation, not data, which is why it lives
   in the template and not in public/data. The sources it rests on (`SOURCES`)
   stand after the sentence they bear out as numbered chips, counted through
   the card, each showing on hover the passage that bears it out
   (`SOURCES_OF`).

   A third part, the retrospective, lists the statements of
   public/data/highlights.json, each a button that lights on the chart what it
   speaks of; the page keeps which one is lit.

   The council's card ends in the vote that elected the supervisory board
   (public/data/supervisory-board-vote.json, read when the band first
   opens): the count by group, which is one button — a press opens, in a
   card under the chain, how every councillor voted. */
@Component({
  selector: 'app-toplofikacia-governance',
  templateUrl: './toplofikacia-governance.component.html',
  styleUrl: './toplofikacia-governance.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LowerCasePipe, NgTemplateOutlet, RouterLink, TipDirective],
})
export class ToplofikaciaGovernanceComponent {
  /** Who sits at each link today; empty links until the data has loaded. */
  readonly governance = input.required<ToplofikaciaGovernance>();
  /** The people lit on the chart — the page's picks, which light the portraits. */
  readonly picked = input<ReadonlySet<string>>(new Set());
  /** The card the page holds pressed, its people lit; null for none. */
  readonly pressedBody = input<GoverningBody | null>(null);
  /** A card pressed, or its name in the table: the page lights who sits there today, and no one else — or, pressed again, lets them go. */
  readonly bodyPicked = output<GoverningBody>();
  /** A portrait pressed: that one person, for the page to light alone. */
  readonly personPicked = output<string>();
  /** The event of the last arrests for embezzlement and money laundering, which the line under the table counts from; null for no line. */
  readonly lastCase = input<{ date: string; title: string } | null>(null);
  /** The statements of the retrospective (public/data/highlights.json), each a button that lights its bars and lines on the chart. */
  readonly highlights = input<readonly Highlight[]>([]);
  /** The id of the statement whose bars the page holds lit; null for none. */
  readonly litHighlight = input<string | null>(null);
  /** A statement pressed: the page lights its bars — or, pressed again, lets them go. */
  readonly highlightPicked = output<string>();
  /** Whether the chain is open; shut, only its title shows. */
  readonly open = input(false);
  /** The band's title pressed: the open state it asks for, for the page to keep. */
  readonly openChange = output<boolean>();
  /* The table of whom a failure belongs to, and the retrospective, the
     band's other two parts: kept by the page as the chain is, which
     remembers them across visits and writes them into the link. */
  /** Whether „Кой носи отговорност“ is shown at all: hidden for now at the owner's wish (December 2026), its markup and logic kept. */
  protected readonly showTable = false;
  readonly tableOpen = input(false);
  readonly tableOpenChange = output<boolean>();
  readonly retroOpen = input(false);
  readonly retroOpenChange = output<boolean>();

  protected readonly personPath = '/' + PATHS.person;
  /** The time from the last arrests to today — „19 години, 11 месеца, 26 дни“ — and the event's page; null without the event. */
  protected readonly sinceLastCase = computed(() => {
    const event = this.lastCase();
    if (!event) return null;
    return { span: humanDateDiff(event.date, civilDay(Date.now())), path: `/${PATHS.event}/${eventSlug(event)}` };
  });
  protected readonly sourcesOf = SOURCES_OF;
  /** Who sits on the council, on the council's own site. */
  protected readonly councillorsUrl = 'https://council.sofia.bg/web/guest/councilors2023-2027';

  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  private readonly voteCard = viewChild<ElementRef<HTMLElement>>('voteCard');
  private readonly tableBody = viewChild<ElementRef<HTMLElement>>('tableBody');
  private readonly retroBody = viewChild<ElementRef<HTMLElement>>('retroBody');
  /** The card of the vote, under the chain: shown by „Избор“, put away by a second press or its ✕. */
  protected readonly voteOpen = signal(false);
  /** The vote that elected the supervisory board, by side; null until read, or if it could not be. */
  protected readonly vote = signal<{ vote: CouncilVote; sides: VoteSide[]; proposers: Proposer[] } | null>(null);
  protected readonly voteFailed = signal(false);
  private voteRead: Promise<void> | null = null;

  constructor() {
    /* The council's card shows the count of the vote, so the vote is read
       as soon as the band is open — not before: a reader who never opens
       the band never downloads it. */
    effect(() => {
      if (this.open()) this.readVote();
    });
  }

  /** Reads the vote once; after a failure the next call tries again. */
  private readVote(): void {
    if (!this.voteRead) this.voteFailed.set(false);
    this.voteRead ??= firstValueFrom(this.http.get<CouncilVote>('data/supervisory-board-vote.json')).then(
      (vote) => this.vote.set({ vote, sides: voteSides(vote), proposers: proposers(vote) }),
      () => {
        /* Let a later press try again: the file may have been missed for a
           dropped connection, not because it is gone. */
        this.voteFailed.set(true);
        this.voteRead = null;
      }
    );
  }

  /** Shows the card of the vote under the chain, or puts it away. */
  protected toggleVote(): void {
    this.voteOpen.update((open) => !open);
    if (!this.voteOpen()) return;
    this.readVote();
    /* On a phone the card opens four cards below the press: bring it into
       view once it is drawn. `nearest` leaves a desktop page, where it is
       in view already, where it was. */
    setTimeout(() => this.voteCard()?.nativeElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }

  /**
   * From a statement of the retrospective to the vote it speaks of: opens the
   * band's chain if it is shut and the card of the vote under it, then brings
   * that card into view — above the statement, so out of sight as a rule.
   */
  protected showVote(): void {
    if (!this.open()) this.openChange.emit(true);
    this.voteOpen.set(true);
    this.readVote();
    afterNextRender(() => this.voteCard()?.nativeElement.scrollIntoView({ block: 'start', behavior: 'smooth' }), { injector: this.injector });
  }

  /** Shows the table of whom a failure belongs to, or puts it away. */
  protected toggleTable(): void {
    const open = !this.tableOpen();
    this.tableOpenChange.emit(open);
    if (!open) return;
    /* Under an open chain the table is drawn below the cards, off the
       screen, and the press would seem to do nothing: bring it into view
       once it is drawn. After the render, not after a `setTimeout`: the app
       coalesces events, so the table is drawn on the next frame, later than
       a zero timeout fires. `nearest` leaves the page where it was when the
       table is in view already, as it is under a shut chain. */
    afterNextRender(() => this.tableBody()?.nativeElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), { injector: this.injector });
  }

  /** A statement's sources as the numbered chips after it, but for those its words link to. */
  protected readonly refsOf = chipRefs;
  /** A statement's words, whole, for its button's name. */
  protected readonly textOf = highlightText;
  /** The source a part of a statement links to; null for none. */
  protected readonly sourceOf = partSource;
  /** Whether the statement lit is this card's own or one of its parts: either way the card reads as picked. */
  protected readonly holds = holdsHighlight;

  /** Its heading pressed: shows the statements of the retrospective under it, or puts them away; brought into view as the table is. */
  protected toggleRetro(): void {
    const open = !this.retroOpen();
    this.retroOpenChange.emit(open);
    if (!open) return;
    afterNextRender(() => this.retroBody()?.nativeElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), { injector: this.injector });
  }

  /** An ISO day as the card writes it: „11 юли 2024 г.“. */
  protected longDate(iso: string): string {
    return LONG_DATE.format(new Date(`${iso}T12:00:00`));
  }

  protected isPicked(body: GoverningBody): boolean {
    return this.pressedBody() === body;
  }

  /** What a press on a card, or on its name in the table, will do. */
  protected pickTitle(body: GoverningBody): string {
    return this.isPicked(body) ? 'Отмени избора' : 'Покажи в графиката днешния състав';
  }

  /* A press that lights people on the chart sends the
     reader to the chart: the card of the vote, open between the chain and
     the table, is put away so the band shrinks back towards it. */
  protected pick(body: GoverningBody): void {
    if (!seatedNames(this.governance()[body]).length) return;
    this.voteOpen.set(false);
    this.bodyPicked.emit(body);
  }

  /** Whether the owner's row is lit — the council's card pressed. */
  protected readonly ownerLit = computed(() => this.litHighlight() === OWNER_HIGHLIGHT.id);

  /* The council's card: lights the owner's row as a statement lights its
     rows, through the page's one lit statement, so it gives way to a
     statement, a card or a bar as they give way to each other; a second
     press lets it go. */
  protected pickOwner(): void {
    this.voteOpen.set(false);
    this.highlightPicked.emit(OWNER_HIGHLIGHT.id);
  }

  protected pickPerson(name: string): void {
    this.voteOpen.set(false);
    this.personPicked.emit(name);
  }

  /** A name as the portraits set it side by side: the given name, then the rest, each on a line of its own. */
  protected nameLines(name: string): [string, string] {
    const space = name.indexOf(' ');
    return space < 0 ? [name, ''] : [name.slice(0, space), name.slice(space + 1)];
  }
}

const LONG_DATE = new Intl.DateTimeFormat('bg-BG', { day: 'numeric', month: 'long', year: 'numeric' });

/** A document a claim of the band rests on: where it is, and what to call it in the tooltip. */
interface Source {
  href: string;
  label: string;
}

const AUDIT = 'data/toplofikacia-sofia/smetna-palata-odit-2022.pdf';

/* A page of the Сметна палата audit of the company for 2018–2020, opened at
   that page. The PDF's page numbers and the printed ones agree. */
function auditPage(page: number): Source {
  return { href: `${AUDIT}#page=${page}`, label: `Одит на Сметната палата на „Топлофикация София“ за 2018–2020 г., с. ${page}` };
}

const SOURCES = {
  /** The council exercises the rights of the sole owner. */
  owner: auditPage(9),
  /** The owner amends the statute. */
  statute: auditPage(13),
  /** The council elects the supervisory board after a competition; that board elects the management board. */
  boards: auditPage(14),
  /** The executive director: chosen by the management board, approved by the supervisory board, runs and represents the company. */
  director: auditPage(16),
  /** The annual report goes to the council; the boards report to it every quarter. */
  reports: auditPage(26),
  /** The council lets the supervisory board go and names another, its point 6 on page 6. */
  decision340: {
    href: 'data/toplofikacia-sofia/sos-reshenie-340-2024.pdf#page=6',
    label: 'Решение № 340 на Столичния общински съвет от 11 юли 2024 г.',
  },
} satisfies Record<string, Source>;

/**
 * A source behind one sentence, with the passage of it that bears the
 * sentence out: what the chip's tooltip shows, so the reader sees what the
 * document says without opening it. The same page backs several sentences
 * with different passages, so the passage belongs to the pair, not to the
 * source.
 *
 * The passages are the documents' own words. What is left out is marked
 * „[…]“; an abbreviation the document defines pages earlier (ЕСК, НС, УС) is
 * written out in square brackets, since the reader of a tooltip never saw
 * where it was defined.
 */
interface Cited {
  source: Source;
  quote: string;
}

const cite = (source: Source, quote: string): Cited => ({ source, quote });

/** A source as a sentence shows it: with its number in the card, and the tooltip of the passage it bears the sentence out with (built on hover). */
interface NumberedSource extends Source {
  no: number;
  tip: () => string;
}

/* Numbers a card's sources through its sentences, from one, in the order the
   sentences are given here — which is the order the card sets them in. */
function numbered<Sentence extends string>(sentences: Record<Sentence, Cited[]>): Record<Sentence, NumberedSource[]> {
  let no = 0;
  const entries = Object.entries<Cited[]>(sentences).map(([sentence, cited]) => [
    sentence,
    cited.map(({ source, quote }) => ({ ...source, tip: () => quoteTipHtml(quote, source.label), no: ++no })),
  ]);
  return Object.fromEntries(entries) as Record<Sentence, NumberedSource[]>;
}

/** The executive director in the audit, p. 16: chosen by the management board, approved by the supervisory board. */
const DIRECTOR_CHOSEN =
  '„Изпълнителен член (изпълнителен директор), на когото се възлага управлението и представителството на дружеството, се избира от състава на […] [Управителния съвет] с одобрение на [Надзорния съвет].“';

/* What stands after each sentence of a card: the sources that bear it out, each with its passage. */
const SOURCES_OF = {
  council: numbered({
    owner: [
      cite(
        SOURCES.owner,
        '„Едноличен собственик на капитала е Столична община. Правата на [едноличния собственик] се упражняват от Столичния общински съвет (СОС), който решава въпросите от компетентността на Общото събрание на акционерите […]“'
      ),
    ],
    boards: [
      cite(
        SOURCES.boards,
        '„Правомощие на [едноличния собственик] е да избира и освобождава членовете на […] [Надзорния съвет] […]. Управлението и контролът на общинските еднолични търговски дружества […] се възлага чрез сключване на договор за управление и контрол […] след провеждане на конкурсна процедура съгласно приета от СОС наредба.“'
      ),
    ],
    papers: [
      cite(SOURCES.statute, '„Като упражняващ правата на [едноличния собственик], в правомощията на СОС е да изменя и допълва устава на дружеството […]“'),
      cite(
        SOURCES.reports,
        '„Годишният отчет е елемент от годишния доклад за дейността, който се приема от СОС заедно с годишния финансов отчет (ГФО) на дружеството.“'
      ),
    ],
    dismissal: [
      cite(
        SOURCES.decision340,
        '„Освобождава Сашо Петров Чакалски, Милена Стайкова Ценова и Валентин Георгиев Терзийски като членове на Надзорния съвет на „Топлофикация-София“ ЕАД […], без да ги освобождава от отговорност.“'
      ),
    ],
  }),
  supervisory: numbered({
    elects: [
      cite(
        SOURCES.boards,
        '„Правомощие на [Надзорния съвет] е да избира и освобождава членовете на [Управителния съвет], като за решенията се съставя протокол.“'
      ),
      cite(SOURCES.director, DIRECTOR_CHOSEN),
    ],
    reports: [cite(SOURCES.reports, '„Органите за контрол на дружеството следва да представят на СОС тримесечни отчети за своята дейност.“')],
  }),
  management: numbered({ director: [cite(SOURCES.director, DIRECTOR_CHOSEN)] }),
  director: numbered({
    runs: [cite(SOURCES.director, '„Изпълнителен член (изпълнителен директор), на когото се възлага управлението и представителството на дружеството […]“')],
  }),
};
