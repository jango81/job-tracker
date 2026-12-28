import { BodyBuffer } from './body-buffer.js';

describe('BodyBuffer', () => {
  it('returns the chunks in order when the body outgrows the initial capacity', () => {
    const first = Buffer.alloc(60_000, 'a');
    const second = Buffer.alloc(90_000, 'b');
    const body = new BodyBuffer(200_000);

    body.append(first);
    body.append(second);

    expect(body.toBuffer().equals(Buffer.concat([first, second]))).toBe(true);
  });

  it('accepts a body of exactly the limit', () => {
    const body = new BodyBuffer(4);

    expect(body.append(Buffer.from('abcd'))).toBe(true);
    expect(body.toBuffer().toString()).toBe('abcd');
  });

  it('refuses a chunk that crosses the limit and does not store it', () => {
    const body = new BodyBuffer(4);
    body.append(Buffer.from('abc'));

    expect(body.append(Buffer.from('de'))).toBe(false);
    expect(body.toBuffer().toString()).toBe('abc');
  });
});
