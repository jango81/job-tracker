import { createApplications } from '../support/applications.ts';
import {
  card,
  cardsIn,
  dragCardWithMouse,
  MOVE_REQUEST,
  pointIn,
  saveMove,
  stageColumn,
} from '../support/board.ts';
import { expect, test } from '../support/fixtures.ts';
import { fulfillInternalError } from '../support/problem-details.ts';

/** A promise that a test resolves to let a held request continue. */
interface Gate {
  wait: Promise<void>;
  open: () => void;
}

function gate(): Gate {
  let open: () => void = () => {};
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open };
}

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
      const drop = await pointIn(existing, 0.25);
      await saveMove(page, () =>
        dragCardWithMouse(
          page,
          card(applied, 'Acme Corp'),
          drop,
          'Acme Corp is over Screening, position 1 of 2.',
        ),
      );

      await expect(cardsIn(screening)).toHaveText([/Acme Corp/, /Nimbus Labs/]);
      await expect(cardsIn(applied)).toHaveText([/Birchway/, /Lumo Health/]);

      await page.reload();
      await expect(cardsIn(screening)).toHaveText([/Acme Corp/, /Nimbus Labs/]);
      await expect(cardsIn(applied)).toHaveText([/Birchway/, /Lumo Health/]);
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

      const drop = await pointIn(last, 0.25);
      await saveMove(page, () =>
        dragCardWithMouse(
          page,
          card(applied, 'Acme Corp'),
          drop,
          'Acme Corp is over Applied, position 3 of 3.',
        ),
      );

      await expect(cardsIn(applied)).toHaveText([
        /Birchway/,
        /Lumo Health/,
        /Acme Corp/,
      ]);

      await page.reload();
      await expect(cardsIn(stageColumn(page, 'Applied'))).toHaveText([
        /Birchway/,
        /Lumo Health/,
        /Acme Corp/,
      ]);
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

      await saveMove(page, () => page.keyboard.press('Enter'));

      await expect(picker).toBeHidden();
      await expect(cardsIn(interview)).toHaveText([/Nimbus Labs/, /Acme Corp/]);
      await expect(
        interview.getByRole('button', {
          name: 'Move Acme Corp to another stage',
        }),
      ).toBeFocused();

      await page.reload();
      await expect(cardsIn(stageColumn(page, 'Interview'))).toHaveText([
        /Nimbus Labs/,
        /Acme Corp/,
      ]);
    });

    test('puts a failed move back at once, shows the toast, and Retry saves it', async ({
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
      const applied = stageColumn(page, 'Applied');
      const screening = stageColumn(page, 'Screening');

      // The route answers the first move with a 500 instead of the api, after `moveAnswer` opens.
      // The board reload waits for `boardLoad`, so while it is held only the local rollback of the
      // failed card can put it back in Applied.
      const moveAnswer = gate();
      const boardLoad = gate();
      let failing = true;
      await page.route(MOVE_REQUEST, async (route) => {
        await moveAnswer.wait;
        if (failing) {
          await fulfillInternalError(route);
          return;
        }
        await route.continue();
      });

      try {
        await page.goto('/');
        await expect(card(applied, 'Acme Corp')).toBeVisible();
        await page.route('**/api/v1/board', async (route) => {
          await boardLoad.wait;
          await route.continue();
        });

        // The lower part of the stage, under its last card, is the end slot of Screening.
        await dragCardWithMouse(
          page,
          card(applied, 'Acme Corp'),
          await pointIn(screening, 0.9),
          'Acme Corp is over Screening, position 2 of 2.',
        );
        // The move shows at once, while the save is still held.
        await expect(card(screening, 'Acme Corp')).toBeVisible();
        await expect(card(applied, 'Acme Corp')).toBeHidden();

        moveAnswer.open();

        // The toast comes first: the card is back in Applied only after the failure.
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

        boardLoad.open();
        failing = false;
        await saveMove(page, () =>
          page.getByRole('button', { name: 'Retry', exact: true }).click(),
        );

        await expect(cardsIn(stageColumn(page, 'Screening'))).toHaveText([
          /Nimbus Labs/,
          /Acme Corp/,
        ]);
        await expect(card(applied, 'Acme Corp')).toBeHidden();

        await page.reload();
        await expect(cardsIn(stageColumn(page, 'Screening'))).toHaveText([
          /Nimbus Labs/,
          /Acme Corp/,
        ]);
        await expect(
          card(stageColumn(page, 'Applied'), 'Acme Corp'),
        ).toBeHidden();
      } finally {
        // Releases the held requests, so a failed assertion cannot leave a route hanging.
        moveAnswer.open();
        boardLoad.open();
      }
    });
  });

  test.describe('mobile layout', () => {
    test.skip(
      ({ isMobile }) => !isMobile,
      'The stage tabs and the bottom-sheet picker exist only on the mobile layout.',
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

      await saveMove(page, () =>
        dialog.getByRole('button', { name: 'Interview', exact: true }).tap(),
      );

      await expect(dialog).toBeHidden();
      await expect(card(panel, 'Acme Corp')).toBeHidden();
      const interviewTab = page.getByRole('tab', {
        name: 'Interview 2 applications',
      });
      await expect(interviewTab).toBeVisible();
      await interviewTab.tap();
      await expect(card(panel, 'Acme Corp')).toBeVisible();

      await page.reload();
      // The stage is in the URL, so the reload keeps the Interview tab selected.
      await expect(
        page.getByRole('tab', { name: 'Interview 2 applications' }),
      ).toHaveAttribute('aria-selected', 'true');
      await expect(card(page.getByRole('tabpanel'), 'Acme Corp')).toBeVisible();
    });
  });
});
