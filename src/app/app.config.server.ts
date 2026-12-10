import { mergeApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';

import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import { DATA_FILE_LOADER, RAW_DATA_LOADER } from './services/catalog.service';
import { loadRawData, readDataFile } from './server-data';

/** The app as the build runs it to write the pages to HTML: the data comes from disk. */
export const config = mergeApplicationConfig(appConfig, {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    { provide: RAW_DATA_LOADER, useValue: loadRawData },
    { provide: DATA_FILE_LOADER, useValue: readDataFile },
  ],
});
