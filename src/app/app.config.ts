import { LocationStrategy, TrailingSlashPathLocationStrategy } from '@angular/common';
import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideClientHydration, withEventReplay, withNoHttpTransferCache } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';

import { routes } from './app.routes';
import { provideHttpClient, withXhr } from '@angular/common/http';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    /* Path addresses, not `#/…`: a search engine reads nothing after the `#`,
       so every page would be the one address. Links from before the switch are
       moved over in `main.ts`. */
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    /* `sabitie/x/`, as GitHub Pages serves the page's `index.html` — see `absoluteUrl` in site.ts. */
    { provide: LocationStrategy, useClass: TrailingSlashPathLocationStrategy },
    provideHttpClient(withXhr()),
    /* The pages the build rendered are picked up as they are instead of drawn
       again. Their data travels in the page itself (`CatalogService.pageData`),
       so the HTTP cache is off: it would copy the three data files into every
       page. */
    provideClientHydration(withEventReplay(), withNoHttpTransferCache()),
  ],
};
