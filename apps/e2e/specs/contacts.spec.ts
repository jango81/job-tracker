import type { Page } from '@playwright/test';
import { openAppMenu, usesMobileMenu } from '../support/app-shell.ts';
import { createApplications } from '../support/applications.ts';
import { createContact } from '../support/contacts.ts';
import { saveMove, stageOnBoard } from '../support/board.ts';
import { expect, test, type RegisteredUser } from '../support/fixtures.ts';

// Every test loads a page once or twice, within the refresh budget of playwright.config.ts. Moves
// and navigation inside the app do not load the page again, so the contacts are read from the cache
// after a move.

/** The ids of the seeded applications: Acme Corp (applied) and Nimbus Labs (interview). */
interface Seeded {
  acme: string;
  nimbus: string;
}

/**
 * Creates two applications and three contacts through the api: Jane Recruiter is linked to both
 * applications (so she is listed twice), and Mia Laine only to Nimbus Labs.
 */
async function seedContacts(page: Page, user: RegisteredUser): Promise<Seeded> {
  const ids = await createApplications(page, user, [
    { company: 'Acme Corp', role: 'Backend Developer', status: 'applied' },
    { company: 'Nimbus Labs', role: 'Platform Engineer', status: 'interview' },
  ]);
  const [acme, nimbus] = ids;
  if (acme === undefined || nimbus === undefined) {
    throw new Error('The applications were not created.');
  }
  await createContact(page, user, acme, {
    name: 'Jane Recruiter',
    email: 'jane.recruiter@acme.example',
  });
  await createContact(page, user, nimbus, {
    name: 'Jane Recruiter',
    email: 'jane.recruiter@nimbus.example',
  });
  await createContact(page, user, nimbus, {
    name: 'Mia Laine',
    email: 'mia.laine@nimbus.example',
  });
  return { acme, nimbus };
}

/** Opens a page of the app from its main navigation: the sidebar, or the menu on a narrow screen. */
async function navigateTo(page: Page, label: 'Board' | 'Contacts') {
  await openAppMenu(page);
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: label, exact: true })
    .click();
}

/** The page does not scroll sideways at its width (the mobile width on the mobile project). */
async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

test.describe('contacts page', () => {
  test('lists the contacts of two applications with the subtitle, and search narrows the list', async ({
    page,
    user,
  }) => {
    await seedContacts(page, user);
    await page.goto('/contacts');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Contacts' }),
    ).toBeVisible();
    // Jane is linked to two applications, so she has two rows: three rows over two applications.
    await expect(
      page.getByText('3 people across 2 applications', { exact: true }),
    ).toBeVisible();
    const table = page.getByRole('table', { name: 'Contacts' });
    await expect(table.getByRole('link')).toHaveCount(3);
    await expect(
      table.getByRole('row').filter({ hasText: 'Acme Corp' }),
    ).toContainText('Applied');
    await expect(
      table.getByRole('row').filter({ hasText: 'Nimbus Labs' }),
    ).toHaveCount(2);

    const search = page.getByRole('searchbox', { name: 'Search contacts' });
    await search.fill('mia');
    await expect(table.getByRole('link')).toHaveCount(1);
    await expect(table.getByRole('link', { name: 'Mia Laine' })).toBeVisible();
    // The subtitle keeps counting the whole list while the search narrows the rows.
    await expect(
      page.getByText('3 people across 2 applications', { exact: true }),
    ).toBeVisible();

    await search.clear();
    await expect(table.getByRole('link')).toHaveCount(3);
  });

  test('a row opens its detail, and the link to the application opens that application', async ({
    page,
    user,
  }) => {
    const { nimbus } = await seedContacts(page, user);
    await page.goto('/contacts');

    await page.getByRole('link', { name: 'Mia Laine' }).click();

    await expect(
      page.getByRole('heading', { level: 2, name: 'Mia Laine' }),
    ).toBeVisible();
    await page
      .getByRole('link', { name: 'Nimbus Labs, Platform Engineer' })
      .click();
    await expect(page).toHaveURL(new RegExp(`/applications/${nimbus}$`));
    await expect(
      page.getByRole('heading', { level: 1, name: 'Platform Engineer' }),
    ).toBeVisible();
  });

  test('a stage move made in the app shows on the contacts page afterwards, without a reload', async ({
    page,
    user,
  }) => {
    await seedContacts(page, user);
    await page.goto('/contacts');
    const table = page.getByRole('table', { name: 'Contacts' });
    await expect(
      table.getByRole('row').filter({ hasText: 'Acme Corp' }),
    ).toContainText('Applied');

    // The board, opened inside the app: no page load, so the refresh budget is not spent.
    await navigateTo(page, 'Board');
    await expect(page.getByRole('heading', { name: 'Board' })).toBeVisible();
    const applied = await stageOnBoard(page, 'Applied');
    const moveButton = applied.getByRole('button', {
      name: 'Move Acme Corp to another stage',
    });
    if (usesMobileMenu(page)) {
      await moveButton.tap();
    } else {
      await moveButton.click();
    }
    const picker = page.getByRole('dialog', { name: 'Move Acme Corp' });
    await expect(picker).toBeVisible();
    await saveMove(page, () =>
      picker.getByRole('button', { name: 'Interview', exact: true }).click(),
    );
    await expect(picker).toBeHidden();

    await navigateTo(page, 'Contacts');
    await expect(
      table.getByRole('row').filter({ hasText: 'Acme Corp' }),
    ).toContainText('Interview');
    await expect(
      table.getByRole('row').filter({ hasText: 'Acme Corp' }),
    ).not.toContainText('Applied');
  });

  test.describe('narrow screen', () => {
    test.skip(
      ({ isMobile }) => !isMobile,
      'These tests cover the phone layout: the detail replaces the list, and the mobile search is the top bar.',
    );

    test('a pick shows the detail alone, and the back control returns to the list', async ({
      page,
      user,
    }) => {
      await seedContacts(page, user);
      await page.goto('/contacts');

      await page.getByRole('link', { name: 'Mia Laine' }).click();

      await expect(
        page.getByRole('heading', { level: 2, name: 'Mia Laine' }),
      ).toBeVisible();
      await expect(page.getByRole('table', { name: 'Contacts' })).toBeHidden();
      await expectNoSidewaysScroll(page);

      await page.getByRole('button', { name: 'Contacts', exact: true }).click();

      await expect(page.getByRole('table', { name: 'Contacts' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Mia Laine' })).toBeFocused();
      await expectNoSidewaysScroll(page);
    });

    test('a contact found in the mobile search opens its detail', async ({
      page,
      user,
    }) => {
      await seedContacts(page, user);
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Board' })).toBeVisible();

      await page.getByRole('button', { name: 'Search', exact: true }).tap();
      const layer = page.getByRole('dialog', { name: 'Search' });
      await layer
        .getByRole('searchbox', { name: 'Search applications and contacts' })
        .fill('mia');
      await layer.getByRole('link', { name: /Mia Laine/ }).tap();

      await expect(page).toHaveURL(/\/contacts\?contact=/);
      await expect(
        page.getByRole('heading', { level: 2, name: 'Mia Laine' }),
      ).toBeVisible();
      await expectNoSidewaysScroll(page);
    });
  });

  test.describe('tablet width', () => {
    test.use({ viewport: { width: 831, height: 960 } });
    test.skip(
      ({ isMobile }) => isMobile,
      'The phone layout has its own narrow-screen tests; this is the desktop project at a tablet width.',
    );

    test('at 831px the table keeps its width, and a pick shows the detail alone until Back', async ({
      page,
      user,
    }) => {
      await seedContacts(page, user);
      await page.goto('/contacts');

      const table = page.getByRole('table', { name: 'Contacts' });
      await expect(table).toBeVisible();
      await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0);
      expect((await table.boundingBox())?.width ?? 0).toBeGreaterThan(500);
      await expectNoSidewaysScroll(page);

      await page.getByRole('link', { name: 'Mia Laine' }).click();

      await expect(
        page.getByRole('heading', { level: 2, name: 'Mia Laine' }),
      ).toBeVisible();
      await expect(table).toBeHidden();
      await expectNoSidewaysScroll(page);

      await page.getByRole('button', { name: 'Contacts', exact: true }).click();

      await expect(table).toBeVisible();
      await expect(page.getByRole('link', { name: 'Mia Laine' })).toBeFocused();
      await expectNoSidewaysScroll(page);
    });

    test('the table and the first detail sit side by side at 1249px, and only the list is shown at 1248px', async ({
      page,
      user,
    }) => {
      await seedContacts(page, user);
      await page.setViewportSize({ width: 1249, height: 960 });
      await page.goto('/contacts');

      const table = page.getByRole('table', { name: 'Contacts' });
      await expect(table).toBeVisible();
      // Jane Recruiter sorts first, so the two-pane layout shows her detail without a pick.
      await expect(
        page.getByRole('heading', { level: 2, name: 'Jane Recruiter' }),
      ).toBeVisible();

      await page.setViewportSize({ width: 1248, height: 960 });

      await expect(table).toBeVisible();
      await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0);
      await expectNoSidewaysScroll(page);
    });
  });

  test('Add contact lists the applications, and the chosen one opens its page', async ({
    page,
    user,
  }) => {
    const { acme } = await seedContacts(page, user);
    await page.goto('/contacts');

    await page
      .getByRole('button', { name: 'Add contact', exact: true })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Choose an application' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('link', { name: /Acme Corp/ }).click();

    await expect(page).toHaveURL(new RegExp(`/applications/${acme}$`));
    await expect(
      page.getByRole('heading', { level: 1, name: 'Backend Developer' }),
    ).toBeVisible();
  });
});
