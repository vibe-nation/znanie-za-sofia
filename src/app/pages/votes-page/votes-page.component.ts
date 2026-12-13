import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, type Params, Router, RouterLink } from '@angular/router';
import { FoldTextComponent } from '../../component/fold-text/fold-text.component';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { type SegmentedOption, SegmentedComponent } from '../../component/segmented/segmented.component';
import { catchError, forkJoin, of as just } from 'rxjs';
import { VotesBallotFilterComponent } from '../../component/votes-ballot-filter/votes-ballot-filter.component';
import { VotesCardComponent } from '../../component/votes-card/votes-card.component';
import { VotesCategoryTreeComponent } from '../../component/votes-category-tree/votes-category-tree.component';
import { VotesCommitteeTableComponent } from '../../component/votes-committee-table/votes-committee-table.component';
import { VotesCouncillorPickerComponent } from '../../component/votes-councillor-picker/votes-councillor-picker.component';
import { type CouncillorFilter, VotesCouncillorViewComponent } from '../../component/votes-councillor-view/votes-councillor-view.component';
import { VotesGroupTablesComponent } from '../../component/votes-group-tables/votes-group-tables.component';
import { VotesListComponent } from '../../component/votes-list/votes-list.component';
import type { PersonEntry, SourcedText } from '../../models';
import { type GroupPick, pickLine } from '../../services/council-votes/councillor';
import { categoryPath, categoryTree } from '../../services/council-votes/categories';
import {
  dayLabel,
  filterVotes,
  type ListFilter,
  listedCommittees,
  monthSpan,
  NO_FILTER,
  readParams,
  seatOf,
  voteParams,
} from '../../services/council-votes/list';
import { methodTexts } from '../../services/council-votes/method';
import type { Independents } from '../../services/council-votes/tables';
import { type Ballot, decode, type Vote, type Votes, type VotesFile } from '../../services/council-votes/model';
import {
  type CommitteeRow,
  committeeRows,
  type GroupTables,
  groupTables,
  independentsWithGroups,
  inPeriod,
  lastDay,
  type Period,
  tableGroups,
  type VotesSummary,
} from '../../services/council-votes/stats';
import type { CurrentChair } from '../../services/chart/committees';
import { DataService } from '../../services/data.service';
import { type PersonIndex, indexPeople, toPersonRoster } from '../../services/person-photo';
import { SeoService } from '../../services/seo.service';
import { PATHS, absoluteUrl } from '../../site';
import { breadcrumbs } from '../event-page/event-page.component';

const TITLE = 'Гласувания в Столичния общински съвет 2023–2027';

const ALL: Period = 'all';

/** The years from the first sitting's to the last one's, before the file says which it has. */
function yearsBetween(from: string, to: string): string[] {
  const years: string[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) years.push(String(y));
  return years;
}

/**
 * `/glasuvaniya-sos`: how the municipal councillors of the running term vote,
 * from the roll calls of the council's protocols (`council-votes.json`).
 *
 * The build writes the title, the lead and the term's numbers into the HTML
 * from the route's resolver (`votesSummaryResolver`, some 16 KB of the 4 MB
 * file). The file itself is fetched in the browser only, after the first
 * render, and everything that can be chosen is computed from it there: the
 * period, the list and its filters, the card of a vote. If it does not load,
 * the list says so and what the build wrote stays.
 *
 * What is chosen lives in the address, so that a link can be sent:
 * `?period=2025`, `?savetnik=<slug>`, `?komisiya=<id>`, `?kategoriya=<id>`,
 * `?glasuvane=<id>&str=<page>`.
 * A value that names nothing is read as nothing chosen (`readParams`); a vote's
 * link whose page is not the vote's any more opens none, and says so.
 *
 * A row that opens a card moves the focus to the card's heading, and closing
 * the card (its button, Escape, a second press on the row) moves it back to
 * the row, if the list still has it: the card stands after the list in the
 * document, some fifty rows away for a keyboard.
 */
@Component({
  selector: 'app-votes-page',
  imports: [
    RouterLink,
    NavigationComponent,
    SegmentedComponent,
    VotesBallotFilterComponent,
    VotesCategoryTreeComponent,
    VotesListComponent,
    VotesCardComponent,
    VotesCouncillorPickerComponent,
    VotesCouncillorViewComponent,
    VotesGroupTablesComponent,
    VotesCommitteeTableComponent,
    FoldTextComponent,
  ],
  templateUrl: './votes-page.component.html',
  styleUrl: './votes-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close()' },
})
export class VotesPageComponent implements OnInit {
  /** From the route's resolver: the numbers of the whole term. */
  readonly votes = input<VotesSummary | null>(null);
  /** From the route's resolver too: who chairs each committee today, by its id. */
  readonly chairs = input<Record<string, CurrentChair> | null>(null);

  private readonly dataService = inject(DataService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly seo = inject(SeoService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  protected readonly title = TITLE;

  /** The whole file, decoded; `null` until it has loaded in the browser. */
  protected readonly data = signal<Votes | null>(null);
  /** The file did not load (or could not be read). */
  protected readonly failed = signal(false);
  /** The councillors' portraits by name; `null` until they have loaded, in the browser. */
  protected readonly photos = signal<PersonIndex | null>(null);

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  /**
   * Under the title: how many of the term's votes are verified, and the day
   * the data reaches. The file keeps no day of its own run, so the day of the
   * last protocol read stands for the update: a run adds the sittings up to it.
   */
  protected readonly lead = computed(() => {
    const summary = this.votes();
    if (!summary) return '';
    const { votes, verified } = summary.audit;
    return `${verified} сверени от ${votes} гласувания, дата на обновление: ${dayLabel(summary.asOf.date)} г. (протокол № ${summary.asOf.no})`;
  });

  /** The years to choose from: those the file's `check` has, or, until it is here, those between its first and last sitting. */
  private readonly years = computed(() => {
    const data = this.data();
    if (data)
      return Object.keys(data.file.check)
        .filter((k) => k !== ALL)
        .sort();
    const summary = this.votes();
    return summary ? yearsBetween(summary.from.date, summary.asOf.date) : [];
  });

  protected readonly periodOptions = computed((): SegmentedOption<Period>[] => [
    { value: ALL, label: 'Целият мандат' },
    ...this.years().map((y) => ({ value: y, label: y })),
  ]);

  /** `?period=`, when it is one of the years; otherwise the whole term. */
  protected readonly period = computed((): Period => {
    const asked = this.params().get('period');
    return asked !== null && this.years().includes(asked) ? asked : ALL;
  });

  /** The votes of the period, once the file is here. */
  private readonly ofPeriod = computed(() => {
    const data = this.data();
    return data ? inPeriod(data, this.period()) : null;
  });

  /** The file's groups, by index: the summary has the same, for the moment before the file is here. */
  protected readonly groups = computed(() => this.data()?.file.groups ?? this.votes()?.groups ?? []);

  /**
   * „Групите в съвета“ of the period, from the file; until it is here (and
   * in the prerendered page) the summary's, which are of the whole term
   * only, so none for a year asked for before the file has come.
   */
  protected readonly groupTables = computed((): GroupTables | null => {
    const data = this.data();
    const of = this.ofPeriod();
    if (data && of) return groupTables(data, of);
    const summary = this.votes();
    return summary && this.period() === ALL ? { shown: summary.shown, table: summary.table, agreement: summary.agreement } : null;
  });

  /**
   * The independents one by one, under the groups of the same table, chosen
   * as `groupTables` is: of the period from the file, else the summary's for
   * the whole term, so none for a year before the file has come. The day of
   * the period's last sitting says whose stretch still runs; for the summary
   * that is the last protocol's, the sitting the data reaches.
   */
  protected readonly independents = computed((): Independents | null => {
    const data = this.data();
    const of = this.ofPeriod();
    if (data && of) return { rows: independentsWithGroups(data, of), last: lastDay(of) };
    const summary = this.votes();
    return summary && this.period() === ALL ? { rows: summary.independents, last: summary.asOf.date } : null;
  });

  /** „само с разделен съвет“ of the table by committee: needs the file, the summary having all the reports only. */
  protected readonly reportsContested = signal(false);

  /** „По комисии“ of the period, as `groupTables`: from the file, else from the summary for the whole term and all the reports. */
  protected readonly committeeTable = computed((): { shown: number[]; rows: CommitteeRow[] } | null => {
    const data = this.data();
    const of = this.ofPeriod();
    if (data && of) return { shown: tableGroups(data, of), rows: committeeRows(data, of, this.reportsContested()) };
    const summary = this.votes();
    return summary && this.period() === ALL && !this.reportsContested() ? { shown: summary.table, rows: summary.committees } : null;
  });

  /**
   * The councillors' slugs by their three names, from the summary's roster:
   * a chair of „По комисии“, named by the three names of committees.json,
   * links to their view where one of the roll calls is theirs.
   */
  protected readonly slugsByFullName = computed((): ReadonlyMap<string, string> => {
    const out = new Map<string, string>();
    for (const section of this.votes()?.roster ?? []) {
      for (const m of section.members) if (m.fullName) out.set(m.fullName, m.slug);
    }
    return out;
  });

  /** „Как са изчислени числата“: from the summary, so that the build writes it; it is of the whole term whatever the period. */
  protected readonly method = computed((): SourcedText[] => {
    const summary = this.votes();
    return summary ? methodTexts(summary).map((text) => ({ text, sources: [] })) : [];
  });

  /** What the address names, read against the file. */
  protected readonly chosen = computed(() => {
    const data = this.data();
    return data ? readParams(data, this.params()) : { member: null, committee: null, category: null, vote: null, stale: false };
  });

  /* The councillor and the committee apart, as plain values: `chosen` is a
     new object on every change of the address, opening or closing a card
     included, and the list must not be filtered again (and so cut back to
     its first page, losing the row just pressed) when only the card changes. */
  protected readonly member = computed(() => this.chosen().member);
  private readonly committee = computed(() => this.chosen().committee);
  /** The category the list is narrowed to (`?kategoriya=`): an index of the file's categories. */
  protected readonly category = computed(() => this.chosen().category);

  /**
   * The councillor the address names, from the summary's roster, for the
   * moment before the file is here (the prerendered page and the first
   * instant in the browser): the name stands where the view will, and says
   * that the votes are on their way.
   */
  protected readonly waiting = computed(() => {
    if (this.data() || this.failed()) return null;
    const slug = this.params().get('savetnik');
    if (slug === null) return null;
    for (const section of this.votes()?.roster ?? []) {
      const found = section.members.find((m) => m.slug === slug);
      if (found) return found;
    }
    return null;
  });

  /** The chosen councillor held a seat at some sitting of the period: else the view says so, and there is no list of theirs. */
  protected readonly memberSeated = computed(() => {
    const data = this.data();
    const of = this.ofPeriod();
    const member = this.member();
    return !!data && !!of && member !== null && of.some((vote) => seatOf(data, vote, member) >= 0);
  });

  protected readonly memberName = computed(() => {
    const data = this.data();
    const member = this.member();
    return data && member !== null ? data.file.members[member].name : null;
  });

  /** The committees that led a point with a vote, in the file's order, for the list's filter (the address takes no other). */
  protected readonly committees = computed(() => {
    const data = this.data();
    return data ? listedCommittees(data) : [];
  });

  protected readonly text = signal('');

  /* The list's filters that belong to a councillor: their ballot, „различно
     от своята група“, and the votes behind a pressed count of „С кои групи
     гласува“. Each lets go when another councillor is chosen (or none, with
     „← всички съветници“), and the pressed count when the period changes too:
     its votes were those of the other period. */
  protected readonly ballot = linkedSignal<number | null, Ballot | null>({ source: this.member, computation: () => null });
  protected readonly againstOwnGroup = linkedSignal<number | null, boolean>({ source: this.member, computation: () => false });
  protected readonly pick = linkedSignal<{ member: number | null; period: Period }, GroupPick | null>({
    source: () => ({ member: this.member(), period: this.period() }),
    computation: () => null,
  });

  /**
   * The list's committee was set by a row of „По комисии“ in the councillor's
   * view, not by the list's own select: „← всички съветници“ then lets go of
   * it, so that the list of all the votes is not left narrowed by a filter
   * the reader set for one councillor.
   */
  protected readonly committeeFromView = signal(false);

  /** Every seat of the chosen councillor rests on no dated source (the substitute): they have no group of their own to differ from. */
  protected readonly memberUnsure = computed(() => {
    const data = this.data();
    const member = this.member();
    if (!data || member === null) return false;
    const seats = data.file.sessions.flatMap((s) => s.seats.filter(([m]) => m === member));
    return seats.length > 0 && seats.every((seat) => seat[2] === 1);
  });

  /** The line over the list while it shows the votes behind a pressed count. */
  protected readonly pickLine = computed(() => {
    const data = this.data();
    const pick = this.pick();
    return data && pick ? pickLine(this.rows().length, data.file.groups[pick.group].name, pick.together) : null;
  });

  /** Every filter of the list but the category, which the tree of categories counts under. */
  private readonly filter = computed((): ListFilter => ({
    ...NO_FILTER,
    text: this.text(),
    committee: this.committee(),
    member: this.member(),
    ballot: this.ballot(),
    againstOwnGroup: this.againstOwnGroup(),
    ids: this.pick()?.ids ?? null,
  }));

  protected readonly rows = computed((): readonly Vote[] => {
    const data = this.data();
    const of = this.ofPeriod();
    if (!data || !of) return [];
    return filterVotes(data, of, { ...this.filter(), category: this.category() });
  });

  /** The file sorts its points into categories: an older one, or a spec's, has none, and then no dropdown. */
  protected readonly hasCategories = computed(() => (this.data()?.categories.length ?? 0) > 0);

  /**
   * The tree the dropdown „Категория“ shows: beside each node, how many rows
   * the list would have with that node chosen and every other filter as it
   * is, so a number in the tree is the count the list's heading then gives.
   * Counted over the votes the other filters keep, the category let go.
   */
  protected readonly categoryNodes = computed(() => {
    const data = this.data();
    const of = this.ofPeriod();
    if (!data || !of || !this.hasCategories()) return [];
    return categoryTree(data, filterVotes(data, of, this.filter()), this.category());
  });

  /** The chosen category in words, from its tree down, for the dropdown's button. */
  protected readonly categoryPath = computed(() => {
    const data = this.data();
    return data ? categoryPath(data, this.category()) : [];
  });

  /** Some filter or a councillor narrows the list: its heading is then „Гласувания“, not „Всички гласувания“. */
  protected readonly narrowed = computed(() => this.text().trim() !== '' || this.committee() !== null || this.category() !== null || this.member() !== null);

  /** The heading of the list: whose votes it is, with a councillor chosen. */
  protected readonly listTitle = computed(() => {
    const name = this.memberName();
    if (name) return `Гласуванията на ${name}`;
    return this.narrowed() ? 'Гласувания' : 'Всички гласувания';
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    /* In the browser only, and after the page is on the screen: the build
       writes what the summary holds, and 4 MB of votes would only delay it. */
    afterNextRender(() => {
      this.dataService
        .getData<VotesFile>('council-votes.json')
        .pipe(takeUntilDestroyed(destroyRef))
        .subscribe({
          next: (file) => {
            try {
              this.data.set(decode(file));
            } catch {
              this.failed.set(true);
            }
          },
          error: () => this.failed.set(true),
        });
      /* Portraits: the council's own, by the councillor's three names, then
         those of persons.json (`councillorPhoto` takes one of these only
         where its three names are the councillor's). In the browser only,
         as the votes: the build writes the names, with no portraits. A list
         that does not load leaves its people with their initials, no more. */
      forkJoin([this.portraits('councillor-photos.json'), this.portraits('persons.json')])
        .pipe(takeUntilDestroyed(destroyRef))
        .subscribe((lists) => this.photos.set(indexPeople(toPersonRoster(lists.flat()))));
    });
  }

  private portraits(file: string) {
    return this.dataService.getData<PersonEntry[]>(file).pipe(catchError(() => just<PersonEntry[]>([])));
  }

  ngOnInit(): void {
    const summary = this.votes();
    const span = summary ? `, ${monthSpan(summary.from.date, summary.asOf.date)}` : '.';
    const description = `Как гласуват общинските съветници в Столичния общински съвет${span} Всяко гласуване води към страницата на протокола, в която е записано.`;
    this.seo.set({
      title: TITLE,
      description,
      path: PATHS.votes,
      jsonLd: {
        '@graph': [
          {
            '@type': 'CollectionPage',
            name: TITLE,
            description,
            url: absoluteUrl(PATHS.votes),
            inLanguage: 'bg',
            about: { '@type': 'GovernmentOrganization', name: 'Столичен общински съвет', url: 'https://council.sofia.bg/' },
          },
          breadcrumbs([[TITLE, PATHS.votes]]),
        ],
      },
    });
  }

  /**
   * Keeps a choice in the address, in place of the current entry: the back
   * button leaves the page, not the last filter. `scroll: 'manual'`: the
   * router scrolls to the top on every navigation (`withInMemoryScrolling`),
   * and a choice made down the page (a committee of its table, a vote of the
   * list) would throw the reader back up, away from what they pressed; where
   * a choice should move the page, its handler scrolls.
   */
  private setParams(queryParams: Params): Promise<boolean> {
    return this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true, scroll: 'manual' });
  }

  protected setPeriod(period: Period): void {
    void this.setParams({ period: period === ALL ? null : period });
  }

  /** A node of the tree of categories chosen, or „всички категории“: kept in the address by the node's id, as the committee is. */
  protected setCategory(index: number | null): void {
    const data = this.data();
    if (!data) return;
    void this.setParams({ kategoriya: index === null ? null : data.categories[index].id });
  }

  /** The list's own select: a committee chosen there stays when going back to all the councillors. */
  protected setCommittee(id: string): void {
    void this.setParams({ komisiya: id || null });
    this.committeeFromView.set(false);
  }

  /**
   * A committee pressed in „По комисии“: the list shows its votes, and the
   * page scrolls to it; a second press lets go. Set as the list's own select
   * sets it, so the two never disagree.
   */
  protected pickCommittee({ committee }: { committee: string }): void {
    const next = this.chosen().committee === committee ? null : committee;
    this.setCommittee(next ?? '');
    if (next) this.document.getElementById('votes-list')?.scrollIntoView({ block: 'start' });
  }

  /**
   * A row pressed: its card opens, and the focus goes to the card's heading;
   * a second press on the open vote closes its card, as on the other pages,
   * and the focus stays on the row.
   */
  protected open(vote: Vote): void {
    if (this.chosen().vote?.id === vote.id) {
      this.close();
      return;
    }
    void this.setParams(voteParams(vote)).then(() =>
      this.afterRender(() => {
        /* The new card from its top, whatever the panel showed of the one before; the
           focus then needs no scroll of its own, which would leave the heading at the
           panel's very edge. */
        const heading = this.document.getElementById('vc-title');
        heading?.closest('.detail-panel-body')?.scrollTo({ top: 0 });
        heading?.focus({ preventScroll: true });
      })
    );
  }

  /** A name in the card: that councillor's view, scrolled to its top, with the card closed. */
  protected showMember(member: number): void {
    const data = this.data();
    if (!data) return;
    void this.setParams({ savetnik: data.file.members[member].slug, glasuvane: null, str: null });
    this.document.getElementById('votes-councillor')?.scrollIntoView({ block: 'start' });
  }

  /** A press in the councillor's view: the list keeps what it asks for. */
  protected applyFilter(patch: CouncillorFilter): void {
    if (patch.pick !== undefined) this.pick.set(patch.pick);
    if (patch.committee !== undefined) {
      void this.setParams({ komisiya: patch.committee });
      this.committeeFromView.set(patch.committee !== null);
    }
  }

  /** Closes the card (its button, Escape, a second press on its row) and gives the focus back to the row, if it is still listed. */
  close(): void {
    const vote = this.chosen().vote;
    if (!vote) return;
    void this.setParams({ glasuvane: null, str: null }).then(() =>
      this.afterRender(() => this.document.querySelector<HTMLElement>(`.vl-row[data-vote="${CSS.escape(vote.id)}"]`)?.focus())
    );
  }

  /* Once the address has changed and the page has drawn it: the card, or the
     row, is in the document only then. Nothing to focus, nothing done. */
  private afterRender(then: () => void): void {
    afterNextRender(then, { injector: this.injector });
  }
}
