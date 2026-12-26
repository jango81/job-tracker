/** The id of the `main` element of the signed-in pages. The skip link points at it. */
export const MAIN_CONTENT_ID = 'main-content';

/** Moves the focus to the page content, for example when the page a user was on has gone. */
export function focusMainContent(): void {
  document.getElementById(MAIN_CONTENT_ID)?.focus();
}
