import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { EMAIL_MAX_LENGTH, PASSWORD_MAX_LENGTH } from '../auth.constants.js';
import { NormalizeEmail } from '../decorators/normalize-email.decorator.js';
import type { Credentials } from '../interfaces/credentials.interface.js';

/**
 * Body of `POST /api/v1/auth/login`. The password has no minimum length here, so a
 * policy change never locks out accounts with older, shorter passwords.
 */
export class LoginDto implements Credentials {
  /** Login email; trimmed and lowercased before validation. */
  @ApiProperty({
    format: 'email',
    maxLength: EMAIL_MAX_LENGTH,
    example: 'jane.doe@example.com',
  })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(EMAIL_MAX_LENGTH)
  email: string;

  /** Account password. */
  @ApiProperty({
    maxLength: PASSWORD_MAX_LENGTH,
    example: 'correct horse battery staple',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password: string;
}
