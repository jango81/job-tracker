import { TextNormalizer } from '@/common/utils/text-normalizer.js';
import { buildVacancyPage } from '../../../test/builders/vacancy-page.builder.js';
import { DraftGrounder } from './draft-grounder.js';

describe('DraftGrounder.choose', () => {
  const grounder = new DraftGrounder(new TextNormalizer());

  it('returns the model value when it is found in the page text', () => {
    const page = buildVacancyPage({ text: 'Acme Oy is hiring.' });

    expect(grounder.choose('Acme Oy', 'Fallback', grounder.prepare(page))).toBe(
      'Acme Oy',
    );
  });

  it('returns the model value when it is found in the page title only', () => {
    const page = buildVacancyPage({
      title: 'Acme Oy careers',
      text: 'Hiring now.',
    });

    expect(grounder.choose('Acme Oy', null, grounder.prepare(page))).toBe(
      'Acme Oy',
    );
  });

  it('returns the fallback when the model value is not on the page', () => {
    const page = buildVacancyPage({ text: 'Acme Oy is hiring.' });

    expect(
      grounder.choose('Invented Ltd', 'Acme Oy', grounder.prepare(page)),
    ).toBe('Acme Oy');
  });

  it('returns the fallback when there is no model value', () => {
    const page = buildVacancyPage({ text: 'Acme Oy is hiring.' });

    expect(grounder.choose(null, 'Acme Oy', grounder.prepare(page))).toBe(
      'Acme Oy',
    );
  });

  it('returns null when the model value is not on the page and there is no fallback', () => {
    const page = buildVacancyPage({ text: 'Acme Oy is hiring.' });

    expect(
      grounder.choose('Invented Ltd', null, grounder.prepare(page)),
    ).toBeNull();
  });

  it('does not find a value inside a longer word', () => {
    const page = buildVacancyPage({ text: 'Oyster is hiring.' });

    expect(grounder.choose('Oy', null, grounder.prepare(page))).toBeNull();
  });

  it('finds a value ignoring case, punctuation and spacing', () => {
    const page = buildVacancyPage({ text: 'ACME   Oy, Helsinki' });

    expect(grounder.choose('acme-oy', null, grounder.prepare(page))).toBe(
      'acme-oy',
    );
  });

  it('finds a value with diacritics as its plain form', () => {
    const page = buildVacancyPage({ text: 'ŌURA is hiring.' });

    expect(grounder.choose('Oura', null, grounder.prepare(page))).toBe('Oura');
  });
});
