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

/** Returns the value an action throws, and fails the test if it returns. */
function captureThrow(action: () => unknown): unknown {
  try {
    action();
  } catch (reason: unknown) {
    return reason;
  }
  throw new Error('expected the call to throw');
}

function assertContractError(error: unknown): asserts error is ContractError {
  expect(error).toBeInstanceOf(ContractError);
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
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const thrown = captureThrow(() =>
      parseResponse(itemSchema, buildItem({ name: 42 }), ENDPOINT),
    );

    assertContractError(thrown);
    expect(thrown.endpoint).toBe(ENDPOINT);
    expect(thrown.issues).toEqual([
      {
        path: ['name'],
        code: 'invalid_type',
        message: expect.any(String) as unknown,
      },
    ]);
  });

  it('logs once at error level with a constant message, the endpoint and the issues', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const thrown = captureThrow(() =>
      parseResponse(itemSchema, buildItem({ name: 42 }), ENDPOINT),
    );

    assertContractError(thrown);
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

  it('adds the log context to the log line without replacing the endpoint or the issues', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const thrown = captureThrow(() =>
      parseResponse(itemSchema, buildItem({ name: 42 }), ENDPOINT, {
        status: 400,
        endpoint: 'overwritten',
      }),
    );

    assertContractError(thrown);
    expect(spy).toHaveBeenCalledOnce();
    expect(spy).toHaveBeenCalledWith(
      'API response does not match its contract',
      expect.objectContaining({ status: 400, endpoint: ENDPOINT }),
    );
  });

  it('keeps response values out of the log and the error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // The mismatched field holds the sentinel, and so does a valid sibling.
    const body = buildItem({ id: SENTINEL, name: { secret: SENTINEL } });

    const thrown = captureThrow(() =>
      parseResponse(itemSchema, body, ENDPOINT),
    );

    assertContractError(thrown);
    expect(JSON.stringify(spy.mock.calls)).not.toContain(SENTINEL);
    expect(
      JSON.stringify({
        name: thrown.name,
        message: thrown.message,
        endpoint: thrown.endpoint,
        issues: thrown.issues,
      }),
    ).not.toContain(SENTINEL);
  });

  it('reports an empty path when the whole body is not an object, without logging the body', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const html = '<html><body>Gateway timeout</body></html>';

    const thrown = captureThrow(() =>
      parseResponse(itemSchema, html, ENDPOINT),
    );

    assertContractError(thrown);
    expect(thrown.issues).toEqual([
      {
        path: [],
        code: 'invalid_type',
        message: expect.any(String) as unknown,
      },
    ]);
    expect(JSON.stringify(spy.mock.calls)).not.toContain('<html');
  });
});
