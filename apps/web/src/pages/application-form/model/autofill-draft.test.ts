import { describe, expect, it } from 'vitest';
import { applyDraft, NO_MARKS, undoDraft } from './autofill-draft';

const OLD_LOGO = 'a'.repeat(64);
const NEW_LOGO = 'b'.repeat(64);
const EMPTY = { company: '', role: '', notes: '' };
const DRAFT = {
  company: 'Acme',
  role: 'Developer',
  notes: 'Hybrid.',
  notesShortened: false,
  logoKey: null,
};
const SHORTENED = { ...DRAFT, notesShortened: true };

describe('applyDraft', () => {
  it('leaves a field with the same text untouched and untagged', () => {
    const result = applyDraft(
      { ...EMPTY, company: ' acme ' },
      NO_MARKS,
      DRAFT,
      null,
    );

    expect(result.changes).toEqual({ role: 'Developer', notes: 'Hybrid.' });
    expect(result.marks.company).toEqual({});
    expect(result.notice).toBe(
      'Filled in role and notes from the job ad. Check them before you save.',
    );
  });

  it('names what was missing', () => {
    const result = applyDraft(
      EMPTY,
      NO_MARKS,
      { ...DRAFT, company: null },
      null,
    );

    expect(result.marks.company).toEqual({ missing: true });
    expect(result.notice).toBe(
      'Filled in role and notes from the job ad. Check them before you save. Company wasn’t on the page.',
    );
  });

  it('names what differs', () => {
    const result = applyDraft(
      { ...EMPTY, role: 'Designer' },
      NO_MARKS,
      {
        ...DRAFT,
        notes: null,
      },
      null,
    );

    expect(result.notice).toBe(
      'Filled in company from the job ad. Check it before you save. Notes weren’t on the page. Your role differs from the page. Choose which to keep.',
    );
  });

  it('says when there is nothing new', () => {
    const result = applyDraft(DRAFT, NO_MARKS, DRAFT, null);

    expect(result.changes).toEqual({});
    expect(result.notice).toBe('Nothing new to fill in.');
  });

  it('adds that some details did not fit in Notes when the API shortened them', () => {
    const result = applyDraft(EMPTY, NO_MARKS, SHORTENED, null);

    expect(result.notice).toBe(
      'Filled in company, role and notes from the job ad. Check them before you save. Some details didn’t fit in Notes. Check the vacancy page for the rest.',
    );
  });

  it('adds the same sentence when the found notes are only offered', () => {
    const result = applyDraft(
      { ...EMPTY, notes: 'My notes' },
      NO_MARKS,
      SHORTENED,
      null,
    );

    expect(result.marks.notes).toEqual({
      suggestion: 'Hybrid.',
      shortened: true,
    });
    expect(result.notice).toBe(
      'Filled in company and role from the job ad. Check them before you save. Your notes differ from the page. Choose which to keep. Some details didn’t fit in Notes. Check the vacancy page for the rest.',
    );
  });

  it('marks an offered company as not shortened, even when the notes were', () => {
    const result = applyDraft(
      { ...EMPTY, company: 'Mine' },
      NO_MARKS,
      SHORTENED,
      null,
    );

    expect(result.marks.company).toEqual({ suggestion: 'Acme' });
  });

  it('leaves the notice as it was when the notes were not shortened', () => {
    const result = applyDraft(EMPTY, NO_MARKS, DRAFT, null);

    expect(result.notice).not.toContain('didn’t fit in Notes');
  });
});

describe('applyDraft with a company logo', () => {
  const WITH_LOGO = { ...DRAFT, logoKey: NEW_LOGO };

  it('replaces the current logo and says so after what was filled in', () => {
    const result = applyDraft(EMPTY, NO_MARKS, WITH_LOGO, OLD_LOGO);

    expect(result.logoKey).toBe(NEW_LOGO);
    expect(result.notice).toBe(
      'Filled in company, role and notes from the job ad. Check them before you save. Added the company logo.',
    );
  });

  it('says only that the logo was added when no field was filled', () => {
    const result = applyDraft(DRAFT, NO_MARKS, WITH_LOGO, null);

    expect(result.notice).toBe('Added the company logo.');
  });

  it('does not announce the logo that is already there', () => {
    const result = applyDraft(DRAFT, NO_MARKS, WITH_LOGO, NEW_LOGO);

    expect(result.notice).toBe('Nothing new to fill in.');
  });

  it('clears the current logo when the result has none', () => {
    const result = applyDraft(DRAFT, NO_MARKS, DRAFT, OLD_LOGO);

    expect(result.logoKey).toBeNull();
    expect(result.notice).toBe('Nothing new to fill in.');
  });
});

describe('undoDraft', () => {
  it('restores the logo from before the result', () => {
    const result = undoDraft(NO_MARKS, {
      values: EMPTY,
      marks: NO_MARKS,
      logoKey: OLD_LOGO,
    });

    expect(result.logoKey).toBe(OLD_LOGO);
  });

  it('restores the value and tag of an earlier autofill', () => {
    const result = undoDraft(
      { ...NO_MARKS, company: { tagged: true } },
      {
        values: { ...EMPTY, company: 'Earlier' },
        marks: { ...NO_MARKS, company: { tagged: true } },
        logoKey: null,
      },
    );

    expect(result.changes).toEqual({ company: 'Earlier' });
    expect(result.marks.company).toEqual({ tagged: true });
  });
});
