import { describe, expect, it } from 'vitest';
import { movedToStageText } from './moved-to-stage-text';

describe('movedToStageText', () => {
  it('names the card and the stage it went to', () => {
    expect(movedToStageText('Acme Corp', 'interview')).toBe(
      'Moved Acme Corp to the end of Interview.',
    );
  });
});
