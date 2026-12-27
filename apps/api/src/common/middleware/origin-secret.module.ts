import { Module } from '@nestjs/common';
import { OriginSecretMiddleware } from './origin-secret.middleware.js';
import { OriginSecretPolicy } from './origin-secret.policy.js';
import { OriginSecretStartupWarning } from './origin-secret-startup-warning.js';

/**
 * Provides the origin secret check: the policy, the request middleware (registered in
 * `configureApp`) and the startup warning. Configuration comes from the global
 * `ConfigModule`.
 */
@Module({
  providers: [
    OriginSecretPolicy,
    OriginSecretMiddleware,
    OriginSecretStartupWarning,
  ],
  exports: [OriginSecretPolicy, OriginSecretMiddleware],
})
export class OriginSecretModule {}
