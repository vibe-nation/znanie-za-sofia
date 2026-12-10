import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import { RawData } from './services/catalog';

/* For the build only (`app.config.server.ts`, `app.routes.server.ts`): the
   build runs from the project's root, and the data is the timeline's own. */
const DATA_DIR = join(process.cwd(), 'public', 'data');
const FILES = ['events.json', 'persons.json', 'roles.json'] as const;

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(join(DATA_DIR, file), 'utf8')) as T;
}

/** Any other file of `public/data/`, for `DATA_FILE_LOADER`. */
export function readDataFile(file: string): Promise<unknown> {
  return readJson<unknown>(file);
}

let rawData: Promise<RawData> | null = null;
let rawDataStamp = '';

/** The data files, read from disk once per build worker, and again when one
    changes (so `ng serve` renders a page from the data as it now stands). */
export async function loadRawData(): Promise<RawData> {
  const stamps = await Promise.all(FILES.map((f) => stat(join(DATA_DIR, f))));
  const stamp = stamps.map((s) => s.mtimeMs).join(':');
  if (!rawData || stamp !== rawDataStamp) {
    rawDataStamp = stamp;
    rawData = Promise.all([
      readJson<RawData['events']>('events.json'),
      readJson<RawData['persons']>('persons.json'),
      readJson<RawData['roles']>('roles.json'),
    ]).then(([events, persons, roles]) => ({ events, persons, roles }));
  }
  return rawData;
}
