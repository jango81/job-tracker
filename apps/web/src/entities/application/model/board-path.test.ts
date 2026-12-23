import { describe, expect, it } from 'vitest';
import { boardPathForStage } from './board-path';

describe('boardPathForStage', () => {
  it('gives the plain board for Applied, the board default', () => {
    expect(boardPathForStage('applied')).toBe('/');
  });

  it('keeps any other stage as the stage param of the board', () => {
    expect(boardPathForStage('interview')).toBe('/?stage=interview');
  });
});
