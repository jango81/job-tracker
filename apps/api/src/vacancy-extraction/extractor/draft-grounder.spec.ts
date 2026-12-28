import { buildVacancyPage } from '../../../test/builders/vacancy-page.builder.js';
import { DraftGrounder } from './draft-grounder.js';

describe('DraftGrounder.choose', () => {
  const grounder = new DraftGrounder();

  it('returns the model value when it is found in the page text', () => {
    const page = buildVacancyPage({ text: 'Acme Oy is hiring.' });

    expect(grounder.choose('Acme Oy', 'Fallback', page)).toBe('Acme Oy');
  });

  it('returns the model value when it is found in the page title only', () => {
    const page = buildVacancyPage({
      title: 'Acme Oy careers',
      text: 'Hiring now.',
    });

    expect(grounder.choose('Acme Oy', null, page)).toBe('Acme Oy');
  });

  it('returns the fallback when the model value is not on the page', () => {
    const page = buildVacancyPage({ text: 'Acme Oy is hiring.' });

    expect(grounder.choose('Invented Ltd', 'Acme Oy', page)).toBe('Acme Oy');
  });

  it('returns the fallback when there is no model value', () => {
    const page = buildVacancyPage({ text: 'Acme Oy is hiring.' });

    expect(grounder.choose(null, 'Acme Oy', page)).toBe('Acme Oy');
  });

  it('returns null when the model value is not on the page and there is no fallback', () => {
    const page = buildVacancyPage({ text: 'Acme Oy is hiring.' });

    expect(grounder.choose('Invented Ltd', null, page)).toBeNull();
  });

  it('does not find a value inside a longer word', () => {
    const page = buildVacancyPage({ text: 'Oyster is hiring.' });

    expect(grounder.choose('Oy', null, page)).toBeNull();
  });

  it('finds a value ignoring case, punctuation and spacing', () => {
    const page = buildVacancyPage({ text: 'ACME   Oy, Helsinki' });

    expect(grounder.choose('acme-oy', null, page)).toBe('acme-oy');
  });

  it('finds a value with diacritics as its plain form', () => {
    const page = buildVacancyPage({ text: 'ŌURA is hiring.' });

    expect(grounder.choose('Oura', null, page)).toBe('Oura');
  });
});
