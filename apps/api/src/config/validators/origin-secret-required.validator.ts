import {
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';

/**
 * Requires `ORIGIN_SECRET` when `REQUIRE_ORIGIN_SECRET` is true. Hosting sets the flag, so
 * a lost or blank secret stops the API from starting instead of silently disabling the
 * origin check. The message names both variables, never a value.
 */
@ValidatorConstraint({ name: 'originSecretRequired' })
export class OriginSecretRequiredValidator implements ValidatorConstraintInterface {
  /**
   * @param requireSecret - The validated `REQUIRE_ORIGIN_SECRET` flag.
   * @param args - Validation context; `args.object` holds `ORIGIN_SECRET`, which is
   * `undefined` when it is missing or blank.
   * @returns `true` unless the flag is on and the secret is missing.
   */
  validate(requireSecret: unknown, args: ValidationArguments): boolean {
    return (
      requireSecret !== true ||
      Reflect.get(args.object, 'ORIGIN_SECRET') !== undefined
    );
  }

  /** @returns The message shown when the secret is missing while required. */
  defaultMessage(): string {
    return 'ORIGIN_SECRET must be set when REQUIRE_ORIGIN_SECRET is true';
  }
}
