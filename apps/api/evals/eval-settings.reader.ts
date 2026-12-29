import { LlmBaseUrlValidator } from '@/config/validators/llm-base-url.validator.js';
import type { EvalSettingsResult } from './interfaces/eval-settings-result.type.js';

/** Trailing slashes of the base URL, removed as the production settings do. */
const TRAILING_SLASHES = /\/+$/;

/**
 * Reads the eval settings from the environment, with the same rules as the production LLM
 * settings. It never reads a `.env` file and never puts a value into a message.
 */
export class EvalSettingsReader {
  private readonly baseUrlValidator = new LlmBaseUrlValidator();

  /**
   * @param env - The process environment.
   * @returns The settings, or a message that names what is missing or invalid.
   */
  read(env: NodeJS.ProcessEnv): EvalSettingsResult {
    const apiKey = this.optional(env.LLM_API_KEY);
    if (apiKey === undefined) {
      return this.fail(
        'LLM_API_KEY is not set. The eval calls the real provider and needs the key in the environment; it does not read .env files.',
      );
    }
    const baseUrl = this.optional(env.LLM_BASE_URL)?.replace(
      TRAILING_SLASHES,
      '',
    );
    if (baseUrl === undefined) {
      return this.fail('LLM_BASE_URL is not set.');
    }
    if (!this.baseUrlValidator.validate(baseUrl)) {
      return this.fail(
        'LLM_BASE_URL must be an absolute https:// URL (http:// only for localhost or 127.0.0.1) without credentials, query, fragment or whitespace.',
      );
    }
    const models = this.models(env);
    if (models.length === 0) {
      return this.fail(
        'LLM_EVAL_MODELS or LLM_MODEL must name at least one model.',
      );
    }
    const extraBody = this.extraBody(env.LLM_EXTRA_BODY);
    if (extraBody === null) {
      return this.fail(
        'LLM_EXTRA_BODY must be a JSON object, for example {"thinking":{"type":"disabled"}}. Its value is not shown.',
      );
    }
    return {
      ok: true,
      settings: {
        apiKey,
        baseUrl,
        models,
        extraBody,
        sampleIds: this.sampleIds(env),
      },
    };
  }

  /** `LLM_EVAL_MODELS` (comma-separated), or `LLM_MODEL` when it is not set. */
  private models(env: NodeJS.ProcessEnv): string[] {
    return this.list(
      this.optional(env.LLM_EVAL_MODELS) ?? this.optional(env.LLM_MODEL) ?? '',
    );
  }

  /** `LLM_EVAL_SAMPLES` (comma-separated sample ids); empty means every sample. */
  private sampleIds(env: NodeJS.ProcessEnv): string[] {
    return this.list(this.optional(env.LLM_EVAL_SAMPLES) ?? '');
  }

  /** Splits a comma-separated value: trims the items, drops blank ones and duplicates, keeps the order. */
  private list(raw: string): string[] {
    const names = raw
      .split(',')
      .map((name) => name.trim())
      .filter((name) => name !== '');
    return [...new Set(names)];
  }

  /** Parses the extra body; `null` when it is not a JSON object. A missing value means none. */
  private extraBody(raw: string | undefined): Record<string, unknown> | null {
    const text = this.optional(raw);
    if (text === undefined) {
      return {};
    }
    try {
      const parsed: unknown = JSON.parse(text);
      return typeof parsed === 'object' &&
        parsed !== null &&
        !Array.isArray(parsed)
        ? Object.fromEntries(Object.entries(parsed))
        : null;
    } catch {
      return null;
    }
  }

  /** The trimmed value, or `undefined` when it is missing or blank. */
  private optional(value: string | undefined): string | undefined {
    const trimmed = value?.trim() ?? '';
    return trimmed === '' ? undefined : trimmed;
  }

  private fail(message: string): EvalSettingsResult {
    return { ok: false, message };
  }
}
