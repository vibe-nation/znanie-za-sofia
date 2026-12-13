import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, type Params, Router, RouterLink } from '@angular/router';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { type SegmentedOption, SegmentedComponent } from '../../component/segmented/segmented.component';
import { VotesCardComponent } from '../../component/votes-card/votes-card.component';
import { VotesListComponent } from '../../component/votes-list/votes-list.component';
import { filterVotes, monthSpan, NO_FILTER, readParams } from '../../services/council-votes/list';
import { decode, type Vote, type Votes, type VotesFile } from '../../services/council-votes/model';
import { inPeriod, type Period, tiles, type VotesSummary } from '../../services/council-votes/stats';
import { DataService } from '../../services/data.service';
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
 * `?period=2025`, `?savetnik=<slug>`, `?komisiya=<id>`, `?glasuvane=<id>`.
 * A value that names nothing is read as nothing chosen (`readParams`).
 */
@Component({
  selector: 'app-votes-page',
  imports: [RouterLink, NavigationComponent, SegmentedComponent, VotesListComponent, VotesCardComponent],
  templateUrl: './votes-page.component.html',
  styleUrl: './votes-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close()' },
})
export class VotesPageComponent implements OnInit {
  /** From the route's resolver: the numbers of the whole term. */
  readonly votes = input<VotesSummary | null>(null);

  private readonly dataService = inject(DataService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly seo = inject(SeoService);
  private readonly document = inject(DOCUMENT);

  protected readonly title = TITLE;

  /** The whole file, decoded; `null` until it has loaded in the browser. */
  protected readonly data = signal<Votes | null>(null);
  /** The file did not load (or could not be read). */
  protected readonly failed = signal(false);

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  protected readonly lead = computed(() => {
    const summary = this.votes();
    return summary ? `Как гласува всеки общински съветник: от протоколите на съвета, ${monthSpan(summary.from.date, summary.asOf.date)}` : '';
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

  /** The four numbers: of the period from the file, or of the whole term from the summary until it is here. */
  protected readonly tiles = computed(() => {
    const of = this.ofPeriod();
    if (of) return tiles(of);
    return this.period() === ALL ? (this.votes()?.tiles ?? null) : null;
  });

  /** What the address names, read against the file. */
  protected readonly chosen = computed(() => {
    const data = this.data();
    return data ? readParams(data, this.params()) : { member: null, committee: null, vote: null };
  });

  /* The councillor and the committee apart, as plain values: `chosen` is a
     new object on every change of the address, opening or closing a card
     included, and the list must not be filtered again (and so cut back to
     its first page, losing the row just pressed) when only the card changes. */
  protected readonly member = computed(() => this.chosen().member);
  private readonly committee = computed(() => this.chosen().committee);

  protected readonly memberName = computed(() => {
    const data = this.data();
    const member = this.member();
    return data && member !== null ? data.file.members[member].name : null;
  });

  /** The committees that led a point with a vote, in the file's order, for the list's filter. */
  protected readonly committees = computed(() => {
    const data = this.data();
    if (!data) return [];
    const used = new Set(data.votes.map((v) => v.committee));
    return data.file.committees.filter((c) => used.has(c.id));
  });

  protected readonly text = signal('');
  protected readonly contestedOnly = signal(false);
  protected readonly failedOnly = signal(false);

  protected readonly rows = computed((): readonly Vote[] => {
    const data = this.data();
    const of = this.ofPeriod();
    if (!data || !of) return [];
    return filterVotes(data, of, {
      ...NO_FILTER,
      text: this.text(),
      committee: this.committee(),
      member: this.member(),
      contestedOnly: this.contestedOnly(),
      failedOnly: this.failedOnly(),
    });
  });

  /** Some filter or a councillor narrows the list: its heading is then „Гласувания“, not „Всички гласувания“. */
  protected readonly narrowed = computed(
    () => this.text().trim() !== '' || this.committee() !== null || this.member() !== null || this.contestedOnly() || this.failedOnly()
  );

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
    });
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

  /** Keeps a choice in the address, in place of the current entry: the back button leaves the page, not the last filter. */
  private setParams(queryParams: Params): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected setPeriod(period: Period): void {
    this.setParams({ period: period === ALL ? null : period });
  }

  protected setCommittee(id: string): void {
    this.setParams({ komisiya: id || null });
  }

  /** A second press on the open vote closes its card, as on the other pages. */
  protected open(vote: Vote): void {
    this.setParams({ glasuvane: this.chosen().vote?.id === vote.id ? null : vote.id });
  }

  /** A name in the card: that councillor's votes, in the list, with the card closed. */
  protected showMember(member: number): void {
    const data = this.data();
    if (!data) return;
    this.setParams({ savetnik: data.file.members[member].slug, glasuvane: null });
    this.document.getElementById('votes-list-title')?.scrollIntoView({ block: 'start' });
  }

  close(): void {
    if (this.chosen().vote) this.setParams({ glasuvane: null });
  }
}
