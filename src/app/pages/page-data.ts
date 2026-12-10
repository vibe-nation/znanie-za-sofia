import { inject } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { EventPageData, EventSummary, PersonPageData, PersonSummary, eventSummary, personSummary } from '../services/catalog';
import { CatalogService } from '../services/catalog.service';
import type { CasesData } from '../services/chart/cases';
import type { CouncillorsData } from '../services/chart/councillors';
import { RosterAccused, RosterTerm, casesRoster, councilRoster } from '../services/page-rosters';

/* The route resolvers of the pages: each hands its page what it prints, from
   the HTML the build wrote when there is one (see `CatalogService.pageData`). */

export const eventPageResolver: ResolveFn<EventPageData | null> = (route) => {
  const slug = route.paramMap.get('slug') ?? '';
  return inject(CatalogService).pageData(`event:${slug}`, (catalog) => catalog.eventBySlug.get(slug) ?? null);
};

export const personPageResolver: ResolveFn<PersonPageData | null> = (route) => {
  const slug = route.paramMap.get('slug') ?? '';
  return inject(CatalogService).pageData(`person:${slug}`, (catalog) => catalog.personBySlug.get(slug) ?? null);
};

export const eventListResolver: ResolveFn<EventSummary[]> = () => inject(CatalogService).pageData('events', (catalog) => catalog.events.map(eventSummary));

export const personListResolver: ResolveFn<PersonSummary[]> = () => inject(CatalogService).pageData('persons', (catalog) => catalog.persons.map(personSummary));

/* The lists under the two charts (`page-rosters.ts`), so that the build writes the names into the HTML. */
export const councilRosterResolver: ResolveFn<RosterTerm[]> = () =>
  inject(CatalogService).fileData<CouncillorsData, RosterTerm[]>('councillors', 'councillors.json', (data) => councilRoster(data));

export const casesRosterResolver: ResolveFn<RosterAccused[]> = () =>
  inject(CatalogService).fileData<CasesData, RosterAccused[]>('cases', 'toplofikacia-cases.json', (data, catalog) => casesRoster(data, catalog));
