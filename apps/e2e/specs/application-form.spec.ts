import type { Locator, Page } from '@playwright/test';
import { usesMobileMenu } from '../support/app-shell.ts';
import { createApplications } from '../support/applications.ts';
import { card, cardsIn, stageColumn, stageOnBoard } from '../support/board.ts';
import { expect, test } from '../support/fixtures.ts';

// The date inputs are read in the en-US order (month, day, year), and the next-step dates are
// compared as calendar dates in UTC. Each test makes at most two page loads (each one calls
// refresh, see apps/e2e/docs/e2e.md); the other steps stay inside the app.
test.use({ locale: 'en-US', timezoneId: 'UTC' });

/** A rendered element's box in window coordinates. */
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Height of the window in the sticky bar tests: short enough for the form to scroll. */
const WINDOW_HEIGHT = 560;

const UUID_PATH = /\/applications\/[0-9a-f-]{36}$/;

/**
 * Records the save requests of the page: a `POST` that creates an application, and a `PATCH` to
 * an application's own path (a stage move uses `.../move` and is not a save). The list is read
 * after the action, so a request that should not exist fails the assertion on it.
 */
function recordSaves(page: Page): string[] {
  const saves: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === 'POST' && pathname === '/api/v1/applications') {
      saves.push('POST');
    } else if (
      request.method() === 'PATCH' &&
      /^\/api\/v1\/applications\/[^/]+$/.test(pathname)
    ) {
      saves.push(`PATCH ${pathname}`);
    }
  });
  return saves;
}

/** Opens the new-application form from the empty board, through its `Add application` link. */
async function openNewForm(page: Page): Promise<void> {
  await page
    .getByRole('link', { name: 'Add application', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'New application' }),
  ).toBeVisible();
}

/**
 * Waits for `count` animation frames after a blur, so the blur's re-check (a promise) and React's
 * commit of it land before the caller releases the mouse. Frames are not a timer: nothing else is
 * awaited.
 */
async function waitForFrames(page: Page, count: number): Promise<void> {
  await page.evaluate(async (frames) => {
    for (let frame = 0; frame < frames; frame++) {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    }
  }, count);
}

/**
 * Presses the mouse on `target` and holds it, as a user does before the release. The blur of the
 * date runs during the press; two frames later the layout must still be the one from before the
 * press: the target has the same box and the summary is still there. A layout shift therefore fails
 * as "the button moved", before the release. The caller releases the mouse.
 */
async function pressAndHoldOn(
  page: Page,
  target: Locator,
  summary: Locator,
): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const before = await target.boundingBox();
  if (before === null) {
    throw new Error('The target has no box, so it cannot be pressed.');
  }
  await page.mouse.move(
    before.x + before.width / 2,
    before.y + before.height / 2,
  );
  await page.mouse.down();
  await expect(target).toBeFocused();
  await waitForFrames(page, 2);
  expect(await target.boundingBox(), 'the target moved after the blur').toEqual(
    before,
  );
  await expect(summary).toBeVisible();
}

/**
 * Clears a native date input with the keyboard: each segment (month, day, year) is cleared with
 * Backspace, and Tab moves on to the next one. The focus ends in the year segment.
 */
async function clearDate(page: Page, date: Locator): Promise<void> {
  await date.focus();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Backspace');
}

/**
 * Types a half-finished date with the keyboard: the input is cleared, then the month and the day
 * are typed and the year is left empty. The input then reports `badInput`; jsdom never does, so
 * only this spec produces that state for real.
 */
async function halfTypeDate(page: Page, date: Locator): Promise<void> {
  await clearDate(page, date);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.type('112');
}

/**
 * Opens the new-application form (one page load), fills Company and Role, types a half-finished date
 * and submits: the date shows its error and the summary appears. Then the date is cleared with the
 * keyboard, and the summary is still there. Returns the summary.
 */
async function clearedDateAfterFailedSubmit(page: Page): Promise<Locator> {
  await page.goto('/applications/new');
  await page.getByRole('textbox', { name: 'Company' }).fill('Lumo Health');
  await page.getByRole('textbox', { name: 'Role' }).fill('Data Analyst');
  const date = page.getByLabel('Next step date', { exact: true });
  await halfTypeDate(page, date);
  await page.getByRole('button', { name: 'Add to board' }).click();
  const summary = page.getByText('1 field needs attention', { exact: true });
  await expect(summary).toBeVisible();

  await clearDate(page, date);
  await expect(summary).toBeVisible();
  return summary;
}

test.describe('application form', () => {
  test('creates an application through the form and finds it on the board in its stage', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto('/');
    await openNewForm(page);

    await page.getByRole('combobox', { name: 'Stage' }).click();
    await page.getByRole('option', { name: 'Interview' }).click();
    await page.getByRole('textbox', { name: 'Company' }).fill('Lumo Health');
    await page.getByRole('textbox', { name: 'Role' }).fill('Data Analyst');
    await page
      .getByRole('textbox', { name: 'Vacancy link' })
      .fill('https://lumo.example.com/jobs/42');
    await page.getByRole('button', { name: 'Add to board' }).click();

    // The form replaces itself with the detail page of the new application, which shows its role.
    await expect(page).toHaveURL(UUID_PATH);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Data Analyst' }),
    ).toBeVisible();

    // Back returns to the board in the app, without a page load.
    await page.goBack();
    const interview = await stageOnBoard(page, 'Interview');
    await expect(card(interview, 'Lumo Health')).toContainText('Data Analyst');
    if (usesMobileMenu(page)) {
      await expect(
        page.getByRole('tab', { name: 'Applied 0 applications' }),
      ).toBeVisible();
    } else {
      await expect(
        cardsIn(stageColumn(page, 'Applied')).filter({
          hasText: 'Lumo Health',
        }),
      ).toHaveCount(0);
    }
  });

  test('shows the required-field and link errors, then saves once they are fixed', async ({
    page,
    user,
  }) => {
    void user;
    const saves = recordSaves(page);
    await page.goto('/');
    await openNewForm(page);
    const company = page.getByRole('textbox', { name: 'Company' });
    const role = page.getByRole('textbox', { name: 'Role' });
    const vacancy = page.getByRole('textbox', { name: 'Vacancy link' });
    const submit = page.getByRole('button', { name: 'Add to board' });

    await submit.click();
    await expect(
      page.getByText('2 fields need attention', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Enter the company name.', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Enter the role title.', { exact: true }),
    ).toBeVisible();
    await expect(company).toBeFocused();
    await expect(company).toHaveAttribute('aria-invalid', 'true');
    expect(saves).toEqual([]);

    await company.fill('Lumo Health');
    await role.fill('Data Analyst');
    await vacancy.fill('lumo.example.com/jobs/42');
    await submit.click();
    await expect(
      page.getByText('1 field needs attention', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Enter a full link that starts with https://', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(vacancy).toBeFocused();
    await expect(vacancy).toHaveAttribute('aria-invalid', 'true');
    expect(saves).toEqual([]);

    // Fixing the link clears its error on the change, and the form saves.
    await vacancy.fill('https://lumo.example.com/jobs/42');
    await expect(
      page.getByText('1 field needs attention', { exact: true }),
    ).toBeHidden();
    await submit.click();
    await expect(page).toHaveURL(UUID_PATH);
    expect(saves).toEqual(['POST']);
  });

  test('edits an application and shows the saved change on the detail page and the board', async ({
    page,
    user,
  }) => {
    const [id] = await createApplications(page, user, [
      { company: 'Acme Corp', role: 'Backend Developer', status: 'applied' },
    ]);
    const saves = recordSaves(page);
    await page.goto(`/applications/${id}/edit`);
    const role = page.getByRole('textbox', { name: 'Role' });
    await expect(role).toHaveValue('Backend Developer');

    await role.fill('Platform Engineer');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(new RegExp(`/applications/${id}$`));

    // The detail page shows the saved role, and still after a reload.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Platform Engineer' }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Platform Engineer' }),
    ).toBeVisible();

    // Back to the board is a link of the app, so no page load happens here. The board is fetched when it
    // opens, so it shows the saved role from the server, not a copy from before the edit.
    await page.getByRole('link', { name: 'Back to board' }).click();
    const applied = await stageOnBoard(page, 'Applied');
    await expect(card(applied, 'Acme Corp')).toContainText('Platform Engineer');
    expect(saves).toEqual([`PATCH /api/v1/applications/${id}`]);
  });

  test('rejects a half-typed next step date and keeps the saved next step', async ({
    page,
    user,
  }) => {
    const [id] = await createApplications(page, user, [
      {
        company: 'Birchway',
        role: 'Frontend Developer',
        status: 'applied',
        nextStepAt: '2026-11-20T12:00:00Z',
        nextStepLabel: 'Send portfolio',
      },
    ]);
    const saves = recordSaves(page);
    await page.goto(`/applications/${id}/edit`);
    const date = page.getByLabel('Next step date', { exact: true });
    await expect(date).toHaveValue('2026-11-20');

    await halfTypeDate(page, date);
    // The precondition of the test: the native input reports the half-typed value as bad input.
    expect(
      await date.evaluate((input: HTMLInputElement) => input.validity.badInput),
    ).toBe(true);

    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(
      page.getByText('Enter a full, valid date.', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('1 field needs attention', { exact: true }),
    ).toBeVisible();
    await expect(date).toBeFocused();
    expect(saves).toEqual([]);

    // The saved next step is still there after a reload, and nothing was sent.
    await page.reload();
    await expect(
      page.getByLabel('Next step date', { exact: true }),
    ).toHaveValue('2026-11-20');
    await expect(
      page.getByRole('textbox', { name: 'Next step', exact: true }),
    ).toHaveValue('Send portfolio');
    expect(saves).toEqual([]);
  });

  test('saves when Add to board is clicked right after a half-typed date was cleared', async ({
    page,
    user,
  }) => {
    void user;
    const saves = recordSaves(page);
    const summary = await clearedDateAfterFailedSubmit(page);

    await pressAndHoldOn(
      page,
      page.getByRole('button', { name: 'Add to board' }),
      summary,
    );
    await page.mouse.up();

    await expect(page).toHaveURL(UUID_PATH);
    expect(saves).toEqual(['POST']);
  });

  test.describe('sticky bars and keyboard focus', () => {
    /** Opens the form in a window that is too short for it, so the form scrolls. */
    async function openShortForm(page: Page): Promise<void> {
      const size = page.viewportSize();
      if (size === null) {
        throw new Error(
          'The project has no viewport, so the window cannot be shortened.',
        );
      }
      await page.setViewportSize({ width: size.width, height: WINDOW_HEIGHT });
      await page.goto('/applications/new');
      await expect(
        page.getByRole('heading', { name: 'New application' }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollHeight > window.innerHeight,
        ),
      ).toBe(true);
    }

    /** The box of a locator, for the geometry checks; the element must be rendered. */
    async function boxOf(locator: Locator): Promise<Box> {
      const box = await locator.boundingBox();
      if (box === null) {
        throw new Error('The element has no box.');
      }
      return box;
    }

    test('scrolls a keyboard-focused field that the action bar covers clear of the bar', async ({
      page,
      user,
    }) => {
      void user;
      await openShortForm(page);
      const submit = page.getByRole('button', { name: 'Add to board' });
      await expect(submit).toBeInViewport();
      const notes = page.getByRole('textbox', { name: 'Notes', exact: true });

      // Scrolls so that Notes is in the window and its top part is under the bar, which a browser
      // leaves alone when the field is focused.
      const notesTop = (await boxOf(notes)).y;
      await page.evaluate(
        (y) => window.scrollTo(0, y),
        notesTop - (WINDOW_HEIGHT - 40),
      );
      const covered = await boxOf(notes);
      const barBox = await boxOf(submit.locator('..'));
      expect(covered.y).toBeLessThan(WINDOW_HEIGHT);
      expect(covered.y + covered.height).toBeGreaterThan(barBox.y);

      // Shift+Tab from the submit button reaches Notes (through Cancel on desktop).
      await submit.focus();
      await page.keyboard.press('Shift+Tab');
      if (!usesMobileMenu(page)) {
        await page.keyboard.press('Shift+Tab');
      }
      await expect(notes).toBeFocused();

      // The focused field lies wholly above the bar itself (the submit button's parent).
      const focused = await boxOf(notes);
      const barFinal = await boxOf(submit.locator('..'));
      expect(focused.y + focused.height).toBeLessThanOrEqual(barFinal.y);
    });

    test('keeps the page still while a press focuses a field under the action bar', async ({
      page,
      user,
    }) => {
      void user;
      await openShortForm(page);
      const submit = page.getByRole('button', { name: 'Add to board' });
      const bar = submit.locator('..');
      const notes = page.getByRole('textbox', { name: 'Notes', exact: true });

      // Notes starts 440 px into the window: its top part is above the bar, the rest is under it.
      const notesTop = (await boxOf(notes)).y;
      await page.evaluate((y) => window.scrollTo(0, y), notesTop - 440);
      const field = await boxOf(notes);
      const barBox = await boxOf(bar);
      const pressY = field.y + 12;
      expect(pressY).toBeLessThan(barBox.y);
      expect(field.y + field.height).toBeGreaterThan(barBox.y);

      const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
      const before = await scrollY();
      // The press focuses the field; the page must not move before the release (the handler
      // skips a focus from a press, see ApplicationForm.tsx).
      await page.mouse.move(field.x + field.width / 2, pressY);
      await page.mouse.down();
      await expect(notes).toBeFocused();
      expect(await scrollY()).toBe(before);
      await page.mouse.up();
      expect(await scrollY()).toBe(before);
    });

    test('scrolls a keyboard-focused field that the top bar covers clear of it', async ({
      page,
      user,
    }) => {
      void user;
      test.skip(
        !usesMobileMenu(page),
        'The top bar is on mobile only; the desktop layout has no top bar.',
      );
      await openShortForm(page);
      const company = page.getByRole('textbox', { name: 'Company' });
      const role = page.getByRole('textbox', { name: 'Role' });
      const topBar = await boxOf(page.getByRole('banner'));
      const topBarBottom = topBar.y + topBar.height;

      // Company is focused at the top of the form, then the window is scrolled so that Role starts
      // above the window and its lower part is under the top bar. A browser does not scroll such a
      // partly visible field on focus. Tab moves from Company to Role.
      await company.focus();
      const roleTop = (await boxOf(role)).y;
      await page.evaluate((y) => window.scrollTo(0, y), roleTop + 20);
      const covered = await boxOf(role);
      expect(covered.y).toBeLessThan(0);
      expect(covered.y + covered.height).toBeLessThanOrEqual(topBarBottom);

      await page.keyboard.press('Tab');
      await expect(role).toBeFocused();
      expect((await boxOf(role)).y).toBeGreaterThanOrEqual(topBarBottom);
    });
  });

  test.describe('desktop layout', () => {
    test.skip(
      ({ isMobile }) => isMobile,
      'Cancel is in the desktop footer; on mobile it is in the header, above the summary.',
    );

    test('goes back to the board when Cancel is clicked right after a half-typed date was cleared', async ({
      page,
      user,
    }) => {
      void user;
      const summary = await clearedDateAfterFailedSubmit(page);

      await pressAndHoldOn(
        page,
        page.getByRole('link', { name: 'Cancel', exact: true }),
        summary,
      );
      await page.mouse.up();

      await expect(
        page.getByRole('heading', { name: 'Board', exact: true }),
      ).toBeVisible();
    });
  });
});
