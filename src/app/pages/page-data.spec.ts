import { TestBed } from '@angular/core/testing';
import type { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';

import { DATA_FILE_LOADER } from '../services/catalog.service';
import type { CouncilQuestion } from '../services/council-questions';
import { councilQuestionsResolver } from './page-data';

/* The questions of „Познаваш ли СОС“ as the council's page gets them: the
   file as it is, and none, rather than a failed visit or build, when the file
   does not load or is not a list. */
describe('councilQuestionsResolver', () => {
  const resolve = (load: (file: string) => Promise<unknown>) => {
    TestBed.configureTestingModule({ providers: [{ provide: DATA_FILE_LOADER, useValue: load }] });
    return TestBed.runInInjectionContext(() => councilQuestionsResolver({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot) as Promise<CouncilQuestion[]>);
  };
  const QUESTION = { id: 'q', question: 'Знаеш ли?', text: 'Да.', sources: [] };

  it('hands over the file as it is', async () => {
    const files: string[] = [];
    const questions = await resolve(async (file) => {
      files.push(file);
      return [QUESTION];
    });
    expect(files).toEqual(['council-questions.json']);
    expect(questions).toEqual([QUESTION]);
  });

  it('hands over none when the file does not load', async () => {
    expect(await resolve(() => Promise.reject(new Error('404')))).toEqual([]);
  });

  it('hands over none when the file is not a list', async () => {
    expect(await resolve(async () => ({ questions: [QUESTION] }))).toEqual([]);
  });
});
