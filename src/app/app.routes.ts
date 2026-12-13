import { Routes } from '@angular/router';
import {
  casesRosterResolver,
  committeeChairsResolver,
  companyTablesResolver,
  eventListResolver,
  eventPageResolver,
  pageTextResolver,
  personListResolver,
  personPageResolver,
  votesSummaryResolver,
} from './pages/page-data';
import { PATHS } from './site';

/* The timeline at `/`, and the pages the build writes to HTML for search
   engines and link previews (`app.routes.server.ts`): every event and every
   person on an address of its own, and the two lists that link to them.
   Lazy, so a page does not download the chart, nor the chart the pages. */
export const routes: Routes = [
  { path: '', loadComponent: () => import('./index/index.component').then((m) => m.IndexComponent) },
  {
    path: PATHS.events,
    loadComponent: () => import('./pages/event-list/event-list.component').then((m) => m.EventListComponent),
    resolve: { events: eventListResolver },
  },
  {
    path: `${PATHS.event}/:slug`,
    loadComponent: () => import('./pages/event-page/event-page.component').then((m) => m.EventPageComponent),
    resolve: { event: eventPageResolver },
  },
  {
    path: PATHS.persons,
    loadComponent: () => import('./pages/person-list/person-list.component').then((m) => m.PersonListComponent),
    resolve: { persons: personListResolver },
  },
  {
    path: `${PATHS.person}/:slug`,
    loadComponent: () => import('./pages/person-page/person-page.component').then((m) => m.PersonPageComponent),
    resolve: { person: personPageResolver },
  },
  {
    path: PATHS.councillors,
    loadComponent: () => import('./pages/councillors-page/councillors-page.component').then((m) => m.CouncillorsPageComponent),
  },
  {
    path: PATHS.companies,
    loadComponent: () => import('./pages/companies-page/companies-page.component').then((m) => m.CompaniesPageComponent),
    resolve: { tables: companyTablesResolver, about: pageTextResolver('companies') },
  },
  {
    path: PATHS.cases,
    loadComponent: () => import('./pages/cases-page/cases-page.component').then((m) => m.CasesPageComponent),
    resolve: { roster: casesRosterResolver },
  },
  {
    path: PATHS.votes,
    loadComponent: () => import('./pages/votes-page/votes-page.component').then((m) => m.VotesPageComponent),
    resolve: { votes: votesSummaryResolver, chairs: committeeChairsResolver },
  },
  /* The list's address before it moved to `content`, kept for links already out
     there. The build writes no page for it, so GitHub Pages answers it with the
     app (`404.html`), whose router moves the reader on. */
  { path: 'sabitiya', redirectTo: PATHS.events, pathMatch: 'full' },
  { path: '**', loadComponent: () => import('./pages/not-found/not-found.component').then((m) => m.NotFoundComponent) },
];
