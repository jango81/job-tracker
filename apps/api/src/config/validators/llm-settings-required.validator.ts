import {
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';

/**
 * Requires `LLM_BASE_URL` and `LLM_MODEL` when `LLM_API_KEY` is set. A key without an endpoint
 * or a model cannot make a request, so startup fails instead of the feature failing later.
 * It sits on `LLM_API_KEY` because `IsOptional` skips the validators of an undefined property,
 * and an absent key means the feature is off. The message names the variables, never a value.
 */
@ValidatorConstraint({ name: 'llmSettingsRequired' })
export class LlmSettingsRequiredValidator implements ValidatorConstraintInterface {
  /**
   * @param apiKey - The validated `LLM_API_KEY`.
   * @param args - Validation context; `args.object` holds the endpoint and the model,
   * which are `undefined` when missing or blank.
   * @returns `true` when there is no key, or when both endpoint and model are set.
   */
  validate(apiKey: unknown, args: ValidationArguments): boolean {
    return (
      apiKey === undefined ||
      (Reflect.get(args.object, 'LLM_BASE_URL') !== undefined &&
        Reflect.get(args.object, 'LLM_MODEL') !== undefined)
    );
  }

  /** @returns The message shown when a key is set without its endpoint or model. */
  defaultMessage(): string {
    return 'LLM_BASE_URL and LLM_MODEL must be set when LLM_API_KEY is set';
  }
}
