import {
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';

/** The logo storage variables. Either credential turns the feature on, so all of them are then required. */
const S3_SETTING_NAMES = [
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_PUBLIC_URL',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
] as const;

/**
 * Requires all six S3 variables when either credential is set. Without credentials the logo
 * feature is off, and the four other values are optional. The validator sits on both
 * credentials, because `IsOptional` skips an unset one, so whichever is set runs the check.
 * The message names only the missing variables, never a value.
 */
@ValidatorConstraint({ name: 's3SettingsRequired' })
export class S3SettingsRequiredValidator implements ValidatorConstraintInterface {
  /**
   * @param _credential - The validated credential. Only its presence matters here.
   * @param args - Validation context; `args.object` holds the other S3 variables, which are
   * `undefined` when missing or blank.
   * @returns `true` when none of the six variables is missing.
   */
  validate(_credential: unknown, args: ValidationArguments): boolean {
    return this.missingSettings(args).length === 0;
  }

  /** @returns The message that lists the missing variables by name. */
  defaultMessage(args: ValidationArguments): string {
    const missing = this.missingSettings(args).join(', ');
    return `${missing} must be set when S3_ACCESS_KEY_ID or S3_SECRET_ACCESS_KEY is set (all six S3 variables are required together)`;
  }

  /** Names of the S3 variables that are `undefined` on the object. */
  private missingSettings(args: ValidationArguments): string[] {
    return S3_SETTING_NAMES.filter(
      (name) => Reflect.get(args.object, name) === undefined,
    );
  }
}
