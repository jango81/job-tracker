import { PostgresErrorInspector } from '@/database/postgres-error-inspector.js';
import type { SerializedError } from './interfaces/serialized-error.interface.js';

/**
 * Decides what may be written to the log about an error (the `err` serializer of
 * pino). It never throws: a hostile or broken error becomes `{ type: 'unserializable' }`.
 *
 * Ordinary errors keep class, message and stack frames. Database errors (TypeORM
 * `QueryFailedError`, driver errors with a SQLSTATE, anything carrying `driverError`,
 * `query`, `parameters` or constraint detail) are reduced to class name, code and stack
 * frames, because their messages and fields can hold SQL, parameters and user data.
 * Anything that is not an `Error` is logged as its `typeof` only. The stack is rebuilt
 * from frame lines only, and every text is stripped of control characters and capped in
 * size. `AggregateError.errors` are intentionally not serialized.
 */
export class ErrorLogSerializer {
  /** How many levels of `cause` are serialized. */
  private static readonly MAX_CAUSE_DEPTH = 3;

  /** Maximum length of a logged message. */
  private static readonly MAX_MESSAGE_LENGTH = 500;

  /** Maximum length of a logged class name or error code. */
  private static readonly MAX_NAME_LENGTH = 64;

  /** Maximum number of logged stack frames. */
  private static readonly MAX_STACK_FRAMES = 50;

  /** Maximum length of one logged stack frame. */
  private static readonly MAX_FRAME_LENGTH = 300;

  /** Appended to a message that was cut. */
  private static readonly TRUNCATION_MARKER = '...[truncated]';

  /** Matches a stack frame line (`    at fn (file:1:2)`). */
  private static readonly STACK_FRAME_PATTERN = /^\s+at \S/;

  /** Control characters, including line breaks and Unicode line separators. */
  private static readonly CONTROL_CHARACTERS = /[\p{Cc}\p{Zl}\p{Zp}]+/gu;

  /** Class name used when the real one cannot be read. */
  private static readonly FALLBACK_TYPE = 'Error';

  /** Result for an error that could not be serialized. */
  private static readonly UNSERIALIZABLE: SerializedError = {
    type: 'unserializable',
  };

  constructor(
    private readonly databaseErrors: PostgresErrorInspector = new PostgresErrorInspector(),
  ) {}

  /**
   * Converts a thrown value to a log-safe object.
   *
   * @param error - Anything that was thrown or passed as `err` to the logger.
   * @returns The object to write to the log.
   */
  serialize(error: unknown): SerializedError {
    return this.serializeAt(error, 0);
  }

  /** Serializes one error and, up to `MAX_CAUSE_DEPTH`, its cause chain. */
  private serializeAt(error: unknown, depth: number): SerializedError {
    try {
      if (!(error instanceof Error)) {
        return { type: typeof error };
      }
      const type = this.classNameOf(error);
      const serialized: SerializedError = this.databaseErrors.isDatabaseError(
        error,
      )
        ? {
            type,
            code: this.cleanText(
              this.databaseErrors.codeOf(error),
              ErrorLogSerializer.MAX_NAME_LENGTH,
            ),
            stack: this.framesOf(error),
          }
        : {
            type,
            message: this.messageOf(error),
            stack: this.framesOf(error),
          };
      if (
        depth < ErrorLogSerializer.MAX_CAUSE_DEPTH &&
        error.cause !== undefined
      ) {
        serialized.cause = this.serializeAt(error.cause, depth + 1);
      }
      return serialized;
    } catch {
      return { ...ErrorLogSerializer.UNSERIALIZABLE };
    }
  }

  /** Reads the class name from the prototype; tolerates a missing constructor. */
  private classNameOf(error: Error): string {
    const constructorName: unknown =
      Object.getPrototypeOf(error)?.constructor?.name;
    return typeof constructorName === 'string' && constructorName.length > 0
      ? this.cleanText(constructorName, ErrorLogSerializer.MAX_NAME_LENGTH)
      : ErrorLogSerializer.FALLBACK_TYPE;
  }

  /** Reads the message when it is a string, cleaned and capped. */
  private messageOf(error: Error): string {
    return typeof error.message === 'string'
      ? this.cleanText(
          error.message,
          ErrorLogSerializer.MAX_MESSAGE_LENGTH,
          ErrorLogSerializer.TRUNCATION_MARKER,
        )
      : '';
  }

  /**
   * Rebuilds the stack from frame lines only, so it neither repeats the message nor
   * carries other text. The number and length of frames are capped.
   */
  private framesOf(error: Error): string {
    if (typeof error.stack !== 'string') {
      return '';
    }
    return error.stack
      .split('\n')
      .filter((line) => ErrorLogSerializer.STACK_FRAME_PATTERN.test(line))
      .slice(0, ErrorLogSerializer.MAX_STACK_FRAMES)
      .map((line) => this.cleanText(line, ErrorLogSerializer.MAX_FRAME_LENGTH))
      .join('\n');
  }

  /** Replaces control characters (line breaks included) with a space and caps the length. */
  private cleanText(text: string, maxLength: number, marker = ''): string {
    const clean = text.replace(ErrorLogSerializer.CONTROL_CHARACTERS, ' ');
    return clean.length > maxLength
      ? `${clean.slice(0, maxLength)}${marker}`
      : clean;
  }
}
