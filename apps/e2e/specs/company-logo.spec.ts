import type { Page } from '@playwright/test';
import { stageOnBoard, card } from '../support/board.ts';
import { createApplications } from '../support/applications.ts';
import {
  LOGO_WEBP_BASE64,
  productionLogoAddress,
  savedLogoUrl,
} from '../support/company-logos.ts';
import { expect, test } from '../support/fixtures.ts';

// A saved logo is an address in the production storage bucket (apps/web/vercel.json). Logo storage is
// off in the e2e api, so the board answer is changed in the browser: its card gets the logo address.
// Every request to the storage host is answered here, so the test never reaches the real storage.
// Each test loads the page once.

const COMPANY = 'Lumo Health';
const BOARD_PATH = '**/api/v1/board';

/** The board answer, with the logo address set on the card of one application. */
async function stubBoardLogo(
  page: Page,
  applicationId: string,
  logoUrl: string,
): Promise<void> {
  await page.route(BOARD_PATH, async (route) => {
    const response = await route.fetch();
    const board = (await response.json()) as {
      columns: { cards: { id: string; logoUrl: string | null }[] }[];
    };
    for (const column of board.columns) {
      for (const cardOfBoard of column.cards) {
        if (cardOfBoard.id === applicationId) cardOfBoard.logoUrl = logoUrl;
      }
    }
    await route.fulfill({ response, json: board });
  });
}

/** Answers every request to the storage host with the small WebP, under the logo bucket path. */
async function serveLogoBucket(page: Page): Promise<void> {
  const bucket = new URL(productionLogoAddress());
  const image = Buffer.from(LOGO_WEBP_BASE64, 'base64');
  await page.route(
    (url) => url.host === bucket.host,
    (route) =>
      new URL(route.request().url()).pathname.startsWith(bucket.pathname)
        ? route.fulfill({ status: 200, contentType: 'image/webp', body: image })
        : route.fulfill({ status: 404 }),
  );
}

test('shows the saved logo on its board card, loaded from the production storage address', async ({
  page,
  user,
}) => {
  const [applicationId] = await createApplications(page, user, [
    { company: COMPANY, role: 'Data Analyst', status: 'applied' },
  ]);
  if (applicationId === undefined)
    throw new Error('the application was not created');
  const logoUrl = savedLogoUrl();
  await serveLogoBucket(page);
  await stubBoardLogo(page, applicationId, logoUrl);

  await page.goto('/');

  const logo = card(await stageOnBoard(page, 'Applied'), COMPANY).locator(
    'img',
  );
  await expect(logo).toHaveAttribute('src', logoUrl);
  await expect
    .poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
});
