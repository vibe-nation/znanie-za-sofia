import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { SeoService } from '../../services/seo.service';
import { PATHS } from '../../site';

/**
 * An address the site has no page for. As a route (`**`) it brings its own
 * header; inside a page whose slug matched nothing (`what` set) the page
 * already has one.
 */
@Component({
  selector: 'app-not-found',
  imports: [RouterLink, NavigationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!what()) {
      <app-navigation />
    }
    <main class="pg pg--narrow">
      <h1 class="pg-title">Няма такава страница</h1>
      <p class="pg-text">
        @if (what()) {
          Няма {{ what() }} на този адрес. Може да е преименувано.
        } @else {
          Адресът не води до страница на сайта.
        }
      </p>
      <ul class="pg-links">
        <li><a routerLink="/">Времевата линия</a></li>
        <li><a [routerLink]="'/' + paths.events">Всички събития</a></li>
        <li><a [routerLink]="'/' + paths.persons">Всички хора</a></li>
        <li><a [routerLink]="'/' + paths.councillors">Общински съветници</a></li>
      </ul>
    </main>
  `,
})
export class NotFoundComponent {
  /** „събитие“, „личност“: what the address was meant to lead to. */
  readonly what = input('');
  readonly paths = PATHS;

  constructor() {
    inject(SeoService).set({ title: 'Няма такава страница', path: '', noindex: true });
  }
}
