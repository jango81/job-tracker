import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { JwtModuleOptions, JwtOptionsFactory } from '@nestjs/jwt';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { ACCESS_TOKEN_ALGORITHM } from './auth.constants.js';

/**
 * Configures `JwtModule` for access tokens: HS256 with `JWT_ACCESS_SECRET`, a lifetime
 * of `JWT_ACCESS_TTL_SECONDS`, and verification that accepts HS256 only (so `alg: none`
 * or a switched algorithm is rejected).
 */
@Injectable()
export class JwtConfigFactory implements JwtOptionsFactory {
  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /** Builds the module options from the validated configuration. */
  createJwtOptions(): JwtModuleOptions {
    return {
      secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
      signOptions: {
        algorithm: ACCESS_TOKEN_ALGORITHM,
        expiresIn: this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true }),
      },
      verifyOptions: { algorithms: [ACCESS_TOKEN_ALGORITHM] },
    };
  }
}
