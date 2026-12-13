/* The questions of „Познаваш ли СОС“ against the real data files. The
   questions are written by hand, councillors.json and committees.json are
   generated: after a new run of the generator, this is the test that says
   which answer the data no longer bears out. */

import committeesJson from '../../../../public/data/committees.json';
import questionsJson from '../../../../public/data/council-questions.json';
import councillorsJson from '../../../../public/data/councillors.json';
import type { CouncilQuestion } from '../council-questions';
import type { CommitteesData } from './committees';
import type { CouncillorsData } from './councillors';
import { checkQuestions } from './question-lights';

const questions = questionsJson as unknown as CouncilQuestion[];
const council = councillorsJson as unknown as CouncillorsData;
const committees = committeesJson as unknown as CommitteesData;

describe('council-questions.json', () => {
  it('has questions', () => {
    expect(questions.length).toBeGreaterThanOrEqual(1);
  });

  it('says nothing the data does not bear out', () => {
    expect(checkQuestions(questions, council, committees)).toEqual([]);
  });
});
