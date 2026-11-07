import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '@/database/database.module.js';
import { UsersModule } from '@/users/users.module.js';
import { AccessTokenService } from './access-token.service.js';
import { AuthController } from './auth.controller.js';
import { ARGON2_OPTIONS, PASSWORD_HASHING_OPTIONS } from './auth.constants.js';
import { AuthService } from './auth.service.js';
import { Session } from './entities/session.entity.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { JwtConfigFactory } from './jwt-config.factory.js';
import { AccessTokenResponseMapper } from './mappers/access-token-response.mapper.js';
import { PasswordHasher } from './password-hasher.service.js';
import { RefreshTokenCookie } from './refresh-token-cookie.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import { JwtStrategy } from './strategies/jwt.strategy.js';

/**
 * Authentication: password hashing, access tokens (JWT) and login sessions with
 * rotating refresh tokens. Registers the global `JwtAuthGuard`: every route needs an
 * access token unless it is marked `@Public()`.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Session]),
    DatabaseModule,
    UsersModule,
    JwtModule.registerAsync({ useClass: JwtConfigFactory }),
  ],
  controllers: [AuthController],
  providers: [
    { provide: PASSWORD_HASHING_OPTIONS, useValue: ARGON2_OPTIONS },
    PasswordHasher,
    AccessTokenService,
    RefreshTokenService,
    JwtStrategy,
    AuthService,
    RefreshTokenCookie,
    AccessTokenResponseMapper,
    // Registered after the rate limit guard (ThrottlingModule is imported first).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AuthModule {}
