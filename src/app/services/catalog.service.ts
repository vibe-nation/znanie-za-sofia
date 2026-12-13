import { HttpClient } from '@angular/common/http';
import { Injectable, InjectionToken, TransferState, inject, makeStateKey } from '@angular/core';
import { firstValueFrom, forkJoin } from 'rxjs';
import { TimelineEvent, PersonEntry } from '../models';
import { Catalog, RawData, buildCatalog } from './catalog';
import { RoleGroup } from './role-order';

/**
 * Where the pages' data comes from. In the browser, `public/data/` over HTTP,
 * as the timeline reads it; the build that renders the pages to HTML provides
 * a loader that reads the same files from disk (`app.config.server.ts`).
 */
export const RAW_DATA_LOADER = new InjectionToken<() => Promise<RawData>>('RAW_DATA_LOADER', {
  providedIn: 'root',
  factory: () => {
    const http = inject(HttpClient);
    return () =>
      firstValueFrom(
        forkJoin({
          events: http.get<TimelineEvent[]>('data/events.json'),
          persons: http.get<PersonEntry[]>('data/persons.json'),
          roles: http.get<RoleGroup[]>('data/roles.json'),
        })
      );
  },
});

/**
 * One other file of `public/data/` (`companies.json`, `page-texts.json`), for a
 * page that prints what its chart draws, so that the build writes the names
 * into the HTML. Over HTTP in the browser; from disk in the build (`app.config.server.ts`).
 */
export const DATA_FILE_LOADER = new InjectionToken<(file: string) => Promise<unknown>>('DATA_FILE_LOADER', {
  providedIn: 'root',
  factory: () => {
    const http = inject(HttpClient);
    return (file: string) => firstValueFrom(http.get<unknown>(`data/${file}`));
  },
});

/** The catalog of the event and person pages, built once per visit (or per build). */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly load = inject(RAW_DATA_LOADER);
  private readonly loadFile = inject(DATA_FILE_LOADER);
  private readonly transferState = inject(TransferState);
  private catalog: Promise<Catalog> | null = null;

  get(): Promise<Catalog> {
    return (this.catalog ??= this.load().then(buildCatalog));
  }

  /**
   * What a page prints, under `key`. The build puts it into the page's HTML
   * (TransferState), so the browser opening that page starts from it instead
   * of downloading the three files only to print the same thing again; a page
   * reached by a link inside the site computes it here.
   */
  pageData<T>(key: string, compute: (catalog: Catalog) => T): Promise<T> {
    return this.stored(key, async () => compute(await this.get()));
  }

  /** As `pageData`, for what a page makes of one other data file (and the catalog, to link to the person pages). */
  fileData<F, T>(key: string, file: string, compute: (data: F, catalog: Catalog) => T): Promise<T> {
    return this.stored(key, async () => {
      const [data, catalog] = await Promise.all([this.loadFile(file), this.get()]);
      return compute(data as F, catalog);
    });
  }

  /** As `fileData`, for what a page makes of several other data files, without the catalog. */
  filesData<T>(key: string, files: readonly string[], compute: (data: unknown[]) => T): Promise<T> {
    return this.stored(key, async () => compute(await Promise.all(files.map((file) => this.loadFile(file)))));
  }

  private async stored<T>(key: string, produce: () => Promise<T>): Promise<T> {
    const stateKey = makeStateKey<T>(`page:${key}`);
    if (this.transferState.hasKey(stateKey)) {
      const stored = this.transferState.get(stateKey, null as T);
      this.transferState.remove(stateKey);
      return stored;
    }
    const value = await produce();
    this.transferState.set(stateKey, value);
    return value;
  }
}
