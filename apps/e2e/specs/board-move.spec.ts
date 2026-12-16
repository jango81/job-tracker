import { createApplications } from '../support/applications.ts';
import {
  card,
  dragCardWithMouse,
  pointIn,
  stageColumn,
  waitForMoveSave,
} from '../support/board.ts';
import { expect, test } from '../support/fixtures.ts';
import { fulfillInternalError } from '../support/problem-details.ts';

// Every test loads the board at most twice (the refresh budget allows 3 per test).
// The move requests are matched by path, not by the host, so the proxy does not matter.
const MOVE_ROUTE = '**/api/v1/applications/*/move';

test.describe('board moves', () => {
  test.describe('desktop layout', () => {
    test.skip(
      ({ isMobile }) => isMobile,
      'The columns and the mouse drag exist only on the desktop layout.',
    );

    test('drags a card to another stage and keeps it there after a reload', async ({
      page,
      user,
    }) => {
      await createApplications(page, user, [
        { company: 'Acme Corp', role: 'Backend Developer', status: 'applied' },
        { company: 'Birchway', role: 'Frontend Developer', status: 'applied' },
        { company: 'Lumo Health', role: 'Data Analyst', status: 'applied' },
        {
          company: 'Nimbus Labs',
          role: 'Platform Engineer',
          status: 'screening',
        },
      ]);
      await page.goto('/');
      const applied = stageColumn(page, 'Applied');
      const screening = stageColumn(page, 'Screening');
      const existing = card(screening, 'Nimbus Labs');
      await expect(existing).toBeVisible();

      // The upper quarter of the card in Screening is its slot: the card lands before it.
      const saved = waitForMoveSave(page);
      await dragCardWithMouse(
        page,
        card(applied, 'Acme Corp'),
        await pointIn(existing, 0.25),
        'Acme Corp is over Screening, position 1 of 2.',
      );
      await saved;

      await expect(
        screening.getByRole('listitem').getByRole('link'),
      ).toHaveText([/Acme Corp/, /Nimbus Labs/]);
      await expect(applied.getByRole('listitem').getByRole('link')).toHaveText([
        /Birchway/,
        /Lumo Health/,
      ]);

      await page.reload();
      await expect(
        screening.getByRole('listitem').getByRole('link'),
      ).toHaveText([/Acme Corp/, /Nimbus Labs/]);
      await expect(applied.getByRole('listitem').getByRole('link')).toHaveText([
        /Birchway/,
        /Lumo Health/,
      ]);
    });

    test('reorders the cards of one stage by dragging the first card onto the last', async ({
      page,
      user,
    }) => {
      await createApplications(page, user, [
        { company: 'Acme Corp', role: 'Backend Developer', status: 'applied' },
        { company: 'Birchway', role: 'Frontend Developer', status: 'applied' },
        { company: 'Lumo Health', role: 'Data Analyst', status: 'applied' },
      ]);
      await page.goto('/');
      const applied = stageColumn(page, 'Applied');
      const last = card(applied, 'Lumo Health');
      await expect(last).toBeVisible();

      const saved = waitForMoveSave(page);
      await dragCardWithMouse(
        page,
        card(applied, 'Acme Corp'),
        await pointIn(last, 0.25),
        'Acme Corp is over Applied, position 3 of 3.',
      );
      await saved;

      const order = applied.getByRole('listitem').getByRole('link');
      await expect(order).toHaveText([/Birchway/, /Lumo Health/, /Acme Corp/]);

      await page.reload();
      await expect(
        stageColumn(page, 'Applied').getByRole('listitem').getByRole('link'),
      ).toHaveText([/Birchway/, /Lumo Health/, /Acme Corp/]);
    });

    test('moves a card with the keyboard through its Move button and the stage picker', async ({
      page,
      user,
    }) => {
      await createApplications(page, user, [
        { company: 'Acme Corp', role: 'Backend Developer', status: 'applied' },
        {
          company: 'Nimbus Labs',
          role: 'Platform Engineer',
          status: 'interview',
        },
      ]);
      await page.goto('/');
      const applied = stageColumn(page, 'Applied');
      const interview = stageColumn(page, 'Interview');
      const moveButton = applied.getByRole('button', {
        name: 'Move Acme Corp to another stage',
      });
      await expect(card(applied, 'Acme Corp')).toBeVisible();

      // The one programmatic focus: the start of the keyboard path is the card link.
      await card(applied, 'Acme Corp').focus();
      await page.keyboard.press('Tab');
      await expect(moveButton).toBeFocused();

      await page.keyboard.press('Enter');
      const picker = page.getByRole('dialog', { name: 'Move Acme Corp' });
      await expect(picker).toBeVisible();
      // The picker starts on the first stage that can be chosen: the card is in Applied.
      await expect(
        picker.getByRole('button', { name: 'Wishlist', exact: true }),
      ).toBeFocused();

      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await expect(
        picker.getByRole('button', { name: 'Interview', exact: true }),
      ).toBeFocused();

      const saved = waitForMoveSave(page);
      await page.keyboard.press('Enter');
      await saved;

      await expect(picker).toBeHidden();
      await expect(
        interview.getByRole('listitem').getByRole('link'),
      ).toHaveText([/Nimbus Labs/, /Acme Corp/]);
      await expect(
        interview.getByRole('button', {
          name: 'Move Acme Corp to another stage',
        }),
      ).toBeFocused();

      await page.reload();
      await expect(
        stageColumn(page, 'Interview').getByRole('listitem').getByRole('link'),
      ).toHaveText([/Nimbus Labs/, /Acme Corp/]);
    });

    test('puts a failed move back with an error toast, and Retry saves it', async ({
      page,
      user,
    }) => {
      await createApplications(page, user, [
        { company: 'Acme Corp', role: 'Backend Developer', status: 'applied' },
        {
          company: 'Nimbus Labs',
          role: 'Platform Engineer',
          status: 'screening',
        },
      ]);
      // The first moves are refused by the api with a 500; Retry lets the next one through.
      let failing = true;
      await page.route(MOVE_ROUTE, async (route) => {
        if (failing) {
          await fulfillInternalError(route);
          return;
        }
        await route.continue();
      });

      await page.goto('/');
      const applied = stageColumn(page, 'Applied');
      const screening = stageColumn(page, 'Screening');
      await expect(card(applied, 'Acme Corp')).toBeVisible();

      // The lower part of the stage, under its last card, is the end slot of Screening.
      await dragCardWithMouse(
        page,
        card(applied, 'Acme Corp'),
        await pointIn(screening, 0.9),
        'Acme Corp is over Screening, position 2 of 2.',
      );

      // The toast comes first: only then does the card have to be back in Applied.
      await expect(
        page.getByText("Couldn't move Acme Corp.", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(
          "The save to Screening failed, so it's back in Applied.",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(card(applied, 'Acme Corp')).toBeVisible();
      await expect(card(screening, 'Acme Corp')).toBeHidden();

      failing = false;
      const saved = waitForMoveSave(page);
      await page.getByRole('button', { name: 'Retry', exact: true }).click();
      await saved;

      await page.reload();
      await expect(
        stageColumn(page, 'Screening').getByRole('listitem').getByRole('link'),
      ).toHaveText([/Nimbus Labs/, /Acme Corp/]);
      await expect(
        card(stageColumn(page, 'Applied'), 'Acme Corp'),
      ).toBeHidden();
    });
  });

  test.describe('mobile layout', () => {
    test.skip(
      ({ isMobile }) => !isMobile,
      'The Move dialog with the stage list is the mobile way; the desktop drag is covered on desktop.',
    );

    test('moves a card with its Move button and the dialog, and keeps it there after a reload', async ({
      page,
      user,
    }) => {
      await createApplications(page, user, [
        { company: 'Acme Corp', role: 'Backend Developer', status: 'applied' },
        {
          company: 'Nimbus Labs',
          role: 'Platform Engineer',
          status: 'interview',
        },
      ]);
      await page.goto('/');
      const panel = page.getByRole('tabpanel');
      await expect(card(panel, 'Acme Corp')).toBeVisible();

      await page
        .getByRole('button', { name: 'Move Acme Corp to another stage' })
        .tap();
      const dialog = page.getByRole('dialog', { name: 'Move Acme Corp' });
      await expect(dialog).toBeVisible();

      const saved = waitForMoveSave(page);
      await dialog
        .getByRole('button', { name: 'Interview', exact: true })
        .tap();
      await saved;

      await expect(dialog).toBeHidden();
      await expect(card(panel, 'Acme Corp')).toBeHidden();
      const interviewTab = page.getByRole('tab', {
        name: 'Interview 2 applications',
      });
      await expect(interviewTab).toBeVisible();
      await interviewTab.tap();
      await expect(card(panel, 'Acme Corp')).toBeVisible();

      await page.reload();
      await page.getByRole('tab', { name: 'Interview 2 applications' }).tap();
      await expect(card(page.getByRole('tabpanel'), 'Acme Corp')).toBeVisible();
    });
  });
});
