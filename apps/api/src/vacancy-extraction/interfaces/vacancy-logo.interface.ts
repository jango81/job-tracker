/** A company logo waiting in Redis for the application to be saved. */
export interface VacancyLogo {
  /** Id of the draft; send it as `logoDraftId` when creating the application. */
  readonly draftId: string;

  /** The WebP image as a `data:image/webp;base64,` URL, for showing it in the form. */
  readonly dataUrl: string;
}
