import { randomBytes } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { PASSWORD_HASHING_OPTIONS } from './auth.constants.js';
import type { PasswordHashingOptions } from './interfaces/password-hashing-options.interface.js';

/**
 * Hashes and verifies passwords with argon2id (the default algorithm of
 * `@node-rs/argon2`; its `Algorithm` const enum is not imported because
 * `isolatedModules` cannot inline it).
 *
 * For a login with an unknown email, `verifyDummy` verifies against a hash made with
 * the same cost, so the response time does not reveal whether the account exists.
 */
@Injectable()
export class PasswordHasher implements OnModuleInit {
  /** Random bytes behind the dummy hash; no user can know them. */
  private static readonly DUMMY_PASSWORD_BYTES = 32;

  private dummyHash: Promise<string> | undefined;

  constructor(
    @Inject(PASSWORD_HASHING_OPTIONS)
    private readonly options: PasswordHashingOptions,
  ) {}

  /** Computes the dummy hash at startup, so the first unknown-email login is not slower. */
  async onModuleInit(): Promise<void> {
    await this.getDummyHash();
  }

  /**
   * Hashes a password with a fresh random salt.
   *
   * @param password - The plain password.
   * @returns The argon2id hash in PHC string format.
   */
  async hash(password: string): Promise<string> {
    return hash(password, this.options);
  }

  /**
   * Checks a password against a stored hash. The cost is read from the hash itself.
   *
   * @param passwordHash - The stored PHC string.
   * @param password - The plain password to check.
   * @returns `true` when the password matches.
   */
  async verify(passwordHash: string, password: string): Promise<boolean> {
    return verify(passwordHash, password);
  }

  /**
   * Spends the same time as `verify` for a login whose email has no account.
   *
   * @param password - The submitted password.
   * @returns Always `false`.
   */
  async verifyDummy(password: string): Promise<false> {
    await verify(await this.getDummyHash(), password);
    return false;
  }

  /** Returns the dummy hash, computing it once on first use. */
  private getDummyHash(): Promise<string> {
    this.dummyHash ??= hash(
      randomBytes(PasswordHasher.DUMMY_PASSWORD_BYTES).toString('base64url'),
      this.options,
    );
    return this.dummyHash;
  }
}
