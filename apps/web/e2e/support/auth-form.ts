import type { Page } from '@playwright/test';

/** Values typed into the sign-in or sign-up form. */
interface AuthFormValues {
  email: string;
  password: string;
}

/**
 * Types the email and the password into the auth form, found by their labels. The
 * submit button is left to the caller, because its name differs between the two modes.
 */
export async function fillAuthForm(
  page: Page,
  values: AuthFormValues,
): Promise<void> {
  await page.getByLabel('Email').fill(values.email);
  await page.getByLabel('Password').fill(values.password);
}
