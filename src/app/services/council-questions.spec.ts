import { answerText, CouncilQuestion, findLights, isLink, questionOf } from './council-questions';

const questions: CouncilQuestion[] = [
  {
    id: 'q1',
    question: 'Кой води комисията?',
    councillors: [{ fullName: 'Иван Иванов Иванов' }],
    sources: [],
    parts: [
      { text: 'Води я ' },
      { id: 'p1', text: 'Иван', chip: { id: 'c1' } },
      { text: ' и ', strong: true },
      { text: 'още', source: 1 },
      { id: 'p2', text: 'карта', card: { committee: 'budget', role: 'chair', fullName: 'Иван Иванов Иванов' } },
    ],
  },
  { id: 'q2', question: 'Втори?', text: 'Просто.', posts: [{ committee: 'budget' }], sources: [] },
];

describe('council questions', () => {
  it('finds a question by its id and gives its own targets', () => {
    expect(findLights(questions, 'q1')?.councillors).toEqual([{ fullName: 'Иван Иванов Иванов' }]);
    expect(findLights(questions, 'q2')?.posts).toEqual([{ committee: 'budget' }]);
  });

  it('finds a part by its id and gives the part targets', () => {
    expect(findLights(questions, 'p1')?.chip).toEqual({ id: 'c1' });
    expect(findLights(questions, 'p1')?.councillors).toBeUndefined();
  });

  it('gives null for an unknown id and for null', () => {
    expect(findLights(questions, 'nope')).toBeNull();
    expect(findLights(questions, null)).toBeNull();
  });

  it('gives the question that is, or holds, an id', () => {
    expect(questionOf(questions, 'q2')?.id).toBe('q2');
    expect(questionOf(questions, 'p2')?.id).toBe('q1');
    expect(questionOf(questions, 'nope')).toBeNull();
    expect(questionOf(questions, null)).toBeNull();
  });

  it('runs the parts together, or gives the text', () => {
    expect(answerText(questions[0])).toBe('Води я Иван и ощекарта');
    expect(answerText(questions[1])).toBe('Просто.');
  });

  it('tells a link from plain words', () => {
    expect(isLink({ text: 'a', id: 'x', chip: { id: 'c' } })).toBeTrue();
    expect(isLink({ text: 'a', id: 'x', posts: [{}] })).toBeTrue();
    expect(isLink({ text: 'a', card: { committee: 'b', role: 'chair', fullName: 'N' } })).toBeTrue();
    expect(isLink({ text: 'a', strong: true })).toBeFalse();
    expect(isLink({ text: 'a', source: 1 })).toBeFalse();
    expect(isLink({ text: 'a', id: 'x' })).toBeFalse();
    expect(isLink({ text: 'a', chip: { id: 'c' } })).toBeFalse();
  });
});
