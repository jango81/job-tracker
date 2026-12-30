import { LogoStorage } from '@/company-logos/logo-storage.js';

/**
 * A `LogoStorage` double whose only setting is whether logos are on. Nothing is uploaded:
 * the vacancy steps never save a logo, and the e2e tests read the draft from Redis instead.
 */
export class FakeLogoStorage extends LogoStorage {
  readonly isConfigured: boolean;

  /** @param isConfigured - `true` turns logos on for the test. */
  constructor(isConfigured: boolean) {
    super();
    this.isConfigured = isConfigured;
  }

  /** {@inheritDoc LogoStorage.save} */
  async save(): Promise<string> {
    throw new Error('FakeLogoStorage does not save');
  }
}
