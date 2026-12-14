import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { provideEchartsCore } from 'ngx-echarts';
import * as echarts from 'echarts/core';
import { CustomChart } from 'echarts/charts';
import { DataZoomComponent, GridComponent, MarkLineComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { catchError, forkJoin, map, of } from 'rxjs';
import { CompaniesChartComponent } from '../../component/companies-chart/companies-chart.component';
import { LastUpdatedComponent } from '../../component/last-updated/last-updated.component';
import { DetailCardBodyComponent } from '../../component/detail-card-body/detail-card-body.component';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { FoldTextComponent } from '../../component/fold-text/fold-text.component';
import type { PersonEntry, SourcedText } from '../../models';
import { companyPortrait, type CompanyPerson, type CompanyTable } from '../../services/chart/companies-data';
import type { GanttContent } from '../../services/chart/content';
import { DataService } from '../../services/data.service';
import { indexPeople, initialsOf, toPersonRoster } from '../../services/person-photo';
import { SeoService } from '../../services/seo.service';
import { PATHS, absoluteUrl } from '../../site';
import { breadcrumbs } from '../event-page/event-page.component';

echarts.use([CustomChart, GridComponent, TooltipComponent, MarkLineComponent, DataZoomComponent, CanvasRenderer]);

const TITLE = 'Общински дружества';

const DESCRIPTION =
  'Кой управлява дружествата и лечебните заведения на Столична община от 2007 г. насам: директорите и членовете на съветите, кога са избрани, с кое решение на Столичния общински съвет и кой е гласувал за тях.';

/**
 * `/obshtinski-druzhestva`: who ran the companies the municipality owns, the
 * chart of `CompaniesChartComponent`, drawn in the browser only (`@defer`),
 * and under it the companies one by one, who runs each today and, in a table,
 * ran it before, which the build writes into the HTML; a press on a row opens
 * its table. The list has two headings, „Дружества“ and „Лечебни заведения“:
 * the healthcare companies outnumber the rest two to one, and under one
 * heading the rest would be lost among them. The chart's filter of the kinds
 * of company leaves the hidden ones out of the lists too, and what its name
 * search picks (a company, or someone who ran one) narrows them to those.
 * A pressed bar opens its card in the same side panel as on the timeline.
 */
@Component({
  selector: 'app-companies-page',
  imports: [NgTemplateOutlet, NavigationComponent, CompaniesChartComponent, DetailCardBodyComponent, FoldTextComponent, LastUpdatedComponent],
  providers: [provideEchartsCore({ echarts })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close()' },
  styleUrl: './companies-page.component.scss',
  template: `
    <app-navigation />
    <main class="pg pg--full">
      <div class="companies-text">
        <app-fold-text [title]="title" name="companies-about" [texts]="aboutTexts()" />
      </div>
      @defer (on idle) {
        <app-companies-chart
          [people]="people()"
          [selected]="content()?.id ?? null"
          (picked)="open($event)"
          (hid)="hide($event)"
          (narrowed)="narrowed.set($event)"
        />
      } @placeholder {
        <!-- Keeps the tables from jumping down once the chart is drawn. -->
        <div class="companies-wait"></div>
      }

      <!-- One row, for both lists below. -->
      <ng-template #row let-table>
        <section class="companies-company" [class.is-open]="isOpen(table.company)">
          <!-- The keyboard has the button; the rest of the row is only a larger target for the mouse. -->
          <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -->
          <div class="companies-row" (click)="toggle(table.company, $event)">
            <div class="companies-logo">
              @if (table.logo) {
                <img [src]="table.logo" alt="" loading="lazy" />
              } @else {
                <span class="companies-mark" [class.is-long]="table.mark.length > 5" aria-hidden="true">{{ table.mark }}</span>
              }
            </div>
            <div class="companies-what">
              <h3 class="companies-name">
                <button type="button" [attr.aria-expanded]="isOpen(table.company)" [attr.aria-controls]="'companies-' + table.company">
                  {{ table.name }}
                </button>
              </h3>
              @if (table.about ?? table.shared; as about) {
                <p class="companies-about">
                  {{ about.text }}&nbsp;<span class="companies-refs">
                    @for (source of about.sources; track source.href) {
                      <a
                        class="companies-ref"
                        [href]="source.href"
                        target="_blank"
                        rel="noopener"
                        [title]="source.title"
                        [attr.aria-label]="'Източник ' + ($index + 1) + ': ' + source.label"
                        >{{ $index + 1 }}</a
                      >
                    }
                  </span>
                </p>
              }
              @if (table.site; as site) {
                <a class="companies-site" [href]="site.href" target="_blank" rel="noopener">
                  {{ site.label }}
                  <!-- Says the link leaves the page. -->
                  <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5h5v5M9.5 2.5l-7 7" /></svg>
                  <span class="companies-sr">(отваря се в нов прозорец)</span>
                </a>
              }
            </div>
            <div class="companies-who">
              @for (body of table.now; track body.body) {
                @if (body.runs) {
                  <!-- Whoever runs the company: the face the row is read by. -->
                  <div class="companies-lead">
                    @for (person of body.people; track $index) {
                      <div class="companies-head">
                        @if (photoOf(table, person); as photo) {
                          <img class="companies-face" [src]="photo" alt="" loading="lazy" />
                        } @else {
                          <span class="companies-face" aria-hidden="true">{{ initialsOf(person.name) }}</span>
                        }
                        <p class="companies-head-text">
                          <span class="companies-head-name">{{ person.name }}</span>
                          <span class="companies-head-role">{{ body.body }}</span>
                        </p>
                      </div>
                    }
                    @if (body.pending) {
                      <div class="companies-head is-vacant">
                        <span class="companies-face" aria-hidden="true"></span>
                        <p class="companies-head-text">
                          <span class="companies-head-name">{{ body.pending }}</span>
                          <span class="companies-head-role">{{ body.body }}</span>
                        </p>
                      </div>
                    }
                  </div>
                }
              }
              <dl class="companies-boards">
                @for (body of table.now; track body.body) {
                  @if (!body.runs) {
                    <div class="companies-board">
                      <dt>{{ body.body }}</dt>
                      <dd>
                        @for (person of body.people; track $index) {
                          <span class="companies-person">
                            @if (photoOf(table, person); as photo) {
                              <img class="companies-face" [src]="photo" alt="" loading="lazy" />
                            } @else {
                              <span class="companies-face" aria-hidden="true">{{ initialsOf(person.name) }}</span>
                            }
                            {{ person.name }}
                          </span>
                        }
                      </dd>
                    </div>
                  }
                }
              </dl>
            </div>
          </div>
          <div class="companies-table" [id]="'companies-' + table.company" [hidden]="!isOpen(table.company)">
            <div class="companies-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Име</th>
                    <th scope="col">Длъжност</th>
                    <th scope="col">От</th>
                    <th scope="col">До</th>
                    <th scope="col">Избран от / с</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of table.rows; track $index) {
                    <tr>
                      <td>{{ row.name }}</td>
                      <td>{{ row.role }}</td>
                      <td>{{ row.from }}</td>
                      <td>{{ row.to }}</td>
                      <td>
                        @if (row.link) {
                          <a [href]="row.link" target="_blank" rel="noopener">{{ row.decision }}</a>
                        } @else {
                          {{ row.decision || '–' }}
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            @if (table.starred || table.health) {
              <p class="companies-note">
                @if (table.starred) {
                  Датите са на решенията на Столичния общински съвет; със звезда – на вписването в Търговския регистър.
                }
                <!-- A healthcare company's bars begin on the day the register first enters its management, not on 19 November 2007. -->
                @if (table.health) {
                  Данните започват от първото вписване на ръководството в Търговския регистър; кой е управлявал дружеството от 19 ноември 2007 г. дотогава, не е
                  търсено.
                }
              </p>
            }
          </div>
        </section>
      </ng-template>

      @if (plain().length) {
        <section class="companies-list" aria-labelledby="companies-tables-title">
          <h2 class="pg-h2" id="companies-tables-title">Дружества</h2>
          @for (table of plain(); track table.company) {
            <ng-container [ngTemplateOutlet]="row" [ngTemplateOutletContext]="{ $implicit: table }" />
          }
        </section>
      }
      @if (health().length) {
        <section class="companies-list" aria-labelledby="companies-health-title">
          <h2 class="pg-h2" id="companies-health-title">Лечебни заведения</h2>
          @for (table of health(); track table.company) {
            <ng-container [ngTemplateOutlet]="row" [ngTemplateOutletContext]="{ $implicit: table }" />
          }
        </section>
      }
      @if (narrowed() && !shown().length) {
        <div class="companies-list">
          <p class="pg-empty">Избраното в търсенето е сред видовете дружества, скрити с филтъра над графиката.</p>
        </div>
      }
      <app-last-updated />
    </main>

    <div class="detail-panel" [class.open]="!!content()">
      @if (content(); as c) {
        <button class="side-panel-close side-panel-close--floating" (click)="close()" aria-label="Затвори">✕</button>
        <div class="detail-panel-body">
          <app-detail-card-body [content]="c" [people]="people()" />
        </div>
      }
    </div>
  `,
})
export class CompaniesPageComponent {
  protected readonly title = TITLE;

  /** From the route's resolver. */
  readonly tables = input<CompanyTable[]>([]);

  /* The two lists under their headings: the healthcare companies after the rest, whom they would outnumber two to one in
     one list. Each keeps the order of companies.json, which is the chart's, so a row is found in the list where it stands
     on the chart. */
  protected readonly plain = computed(() => this.shown().filter((table) => !table.health));
  protected readonly health = computed(() => this.shown().filter((table) => table.health));

  /** The companies the chart's filter hides, by id: none until the chart, drawn in the browser alone, says which. */
  private readonly hidden = signal<ReadonlySet<string>>(new Set());

  /** The companies of what the chart's name search picked, by id; `null` with nothing picked. The lists show only these. */
  readonly narrowed = signal<ReadonlySet<string> | null>(null);

  protected readonly shown = computed(() => {
    const narrowed = this.narrowed();
    return this.tables().filter((table) => !this.hidden().has(table.company) && (!narrowed || narrowed.has(table.company)));
  });

  /** Whose the companies are: from a resolver too. */
  readonly about = input<SourcedText | null>(null);

  protected readonly aboutTexts = computed(() => [this.about() ?? []].flat());

  private readonly dataService = inject(DataService);

  /** Portraits: the companies' own people, then those known as councillors or from the timeline. */
  readonly people = toSignal(
    forkJoin([this.portraits('company-photos.json'), this.portraits('councillor-photos.json'), this.portraits('persons.json')]).pipe(
      map((lists) => toPersonRoster(lists.flat()))
    ),
    { initialValue: [] }
  );

  private readonly photos = computed(() => indexPeople(this.people()));

  protected readonly initialsOf = initialsOf;

  /** The companies whose tables are open. */
  private readonly opened = signal<ReadonlySet<string>>(new Set());

  /** The pressed bar's card; `null` while the panel is closed. */
  readonly content = signal<GanttContent | null>(null);

  constructor() {
    inject(SeoService).set({
      title: TITLE,
      description: DESCRIPTION,
      path: PATHS.companies,
      jsonLd: {
        '@graph': [
          { '@type': 'CollectionPage', name: TITLE, description: DESCRIPTION, url: absoluteUrl(PATHS.companies), inLanguage: 'bg' },
          breadcrumbs([[TITLE, PATHS.companies]]),
        ],
      },
    });
  }

  private portraits(file: string) {
    return this.dataService.getData<PersonEntry[]>(file).pipe(catchError(() => of<PersonEntry[]>([])));
  }

  /** A second press on the open bar closes its card, as on the timeline. */
  open(content: GanttContent): void {
    this.content.update((current) => (current?.id === content.id ? null : content));
  }

  /** The companies the chart's filter hides leave the lists, and a card of one of them closes. */
  hide(hidden: ReadonlySet<string>): void {
    this.hidden.set(hidden);
    /* A bar's id reads `company|<company>|…`. */
    const [kind, company] = this.content()?.id?.split('|') ?? [];
    if (kind === 'company' && hidden.has(company)) this.close();
  }

  /* A healthcare company's people take no portrait by the name alone (`companyPortrait`). */
  protected photoOf(table: CompanyTable, person: CompanyPerson): string | undefined {
    return companyPortrait(this.photos(), table.company, person, !!table.health);
  }

  protected isOpen(company: string): boolean {
    return this.opened().has(company);
  }

  /** A press anywhere on the row, but for its links and for the end of a drag that selected text. */
  protected toggle(company: string, event: MouseEvent): void {
    const target = event.target as Element;
    if (target.closest('a')) return;
    if (!target.closest('button') && getSelection()?.toString()) return;
    this.opened.update((opened) => {
      const next = new Set(opened);
      if (!next.delete(company)) next.add(company);
      return next;
    });
  }

  close(): void {
    this.content.set(null);
  }
}
