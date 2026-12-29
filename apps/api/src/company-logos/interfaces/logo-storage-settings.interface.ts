/** The S3 settings of logo storage. Present only when all six variables are set. */
export interface LogoStorageSettings {
  /** Endpoint of the S3-compatible service, without a path. */
  readonly endpoint: string;

  /** Region name sent with each request. */
  readonly region: string;

  /** Bucket that holds the logos. */
  readonly bucket: string;

  /** Public base URL of the bucket, including the bucket path. Never has a trailing slash. */
  readonly publicUrl: string;

  /** Access key ID. Never logged. */
  readonly accessKeyId: string;

  /** Secret access key. Never logged. */
  readonly secretAccessKey: string;
}
