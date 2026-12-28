import { usesMobileMenu } from '../support/app-shell.ts';
import {
  createApplications,
  type NewApplication,
} from '../support/applications.ts';
import { card, pointIn, swipe } from '../support/board.ts';
import { expect, test } from '../support/fixtures.ts';

// The next-step labels depend on today's date, so the browser's clock and time zone are fixed.
// Only `Date` is fixed; timers keep running. Every test loads the board once.
const NOW = new Date('2026-11-09T10:00:00Z');

test.use({ timezoneId: 'UTC' });

/** An application whose next step was yesterday. */
const ACME: NewApplication = {
  company: 'Acme Corp',
  role: 'Backend Developer',
  status: 'applied',
  nextStepAt: '2026-11-08T12:00:00Z',
};

// All in Applied, the stage that is open on mobile, so the cards show on both layouts.
const APPLIED: readonly NewApplication[] = [
  ACME,
  {
    company: 'Birchway',
    role: 'Frontend Developer',
    status: 'applied',
    nextStepAt: '2026-11-11T12:00:00Z',
  },
  { company: 'Lumo Health', role: 'Data Analyst', status: 'applied' },
];

test.describe('board', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(NOW);
  });

  test('shows the empty board to a new user', async ({ page, user }) => {
    // `user` signs the account in: its refresh cookie is in the browser context.
    void user;
    await page.goto('/');

    const start = page.getByRole('region', { name: 'Start your search' });
    await expect(start).toBeVisible();
    await expect(
      start.getByRole('link', { name: 'Add application' }),
    ).toBeVisible();
    await expect(
      page.getByText('No applications yet', { exact: true }),
    ).toBeVisible();
    if (usesMobileMenu(page)) {
      await expect(
        page.getByRole('tab', { name: 'Applied 0 applications' }),
      ).toBeVisible();
    } else {
      await expect(
        page
          .getByRole('region', { name: 'Applied', exact: true })
          .getByText('No applications in Applied'),
      ).toBeVisible();
    }
  });

  test('narrows the cards with the next-step chips', async ({ page, user }) => {
    await createApplications(page, user, APPLIED);
    await page.goto('/');
    const acme = card(page, 'Acme Corp');
    const birchway = card(page, 'Birchway');
    const lumo = card(page, 'Lumo Health');
    await expect(acme).toBeVisible();
    await expect(birchway).toBeVisible();
    await expect(lumo).toBeVisible();

    await page.getByRole('button', { name: 'Overdue 1 application' }).click();
    await expect(birchway).toBeHidden();
    await expect(lumo).toBeHidden();
    await expect(acme).toBeVisible();

    await page
      .getByRole('button', { name: 'Due in 2 days 1 application' })
      .click();
    await expect(acme).toBeHidden();
    await expect(lumo).toBeHidden();
    await expect(birchway).toBeVisible();

    await page.getByRole('button', { name: 'All 3 applications' }).click();
    await expect(acme).toBeVisible();
    await expect(birchway).toBeVisible();
    await expect(lumo).toBeVisible();
  });

  test.describe('desktop layout', () => {
    test.skip(
      ({ isMobile }) => isMobile,
      'The columns exist only on the desktop layout.',
    );

    test('shows each application in its column with its next-step chip', async ({
      page,
      user,
    }) => {
      await createApplications(page, user, [
        { company: 'Wren Studio', role: 'Designer', status: 'wishlist' },
        ACME,
        {
          company: 'Lumo Health',
          role: 'Data Analyst',
          status: 'screening',
          nextStepAt: '2026-11-09T12:00:00Z',
        },
        {
          company: 'Nimbus Labs',
          role: 'Platform Engineer',
          status: 'interview',
          nextStepAt: '2026-11-10T12:00:00Z',
        },
        {
          company: 'Orchard Bank',
          role: 'Team Lead',
          status: 'offer',
          nextStepAt: '2026-11-20T12:00:00Z',
        },
        // A rejected application shows a past date as a plain date, not as overdue.
        {
          company: 'Petrel Air',
          role: 'QA Engineer',
          status: 'rejected',
          nextStepAt: '2026-11-06T12:00:00Z',
        },
      ]);

      await page.goto('/');

      await expect(
        page.getByText('5 active applications', { exact: true }),
      ).toBeVisible();
      for (const { stage, company, chip } of [
        { stage: 'Wishlist', company: 'Wren Studio', chip: 'No next step' },
        { stage: 'Applied', company: 'Acme Corp', chip: 'Overdue · Nov 8' },
        { stage: 'Screening', company: 'Lumo Health', chip: 'Today' },
        { stage: 'Interview', company: 'Nimbus Labs', chip: 'Tomorrow' },
        { stage: 'Offer', company: 'Orchard Bank', chip: 'Nov 20' },
        { stage: 'Rejected', company: 'Petrel Air', chip: 'Nov 6' },
      ]) {
        const column = page.getByRole('region', { name: stage, exact: true });
        await expect(column.getByRole('listitem')).toHaveCount(1);
        await expect(
          card(column, company).getByText(chip, { exact: true }),
        ).toBeVisible();
      }
    });

    test('narrows the cards with the search and the chips together', async ({
      page,
      user,
    }) => {
      await createApplications(page, user, APPLIED);
      await page.goto('/');
      const acme = card(page, 'Acme Corp');
      const birchway = card(page, 'Birchway');
      const lumo = card(page, 'Lumo Health');
      await expect(lumo).toBeVisible();

      const search = page.getByRole('searchbox', {
        name: 'Search applications',
      });
      await search.fill('developer');
      await expect(lumo).toBeHidden();
      await expect(acme).toBeVisible();
      await expect(birchway).toBeVisible();

      await page.getByRole('button', { name: 'Overdue 1 application' }).click();
      await expect(birchway).toBeHidden();
      await expect(acme).toBeVisible();

      // Acme is the only overdue card, so only the field shows that the chip kept the search.
      await expect(search).toHaveValue('developer');

      // Birchway is not overdue, so the search and the chip match nothing together.
      await search.fill('birchway');
      await expect(
        page.getByText('No applications match “birchway”', { exact: true }),
      ).toBeVisible();

      await page.getByRole('button', { name: 'Clear filters' }).click();
      await expect(acme).toBeVisible();
      await expect(birchway).toBeVisible();
      await expect(lumo).toBeVisible();
    });
  });

  test.describe('mobile layout', () => {
    test.skip(
      ({ isMobile }) => !isMobile,
      'The stage tabs exist only on the mobile layout.',
    );

    test('switches between the stages with the tabs', async ({
      page,
      user,
    }) => {
      await createApplications(page, user, [
        ACME,
        {
          company: 'Nimbus Labs',
          role: 'Platform Engineer',
          status: 'interview',
          nextStepAt: '2026-11-10T12:00:00Z',
        },
      ]);
      await page.goto('/');
      const panel = page.getByRole('tabpanel');
      await expect(
        card(panel, 'Acme Corp').getByText('Overdue · Nov 8', { exact: true }),
      ).toBeVisible();
      await expect(card(panel, 'Nimbus Labs')).toBeHidden();

      const interview = page.getByRole('tab', {
        name: 'Interview 1 application',
      });
      await interview.tap();

      await expect(interview).toHaveAttribute('aria-selected', 'true');
      await expect(
        card(panel, 'Nimbus Labs').getByText('Tomorrow', { exact: true }),
      ).toBeVisible();
      await expect(card(panel, 'Acme Corp')).toBeHidden();
    });

    test('swipes to the next stage and back, starting on a card without opening it', async ({
      page,
      user,
    }) => {
      await createApplications(page, user, [
        ACME,
        {
          company: 'Lumo Health',
          role: 'Data Analyst',
          status: 'screening',
          nextStepAt: '2026-11-09T12:00:00Z',
        },
      ]);
      await page.goto('/');
      const panel = page.getByRole('tabpanel');
      const applied = page.getByRole('tab', { name: 'Applied 1 application' });
      const screening = page.getByRole('tab', {
        name: 'Screening 1 application',
      });
      await expect(applied).toHaveAttribute('aria-selected', 'true');

      // The swipe starts on the Acme card and moves left: Screening is next. The card must not open,
      // so the page stays on the board and the URL keeps the stage.
      const acme = card(panel, 'Acme Corp');
      await expect(acme).toBeVisible();
      const onAcme = await pointIn(acme, 0.5);
      await swipe(page, onAcme, { x: onAcme.x - 120, y: onAcme.y });

      await expect(screening).toHaveAttribute('aria-selected', 'true');
      await expect(card(panel, 'Lumo Health')).toBeVisible();
      await expect(page).toHaveURL(/\?stage=screening$/);

      // A swipe to the right goes back to Applied.
      const onLumo = await pointIn(card(panel, 'Lumo Health'), 0.5);
      await swipe(page, onLumo, { x: onLumo.x + 120, y: onLumo.y });

      await expect(applied).toHaveAttribute('aria-selected', 'true');
      await expect(card(panel, 'Acme Corp')).toBeVisible();
      await expect(page).toHaveURL(/\/$/);
    });

    test('finds applications with the search button of the top bar', async ({
      page,
      user,
    }) => {
      await createApplications(page, user, APPLIED);
      await page.goto('/');
      await expect(card(page, 'Lumo Health')).toBeVisible();

      // The empty search field of the board is hidden on mobile; the search is a full-screen layer.
      await page.getByRole('button', { name: 'Search', exact: true }).tap();
      const layer = page.getByRole('dialog', { name: 'Search' });
      await layer
        .getByRole('searchbox', { name: 'Search applications' })
        .fill('developer');

      await expect(card(layer, 'Acme Corp')).toBeVisible();
      await expect(card(layer, 'Birchway')).toBeVisible();
      await expect(card(layer, 'Lumo Health')).toBeHidden();
    });
  });
});
