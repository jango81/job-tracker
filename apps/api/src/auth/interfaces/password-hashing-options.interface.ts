/**
 * Cost parameters of argon2id password hashing. The algorithm itself is the library
 * default (argon2id) and is not configurable.
 */
export interface PasswordHashingOptions {
  /** Memory per hash in KiB (`m=` in the PHC string). */
  readonly memoryCost: number;
  /** Number of passes over the memory (`t=`). */
  readonly timeCost: number;
  /** Degree of parallelism (`p=`). */
  readonly parallelism: number;
}
