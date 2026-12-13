import { inject } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { EventPageData, EventSummary, PersonPageData, PersonSummary, eventSummary, personSummary } from '../services/catalog';
import { CatalogService } from '../services/catalog.service';
import { type CompaniesData, type CompanyTable, companyTables } from '../services/chart/companies-data';
import type { SourcedText } from '../models';
import type { CouncilQuestion } from '../services/council-questions';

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

/* The short text under a page's heading, for the same reason. */
export const pageTextResolver = (page: 'companies'): ResolveFn<SourcedText> => {
  return () => inject(CatalogService).fileData<Record<typeof page, SourcedText>, SourcedText>(`text:${page}`, 'page-texts.json', (texts) => texts[page]);
};

/* The tables under the companies' chart, for the same reason. */
export const companyTablesResolver: ResolveFn<CompanyTable[]> = () =>
  inject(CatalogService).fileData<CompaniesData, CompanyTable[]>('companies', 'companies.json', (data) => companyTables(data));

/* The questions of „Познаваш ли СОС“, for the same reason: the first one is
   in the council's page as the build writes it. The file as it is; a file
   that does not load, or is not a list, leaves the page without the section
   and the charts as they were, and fails neither the visit nor the build. */
export const councilQuestionsResolver: ResolveFn<CouncilQuestion[]> = () =>
  inject(CatalogService)
    .filesData<CouncilQuestion[]>('council-questions', ['council-questions.json'], ([file]) => (Array.isArray(file) ? (file as CouncilQuestion[]) : []))
    .catch(() => []);
