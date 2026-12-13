import { formatSteps, parseSteps } from '../../../src/plan/service/steps';

describe('steps', () => {
  it('FR-WEEK-03 parseSteps nhận [x] [X] [ ] và thiếu dấu cách; formatSteps quay vòng', () => {
    const steps = parseSteps(['[x] a', '[X] b', '[ ] c', '[x]d', 'e']);
    expect(steps).toEqual([
      { text: 'a', done: true },
      { text: 'b', done: true },
      { text: 'c', done: false },
      { text: 'd', done: true },
      { text: 'e', done: false },
    ]);
    expect(formatSteps(steps)).toEqual(['[x] a', '[x] b', 'c', '[x] d', 'e']);
    expect(parseSteps(formatSteps(steps))).toEqual(steps);
  });
});
