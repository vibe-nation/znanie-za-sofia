import { RouterLink } from '@angular/router';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { LucideCalendar, LucideChevronDown, LucideClock3, LucideDatabase, LucideDynamicIcon, LucidePencil, provideLucideIcons } from '@lucide/angular';
import { FromTodayPipe, HumanDateDiff, HumanDatePipe } from '../../pipes/human-date.pipe';
import { RelatedTenureRow } from '../../services/chart/utils';
import { DetailContent } from '../../services/chart/content';
import { PersonPhoto } from '../../services/person-photo';
import { PersonPill, eventPills } from '../../services/person-pill';
import { SourceRow, toSourceRow } from '../../services/source-row';
import { SourceEntriesComponent } from '../source-entries/source-entries.component';
import { durationParts, monthsDuration, sumDurations } from '../../services/utils';
import { PartyTiesComponent } from '../party-ties/party-ties.component';
import { PersonPillComponent } from '../person-pill/person-pill.component';
import { TipDirective } from '../../directives/tip.directive';
import { eventSlug } from '../../services/slugs';
import { PATHS } from '../../site';
import { chartsFileUrl, descriptionHtml, metricEditUrl, metricUrl } from '../../services/metric-description';
import { SeatRow, majorityOf, seatRows, totalSeats } from '../../services/council-seats';
import { VOTE_SIDE_COLORS, VOTE_SIDE_INK } from '../../services/council-vote';
import { type PartyLogo, logoAtHeight } from '../../services/party-logos';

/* The height of a party's logo beside its name in a councillor's steps. */
const STEP_LOGO_PX = 18;

/** A tenure row plus its pre-rendered "7 години, 11 месеца, 7 дни" duration. */
interface TenureRow extends RelatedTenureRow {
  duration: string;
  /** The first row of its part of the list, under the part's heading. */
  first: boolean;
}

@Component({
  selector: 'app-detail-card-body',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    HumanDatePipe,
    HumanDateDiff,
    FromTodayPipe,
    PartyTiesComponent,
    PersonPillComponent,
    TipDirective,
    SourceEntriesComponent,
  ],
  templateUrl: './detail-card-body.component.html',
  styleUrl: './detail-card-body.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideLucideIcons(LucideCalendar, LucideChevronDown, LucideClock3, LucideDatabase, LucidePencil)],
})
export class DetailCardBodyComponent {
  readonly content = input.required<DetailContent>();
  /** Portrait roster used to illustrate the tagged-person pills. */
  readonly people = input<readonly PersonPhoto[]>([]);
  /** Names the header search can pick — the pills of these are buttons. */
  readonly pickableNames = input<ReadonlySet<string>>(new Set());
  /** Short names of the roll call's voters a lit question speaks of: the „Избор“
      card sets them in bold, in the ink of the names, so the eye (and a screen
      reader, by `<strong>`) finds them among the rest. */
  readonly markedVoters = input<ReadonlySet<string>>(new Set());
  /** A pickable pill was pressed: add that person to the header search's picks. */
  readonly pickPerson = output<string>();
  /** The selected bar's person's other roles/tenures, chronological. */
  readonly relatedTenures = input<readonly RelatedTenureRow[]>([]);
  /** The list's heading: the timeline's offices, the councillors' mandates. */
  readonly tenuresTitle = input('Длъжности');
  /** Emitted when a related-tenure row is clicked, to re-select that bar on the chart. */
  readonly selectTenure = output<RelatedTenureRow>();
  /** The date row was clicked: bring what the card describes back into the
   *  chart's view. The panel's corner button does the same. */
  readonly locate = output<void>();

  /* Collapsed by default to keep the card short; deliberately not reset when the
     selection changes, so browsing a career through the list keeps it open. The
     component lives inside the panel's @if, so closing the panel resets it. */
  readonly tenuresOpen = signal(false);

  /* The card's headline is always the person: `name` (`group` is the
     office). Events carry no group and fall through to their own name. */
  readonly headName = computed<string>(() => {
    const c = this.content();
    if (!c) return '';
    return c.name && c.name !== c.group ? c.name : '';
  });

  /* An event's own page (`/sabitie/<slug>`). An event is the content that
     carries a `persons` list (`buildMarkLineItems`); a bar has none. */
  readonly eventPage = computed<string | null>(() => {
    const c = this.content();
    if (!c?.date || c.period || !c.name || !Array.isArray(c.persons)) return null;
    return `/${PATHS.event}/${eventSlug({ date: c.date, title: c.name })}`;
  });

  /* The office printed under the person. */
  readonly roleUnderName = computed<string>(() => {
    const c = this.content();
    if (!c || !this.headName()) return '';
    const role = c.group;
    return !role || role === this.headName() ? '' : role;
  });

  /* The office in two lines, where the bar gives it so: the post, and the body
     it is in, whose long name ran on from the post's in one line. */
  readonly roleRows = computed<readonly [string, string] | null>(() => (this.roleUnderName() ? (this.content().groupRows ?? null) : null));

  /* A badged bar's status („временно“), set apart from the role as a coloured
     tag: printed after the role in the same grey, it read as part of the
     office's name and was missed. As the data writes it, as the tooltip does. */
  readonly statusTag = computed<string>(() => (this.content()?.steps ? '' : (this.content()?.status ?? '')));

  /* The strip of a councillor's mandate is drawn only where every step's
     days are known: a part of a guessed length would mislead. */
  readonly stepsDrawn = computed(() => {
    const steps = this.content()?.steps ?? [];
    return steps.length > 0 && steps.every((step) => step.share !== null);
  });

  /* A party's logo beside its name, at the height of the name's line. */
  logoWidth(logo: PartyLogo): number {
    return logoAtHeight(logo, STEP_LOGO_PX).width;
  }

  /* The full office name behind an abbreviated row label — only when the
     line under the name is that row's label. */
  readonly roleTitle = computed<string>(() => {
    const c = this.content();
    return c && this.roleUnderName() ? (c.groupTitle ?? '') : '';
  });

  /* Latest first — the reader lands on the current or most recent role —
     within each part of the list (`heading`), the parts in the order given. */
  readonly tenureRows = computed<readonly TenureRow[]>(() => {
    const parts = new Map<string, RelatedTenureRow[]>();
    for (const row of this.relatedTenures()) parts.set(row.heading ?? '', [...(parts.get(row.heading ?? '') ?? []), row]);
    return [...parts.values()].flatMap((rows) =>
      [...rows].reverse().map((row, i) => ({ ...row, duration: monthsDuration(durationParts(row.from, row.to)), first: i === 0 }))
    );
  });

  /* Printed in the section heading, so it is legible with the list collapsed.
     It is the sum of the rows, which is what the reader can check by adding
     them up — concurrent roles are therefore counted once each, not merged. */
  readonly tenuresTotal = computed<string>(() =>
    monthsDuration(sumDurations(this.relatedTenures().flatMap((row) => (row.uncounted ? [] : [[row.from, row.to] as const]))))
  );

  /* The tagged office-holders — see `eventPills`. */
  readonly personPills = computed<PersonPill[]>(() => {
    const c = this.content();
    return eventPills(c?.persons ?? [], this.people(), c?.date);
  });

  /* The council behind a bar of its largest group: every group and its seats,
     as a strip and a table — see `council-seats.ts`. */
  readonly seatRows = computed<SeatRow[]>(() => seatRows(this.content()?.seats ?? []));
  readonly seatsTotal = computed(() => totalSeats(this.content()?.seats ?? []));
  readonly seatsMajority = computed(() => majorityOf(this.seatsTotal()));

  /* The roll call behind a post: every ballot of it, for the shares of the
     strip, and the colours of its sides, the tooltip's own. */
  readonly ballotsTotal = computed(() => (this.content()?.election?.sides ?? []).reduce((sum, side) => sum + side.count, 0));
  readonly sideColors = VOTE_SIDE_COLORS;
  readonly sideInk = VOTE_SIDE_INK;

  /* The description around the name of the party it begins or ends with,
     which the party's logo stands for, as in the tooltip: „ГЕРБ до 24 април
     2025 г.“, „Независим …, избран от листата на БСП“. Whole in `before`
     where there is no logo, or its name is elsewhere. */
  readonly description = computed(() => {
    const { description = '', bylineLogo: logo } = this.content() ?? {};
    if (logo && description.startsWith(logo.name)) return { before: '', logo, after: description.slice(logo.name.length) };
    if (logo && description.endsWith(logo.name)) return { before: description.slice(0, -logo.name.length), logo, after: '' };
    return { before: description, logo: undefined, after: '' };
  });

  /* What a charts.json line measures, from its own Markdown file. A line with
     no file shows no section; anything that is not a line asks for none. */
  private readonly metricFile = httpResource.text(() => {
    const metric = this.content()?.metric;
    return metric ? metricUrl(metric) : undefined;
  });
  readonly metricHtml = computed(() => (this.metricFile.hasValue() ? descriptionHtml(this.metricFile.value()) : ''));
  readonly metricEditLink = computed(() => metricEditUrl(this.content()?.metric ?? ''));
  readonly chartsFileUrl = chartsFileUrl;

  /* Rendered by <app-source-entries>, which the event page shares. */
  readonly sources = computed<SourceRow[]>(() => (this.content()?.sources ?? []).map(toSourceRow));

  onTenureClick(row: RelatedTenureRow): void {
    if (row.isCurrent) return;
    this.selectTenure.emit(row);
  }

  firstSourceUrl(content: DetailContent): string {
    return content?.sources?.[0]?.link?.[0] ?? '';
  }
}
