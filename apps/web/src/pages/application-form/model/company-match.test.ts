import { describe, expect, it } from 'vitest';
import { companyMatches } from './company-match';

// The cases of `apps/api/src/common/utils/company-name-matcher.spec.ts`, in the same order. The
// over-limit cases use 200 characters, the API's limit.
const LIMIT = 200;

describe('companyMatches', () => {
  it('matches a name with a legal form to the same name without it', () => {
    expect(companyMatches('Acme Oy', 'Acme')).toBe(true);
  });

  it('matches a shorter name to a longer name that starts with its words', () => {
    expect(companyMatches('Acme', 'Acme Bank')).toBe(true);
  });

  it('matches a longer name to a shorter name whose words it starts with', () => {
    expect(companyMatches('Acme Bank', 'Acme')).toBe(true);
  });

  it('does not match two names that only share their first word', () => {
    expect(companyMatches('Acme Bank', 'Acme Foods')).toBe(false);
  });

  it('does not match a recruiting agency to the employer', () => {
    expect(companyMatches('Nordic Staffing Oy', 'Acme Oy')).toBe(false);
  });

  it('does not match a name that is only a prefix of a longer word', () => {
    expect(companyMatches('Acme', 'Acmefoods')).toBe(false);
  });

  it.each([
    ['the first name is empty', '', 'Acme'],
    ['the second name is empty', 'Acme', ''],
    ['both names are empty', '', ''],
  ])('never matches when %s', (_case, first, second) => {
    expect(companyMatches(first, second)).toBe(false);
  });

  it.each([
    ['the first name is whitespace only', '   ', 'Acme'],
    ['the second name is whitespace only', 'Acme', ' \t '],
    ['both names are whitespace only', '  ', '  '],
  ])('never matches when %s', (_case, first, second) => {
    expect(companyMatches(first, second)).toBe(false);
  });

  it('matches a name that consists only of a legal form to itself', () => {
    expect(companyMatches('Oy', 'Oy')).toBe(true);
  });

  it('matches SAS to SAS, a company whose whole name is a legal form', () => {
    expect(companyMatches('SAS', 'SAS')).toBe(true);
  });

  it('matches SAS Institute to SAS by their leading words', () => {
    expect(companyMatches('SAS Institute', 'SAS')).toBe(true);
  });

  it('matches a name of exactly the longest compared length', () => {
    const name = 'a'.repeat(LIMIT);

    expect(companyMatches(name, name)).toBe(true);
  });

  it.each([
    ['the first name', 'a'.repeat(LIMIT + 1), 'Acme'],
    ['the second name', 'Acme', 'a'.repeat(LIMIT + 1)],
  ])(
    'never matches when %s is longer than the limit',
    (_case, first, second) => {
      expect(companyMatches(first, second)).toBe(false);
    },
  );

  it('ignores case', () => {
    expect(companyMatches('ACME oy', 'acme')).toBe(true);
  });

  it('ignores diacritics', () => {
    expect(companyMatches('Ōura Oy', 'Oura')).toBe(true);
  });

  it('drops a legal form from both names', () => {
    expect(companyMatches('Acme Ltd.', 'Acme GmbH')).toBe(true);
  });

  it('drops a multi-word legal form', () => {
    expect(companyMatches('Acme Sp. z o.o.', 'Acme')).toBe(true);
  });

  it('drops a legal form that is followed by another legal form', () => {
    expect(companyMatches('Acme Oy Ab', 'Acme')).toBe(true);
  });

  it('does not match AG Insurance to AS Insurance, which are different companies', () => {
    expect(companyMatches('AG Insurance', 'AS Insurance')).toBe(false);
  });

  it('drops a leading Finnish legal form together with a trailing one', () => {
    expect(companyMatches('Oy Acme Ab', 'Acme')).toBe(true);
  });

  it('drops a leading Swedish legal form', () => {
    expect(companyMatches('AB Volvo', 'Volvo')).toBe(true);
  });

  it('keeps a legal form in the middle of a name', () => {
    expect(companyMatches('Acme Oy Foods', 'Acme Foods')).toBe(false);
  });

  it('matches a dotted legal form to the bare name', () => {
    expect(companyMatches('Acme B.V.', 'Acme')).toBe(true);
  });

  it('matches a slash legal form to the same name without it', () => {
    expect(companyMatches('Acme A/S', 'Acme')).toBe(true);
  });
});
