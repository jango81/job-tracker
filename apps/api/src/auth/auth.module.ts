import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ARGON2_OPTIONS, PASSWORD_HASHING_OPTIONS } from './auth.constants.js';
import { Session } from './entities/session.entity.js';
import { PasswordHasher } from './password-hasher.js';

/** Authentication: password hashing and login sessions with rotating refresh tokens. */
@Module({
  imports: [TypeOrmModule.forFeature([Session])],
  providers: [
    { provide: PASSWORD_HASHING_OPTIONS, useValue: ARGON2_OPTIONS },
    PasswordHasher,
  ],
})
export class AuthModule {}
