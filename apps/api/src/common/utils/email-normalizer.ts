import { Injectable } from '@nestjs/common';

/**
 * Brings an email into its stored form. Emails are stored lowercase (the database
 * enforces it), so `A@X.io` and ` a@x.io ` are one account. This is the only place
 * that defines the form: request DTOs and `UsersService` both use it.
 */
@Injectable()
export class EmailNormalizer {
  /**
   * @param email - Email as entered by the user.
   * @returns The email without surrounding whitespace, in lowercase.
   */
  normalize(email: string): string {
    return email.trim().toLowerCase();
  }
}
