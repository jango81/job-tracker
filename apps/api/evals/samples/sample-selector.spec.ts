import type { EvalSample } from '../interfaces/eval-sample.interface.js';
import { SampleSelector } from './sample-selector.js';

/** A minimal sample with the given id; the selector only reads the id. */
function buildSample(id: string): EvalSample {
  return {
    id,
    source: 'synthetic',
    html: Buffer.from(''),
    expected: null,
    injection: false,
    forbiddenValues: [],
    mustKeepInNotes: [],
    mustNotKeepInNotes: [],
    missingFacts: [],
  };
}

describe('SampleSelector.select', () => {
  const samples = [
    buildSample('en-plain'),
    buildSample('menu-page'),
    buildSample('real:8'),
  ];
  const selector = new SampleSelector();

  it('keeps every sample when no ids are requested', () => {
    expect(selector.select(samples, []).map((sample) => sample.id)).toEqual([
      'en-plain',
      'menu-page',
      'real:8',
    ]);
  });

  it('keeps only the requested samples, in the order of the set', () => {
    expect(
      selector
        .select(samples, ['real:8', 'en-plain'])
        .map((sample) => sample.id),
    ).toEqual(['en-plain', 'real:8']);
  });

  it('fails naming the ids that match no sample', () => {
    expect(() => selector.select(samples, ['en-plain', 'typo-id'])).toThrow(
      'LLM_EVAL_SAMPLES names unknown sample id(s): typo-id',
    );
  });
});
