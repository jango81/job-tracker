import { ExtractionAnswerReader } from './extraction-answer.reader.js';

describe('ExtractionAnswerReader.read', () => {
  const reader = new ExtractionAnswerReader();

  it('accepts an answer with every field set', () => {
    const answer = reader.read({
      isVacancy: true,
      company: 'Acme Oy',
      role: 'Backend Developer',
      notes: 'Helsinki.',
    });

    expect(answer).toEqual({
      isVacancy: true,
      company: 'Acme Oy',
      role: 'Backend Developer',
      notes: 'Helsinki.',
    });
  });

  it('accepts null for company, role and notes', () => {
    const answer = reader.read({
      isVacancy: false,
      company: null,
      role: null,
      notes: null,
    });

    expect(answer).toMatchObject({ isVacancy: false, company: null });
  });

  it('ignores extra keys in the answer', () => {
    const answer = reader.read({
      isVacancy: true,
      company: null,
      role: 'Pilot',
      notes: null,
      salary: 5000,
    });

    expect(answer).toEqual({
      isVacancy: true,
      company: null,
      role: 'Pilot',
      notes: null,
    });
  });

  it.each([
    ['a string', 'text'],
    ['null', null],
    ['an array', [true]],
  ])('rejects an answer that is %s', (_case, content) => {
    expect(reader.read(content)).toBeNull();
  });

  it('rejects isVacancy that is not a boolean', () => {
    expect(
      reader.read({
        isVacancy: 'true',
        company: null,
        role: null,
        notes: null,
      }),
    ).toBeNull();
  });

  it('rejects a company that is not a string', () => {
    expect(
      reader.read({ isVacancy: true, company: 42, role: null, notes: null }),
    ).toBeNull();
  });

  it('rejects an answer that is missing a key', () => {
    expect(
      reader.read({ isVacancy: true, company: null, role: null }),
    ).toBeNull();
  });
});
