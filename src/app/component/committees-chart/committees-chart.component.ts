import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { ECElementEvent, EChartsType } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { catchError, of } from 'rxjs';
import { ChartZoomNoteComponent } from '../chart-zoom-note/chart-zoom-note.component';
import { FoldTextComponent } from '../fold-text/fold-text.component';
import { HoverDimSwitchComponent } from '../hover-dim-switch/hover-dim-switch.component';
import { TipDirective } from '../../directives/tip.directive';
import { DataService } from '../../services/data.service';
import { HoverDim } from '../../services/hover-dim';
import { sourceRefs } from '../../services/highlights';
import { textTipHtml } from '../../services/text-tip';
import { type PersonPhoto, councillorPhoto, indexPeople, initialsOf } from '../../services/person-photo';
import { type CommitteeWork, committeeWork, moneyLabel, monthLabel, shareLabel } from '../../services/chart/committee-work';
import {
  type CommitteeChip,
  type CommitteesData,
  type CommitteesRow,
  type CurrentChair,
  type MayorRole,
  POSTS_SERIES_ID,
  committeePostRows,
  type ChairShare,
  chairTenures,
  committeeChips,
  committeesChart,
  committeesLayout,
  currentChairs,
  memberStretches,
  postStretches,
  shortDuration,
  withPartyOrder,
} from '../../services/chart/committees';
import type { DetailContent, GanttContent } from '../../services/chart/content';
import type { TimelineEvent } from '../../models';
import { memberCommittees, postMatcher } from '../../services/chart/question-lights';
import type { CardTarget, QuestionLights } from '../../services/council-questions';
import type { CouncillorsData, ZoomWindow } from '../../services/chart/councillors';
import { type DayWindow, zoomedDays } from '../../services/chart/zoom-window';
import { SIDE_PX } from '../../services/chart/councillors-layout';
import { escapeHtml, timeRangeLabel } from '../../services/chart/series';
import { type RelatedTenureRow, needsDarkText } from '../../services/chart/utils';
import { durationParts, fullDuration } from '../../services/utils';

/* Narrower than this the committees' names go over their bars. The chart's
   own width, not the window's: the open card takes part of the page. */
const NARROW_PX = 640;

/* The longest money note that is kept on one line in the work's table. */
const SHORT_NOTE = 45;

/* A chair's or a vice-chair's bar, as its tooltip reads it: the card's content and the bar's colour. */
interface PostBar {
  content: GanttContent;
  itemStyle?: { color: string };
}

/* What a press may land on without letting go of the pressed group or card:
   the controls that work beside the chart, the card of a pressed bar, and the
   questions of „Познаваш ли СОС“ with their strip, whose lights take over
   from the group and the card without erasing them. The click that lights a
   question reaches this chart before the question does, so it has to be told
   apart by where it lands. */
const KEEPS_FOCUS =
  '.committees-card, .committees-legend button, .committees-all, .hover-dim-switch, .committees-canvas, .committees-name, .committees-tenures button, .committees-work a, .committees-work-person, .detail-panel, app-council-questions';

/* What a group's share says under the mouse, as a card: the group and the
   committee, the time in full, then a line a chair with the years and the time
   of each. Of all the committees together, a line a committee the group
   chaired: their years added up („172 години“) are nobody's time. The html is
   outside Angular's style scoping, so it is dressed inline, as the chart's
   own tooltips are. */
interface ShareTip {
  color: string;
  name: string;
  /** Under the group's name: the committee. */
  of: string;
  /** The figure the card is for. */
  figure: string;
  rows: { name: string; note?: string; time: string }[];
}

function shareTipHtml({ color, name, of, figure, rows }: ShareTip): string {
  const lines = rows
    .map(
      (row) =>
        `<tr><td style="padding:3px 14px 3px 0;color:#1f2937;">${escapeHtml(row.name)}</td>` +
        `<td style="padding:3px 14px 3px 0;color:#6b7280;white-space:nowrap;">${escapeHtml(row.note ?? '')}</td>` +
        `<td style="padding:3px 0;color:#1f2937;font-weight:600;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;">${escapeHtml(row.time)}</td></tr>`
    )
    .join('');
  return `<div style="padding:12px 14px;max-width:24rem;font-size:13px;line-height:1.35;">
      <div style="display:flex;align-items:center;gap:7px;font-size:14px;font-weight:700;color:#0f1115;"><span style="flex:0 0 auto;width:10px;height:10px;border-radius:2px;background:${escapeHtml(color)};"></span>${escapeHtml(name)}</div>
      <div style="margin-top:2px;color:#6b7280;">${escapeHtml(of)}</div>
      <div style="margin-top:8px;font-size:17px;font-weight:800;letter-spacing:-0.01em;color:#0f1115;">${escapeHtml(figure)}</div>
      ${lines ? `<table style="margin-top:8px;padding-top:6px;border-top:1px solid #e5e7eb;border-collapse:separate;border-spacing:0;width:100%;">${lines}</table>` : ''}
    </div>`;
}

/* What a group of the legend says under the mouse, as a card: the group, then
   a line a post, each count in the box it has in the legend, so the card says
   which box is which. Dressed inline, as the share's card is. */
function chipTipHtml({ color, name, chairs, vices, dark }: CommitteeChip & { dark: boolean }): string {
  const box =
    'box-sizing:border-box;min-width:26px;height:21px;padding:0 5px;border-radius:3px;font-size:13px;line-height:21px;text-align:center;font-variant-numeric:tabular-nums;';
  const group = escapeHtml(color);
  const chairBox = chairs
    ? `background:${group};font-weight:700;color:${dark ? '#1e293b' : '#fff'};`
    : `box-shadow:inset 0 0 0 1.5px ${group};font-weight:600;color:#6b7280;`;
  const viceBox = `background:color-mix(in srgb, ${group} 18%, #fff);font-weight:600;color:${vices ? '#1f2937' : '#9ca3af'};`;
  const line = (style: string, count: number, one: string, many: string) =>
    `<div style="display:flex;align-items:center;gap:8px;margin-top:5px;color:#1f2937;"><span style="${box}${style}">${count}</span>${count === 1 ? one : many}</div>`;
  return `<div style="padding:11px 14px 12px;font-size:14px;line-height:1.35;">
      <div style="margin-bottom:8px;font-weight:700;color:#0f1115;">${escapeHtml(name)}</div>
      ${line(chairBox, chairs, 'председател', 'председатели')}
      ${line(viceBox, vices, 'зам.-председател', 'зам.-председатели')}
    </div>`;
}

/* A post's bar by committee, role and person. */
const barKey = ({ committee, role, fullName }: { committee: string; role: string; fullName: string }) => `${committee}|${role}|${fullName}`;

/* A share's bar, in per cent of its track: one of a report or two
   keeps a sliver, and none has no bar. */
function barWidth(share: number): number {
  return share ? Math.max(1.5, share * 100) : 0;
}

/* The years of a chair's spell; one who came and went within a year has that year alone. */
function spellYears({ from, to, ongoing }: ChairShare['spells'][number]): string {
  const year = (time: number) => new Date(time).getUTCFullYear();
  return ongoing ? `${year(from)} – днес` : year(from) === year(to) ? `${year(from)}` : `${year(from)} – ${year(to)}`;
}

/* The second chart of /obshtinski-savetnitsi: which group had the chair and
   the vice-chairs of each standing committee of the municipal council, under
   the mayors of those years; a press on a committee's name opens its members.
   The posts are public/data/committees.json; the
   groups, councillors.json; the mayors, roles.json. */
@Component({
  selector: 'app-committees-chart',
  templateUrl: './committees-chart.component.html',
  styleUrl: './committees-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChartZoomNoteComponent, FoldTextComponent, HoverDimSwitchComponent, NgxEchartsDirective, TipDirective],
  host: { '(document:pointerdown)': 'onPagePress($event)', '(document:click)': 'onPageClick($event)' },
})
export class CommitteesChartComponent {
  /** Portraits, so a councillor with a photo gets it in the tooltip and card. */
  readonly people = input<readonly PersonPhoto[]>([]);
  /** The id of the bar whose card the page has open, here or in the
      councillors' chart: its person's bars stay lit and the rest are dimmed
      until the card closes. */
  readonly selected = input<string | null>(null);
  /** A pressed bar's content, or the expected elections' line's, for the
      page's detail card. */
  readonly picked = output<DetailContent>();
  /** The local elections events.json expects, dashed lines past today. */
  readonly elections = input<readonly TimelineEvent[]>([]);
  /** What the question of „Познаваш ли СОС“ shown on the page lights. While
      it holds any bar here, its posts alone stay lit, over the pressed group,
      the open card's person and the pressed committee, none of which it
      clears, and the committees of the members it lights are shown open. */
  readonly question = input<QuestionLights | null>(null);
  /** A group or a committee's card pressed while the question lights this
      chart: the reader takes over, and the page lets the question go. */
  readonly released = output<void>();
  /** The years the chart opens on, kept by the page from a link or the
      reader's last visit; its own opening window without them. Read when the
      chart is first drawn and when it turns narrow or wide, as the window
      it would open on then. */
  readonly zoom = input<DayWindow | null>(null);
  /** The years in view, once the reader has moved them, for the page to keep. */
  readonly zoomed = output<DayWindow>();

  protected readonly SIDE_PX = SIDE_PX;
  /** What the headings of the work's table say under the mouse. */
  protected readonly WORK_TIPS = {
    lead: () =>
      textTipHtml('Доклади', [
        'По колко доклада комисията е била водеща, тоест основната работа по тях е нейна.',
        'Докладът е предложение за решение, което съветът гласува.',
      ]),
    leadShare: () => textTipHtml('Дял', ['Каква част от всички доклади е водила комисията.', 'Пълната лента е 100%.']),
    opinions: () =>
      textTipHtml('Становища по чужди доклади', [
        'По колко доклада комисията е дала мнение, без да е водеща.',
        'Основната работа по тях е на друга комисия, а тази казва дали ги подкрепя.',
      ]),
    opinionShare: () =>
      textTipHtml('Дял', [
        'По каква част от всички доклади комисията е дала мнение, без да е водеща.',
        'По един доклад може да се произнесат няколко комисии, затова дяловете в колоната заедно надхвърлят 100%.',
      ]),
    money: () =>
      textTipHtml('Пари в ресора', ['Колко предвижда бюджетът на общината за областта, с която комисията се занимава.', 'Самата комисия не харчи тези пари.']),
  };

  private readonly dataService = inject(DataService);
  private readonly file = toSignal(this.dataService.getData<CommitteesData>('committees.json').pipe(catchError(() => of(null))), { initialValue: null });
  private readonly council = toSignal(this.dataService.getData<CouncillorsData>('councillors.json').pipe(catchError(() => of(null))), {
    initialValue: null,
  });
  /** The file, its committees by the party of who chairs each today: the order of the cards and of the chart's rows. */
  private readonly data = computed(() => {
    const file = this.file();
    const council = this.council();
    return file && council ? withPartyOrder(file, council) : file;
  });
  /** What the committees did with the council's reports; without the file the table is not there. */
  private readonly workFile = toSignal(this.dataService.getData<CommitteeWork>('committee-work.json').pipe(catchError(() => of(null))), {
    initialValue: null,
  });
  /** The timeline's offices, for the mayors' row; without them the chart has none. */
  private readonly roles = toSignal(this.dataService.getData<MayorRole[]>('roles.json').pipe(catchError(() => of(null))), { initialValue: null });

  /* What the question lights here, and the stretches it holds: a question
     that names nothing in this chart leaves it as it is, and is not let go by
     what the reader does in it. The members count, though their committee is
     shut: the question opens it. */
  private readonly matcher = computed(() => postMatcher(this.question()));
  private readonly litStretches = computed(() => {
    const matcher = this.matcher();
    const data = this.data();
    const council = this.council();
    if (!matcher || !data || !council) return [];
    return [...postStretches(data, council), ...memberStretches(data, council)].filter(matcher);
  });
  /** Whether the question lights any bar of this chart. */
  readonly hasLit = computed(() => this.litStretches().length > 0);

  /** The group whose bars stay lit, the rest faded; `null` shows all. */
  readonly focus = signal<string | null>(null);
  protected readonly narrow = signal(false);

  protected readonly chips = computed(() => {
    const data = this.data();
    const council = this.council();
    if (!data || !council) return [];
    /* `dark`: the count of the chairs stands on the group's colour, as a name
       on a bar of the chart does, and is dark on the pale ones. */
    return committeeChips(data, council).map((chip) => {
      const dressed = { ...chip, dark: needsDarkText(chip.color, 1) };
      return { ...dressed, tip: () => chipTipHtml(dressed) };
    });
  });

  /** The cards over the chart: what each committee does and who chairs it today. */
  protected readonly cards = computed(() => {
    const data = this.data();
    const council = this.council();
    if (!data || !council) return [];
    const chairs = currentChairs(data, council);
    const photos = indexPeople(this.people());
    const cards = data.committees.flatMap(({ id, label, about }) =>
      about ? [{ id, label, text: about.text, refs: sourceRefs(about.sources), chair: chairs.get(id) }] : []
    );
    return cards.map((card) => ({
      ...card,
      photo: card.chair && councillorPhoto(photos, card.chair),
      /* Built when shown, and here rather than in the template, where each
         check would make another function of it. */
      tip: () => this.chairTip(card.id, card.chair),
    }));
  });

  /** Last: how long each group held the chair of each committee,
      all of them together first. A bar a row, a part a group, as wide as its
      share of the row's time; the same groups written out under it. */
  protected readonly tenures = computed(() => {
    const data = this.data();
    const council = this.council();
    if (!data || !council) return { rows: [] };
    const all = chairTenures(data, council);
    return {
      rows: all.map(({ id, label, shares }) => ({
        id,
        label,
        shares: shares.map((share) => {
          const base = { id: share.id, name: share.name, color: share.color, days: share.days };
          if (id === null) {
            const percent = share.share < 0.005 ? 'под 1%' : `${Math.round(share.share * 100)}%`;
            const rows = all.flatMap((row) => {
              const own = row.id === null ? undefined : row.shares.find((s) => s.id === share.id);
              return own ? [{ name: row.label, time: shortDuration(own.duration) }] : [];
            });
            const tip: ShareTip = { ...base, of: label, figure: `${percent} от времето`, rows };
            return { ...base, text: percent, label: `${share.name}: ${percent} от времето на всички комисии`, tip: () => shareTipHtml(tip) };
          }
          const rows = share.spells.map((spell) => ({ name: spell.name, note: spellYears(spell), time: shortDuration(durationParts(spell.from, spell.to)) }));
          const tip: ShareTip = { ...base, of: label, figure: fullDuration(share.duration), rows };
          const chairs = rows.map((row) => `${row.name} ${row.note}`).join(', ');
          return {
            ...base,
            text: shortDuration(share.duration),
            label: `${share.name}: ${fullDuration(share.duration)} – ${chairs}`,
            tip: () => shareTipHtml(tip),
          };
        }),
      })),
    };
  });

  /** Under the section's heading: what the committees are for, then what a
      chair does and what a vice-chair, a paragraph each. */
  protected readonly notes = computed(() => {
    const file = this.workFile();
    return [file?.about ?? [], file?.posts ?? []].flat();
  });

  /** Under the chart: how many of the council's reports each committee led
      and gave an opinion on, the money of its field, and who chairs it today.
      Both shares are of all the reports, and so are their bars. */
  protected readonly work = computed(() => {
    const data = this.data();
    const council = this.council();
    const file = this.workFile();
    if (!data || !council || !file) return null;
    const photos = indexPeople(this.people());
    const rows = committeeWork(data, council, file);
    return {
      asOf: monthLabel(file.asOf),
      protocols: file.protocols,
      year: file.money?.year,
      rows: rows.map(({ id, label, lead, leadShare, opinions, opinionShare, money, chair }) => ({
        id,
        label,
        lead,
        leadBar: barWidth(leadShare),
        leadShare: shareLabel(leadShare),
        opinions,
        opinionBar: barWidth(opinionShare),
        opinionShare: shareLabel(opinionShare),
        money: money && {
          text: moneyLabel(money.amount),
          note: money.note,
          /* A note of a few words stays on one line; a long one wraps. */
          short: money.note.length <= SHORT_NOTE,
          refs: sourceRefs(money.sources),
        },
        /* The portrait, or the initials where there is none; under the
           mouse, the tooltip of their bar, as on the cards over the chart. */
        chair: chair && { ...chair, photo: councillorPhoto(photos, chair), initials: initialsOf(chair.name), tip: () => this.chairTip(id, chair) },
      })),
    };
  });

  /** The committees whose members are shown, by id. */
  readonly open = signal<ReadonlySet<string>>(new Set());

  /** The committees whose members the question shows. */
  private readonly litOpen = computed(() => (this.hasLit() ? memberCommittees(this.question()) : []));

  /* Those the reader opened, and while the question lights the chart those of
     the members it lights, as a press on their cards would: `open` is left as
     the reader set it, and is all there is once the question is let go. */
  protected readonly shownOpen = computed<ReadonlySet<string>>(() => {
    const open = this.open();
    const lit = this.litOpen();
    return lit.every((id) => open.has(id)) ? open : new Set([...open, ...lit]);
  });

  /** The committee whose card is pressed, by id: its bars stay lit and the rest are dimmed. */
  protected readonly pickedCard = signal<string | null>(null);

  /** The row whose name is under the mouse: its bars stay, the rest dim. A
      person's own bars do the same under the pointer, within the chart. */
  protected readonly hoveredRow = signal<number | null>(null);

  /** Whether the hover dims the rest: the switch on the line of the members' button. */
  protected readonly hoverDim = inject(HoverDim).on;

  /** The rows and the chart's height: the names are written over the canvas. */
  protected readonly layout = computed(() => {
    const data = this.data();
    const council = this.council();
    return data && council ? committeesLayout(data, council, { narrow: this.narrow(), roles: this.roles(), open: this.shownOpen() }) : { rows: [], height: 0 };
  });

  /** Every committee that has members is open. */
  protected readonly allOpen = computed(() => {
    const open = this.open();
    return this.layout().rows.every((row) => !row.id || !row.members || open.has(row.id));
  });

  private readonly canvas = viewChild<ElementRef<HTMLElement>>('canvas');
  private chart: EChartsType | null = null;
  /* The years in view when the options were last rebuilt, and whether the
     chart was narrow then: the two open on different years. Not a signal: a
     drag of the slider must not rebuild the options. */
  private window: ZoomWindow | DayWindow | null = null;
  private windowNarrow = false;
  private readonly zoomTimer = zoomedDays(inject(DestroyRef), (days) => this.zoomed.emit(days));

  protected readonly options = computed(() => {
    const data = this.data();
    const council = this.council();
    if (!data || !council) return null;
    const narrow = this.narrow();
    /* The window is widened to the question's bars by the builder, on top of
       the one read off the chart: the next rebuild reads the widened one
       back, so it stays. */
    this.keepWindow();
    /* The years the page keeps stand for those the reader chose, on a
       phone or not: a chart turned narrow or wide opens on them, and only
       without them on its own. */
    if (this.windowNarrow !== narrow || (!this.chart && this.window === null)) this.window = untracked(() => this.zoom());
    this.windowNarrow = narrow;
    return committeesChart(data, council, {
      people: this.people(),
      focus: this.focus(),
      window: this.window,
      narrow,
      roles: this.roles(),
      open: this.shownOpen(),
      selected: this.selected(),
      committee: this.pickedCard(),
      hoverDim: this.hoverDim(),
      question: this.matcher(),
      elections: this.elections(),
    });
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(() => this.narrow.set(host.clientWidth < NARROW_PX));
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /* A group of the legend in words, for who does not see its card. */
  protected labelOf(chip: CommitteeChip): string {
    return `${chip.name}: председатели – ${chip.chairs}, зам.-председатели – ${chip.vices}`;
  }

  protected toggle(id: string): void {
    if (this.hasLit()) this.released.emit();
    this.focus.update((current) => (current === id ? null : id));
  }

  /* The mouse alone: after a tap there is no leaving the name, and the rest
     would stay dim. */
  protected hoverRow(event: PointerEvent, row: number): void {
    if (event.pointerType !== 'mouse') return;
    const series = this.options()?.series.find((s: { id: string }) => s.id === POSTS_SERIES_ID);
    const dataIndex = series?.data.findIndex((item: { row?: number }) => item.row === row) ?? -1;
    if (dataIndex < 0) return;
    this.hoveredRow.set(row);
    /* A moment later: coming off the canvas, the mouse is yet to tell it so,
       and the chart then lights all its bars. */
    setTimeout(() => {
      if (this.hoveredRow() === row) this.chart?.dispatchAction({ type: 'highlight', seriesId: POSTS_SERIES_ID, dataIndex });
    });
  }

  protected leaveRow(): void {
    this.hoveredRow.set(null);
    this.chart?.dispatchAction({ type: 'downplay', seriesId: POSTS_SERIES_ID });
  }

  protected toggleMembers(id: string): void {
    this.leaveRow();
    /* A committee the question holds open is shut by letting the question go,
       as the reader means: a press that only took it out of `open` would
       change nothing they can see. It ends shut, whoever opened it first. */
    if (this.litOpen().includes(id)) {
      this.released.emit();
      this.open.update((open) => {
        const next = new Set(open);
        next.delete(id);
        return next;
      });
      this.dropShutCard();
      return;
    }
    this.open.update((open) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      return next;
    });
    this.dropShutCard();
  }

  /* A card whose members were shut from the chart is no longer pressed. */
  private dropShutCard(): void {
    const id = this.pickedCard();
    if (id && !this.open().has(id)) this.pickedCard.set(null);
  }

  /* A press on a card opens the committee's members in the chart and dims the
     other committees; a press on another moves to it, and a second one on the
     same puts the chart back. */
  protected pickCard(id: string): void {
    if (this.hasLit()) this.released.emit();
    const was = this.pickedCard();
    this.leaveRow();
    this.open.update((open) => {
      const next = new Set(open);
      if (was) next.delete(was);
      if (was !== id) next.add(id);
      return next;
    });
    this.pickedCard.set(was === id ? null : id);
  }

  /** A card fades while a group is pressed that does not chair its committee
      today: an independent is of the independents, as in the chart, and not of
      the list they were elected on. Not while a question lights the chart,
      which the group no longer does. */
  protected isCardDim(chair: CurrentChair | undefined): boolean {
    return !this.hasLit() && this.focus() !== null && chair?.bodies[0].id !== this.focus();
  }

  /** The row's name fades while another's is under the mouse, where the hover
      dims, or another's card is pressed, while no question lights the chart. */
  protected isDim({ id, row }: CommitteesRow): boolean {
    const hovered = this.hoverDim() ? this.hoveredRow() : null;
    if (hovered !== null) return hovered !== row;
    return !this.hasLit() && this.pickedCard() !== null && this.pickedCard() !== id;
  }

  protected toggleAll(): void {
    const all = this.layout().rows.flatMap((row) => (row.id && row.members ? [row.id] : []));
    this.open.set(new Set(this.allOpen() ? [] : all));
    this.dropShutCard();
  }

  /* The bars of the chairs and the vice-chairs, by committee, role and
     person: of a post in two parts, or of two in two terms, the last. */
  private readonly postBars = computed(() => {
    const bars = new Map<string, PostBar>();
    const series = this.options()?.series.find((s: { id: string }) => s.id === POSTS_SERIES_ID);
    for (const { content, itemStyle } of (series?.data ?? []) as Partial<PostBar>[]) {
      const [, committee, role, fullName] = content?.id?.split('|') ?? [];
      if (content && (role === 'chair' || role === 'vice')) bars.set(barKey({ committee, role, fullName }), { content, itemStyle });
    }
    return bars;
  });

  /** Whether the committees' and the councillors' files have both loaded:
      until then no post can be found. */
  readonly loaded = computed(() => this.file() !== null && this.council() !== null);

  /** The councillor's posts in the committees, for the card's list of offices. */
  postsOf(fullName: string, selected: string | null): RelatedTenureRow[] {
    const data = this.data();
    const council = this.council();
    return data && council ? committeePostRows(data, council, fullName, selected) : [];
  }

  /** The card of a post's bar, by its content's id. A member's bar is drawn
      only while the members of its committee are shown: they are shown
      first, as a press on the committee's button would. */
  cardById(id: string): GanttContent | null {
    const find = () =>
      ((this.options()?.series.find((s: { id: string }) => s.id === POSTS_SERIES_ID)?.data ?? []) as Partial<PostBar>[]).find((bar) => bar.content?.id === id)
        ?.content ?? null;
    const found = find();
    const [, committee, role] = id.split('|');
    if (found || role !== 'member' || this.shownOpen().has(committee)) return found;
    this.open.update((open) => new Set([...open, committee]));
    return find();
  }

  /** The card of a chair's or a vice-chair's post, as a press on its last bar
      hands it out; none where the chart has no such post. */
  cardOf(target: CardTarget): GanttContent | null {
    return this.postBars().get(barKey(target))?.content ?? null;
  }

  protected isChairOpen(committee: string, { fullName }: CurrentChair): boolean {
    const id = this.cardOf({ committee, role: 'chair', fullName })?.id;
    return id !== undefined && id === this.selected();
  }

  protected pickChair(committee: string, { fullName }: CurrentChair): void {
    const content = this.cardOf({ committee, role: 'chair', fullName });
    if (content) this.picked.emit(content);
  }

  /* The tooltip of the chair's bar, for their portrait and name in the card. */
  private chairTip(committee: string, chair: CurrentChair | undefined): string {
    return timeRangeLabel({ data: chair && this.postBars().get(barKey({ committee, role: 'chair', fullName: chair.fullName })) });
  }

  /** Brings the row of the question's first bar into view, and says whether
      it lights any: the page shows the way down to the charts only then.
      Left alone when the row is already on screen. */
  reveal(): boolean {
    const lit = this.litStretches();
    if (!lit.length) return false;
    const rows = new Set(lit.map((s) => s.row));
    const row = this.layout().rows.find((r) => rows.has(r.row));
    const el = this.canvas()?.nativeElement;
    if (!row || !el || typeof window === 'undefined') return true;
    const y = el.getBoundingClientRect().top + row.top;
    if (y <= 80 || y >= window.innerHeight - 80) window.scrollTo({ top: window.scrollY + y - window.innerHeight / 3, behavior: 'smooth' });
    return true;
  }

  protected onChartInit(chart: EChartsType): void {
    this.chart = chart;
  }

  /* The reader moved the years, by the slider, the wheel or a drag (a window
     the options set fires no such event): handed to the page once the
     moving stops. */
  protected onDataZoom(): void {
    this.zoomTimer(this.chart, this.options()?.xAxis);
  }

  protected onChartClick(event: ECElementEvent): void {
    const content = (event?.data as { content?: DetailContent } | null | undefined)?.content;
    if (content) this.picked.emit(content);
  }

  /* A click outside the chart lets go of the pressed group and the pressed
     card, whose members stay open. Both ends of the
     click have to be outside: a drag of the years let go past the chart's edge
     is a click on the page too. */
  private pressedOutside = false;

  protected onPagePress(event: Event): void {
    this.pressedOutside = this.isOutside(event);
  }

  /* Not while a question lights the chart: the group and the card are out
     of sight under it, and are to be back as they were once it is let go. */
  protected onPageClick(event: Event): void {
    if (!this.hasLit() && this.pressedOutside && this.isOutside(event)) {
      this.focus.set(null);
      this.pickedCard.set(null);
    }
    this.pressedOutside = false;
  }

  private isOutside(event: Event): boolean {
    const target = event.target as Element | null;
    return !!this.canvas() && !target?.closest?.(KEEPS_FOCUS);
  }

  /* Reads the years in view off the chart, just before a change that rebuilds
     the options would put the chart back on its opening window. */
  private keepWindow(): void {
    const zoom = (this.chart?.getOption() as { dataZoom?: Partial<ZoomWindow>[] } | undefined)?.dataZoom?.[0];
    if (zoom?.start !== undefined && zoom.end !== undefined) this.window = { start: zoom.start, end: zoom.end };
  }
}
