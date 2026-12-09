import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ContractError } from './contract-error';
import { parseResponse } from './parse-response';

const ENDPOINT = 'GET /items/:id';
const SENTINEL = 'private-value-7f3a';

const itemSchema = z.object({
  id: z.string(),
  name: z.string(),
  tags: z.array(z.object({ label: z.string() })),
});

function buildItem(overrides: Record<string, unknown> = {}): unknown {
  return {
    id: 'item-1',
    name: 'Lumo Health',
    tags: [{ label: 'remote' }],
    ...overrides,
  };
}

describe('parseResponse', () => {
  it('returns the parsed data when the body matches the schema', () => {
    const data = parseResponse(itemSchema, buildItem(), ENDPOINT);

    expect(data).toEqual({
      id: 'item-1',
      name: 'Lumo Health',
      tags: [{ label: 'remote' }],
    });
  });

  it('strips unknown keys at the top level and in nested objects', () => {
    const body = buildItem({
      extraTopLevel: 'new server field',
      tags: [{ label: 'remote', extraNested: 'new server field' }],
    });

    const data = parseResponse(itemSchema, body, ENDPOINT);

    expect(data).toEqual({
      id: 'item-1',
      name: 'Lumo Health',
      tags: [{ label: 'remote' }],
    });
    expect(data).not.toHaveProperty('extraTopLevel');
    expect(data.tags[0]).not.toHaveProperty('extraNested');
  });

  it('throws a ContractError with the endpoint and the issue path when a field does not match', () => {
    const body = buildItem({ name: 42 });

    let thrown: unknown;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      parseResponse(itemSchema, body, ENDPOINT);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ContractError);
    const error = thrown as ContractError;
    expect(error.endpoint).toBe(ENDPOINT);
    expect(error.issues).toEqual([
      {
        path: ['name'],
        code: 'invalid_type',
        message: expect.any(String) as unknown,
      },
    ]);
  });

  it('logs once at error level with a constant message, the endpoint and the issues', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() =>
      parseResponse(itemSchema, buildItem({ name: 42 }), ENDPOINT),
    ).toThrow(ContractError);

    expect(spy).toHaveBeenCalledOnce();
    expect(spy).toHaveBeenCalledWith(
      'API response does not match its contract',
      {
        endpoint: ENDPOINT,
        issues: [
          {
            path: ['name'],
            code: 'invalid_type',
            message: expect.any(String) as unknown,
          },
        ],
      },
    );
  });

  it('keeps response values out of the log and the error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // The mismatched field holds the sentinel, and so does a valid sibling.
    const body = buildItem({ id: SENTINEL, name: { secret: SENTINEL } });

    let thrown: unknown;
    try {
      parseResponse(itemSchema, body, ENDPOINT);
    } catch (error) {
      thrown = error;
    }

    const error = thrown as ContractError;
    expect(JSON.stringify(spy.mock.calls)).not.toContain(SENTINEL);
    expect(
      JSON.stringify({
        name: error.name,
        message: error.message,
        endpoint: error.endpoint,
        issues: error.issues,
      }),
    ).not.toContain(SENTINEL);
  });

  it('reports an empty path when the whole body is not an object, without logging the body', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const html = '<html><body>Gateway timeout</body></html>';

    let thrown: unknown;
    try {
      parseResponse(itemSchema, html, ENDPOINT);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ContractError);
    expect((thrown as ContractError).issues).toEqual([
      {
        path: [],
        code: 'invalid_type',
        message: expect.any(String) as unknown,
      },
    ]);
    expect(JSON.stringify(spy.mock.calls)).not.toContain('<html');
  });
});
