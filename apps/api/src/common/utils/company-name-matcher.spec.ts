import {
  CompanyNameMatcher,
  MAX_COMPARED_NAME_LENGTH,
} from './company-name-matcher.js';
import { TextNormalizer } from './text-normalizer.js';

describe('CompanyNameMatcher.matches', () => {
  const matcher = new CompanyNameMatcher(new TextNormalizer());

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('matches a name with a legal form to the same name without it', () => {
    const matched = matcher.matches('Acme Oy', 'Acme');

    expect(matched).toBe(true);
  });

  it('matches a shorter name to a longer name that starts with its words', () => {
    const matched = matcher.matches('Acme', 'Acme Bank');

    expect(matched).toBe(true);
  });

  it('matches a longer name to a shorter name whose words it starts with', () => {
    const matched = matcher.matches('Acme Bank', 'Acme');

    expect(matched).toBe(true);
  });

  it('does not match two names that only share their first word', () => {
    const matched = matcher.matches('Acme Bank', 'Acme Foods');

    expect(matched).toBe(false);
  });

  it('does not match a recruiting agency to the employer', () => {
    const matched = matcher.matches('Nordic Staffing Oy', 'Acme Oy');

    expect(matched).toBe(false);
  });

  it('does not match a name that is only a prefix of a longer word', () => {
    const matched = matcher.matches('Acme', 'Acmefoods');

    expect(matched).toBe(false);
  });

  it.each([
    ['the page name is empty', '', 'Acme'],
    ['the draft name is empty', 'Acme', ''],
    ['both names are empty', '', ''],
  ])('never matches when %s', (_case, pageName, draftName) => {
    const matched = matcher.matches(pageName, draftName);

    expect(matched).toBe(false);
  });

  it.each([
    ['the page name is whitespace only', '   ', 'Acme'],
    ['the draft name is whitespace only', 'Acme', ' \t '],
    ['both names are whitespace only', '  ', '  '],
  ])('never matches when %s', (_case, pageName, draftName) => {
    const matched = matcher.matches(pageName, draftName);

    expect(matched).toBe(false);
  });

  it('matches a name that consists only of a legal form to itself', () => {
    const matched = matcher.matches('Oy', 'Oy');

    expect(matched).toBe(true);
  });

  it('matches SAS to SAS, a company whose whole name is a legal form', () => {
    const matched = matcher.matches('SAS', 'SAS');

    expect(matched).toBe(true);
  });

  it('matches SAS Institute to SAS by their leading words', () => {
    const matched = matcher.matches('SAS Institute', 'SAS');

    expect(matched).toBe(true);
  });

  it('matches a name of exactly the longest compared length', () => {
    const name = 'a'.repeat(MAX_COMPARED_NAME_LENGTH);

    const matched = matcher.matches(name, name);

    expect(matched).toBe(true);
  });

  it.each([
    ['the page name', 'a'.repeat(MAX_COMPARED_NAME_LENGTH + 1), 'Acme'],
    ['the draft name', 'Acme', 'a'.repeat(MAX_COMPARED_NAME_LENGTH + 1)],
  ])(
    'never matches when %s is longer than the limit',
    (_case, pageName, draftName) => {
      const matched = matcher.matches(pageName, draftName);

      expect(matched).toBe(false);
    },
  );

  it('does not normalise any name when one of them is over the limit', () => {
    const normalize = vi.spyOn(TextNormalizer.prototype, 'normalize');
    const longName = 'Acme '.repeat(MAX_COMPARED_NAME_LENGTH);

    matcher.matches(longName, 'Acme');

    expect(normalize).not.toHaveBeenCalled();
  });

  it('ignores case', () => {
    const matched = matcher.matches('ACME oy', 'acme');

    expect(matched).toBe(true);
  });

  it('ignores diacritics', () => {
    const matched = matcher.matches('Ōura Oy', 'Oura');

    expect(matched).toBe(true);
  });

  it('drops a legal form from the page name and the draft name', () => {
    const matched = matcher.matches('Acme Ltd.', 'Acme GmbH');

    expect(matched).toBe(true);
  });

  it('drops a multi-word legal form', () => {
    const matched = matcher.matches('Acme Sp. z o.o.', 'Acme');

    expect(matched).toBe(true);
  });

  it('drops a legal form that is followed by another legal form', () => {
    const matched = matcher.matches('Acme Oy Ab', 'Acme');

    expect(matched).toBe(true);
  });

  it('does not match AG Insurance to AS Insurance, which are different companies', () => {
    const matched = matcher.matches('AG Insurance', 'AS Insurance');

    expect(matched).toBe(false);
  });

  it('drops a leading Finnish legal form together with a trailing one', () => {
    const matched = matcher.matches('Oy Acme Ab', 'Acme');

    expect(matched).toBe(true);
  });

  it('drops a leading Swedish legal form', () => {
    const matched = matcher.matches('AB Volvo', 'Volvo');

    expect(matched).toBe(true);
  });

  it('keeps a legal form in the middle of a name', () => {
    const matched = matcher.matches('Acme Oy Foods', 'Acme Foods');

    expect(matched).toBe(false);
  });

  it('matches a dotted legal form to the bare name', () => {
    const matched = matcher.matches('Acme B.V.', 'Acme');

    expect(matched).toBe(true);
  });

  it('matches a slash legal form to the same name without it', () => {
    const matched = matcher.matches('Acme A/S', 'Acme');

    expect(matched).toBe(true);
  });
});
