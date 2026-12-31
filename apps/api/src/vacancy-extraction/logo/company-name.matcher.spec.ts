import type { CompanyName } from '../interfaces/company-name.interface.js';
import { TextNormalizer } from '../text-normalizer.js';
import { CompanyNameMatcher } from './company-name.matcher.js';

const normalizer = new TextNormalizer();
const matcher = new CompanyNameMatcher(normalizer);

function parse(value: string): CompanyName {
  const name = matcher.parse(value);
  if (name === null) {
    throw new Error(`No name in ${value}`);
  }
  return name;
}

describe('CompanyNameMatcher.parse', () => {
  it.each([
    'Acme Oy',
    'Acme Oyj',
    'Acme AB',
    'Acme Ltd.',
    'Acme Limited',
    'Acme LLC',
    'Acme, Inc.',
    'Acme GmbH',
    'Acme AG',
    'Acme S.A.',
    'Acme SA',
    'Acme B.V.',
    'Acme BV',
    'Acme N.V.',
    'Acme A/S',
    'Acme AS',
    'Acme ApS',
    'Acme PLC',
    'Acme SAS',
    'Acme SARL',
    'Acme S.r.l.',
    'Acme SRL',
    'Acme S.p.A.',
    'Acme SpA',
    'Acme KG',
    'Acme KB',
    'Acme HB',
    'Acme OÜ',
    'Acme Sp. z o.o.',
    'Acme GmbH & Co. KG',
    'Oy Acme Ab',
    'AB Acme',
    'A/S Acme',
    'Acme Oy Ltd',
  ])('drops the legal forms of %s', (value) => {
    expect(parse(value).core).toBe('acme');
  });

  it('keeps a legal form in the middle of a name', () => {
    expect(parse('Acme AG Systems').core).toBe('acme ag systems');
  });

  it.each([
    { value: 'SAS Northwind', core: 'sas northwind' },
    { value: 'AG Lumikki', core: 'ag lumikki' },
    { value: 'AS Kuukivi', core: 'as kuukivi' },
    { value: 'SA Acme', core: 'sa acme' },
  ])('keeps the first word of $value', ({ value, core }) => {
    expect(parse(value).core).toBe(core);
  });

  it.each(['Oy Lumikki Ab', 'OÜ Lumikki', 'GmbH Lumikki'])(
    'drops a form written first in %s',
    (value) => {
      expect(parse(value).core).toBe('lumikki');
    },
  );

  it('reads only the start of a very long name before normalising it', () => {
    const normalize = vi.spyOn(normalizer, 'normalize');

    matcher.parse('\uFDFA'.repeat(100_000));

    expect(normalize).toHaveBeenCalledExactlyOnceWith('\uFDFA'.repeat(300));
    normalize.mockRestore();
  });

  it.each([
    { value: 'AB', core: 'ab' },
    { value: 'Oy Ab', core: 'oy' },
    { value: 'S.A.', core: 's a' },
  ])('keeps at least one word of $value', ({ value, core }) => {
    expect(parse(value).core).toBe(core);
  });

  it.each([null, '', '   ', '&!?'])('returns null for %o', (value) => {
    expect(matcher.parse(value)).toBeNull();
  });

  // Quadratic work on this takes minutes, so the default test timeout is the check.
  it('stays linear for a huge run of legal forms', () => {
    const name = matcher.parseNormalized(`${'oy '.repeat(300_000)}acme`);

    expect(name?.core).toBe('acme');
  });
});

describe('CompanyNameMatcher.isNamedIn', () => {
  it.each([
    { name: 'Acme Oy', text: 'The ACME logo' },
    { name: 'Lumikki Systems Oy', text: 'lumikki-systems.png' },
    { name: 'Lumikki Systems Oy', text: 'lumikkisystems' },
    { name: 'Lumikki Systems Oy', text: 'lumikkisystemsoy' },
    { name: 'Ромашка', text: 'Логотип компании «Ромашка»' },
  ])('finds $name in $text', ({ name, text }) => {
    const searched = normalizer.normalize(text);

    expect(matcher.isNamedIn(parse(name), searched)).toBe(true);
  });

  it.each([
    { name: 'Acme', text: 'Acmex team' },
    { name: 'Lumikki Systems', text: 'Systems by Lumikki' },
  ])('does not find $name in $text', ({ name, text }) => {
    const searched = normalizer.normalize(text);

    expect(matcher.isNamedIn(parse(name), searched)).toBe(false);
  });
});

describe('CompanyNameMatcher.isSameCompany', () => {
  it.each([
    { first: 'Acme Oy', second: 'ACME Ltd' },
    { first: 'Lumikki Systems', second: 'LumikkiSystems Oy' },
  ])('matches $first with $second', ({ first, second }) => {
    expect(matcher.isSameCompany(parse(first), parse(second))).toBe(true);
  });

  it('does not match a longer name', () => {
    expect(matcher.isSameCompany(parse('Acme'), parse('Acme Staffing'))).toBe(
      false,
    );
  });
});

describe('CompanyNameMatcher.canMatchUrl', () => {
  it.each([
    { name: 'HP Inc', expected: false },
    { name: 'A B', expected: false },
    { name: 'IBM', expected: true },
  ])('is $expected for $name', ({ name, expected }) => {
    expect(matcher.canMatchUrl(parse(name))).toBe(expected);
  });
});
