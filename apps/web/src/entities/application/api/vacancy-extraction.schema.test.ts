import { describe, expect, it } from 'vitest';
import { vacancyDraftSchema } from './vacancy-extraction.schema';

const DRAFT_ID = '7d0c2a64-3b1e-4f8a-9c57-2e4b6a1d8f90';
const WEBP_DATA_URL = 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAw';

/** A draft as the API sends it, with the given logo value (`undefined` leaves the key out). */
function draftWithLogo(logo: unknown) {
  return {
    company: 'Northwind Oy',
    role: 'AI Developer',
    notes: null,
    notesShortened: false,
    quota: { limit: 30, remaining: 26, resetsAt: '2099-01-02T00:00:00Z' },
    logo,
  };
}

describe('vacancyDraftSchema logo', () => {
  it('keeps a logo with its draft id and its WebP data URL', () => {
    const draft = vacancyDraftSchema.parse(
      draftWithLogo({ draftId: DRAFT_ID, dataUrl: WEBP_DATA_URL }),
    );

    expect(draft.logo).toEqual({ draftId: DRAFT_ID, dataUrl: WEBP_DATA_URL });
  });

  it('reads null as no logo', () => {
    expect(vacancyDraftSchema.parse(draftWithLogo(null)).logo).toBeNull();
  });

  it('reads a missing logo, as an older API sends it, as no logo', () => {
    const { logo: _notSent, ...withoutLogo } = draftWithLogo(null);

    expect(vacancyDraftSchema.parse(withoutLogo).logo).toBeNull();
  });

  it.each([
    [
      'a draft id that is not a UUID',
      { draftId: 'draft-1', dataUrl: WEBP_DATA_URL },
    ],
    [
      'a data URL that is not WebP',
      { draftId: DRAFT_ID, dataUrl: 'data:image/png;base64,AAAA' },
    ],
    [
      'a javascript: address',
      { draftId: DRAFT_ID, dataUrl: 'javascript:alert(1)' },
    ],
    [
      'an http address',
      { draftId: DRAFT_ID, dataUrl: 'https://example.com/logo.webp' },
    ],
    [
      'a data URL with characters outside base64',
      { draftId: DRAFT_ID, dataUrl: 'data:image/webp;base64,<svg>' },
    ],
    ['a value that is not an object', 'logo.webp'],
  ])('reads %s as no logo, and keeps the rest of the draft', (_case, logo) => {
    const draft = vacancyDraftSchema.parse(draftWithLogo(logo));

    expect(draft.logo).toBeNull();
    expect(draft.company).toBe('Northwind Oy');
    expect(draft.role).toBe('AI Developer');
  });
});
