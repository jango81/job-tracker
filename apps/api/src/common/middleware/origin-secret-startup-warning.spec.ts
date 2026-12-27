import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { OriginSecretPolicy } from './origin-secret.policy.js';
import { OriginSecretStartupWarning } from './origin-secret-startup-warning.js';

const ORIGIN_SECRET = 'origin-secret-for-unit-tests-0123456789';

/** Builds the warning for a `NODE_ENV` with the secret on or off. */
function buildWarning(
  nodeEnv: string,
  originSecret?: string,
): OriginSecretStartupWarning {
  const config = new ConfigService<EnvironmentVariables, true>({
    NODE_ENV: nodeEnv,
    ORIGIN_SECRET: originSecret,
  });
  return new OriginSecretStartupWarning(config, new OriginSecretPolicy(config));
}

describe('OriginSecretStartupWarning', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes one WARN in production when ORIGIN_SECRET is not set', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});

    buildWarning('production').onApplicationBootstrap();

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('writes nothing in production when ORIGIN_SECRET is set', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});

    buildWarning('production', ORIGIN_SECRET).onApplicationBootstrap();

    expect(warn).not.toHaveBeenCalled();
  });

  it.each(['development', 'test'])(
    'writes nothing in %s when ORIGIN_SECRET is not set',
    (nodeEnv) => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => {});

      buildWarning(nodeEnv).onApplicationBootstrap();

      expect(warn).not.toHaveBeenCalled();
    },
  );

  it('does not write the secret value in the warning', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});

    buildWarning('production').onApplicationBootstrap();

    expect(JSON.stringify(warn.mock.calls)).not.toContain(ORIGIN_SECRET);
  });
});
