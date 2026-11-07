import { QueryFailedError } from 'typeorm';
import { DomainException } from '@/exceptions/domain.exception.js';
import { ErrorType } from '@/exceptions/enums/error-type.enum.js';
import { ErrorLogSerializer } from './error-log-serializer.js';

const SQL = 'INSERT INTO users (email, password_hash) VALUES ($1, $2)';
const PARAMETERS = ['jane@example.com', 'argon2-hash-value'];

/** A pg DatabaseError lookalike: SQLSTATE code plus detail fields with user data. */
function buildPgError(): Error {
  return Object.assign(
    new Error(
      'duplicate key value violates unique constraint "users_email_key"',
    ),
    {
      code: '23505',
      detail: 'Key (email)=(jane@example.com) already exists.',
      table: 'users',
      constraint: 'users_email_key',
    },
  );
}

describe('ErrorLogSerializer.serialize', () => {
  const serializer = new ErrorLogSerializer();

  it('keeps type, message and stack of an ordinary error', () => {
    const error = new TypeError('cannot read property x');

    const serialized = serializer.serialize(error);

    expect(serialized).toMatchObject({
      type: 'TypeError',
      message: 'cannot read property x',
    });
    expect(serialized.stack).toContain('error-log-serializer.spec.ts');
  });

  it('removes line breaks and control characters from a kept message', () => {
    const error = new Error('first\nfake log line {"level":"info"}\r\u0000end');

    const serialized = serializer.serialize(error);

    expect(serialized.message).toBe('first fake log line {"level":"info"} end');
    expect(serialized.stack).not.toContain('fake log line');
  });

  it('reduces a QueryFailedError to class, code and stack frames', () => {
    const driverError = Object.assign(
      new Error('relation "secret" does not exist'),
      { code: '42P01' },
    );
    const error = new QueryFailedError(SQL, PARAMETERS, driverError);

    const serialized = serializer.serialize(error);

    expect(serialized).toMatchObject({
      type: 'QueryFailedError',
      code: '42P01',
    });
    expect(serialized).not.toHaveProperty('message');
    const text = JSON.stringify(serialized);
    expect(text).not.toContain('INSERT');
    expect(text).not.toContain('jane@example.com');
    expect(text).not.toContain('secret');
    expect(serialized.stack).toMatch(/^\s+at /);
  });

  it('reduces a driver error with a SQLSTATE and detail fields', () => {
    const serialized = serializer.serialize(buildPgError());

    expect(serialized).toMatchObject({ type: 'Error', code: '23505' });
    const text = JSON.stringify(serialized);
    expect(text).not.toContain('jane@example.com');
    expect(text).not.toContain('users_email_key');
  });

  it('sanitizes a database error that is the cause of an ordinary error', () => {
    const error = new Error('save failed', { cause: buildPgError() });

    const serialized = serializer.serialize(error);

    expect(serialized.message).toBe('save failed');
    expect(serialized.cause).toMatchObject({ code: '23505' });
    expect(JSON.stringify(serialized)).not.toContain('jane@example.com');
  });

  it('logs only the type of a value that is not an Error', () => {
    const serialized = serializer.serialize({ password: 'hunter2' });

    expect(serialized).toEqual({ type: 'object' });
  });

  it('rebuilds the stack from frame lines only', () => {
    const error = new Error('boom');
    error.stack =
      'Error: boom\n    at real (file.ts:1:1)\ninjected line\n    at other (file.ts:2:2)';

    const serialized = serializer.serialize(error);

    expect(serialized.stack).toBe(
      '    at real (file.ts:1:1)\n    at other (file.ts:2:2)',
    );
  });

  it('caps the number and length of stack frames', () => {
    const error = new Error('boom');
    const frame = '    at ' + 'x'.repeat(1000);
    error.stack = Array.from({ length: 80 }, () => frame).join('\n');

    const lines = serializer.serialize(error).stack?.split('\n') ?? [];

    expect(lines).toHaveLength(50);
    expect(lines[0]).toHaveLength(300);
  });

  it('truncates a huge message with a marker', () => {
    const error = new Error('m'.repeat(5000));

    const message = serializer.serialize(error).message ?? '';

    expect(message).toBe('m'.repeat(500) + '...[truncated]');
  });

  it('removes a line break from the class name and caps its length', () => {
    class Named extends Error {}
    Object.defineProperty(Named, 'name', {
      value: 'Bad\nName' + 'x'.repeat(100),
    });

    const type = serializer.serialize(new Named('x')).type;

    expect(type).not.toContain('\n');
    expect(type).toHaveLength(64);
  });

  it('does not throw when a getter of the error throws', () => {
    const error = new Error('boom');
    Object.defineProperty(error, 'message', {
      get() {
        throw new Error('getter failed');
      },
    });

    expect(serializer.serialize(error)).toEqual({ type: 'unserializable' });
  });

  it('does not throw when the constructor is null', () => {
    const error = new Error('boom');
    Object.defineProperty(error, 'constructor', { value: null });

    expect(serializer.serialize(error)).toMatchObject({ message: 'boom' });
  });

  it('survives a non-string stack and message', () => {
    const error = new Error('boom');
    Object.defineProperty(error, 'stack', { value: 42 });
    Object.defineProperty(error, 'message', { value: { x: 1 } });

    expect(serializer.serialize(error)).toMatchObject({
      message: '',
      stack: '',
    });
  });

  it('keeps the message of a DomainException that has a detail', () => {
    class FixtureException extends DomainException {
      readonly errorType = ErrorType.RESOURCE_NOT_FOUND;
    }

    const serialized = serializer.serialize(new FixtureException('Not yours.'));

    expect(serialized).toMatchObject({
      type: 'FixtureException',
      message: 'Not yours.',
    });
  });

  it('keeps the message of a plain error with table and detail properties', () => {
    const error = Object.assign(new Error('kept message'), {
      table: 'users',
      detail: 'x',
    });

    expect(serializer.serialize(error).message).toBe('kept message');
  });
});
