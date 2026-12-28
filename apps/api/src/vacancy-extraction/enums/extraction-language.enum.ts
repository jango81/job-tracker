/**
 * Language the `notes` of a draft are written in. Only this list is accepted in a request,
 * so an arbitrary string never reaches the prompt. It changes `notes` only; `company` and
 * `role` stay as written on the page.
 */
export enum ExtractionLanguage {
  ENGLISH = 'en',
}
