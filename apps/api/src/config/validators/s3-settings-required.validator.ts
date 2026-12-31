import {
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';

/** The variables that must accompany `S3_ACCESS_KEY_ID`. */
const COMPANION_VARIABLES = [
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_SECRET_ACCESS_KEY',
] as const;

/**
 * Requires every other `S3_*` variable when `S3_ACCESS_KEY_ID` is set, so a half-configured
 * storage stops the startup. It sits on the access key because an absent key means the feature
 * is off. The message names the missing variables, never a value.
 */
@ValidatorConstraint({ name: 's3SettingsRequired' })
export class S3SettingsRequiredValidator implements ValidatorConstraintInterface {
  /**
   * @param accessKeyId - The validated `S3_ACCESS_KEY_ID`.
   * @param args - Validation context; `args.object` holds the companions, which are
   * `undefined` when missing or blank.
   * @returns `true` when there is no key, or when every companion is set.
   */
  validate(accessKeyId: unknown, args: ValidationArguments): boolean {
    return accessKeyId === undefined || this.missing(args).length === 0;
  }

  /** @returns The message naming the missing variables. */
  defaultMessage(args: ValidationArguments): string {
    return `${this.missing(args).join(', ')} must be set when S3_ACCESS_KEY_ID is set`;
  }

  private missing(args: ValidationArguments): string[] {
    return COMPANION_VARIABLES.filter(
      (name) => Reflect.get(args.object, name) === undefined,
    );
  }
}
