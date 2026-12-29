import { ExtractionAnswerReader } from './extraction-answer.reader.js';

/** Notes with no fact; tests override only the keys they need. */
const NO_NOTES = {
  status: null,
  location: null,
  employment: null,
  salary: null,
  published: null,
  deadline: null,
  startDate: null,
  requirements: [],
  tech: [],
  advantages: [],
  tasks: [],
  offer: [],
  other: [],
};

describe('ExtractionAnswerReader.read', () => {
  const reader = new ExtractionAnswerReader();

  it('accepts an answer with every field set', () => {
    const answer = reader.read({
      isVacancy: true,
      company: 'Acme Oy',
      role: 'Backend Developer',
      notes: {
        ...NO_NOTES,
        location: 'Helsinki',
        requirements: ['Python'],
        tech: ['Docker'],
      },
    });

    expect(answer).toEqual({
      isVacancy: true,
      company: 'Acme Oy',
      role: 'Backend Developer',
      notes: {
        ...NO_NOTES,
        location: 'Helsinki',
        requirements: ['Python'],
        tech: ['Docker'],
      },
    });
  });

  it('accepts null for company, role and notes', () => {
    const answer = reader.read({
      isVacancy: false,
      company: null,
      role: null,
      notes: null,
    });

    expect(answer).toEqual({
      isVacancy: false,
      company: null,
      role: null,
      notes: null,
    });
  });

  it('ignores extra keys in the answer and in the notes', () => {
    const answer = reader.read({
      isVacancy: true,
      company: null,
      role: 'Pilot',
      notes: { ...NO_NOTES, salaryAmount: 5000 },
      salary: 5000,
    });

    expect(answer).toEqual({
      isVacancy: true,
      company: null,
      role: 'Pilot',
      notes: NO_NOTES,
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

  it('reads notes that is blank text as no notes', () => {
    expect(
      reader.read({
        isVacancy: true,
        company: null,
        role: 'Engineer',
        notes: '  ',
      }),
    ).toEqual({
      isVacancy: true,
      company: null,
      role: 'Engineer',
      notes: null,
    });
  });

  it('reads notes that is empty text as no notes', () => {
    expect(
      reader.read({ isVacancy: false, company: null, role: null, notes: '' }),
    ).toEqual({ isVacancy: false, company: null, role: null, notes: null });
  });

  it('rejects the old text form of notes', () => {
    expect(
      reader.read({
        isVacancy: true,
        company: null,
        role: null,
        notes: 'Helsinki.',
      }),
    ).toBeNull();
  });

  it('reads a missing field and a blank text as no fact', () => {
    const answer = reader.read({
      isVacancy: true,
      company: null,
      role: null,
      notes: { location: '   ', requirements: '' },
    });

    expect(answer).toMatchObject({
      notes: {
        location: null,
        requirements: [],
        status: null,
        other: [],
      },
    });
  });

  it('joins a list of texts for a text field with "; "', () => {
    const answer = reader.read({
      isVacancy: true,
      company: null,
      role: null,
      notes: { ...NO_NOTES, status: ['Closed', 'position filled'] },
    });

    expect(answer).toMatchObject({
      notes: { status: 'Closed; position filled' },
    });
  });

  it('reads one text for a list field as a list of one', () => {
    const answer = reader.read({
      isVacancy: true,
      company: null,
      role: null,
      notes: { ...NO_NOTES, tech: 'Docker' },
    });

    expect(answer).toMatchObject({ notes: { tech: ['Docker'] } });
  });

  it('drops null items of a list', () => {
    const answer = reader.read({
      isVacancy: true,
      company: null,
      role: null,
      notes: { ...NO_NOTES, tech: ['Java', null] },
    });

    expect(answer).toMatchObject({ notes: { tech: ['Java'] } });
  });

  it.each([
    ['a number in a text field', { location: 4027 }],
    ['a boolean in a text field', { location: true }],
    ['a number in a list field', { tech: [1] }],
    ['a nested list in a list field', { tech: [['Java']] }],
    ['an object in a text field', { location: { city: 'Vaasa' } }],
  ])('rejects %s', (_case, fields) => {
    expect(
      reader.read({
        isVacancy: true,
        company: null,
        role: null,
        notes: { ...NO_NOTES, ...fields },
      }),
    ).toBeNull();
  });

  it('rejects notes that is an array', () => {
    expect(
      reader.read({ isVacancy: true, company: null, role: null, notes: [] }),
    ).toBeNull();
  });
});
