import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { JwtModuleOptions, JwtOptionsFactory } from '@nestjs/jwt';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import {
  ACCESS_TOKEN_ALGORITHM,
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
} from './auth.constants.js';

/**
 * Configures `JwtModule` for access tokens: HS256 with `JWT_ACCESS_SECRET`, a lifetime
 * of `JWT_ACCESS_TTL_SECONDS`, the `iss` and `aud` claims, and verification that
 * accepts HS256 and that issuer and audience only (so `alg: none`, a switched
 * algorithm or a token minted for another purpose is rejected).
 */
@Injectable()
export class JwtConfigFactory implements JwtOptionsFactory {
  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /** Builds the module options from the validated configuration. */
  createJwtOptions(): JwtModuleOptions {
    // Keep secret, algorithm, issuer and audience in sync with JwtStrategy, which
    // verifies the tokens on incoming requests.
    return {
      secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
      signOptions: {
        algorithm: ACCESS_TOKEN_ALGORITHM,
        expiresIn: this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true }),
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
      },
      verifyOptions: {
        algorithms: [ACCESS_TOKEN_ALGORITHM],
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
      },
    };
  }
}
