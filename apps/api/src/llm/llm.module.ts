import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { LlmClient } from './llm-client.js';
import { LLM_REQUEST } from './llm.constants.js';
import { OpenAiCompatibleClient } from './openai-compatible.client.js';
import { LlmResponseParser } from './llm-response.parser.js';

/**
 * Provides the `LlmClient` token. The client is built from the validated `LLM_*` settings;
 * without a key, base URL and model it is not configured and sends nothing. Configuration
 * comes from the global `ConfigModule`.
 */
@Module({
  providers: [
    LlmResponseParser,
    {
      provide: LlmClient,
      inject: [ConfigService, LlmResponseParser],
      useFactory: (
        config: ConfigService<EnvironmentVariables, true>,
        parser: LlmResponseParser,
      ) =>
        new OpenAiCompatibleClient(
          {
            apiKey: config.get('LLM_API_KEY', { infer: true }),
            baseUrl: config.get('LLM_BASE_URL', { infer: true }),
            model: config.get('LLM_MODEL', { infer: true }),
            extraBody: config.get('LLM_EXTRA_BODY', { infer: true }),
            timeoutMs: LLM_REQUEST.TIMEOUT_MS,
          },
          parser,
        ),
    },
  ],
  exports: [LlmClient],
})
export class LlmModule {}
