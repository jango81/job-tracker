import type { Type } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';

/**
 * Validates a plain request body against a DTO class the way the global
 * `ValidationPipe` does (see `app.setup.ts`): transform to the class, then validate
 * with `whitelist` and `forbidNonWhitelisted`.
 */
export class DtoValidator {
  /**
   * @param dtoClass - The DTO to validate against.
   * @param body - The request body as the client sends it.
   * @returns Names of the invalid or forbidden top-level properties, sorted; empty
   *   when the body is valid.
   */
  async invalidProperties<T extends object>(
    dtoClass: Type<T>,
    body: object,
  ): Promise<string[]> {
    const errors: ValidationError[] = await validate(
      plainToInstance(dtoClass, body),
      { whitelist: true, forbidNonWhitelisted: true },
    );
    return errors.map((error) => error.property).toSorted();
  }
}
