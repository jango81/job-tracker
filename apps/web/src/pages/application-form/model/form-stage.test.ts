import { describe, expect, it } from 'vitest';
import { boardPathForStage, readFormStage } from './form-stage';

describe('readFormStage', () => {
  it.each([
    {
      where: 'a known stage',
      search: '?stage=interview',
      expected: 'interview',
    },
    {
      where: 'the first stage',
      search: '?stage=wishlist',
      expected: 'wishlist',
    },
    {
      where: 'the last stage',
      search: '?stage=rejected',
      expected: 'rejected',
    },
  ])('reads $where', ({ search, expected }) => {
    expect(readFormStage(search)).toBe(expected);
  });

  it.each([
    { where: 'no query string', search: '' },
    { where: 'no stage param', search: '?filter=overdue' },
    { where: 'an empty stage param', search: '?stage=' },
    { where: 'a stage in another case', search: '?stage=Interview' },
    { where: 'an unknown stage', search: '?stage=bogus' },
  ])('falls back to Applied for $where', ({ search }) => {
    expect(readFormStage(search)).toBe('applied');
  });
});

describe('boardPathForStage', () => {
  it('gives the plain board for Applied, the board default', () => {
    expect(boardPathForStage('applied')).toBe('/');
  });

  it('keeps any other stage as the stage param of the board', () => {
    expect(boardPathForStage('interview')).toBe('/?stage=interview');
  });
});
