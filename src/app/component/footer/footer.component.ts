import { Component, ChangeDetectionStrategy, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { EMPTY, catchError, filter, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PATHS, shareUrl } from '../../site';
import { GithubStats, GithubStatsService } from '../../services/github-stats';

@Component({
  selector: 'app-footer',
  imports: [RouterLink],
  templateUrl: './footer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './footer.component.css',
})
export class FooterComponent {
  githubUrl = environment.githubUrl;
  readonly paths = PATHS;
  /** Where each kind of source the disclaimer names is published: the same
      addresses the data files cite (`public/data`). */
  readonly sources = {
    reports: 'https://portal.registryagency.bg/CR/Reports/ActiveConditionTabResult?uic=831609046',
    audit: 'https://www.bulnao.government.bg/media/documents/OD_Toplofikaciq_SO-20-09-2022.pdf',
    bulgargaz: 'https://bulgargaz.bg/bg/pages/finansovi-otcheti',
    beh: 'https://reports.appk.government.bg/Public/Public/CompanyDetails/3',
    council: 'https://council.sofia.bg/',
    cik: 'https://results.cik.bg/',
    oik: 'https://oik2246.cik.bg/',
  } as const;
  /** Null until the counts arrive; stays null when GitHub cannot be reached. */
  readonly stats = signal<GithubStats | null>(null);

  private readonly router = inject(Router);
  /** The page being read, without its query or fragment. */
  private readonly path = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url)
    ),
    { initialValue: this.router.url }
  );
  /** Facebook's share dialog for the page being read, under the address the site is shared at. */
  readonly facebookShareUrl = computed(() => 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(shareUrl(this.path().split(/[?#]/)[0])));

  constructor() {
    const service = inject(GithubStatsService);
    const destroyRef = inject(DestroyRef);
    /* Browser only: the prerender would bake the build day's counts into the HTML. */
    afterNextRender(() => {
      service
        .get(this.githubUrl)
        /* On failure (offline, rate limit) the counts stay hidden. */
        .pipe(
          takeUntilDestroyed(destroyRef),
          catchError(() => EMPTY)
        )
        .subscribe((s) => this.stats.set(s));
    });
  }
}
