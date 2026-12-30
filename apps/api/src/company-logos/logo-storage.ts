/**
 * Stores company logo files. Callers depend on this class, which is also the Nest injection
 * token, and never on an object storage product. It holds no logic, so the implementation
 * and test doubles can replace it.
 */
export abstract class LogoStorage {
  /**
   * `true` when all the S3 settings are set. A storage that is not configured never sends a
   * request.
   */
  abstract readonly isConfigured: boolean;

  /**
   * Stores one WebP file under the SHA-256 of its bytes. Saving the same bytes again is
   * harmless: the key is the same and the object is written with the same content.
   *
   * @param image - The WebP bytes, already normalised.
   * @param signal - Cancels the upload. The caller sets its time limit through it.
   * @returns The key: 64 lowercase hex characters, without the `.webp` extension.
   * @throws The caller's `signal.reason`, unchanged, when the caller cancelled.
   * @throws LogoStorageError for every other failure, including a storage that is not configured.
   */
  abstract save(image: Buffer, signal: AbortSignal): Promise<string>;
}
