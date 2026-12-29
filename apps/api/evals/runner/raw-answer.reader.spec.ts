import { RawAnswerReader } from './raw-answer.reader.js';

/** Notes with no value; tests override only the keys they need. */
const EMPTY_NOTES = {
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

/** Builds the answer the model gave, with the given notes. */
function answerWith(notes: unknown): unknown {
  return { isVacancy: true, company: 'Acme Oy', role: 'Engineer', notes };
}

describe('RawAnswerReader.read', () => {
  const reader = new RawAnswerReader();

  it('joins the values of the notes, one per line, in table order', () => {
    const answer = reader.read(
      answerWith({
        ...EMPTY_NOTES,
        location: 'Oulu',
        requirements: ['Python', 'SQL'],
      }),
    );

    expect(answer.rawNotes).toBe('Oulu\nPython\nSQL');
  });

  it('keeps the code-written labels out of the text', () => {
    const answer = reader.read(
      answerWith({ ...EMPTY_NOTES, requirements: ['Python'], tech: ['Go'] }),
    );

    expect(answer.rawNotes).toBe('Python\nGo');
    expect(answer.rawNotes).not.toMatch(/Requirements|Tech/);
  });

  it('counts a notes object with only null and empty values as no notes', () => {
    const answer = reader.read(
      answerWith({ ...EMPTY_NOTES, location: '   ', tech: [], other: [null] }),
    );

    expect(answer).toEqual({
      rawCompany: 'Acme Oy',
      rawRole: 'Engineer',
      rawNotes: null,
      rawConversions: [],
      rawFilledFields: [],
      rawOther: [],
    });
  });

  it('counts null notes as no notes', () => {
    const answer = reader.read(answerWith(null));

    expect(answer).toEqual({
      rawCompany: 'Acme Oy',
      rawRole: 'Engineer',
      rawNotes: null,
      rawConversions: [],
      rawFilledFields: [],
      rawOther: [],
    });
  });

  it('counts a text given for a list field as converted', () => {
    const answer = reader.read(answerWith({ ...EMPTY_NOTES, tech: 'Docker' }));

    expect(answer).toEqual({
      rawCompany: 'Acme Oy',
      rawRole: 'Engineer',
      rawNotes: 'Docker',
      rawConversions: [{ field: 'tech', direction: 'text-as-list' }],
      rawFilledFields: ['tech'],
      rawOther: [],
    });
  });

  it('counts a list given for a text field as converted and joins its values in the text', () => {
    const answer = reader.read(
      answerWith({ ...EMPTY_NOTES, location: ['Oulu', 'Remote'] }),
    );

    expect(answer).toEqual({
      rawCompany: 'Acme Oy',
      rawRole: 'Engineer',
      rawNotes: 'Oulu\nRemote',
      rawConversions: [{ field: 'location', direction: 'list-as-text' }],
      rawFilledFields: ['location'],
      rawOther: [],
    });
  });

  it('counts both directions of conversion in one answer', () => {
    const answer = reader.read(
      answerWith({
        ...EMPTY_NOTES,
        status: ['Closed', 'position filled'],
        advantages: 'Kubernetes',
      }),
    );

    expect(answer.rawConversions).toEqual([
      { field: 'status', direction: 'list-as-text' },
      { field: 'advantages', direction: 'text-as-list' },
    ]);
  });

  it('does not count an empty list in a text field as converted', () => {
    const answer = reader.read(answerWith({ ...EMPTY_NOTES, location: [] }));

    expect(answer.rawConversions).toEqual([]);
  });

  it('reads the items of other as the model wrote them', () => {
    const answer = reader.read(
      answerWith({ ...EMPTY_NOTES, other: ['Relocation support', ' Pets '] }),
    );

    expect(answer.rawOther).toEqual(['Relocation support', 'Pets']);
  });

  it('skips a value of another type, which the production reader refuses', () => {
    const answer = reader.read(
      answerWith({ ...EMPTY_NOTES, location: 4027, tech: ['Go'] }),
    );

    expect(answer.rawNotes).toBe('Go');
  });

  it('reads an old text form of notes as text', () => {
    const answer = reader.read(answerWith('Helsinki.'));

    expect(answer).toEqual({
      rawCompany: 'Acme Oy',
      rawRole: 'Engineer',
      rawNotes: 'Helsinki.',
      rawConversions: [],
      rawFilledFields: [],
      rawOther: [],
    });
  });

  it('reads the company and the role, and gives null for a blank or missing one', () => {
    const answer = reader.read({
      isVacancy: true,
      company: '  Acme Oy ',
      role: '   ',
      notes: null,
    });

    expect(answer).toMatchObject({ rawCompany: 'Acme Oy', rawRole: null });
  });

  it('reads a missing answer as no values', () => {
    expect(reader.read(null)).toEqual({
      rawCompany: null,
      rawRole: null,
      rawNotes: null,
      rawConversions: [],
      rawFilledFields: [],
      rawOther: [],
    });
  });

  it('lists the notes fields that hold a non-blank value, in table order', () => {
    const answer = reader.read(
      answerWith({
        ...EMPTY_NOTES,
        salary: '4.027 EUR',
        tech: ['Go'],
        location: '  ',
      }),
    );

    expect(answer.rawFilledFields).toEqual(['salary', 'tech']);
  });

  it('counts a text given for a list field as filled', () => {
    const answer = reader.read(answerWith({ ...EMPTY_NOTES, tech: 'Docker' }));

    expect(answer.rawFilledFields).toEqual(['tech']);
  });

  it('lists no field for blank values or for a missing answer', () => {
    expect(
      reader.read(answerWith({ ...EMPTY_NOTES, location: ' ', other: [null] }))
        .rawFilledFields,
    ).toEqual([]);
    expect(reader.read(null).rawFilledFields).toEqual([]);
  });
});
