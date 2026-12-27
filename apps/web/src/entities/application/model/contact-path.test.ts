import { describe, expect, it } from 'vitest';
import { contactPath } from './contact-path';

describe('contactPath', () => {
  it('links to the contacts page with the contact in the contact parameter', () => {
    const path = contactPath('50000000-0000-4000-8000-0000000000a1');

    expect(path).toBe('/contacts?contact=50000000-0000-4000-8000-0000000000a1');
  });

  it('encodes the id, so an id with reserved characters stays one parameter', () => {
    const path = contactPath('a&b=c d');
    const params = new URLSearchParams(path.split('?')[1]);

    expect(path.startsWith('/contacts?')).toBe(true);
    expect([...params.keys()]).toEqual(['contact']);
    expect(params.get('contact')).toBe('a&b=c d');
  });
});
