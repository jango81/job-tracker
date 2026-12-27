import { describe, expect, it } from 'vitest';
import {
  buildContactsSearch,
  describeContactResult,
  readContactsSearch,
} from './contact-search';

describe('readContactsSearch', () => {
  it('reads the text and the contact', () => {
    expect(readContactsSearch('?q=Lumo%20Health&contact=abc')).toEqual({
      query: 'Lumo Health',
      contactId: 'abc',
    });
  });

  it('reads an empty text and no contact from a bare path', () => {
    expect(readContactsSearch('')).toEqual({ query: '', contactId: null });
  });

  it('keeps the text exactly as written, spaces included', () => {
    expect(readContactsSearch('?q=%20mia%20').query).toBe(' mia ');
  });
});

describe('buildContactsSearch', () => {
  it('writes the text first and then the contact', () => {
    expect(buildContactsSearch({ query: 'mia', contactId: 'abc' })).toBe(
      '?q=mia&contact=abc',
    );
  });

  it('leaves out a blank text and a missing contact, and gives no ? when nothing is left', () => {
    expect(buildContactsSearch({ query: '', contactId: null })).toBe('');
    expect(buildContactsSearch({ query: '', contactId: 'abc' })).toBe(
      '?contact=abc',
    );
    expect(buildContactsSearch({ query: 'mia', contactId: null })).toBe(
      '?q=mia',
    );
  });

  it('encodes the text so it reads back as written', () => {
    const search = buildContactsSearch({ query: 'a&b c', contactId: null });

    expect(readContactsSearch(search).query).toBe('a&b c');
  });
});

describe('describeContactResult', () => {
  it('is empty while the text is blank', () => {
    expect(describeContactResult(0, '')).toBe('');
    expect(describeContactResult(2, '   ')).toBe('');
  });

  it('says how many rows are shown', () => {
    expect(describeContactResult(0, 'zzz')).toBe('No contacts match');
    expect(describeContactResult(1, 'mia')).toBe('1 contact shown');
    expect(describeContactResult(3, 'a')).toBe('3 contacts shown');
  });
});
