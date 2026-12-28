import { describe, expect, it } from 'vitest';
import { applyDraft, NO_MARKS, undoDraft } from './autofill-draft';

const EMPTY = { company: '', role: '', notes: '' };
const DRAFT = { company: 'Acme', role: 'Developer', notes: 'Hybrid.' };

describe('applyDraft', () => {
  it('leaves a field with the same text untouched and untagged', () => {
    const result = applyDraft({ ...EMPTY, company: ' acme ' }, NO_MARKS, DRAFT);

    expect(result.changes).toEqual({ role: 'Developer', notes: 'Hybrid.' });
    expect(result.marks.company).toEqual({});
    expect(result.notice).toBe(
      'Filled in role and notes from the job ad. Check them before you save.',
    );
  });

  it('names what was missing', () => {
    const result = applyDraft(EMPTY, NO_MARKS, { ...DRAFT, company: null });

    expect(result.marks.company).toEqual({ missing: true });
    expect(result.notice).toBe(
      'Filled in role and notes from the job ad. Check them before you save. Company wasn’t on the page.',
    );
  });

  it('names what differs', () => {
    const result = applyDraft({ ...EMPTY, role: 'Designer' }, NO_MARKS, {
      ...DRAFT,
      notes: null,
    });

    expect(result.notice).toBe(
      'Filled in company from the job ad. Check it before you save. Notes weren’t on the page. Your role differs from the page. Choose which to keep.',
    );
  });

  it('says when there is nothing new', () => {
    const result = applyDraft(DRAFT, NO_MARKS, DRAFT);

    expect(result.changes).toEqual({});
    expect(result.notice).toBe('Nothing new to fill in.');
  });
});

describe('undoDraft', () => {
  it('restores the value and tag of an earlier autofill', () => {
    const result = undoDraft(
      { ...NO_MARKS, company: { tagged: true } },
      {
        values: { ...EMPTY, company: 'Earlier' },
        marks: { ...NO_MARKS, company: { tagged: true } },
      },
    );

    expect(result.changes).toEqual({ company: 'Earlier' });
    expect(result.marks.company).toEqual({ tagged: true });
  });
});
