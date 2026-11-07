import 'reflect-metadata';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsString,
  Length,
  validateSync,
  ValidationError,
  ValidateNested,
} from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { ValidationExceptionFactory } from './validation-exception-factory.js';

class ContactDto {
  @IsEmail()
  email: string;
}

class ApplicationDto {
  @IsString()
  @Length(1, 5)
  company: string;

  @IsInt()
  count: number;

  @ValidateNested({ each: true })
  @Type(() => ContactDto)
  contacts: ContactDto[];
}

const factory = new ValidationExceptionFactory();

/** Runs class-validator on a plain body and passes the errors to the factory. */
function validate(body: object, forbidUnknown = false) {
  const errors = validateSync(plainToInstance(ApplicationDto, body), {
    whitelist: forbidUnknown,
    forbidNonWhitelisted: forbidUnknown,
  });
  return factory.create(errors);
}

describe('ValidationExceptionFactory.create', () => {
  it('reports every invalid field, not only the first', () => {
    const exception = validate({ company: 5, count: 'x', contacts: [] });

    expect(exception.errors.map((e) => e.pointer)).toEqual([
      '#/company',
      '#/company',
      '#/count',
    ]);
  });

  it('uses a JSON Pointer with the array index for nested fields', () => {
    const exception = validate({
      company: 'Acme',
      count: 1,
      contacts: [{ email: 'ok@example.com' }, { email: 'not-an-email' }],
    });

    expect(exception.errors).toEqual([
      { pointer: '#/contacts/1/email', detail: 'email must be an email' },
    ]);
  });

  it('never echoes the rejected value', () => {
    const exception = validate({
      company: 'secret-company-name',
      count: 1,
      contacts: [],
    });

    expect(JSON.stringify(exception.errors)).not.toContain(
      'secret-company-name',
    );
  });

  it('percent-encodes pointer segments for the fragment form', () => {
    const errors = [
      Object.assign(new ValidationError(), {
        property: 'a b/c',
        constraints: { isString: 'a b/c must be a string' },
      }),
    ];

    const exception = factory.create(errors);

    expect(exception.errors[0].pointer).toBe('#/a%20b~1c');
  });

  it('caps the list at 50 entries', () => {
    const errors = Array.from({ length: 60 }, (_, index) =>
      Object.assign(new ValidationError(), {
        property: `field${index}`,
        constraints: { isString: 'must be a string' },
      }),
    );

    const exception = factory.create(errors);

    expect(exception.errors).toHaveLength(50);
  });

  it('truncates a long detail to 200 characters', () => {
    const errors = [
      Object.assign(new ValidationError(), {
        property: 'name',
        constraints: { isString: 'x'.repeat(500) },
      }),
    ];

    const exception = factory.create(errors);

    expect(exception.errors[0].detail).toHaveLength(200);
  });

  it('uses a fixed detail for an unknown property', () => {
    const exception = validate(
      { company: 'Acme', count: 1, contacts: [], extra: 1 },
      true,
    );

    expect(exception.errors).toEqual([
      { pointer: '#/extra', detail: 'Unknown field.' },
    ]);
  });

  it('does not cut a pointer inside a percent escape', () => {
    const errors = [
      Object.assign(new ValidationError(), {
        property: 'a' + '\u00e9'.repeat(60),
        constraints: { isString: 'must be a string' },
      }),
    ];

    const pointer = factory.create(errors).errors[0].pointer;

    expect(pointer.length).toBeLessThanOrEqual(200);
    expect(() => decodeURIComponent(pointer)).not.toThrow();
  });
});
