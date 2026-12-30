import type { Page } from '@playwright/test';
import { LOGO_DATA_URL, LOGO_DRAFT_ID } from '../support/company-logos.ts';
import {
  DRAFT,
  fulfillDraft,
  fulfillDraftWithLogo,
  fulfillShortenedDraft,
  fulfillUnavailable,
  stubAvailability,
  stubExtraction,
} from '../support/extraction.ts';
import { expect, test } from '../support/fixtures.ts';
import { saveRequest } from '../support/saves.ts';

// The `mobile` project is 390 px wide, so the checks for a sideways scroll cover that width.
// Each test makes at most two page loads (see apps/e2e/docs/e2e.md).

const LINK = 'https://jobs.example.com/ai-developer';
const DETAIL_PATH = /\/applications\/[0-9a-f-]{36}$/;

const textbox = (page: Page, name: string) =>
  page.getByRole('textbox', { name, exact: true });

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow, 'the page scrolls sideways').toBeLessThanOrEqual(0);
}

/** Opens the create form with autofill on and pastes the link. */
async function openWithLink(page: Page): Promise<void> {
  await stubAvailability(page);
  await page.goto('/applications/new?stage=applied');
  await textbox(page, 'Vacancy link').fill(LINK);
}

async function pressAutofill(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Autofill from link' }).click();
}

async function addToBoard(page: Page): Promise<void> {
  await saveRequest(
    page,
    {
      method: 'POST',
      path: /\/api\/v1\/applications$/,
      what: 'creating the application',
    },
    () => page.getByRole('button', { name: 'Add to board' }).click(),
  );
  await expect(page).toHaveURL(DETAIL_PATH);
}

test('has no Autofill button while the api has no model configured', async ({
  page,
  user: _user,
}) => {
  const availability = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/applications/extract/availability'),
  );

  await page.goto('/applications/new');

  expect(await (await availability).json()).toEqual({
    status: 'disabled',
    quota: null,
  });
  await expect(textbox(page, 'Vacancy link')).toHaveAccessibleDescription(
    'Paste the link from the job ad so you can reopen it later.',
  );
  await expect(page.getByRole('button', { name: /autofill/i })).toHaveCount(0);
});

test('fills the form from a link and saves what was reviewed', async ({
  page,
  user: _user,
}) => {
  let sent: unknown;
  await stubExtraction(page, async (route) => {
    sent = route.request().postDataJSON();
    await fulfillDraft(route);
  });
  await openWithLink(page);

  await pressAutofill(page);

  await expect(textbox(page, 'Company')).toHaveValue(DRAFT.company);
  await expect(textbox(page, 'Role')).toHaveValue(DRAFT.role);
  await expect(textbox(page, 'Notes')).toHaveValue(DRAFT.notes);
  await expect(textbox(page, 'Company')).toHaveAccessibleDescription(
    'From link',
  );
  await expect(page.getByText('26 of 30 autofills left today')).toBeVisible();
  expect(sent).toEqual({ url: LINK, language: 'en' });
  await expectNoSidewaysScroll(page);

  await addToBoard(page);
  await page.reload();

  // The heading of the detail page is the role; the company is next to it.
  await expect(
    page.getByRole('heading', { level: 1, name: DRAFT.role }),
  ).toBeVisible();
  await expect(page.getByText(`${DRAFT.company} · Applied`)).toBeVisible();
  await expect(page.getByText(DRAFT.notes, { exact: true })).toBeVisible();
  await expect(
    page.getByRole('link', { name: /\(opens in a new tab\)/ }),
  ).toHaveAttribute('href', LINK);
});

test('keeps typed text, offers the found value and can undo', async ({
  page,
  user: _user,
}) => {
  await stubExtraction(page, fulfillDraft);
  await openWithLink(page);
  await textbox(page, 'Company').fill('My company');

  await pressAutofill(page);

  const found = page.getByRole('group', { name: 'Company found on the page' });
  await expect(found).toContainText(DRAFT.company);
  await expect(textbox(page, 'Company')).toHaveValue('My company');
  await expectNoSidewaysScroll(page);

  await found.getByRole('button', { name: 'Use this' }).click();
  await expect(textbox(page, 'Company')).toHaveValue(DRAFT.company);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(textbox(page, 'Company')).toHaveValue('My company');
  await expect(textbox(page, 'Role')).toHaveValue('');
  await expect(textbox(page, 'Notes')).toHaveValue('');
});

test('saves by hand after autofill fails', async ({ page, user: _user }) => {
  await stubExtraction(page, fulfillUnavailable);
  await openWithLink(page);

  await pressAutofill(page);

  await expect(
    page.getByText('Autofill didn’t work this time', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(textbox(page, 'Vacancy link')).toHaveValue(LINK);
  await expectNoSidewaysScroll(page);

  await textbox(page, 'Company').fill('Lumo Health');
  await textbox(page, 'Role').fill('Software Engineer');
  await addToBoard(page);

  await expect(
    page.getByRole('heading', { level: 1, name: 'Software Engineer' }),
  ).toBeVisible();
});

test('cancels a running autofill and leaves the form as it was', async ({
  page,
  user: _user,
}) => {
  // The answer never comes: only Cancel can end the request.
  await stubExtraction(page, () => new Promise<void>(() => {}));
  await openWithLink(page);
  await pressAutofill(page);
  await expect(
    page.getByText('You can keep filling in the form.'),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);

  const aborted = page.waitForEvent('requestfailed', (request) =>
    request.url().endsWith('/api/v1/applications/extract'),
  );
  await page.getByRole('button', { name: 'Cancel autofill' }).click();
  await aborted;

  await expect(page.getByText('You can keep filling in the form.')).toHaveCount(
    0,
  );
  await expect(
    page.getByRole('button', { name: 'Autofill from link' }),
  ).toBeFocused();
  await expect(textbox(page, 'Company')).toHaveValue('');
  await expect(textbox(page, 'Vacancy link')).toHaveValue(LINK);
});

test('says when some details did not fit in Notes, until Undo', async ({
  page,
  user: _user,
}) => {
  const SENTENCE = 'Some details didn’t fit in Notes';
  await stubExtraction(page, fulfillShortenedDraft);
  await openWithLink(page);

  await pressAutofill(page);

  await expect(textbox(page, 'Notes')).toHaveValue(DRAFT.notes);
  await expect(
    page.getByText(
      'Filled in company, role and notes from the job ad. Check them before you save. Some details didn’t fit in Notes. Check the vacancy page for the rest.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: 'Autofill finished.' }),
  ).toContainText(SENTENCE);
  await expectNoSidewaysScroll(page);

  await page.getByRole('button', { name: 'Undo' }).click();

  await expect(page.getByText(SENTENCE)).toHaveCount(0);
  await expect(textbox(page, 'Notes')).toHaveValue('');
});

test('shows the logo of the page under the Company field, and Remove logo takes it away', async ({
  page,
  user: _user,
}) => {
  await stubExtraction(page, fulfillDraftWithLogo);
  await openWithLink(page);

  await pressAutofill(page);

  await expect(page.getByRole('button', { name: 'Remove logo' })).toBeVisible();
  // The tile is decorative, so it has no role: it is the only image of the form.
  const logo = page.locator('img');
  await expect(logo).toHaveAttribute('src', LOGO_DATA_URL);
  // The data URL must decode, not only be allowed by the CSP.
  await expect
    .poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Remove logo' }).click();

  await expect(logo).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove logo' })).toHaveCount(
    0,
  );
  await expect(textbox(page, 'Company')).toBeFocused();
});

test('sends the logo draft id with the save, which works without a saved logo', async ({
  page,
  user: _user,
}) => {
  await stubExtraction(page, fulfillDraftWithLogo);
  await openWithLink(page);
  await pressAutofill(page);
  await expect(page.getByRole('button', { name: 'Remove logo' })).toBeVisible();
  const posted = page.waitForRequest(
    (request) =>
      request.method() === 'POST' &&
      /\/api\/v1\/applications$/.test(request.url()),
  );

  await addToBoard(page);

  expect((await posted).postDataJSON()).toMatchObject({
    logoDraftId: LOGO_DRAFT_ID,
  });
  // Wait for the detail page's own content first, so the image check runs on the rendered page.
  await expect(
    page.getByRole('heading', { level: 1, name: DRAFT.role }),
  ).toBeVisible();
  await expect(page.getByText('NO', { exact: true })).toBeVisible();
  // Logos are off in the e2e api, so the application is saved and has no logo.
  await expect(page.locator('img')).toHaveCount(0);
});
