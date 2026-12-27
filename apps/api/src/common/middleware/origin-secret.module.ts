import { Module } from '@nestjs/common';
import { OriginSecretMiddleware } from './origin-secret.middleware.js';
import { OriginSecretPolicy } from './origin-secret.policy.js';

/**
 * Provides the origin secret check: the policy and the request middleware (registered in
 * `configureApp`). Configuration comes from the global `ConfigModule`.
 */
@Module({
  providers: [OriginSecretPolicy, OriginSecretMiddleware],
  exports: [OriginSecretPolicy, OriginSecretMiddleware],
})
export class OriginSecretModule {}
