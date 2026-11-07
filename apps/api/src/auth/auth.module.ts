import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccessTokenService } from './access-token.service.js';
import { ARGON2_OPTIONS, PASSWORD_HASHING_OPTIONS } from './auth.constants.js';
import { Session } from './entities/session.entity.js';
import { JwtConfigFactory } from './jwt-config.factory.js';
import { PasswordHasher } from './password-hasher.js';
import { RefreshTokenService } from './refresh-token.service.js';

/**
 * Authentication: password hashing, access tokens (JWT) and login sessions with
 * rotating refresh tokens.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Session]),
    JwtModule.registerAsync({ useClass: JwtConfigFactory }),
  ],
  providers: [
    { provide: PASSWORD_HASHING_OPTIONS, useValue: ARGON2_OPTIONS },
    PasswordHasher,
    AccessTokenService,
    RefreshTokenService,
  ],
})
export class AuthModule {}
