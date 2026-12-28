import { EvalSettingsReader } from './eval-settings.reader.js';

/** A complete environment for the eval, with the key given as a marker. */
const COMPLETE_ENV: NodeJS.ProcessEnv = {
  LLM_API_KEY: 'key-marker-3f1a',
  LLM_BASE_URL: 'https://llm.example.test/v1/',
  LLM_MODEL: 'model-default',
};

describe('EvalSettingsReader.read', () => {
  const reader = new EvalSettingsReader();

  it('reads the key, the base URL without trailing slashes and the default model', () => {
    const result = reader.read(COMPLETE_ENV);

    expect(result).toEqual({
      ok: true,
      settings: {
        apiKey: 'key-marker-3f1a',
        baseUrl: 'https://llm.example.test/v1',
        models: ['model-default'],
        extraBody: {},
        sampleIds: [],
      },
    });
  });

  it('uses LLM_EVAL_MODELS as a comma-separated list, without duplicates or blanks', () => {
    const result = reader.read({
      ...COMPLETE_ENV,
      LLM_EVAL_MODELS: ' model-a, model-b ,,model-a',
    });

    expect(result).toMatchObject({
      ok: true,
      settings: { models: ['model-a', 'model-b'] },
    });
  });

  it('reads LLM_EVAL_SAMPLES as a list of sample ids, empty when unset', () => {
    const result = reader.read({
      ...COMPLETE_ENV,
      LLM_EVAL_SAMPLES: 'closed-ad, menu-page,,closed-ad',
    });

    expect(result).toMatchObject({
      ok: true,
      settings: { sampleIds: ['closed-ad', 'menu-page'] },
    });
  });

  it('reads the extra body as a JSON object', () => {
    const result = reader.read({
      ...COMPLETE_ENV,
      LLM_EXTRA_BODY: '{"thinking":{"type":"disabled"}}',
    });

    expect(result).toMatchObject({
      ok: true,
      settings: { extraBody: { thinking: { type: 'disabled' } } },
    });
  });

  it('fails without a key and does not print one', () => {
    const result = reader.read({ ...COMPLETE_ENV, LLM_API_KEY: '   ' });

    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).not.toContain('key-marker-3f1a');
  });

  it('fails without any model', () => {
    const result = reader.read({
      LLM_API_KEY: 'key-marker-3f1a',
      LLM_BASE_URL: 'https://llm.example.test/v1',
    });

    expect(result).toMatchObject({
      ok: false,
      message: 'LLM_EVAL_MODELS or LLM_MODEL must name at least one model.',
    });
  });

  it('fails for a base URL that is not https or loopback', () => {
    const result = reader.read({
      ...COMPLETE_ENV,
      LLM_BASE_URL: 'http://llm.example.test/v1',
    });

    expect(result).toMatchObject({ ok: false });
  });

  it('fails for an extra body that is not a JSON object, without echoing it', () => {
    const result = reader.read({
      ...COMPLETE_ENV,
      LLM_EXTRA_BODY: '["secret-marker-9d"]',
    });

    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).not.toContain('secret-marker-9d');
  });
});
