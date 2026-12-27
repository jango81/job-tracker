import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Environment } from '@/common/enums/environment.enum.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { OriginSecretPolicy } from './origin-secret.policy.js';

/**
 * Writes one WARN at startup when the API runs in production without `ORIGIN_SECRET`.
 * Without the secret the protection is silently off, so a forgotten variable would go
 * unnoticed. The message is informational: the compose file also runs as production.
 */
@Injectable()
export class OriginSecretStartupWarning implements OnApplicationBootstrap {
  private readonly logger = new Logger(OriginSecretStartupWarning.name);

  /**
   * @param config - Validated configuration; reads `NODE_ENV`.
   * @param policy - Reports whether the origin secret check is on.
   */
  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly policy: OriginSecretPolicy,
  ) {}

  /** Logs the warning once, when the application bootstraps. */
  onApplicationBootstrap(): void {
    if (this.shouldWarn()) {
      this.logger.warn({
        msg: 'ORIGIN_SECRET is not set: requests are not checked for the trusted proxy secret and X-Forwarded-For is ignored. Set it when the API is behind the proxy.',
      });
    }
  }

  /** @returns `true` in production while the origin secret check is off. */
  private shouldWarn(): boolean {
    return (
      this.config.get('NODE_ENV', { infer: true }) === Environment.PRODUCTION &&
      !this.policy.isEnabled()
    );
  }
}
