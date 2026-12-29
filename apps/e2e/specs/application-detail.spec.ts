import type { Locator, Page } from '@playwright/test';
import { usesMobileMenu } from '../support/app-shell.ts';
import { createApplications } from '../support/applications.ts';
import { card, saveMove, stageOnBoard } from '../support/board.ts';
import { expect, test } from '../support/fixtures.ts';
import { saveRequest } from '../support/saves.ts';

// The next-step labels and the history depend on today's date, so the browser's clock and time zone are
// fixed. The expected texts are literals; the dates the server writes are never asserted.
const NOW = '2026-11-09T10:00:00Z';
test.use({ locale: 'en-US', timezoneId: 'UTC' });

const APPLICATION_PATH = /\/api\/v1\/applications\/[^/]+$/;
const CONTACTS_PATH = /\/api\/v1\/applications\/[^/]+\/contacts$/;
const CONTACT_PATH = /\/api\/v1\/applications\/[^/]+\/contacts\/[^/]+$/;

/** A stage of the stage select: its value (the API status) and its label. */
interface Stage {
  status: string;
  label: string;
}

/**
 * Picks a stage. On a phone the stage select is the native select, which is chosen by its label; on
 * desktop it is the list of options, opened by a press.
 */
async function chooseStage(page: Page, stage: Stage): Promise<void> {
  const select = page.getByRole('combobox', { name: 'Stage', exact: true });
  if (usesMobileMenu(page)) {
    await select.selectOption({ label: stage.label });
    return;
  }
  await select.click();
  await page.getByRole('option', { name: stage.label, exact: true }).click();
}

/** The stage the select shows: the value of the native select, the text of the desktop list. */
async function expectStage(page: Page, stage: Stage): Promise<void> {
  const select = page.getByRole('combobox', { name: 'Stage', exact: true });
  if (usesMobileMenu(page)) {
    await expect(select).toHaveValue(stage.status);
    return;
  }
  await expect(select).toContainText(stage.label);
}

/** The region of a card of the page, by its heading. */
function region(page: Page, name: string | RegExp): Locator {
  return page.getByRole('region', { name, exact: typeof name === 'string' });
}

/** The box of a visible element, in CSS pixels of the page. */
async function boxOf(locator: Locator) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('The element is visible but has no box.');
  }
  return box;
}

/** The status title row of the detail page: the role and, on desktop, the stage badge. */
function titleRow(page: Page): Locator {
  return page.getByRole('heading', { level: 1 }).locator('..');
}

test.describe('application detail', () => {
  test('reschedules the next step and shows the new time after a reload', async ({
    page,
    user,
  }) => {
    const [id] = await createApplications(page, user, [
      {
        company: 'Lumo Health',
        role: 'Software Engineer',
        status: 'interview',
        nextStepAt: '2026-11-11T14:00:00Z',
        nextStepLabel: 'Technical interview',
      },
    ]);
    await page.clock.setFixedTime(NOW);
    await page.goto(`/applications/${id}`);
    const next = region(page, 'Next step');
    await expect(next.getByText('In 2 days', { exact: true })).toBeVisible();

    await next.getByRole('button', { name: 'Reschedule', exact: true }).click();
    const dialog = page.getByRole('dialog', {
      name: 'Reschedule next step',
    });
    await dialog.getByRole('button', { name: 'Tomorrow', exact: true }).click();
    await saveRequest(
      page,
      { method: 'PATCH', path: APPLICATION_PATH, what: 'saving the next step' },
      () =>
        dialog
          .getByRole('button', { name: 'Save new time', exact: true })
          .click(),
    );

    await page.reload();
    const reloaded = region(page, 'Next step');
    await expect(
      reloaded.getByText('Tuesday, Nov 10 · 14:00', { exact: true }),
    ).toBeVisible();
    await expect(reloaded.getByText('Tomorrow', { exact: true })).toBeVisible();
    await expect(reloaded.getByText('In 2 days', { exact: true })).toHaveCount(
      0,
    );
  });

  test('marks the next step done and offers to add one, also after a reload', async ({
    page,
    user,
  }) => {
    const [id] = await createApplications(page, user, [
      {
        company: 'Lumo Health',
        role: 'Software Engineer',
        status: 'interview',
        nextStepAt: '2026-11-11T14:00:00Z',
        nextStepLabel: 'Technical interview',
      },
    ]);
    await page.clock.setFixedTime(NOW);
    await page.goto(`/applications/${id}`);
    const next = region(page, 'Next step');
    const markDone = next.getByRole('button', {
      name: 'Mark done',
      exact: true,
    });
    await expect(markDone).toBeVisible();

    await saveRequest(
      page,
      { method: 'PATCH', path: APPLICATION_PATH, what: 'saving the next step' },
      () => markDone.click(),
    );

    await page.reload();
    const reloaded = region(page, 'Next step');
    await expect(
      reloaded.getByText('No next step', { exact: true }),
    ).toBeVisible();
    await expect(
      reloaded.getByRole('button', { name: 'Add next step', exact: true }),
    ).toBeVisible();
    await expect(
      reloaded.getByText('Technical interview', { exact: true }),
    ).toHaveCount(0);
  });

  test('edits the notes and shows the new text after a reload', async ({
    page,
    user,
  }) => {
    const [id] = await createApplications(page, user, [
      {
        company: 'Lumo Health',
        role: 'Software Engineer',
        status: 'interview',
        notes: 'Old notes text.',
      },
    ]);
    await page.goto(`/applications/${id}`);
    const notes = region(page, 'Notes');
    await expect(
      notes.getByText('Old notes text.', { exact: true }),
    ).toBeVisible();

    await notes
      .getByRole('button', { name: 'Edit notes', exact: true })
      .click();
    await page
      .getByRole('textbox', { name: 'Notes', exact: true })
      .fill('First new line.\nSecond new line.');
    await saveRequest(
      page,
      { method: 'PATCH', path: APPLICATION_PATH, what: 'saving the notes' },
      () =>
        notes.getByRole('button', { name: 'Save notes', exact: true }).click(),
    );

    await page.reload();
    const reloaded = region(page, 'Notes');
    await expect(reloaded.getByText('First new line.')).toBeVisible();
    await expect(reloaded.getByText('Second new line.')).toBeVisible();
    await expect(page.getByText('Old notes text.')).toHaveCount(0);
  });

  test('shows bold labels and lists in the notes within the width, and edits the raw text', async ({
    page,
    user,
  }) => {
    const longWord = 'Donaudampfschifffahrt'.repeat(12);
    const notes = `**Location:** Oulu\n\n**Requirements**\n\n- Java\n- ${longWord}\n\n**Offer:** training`;
    const [id] = await createApplications(page, user, [
      {
        company: 'Lumo Health',
        role: 'Software Engineer',
        status: 'interview',
        notes,
      },
    ]);
    await page.goto(`/applications/${id}`);
    const notesCard = region(page, 'Notes');

    await expect(notesCard.getByRole('listitem')).toHaveText([
      'Java',
      longWord,
    ]);
    await expect(notesCard.getByRole('strong')).toHaveText([
      'Location:',
      'Requirements',
      'Offer:',
    ]);
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    // The blank lines around the list are visible: the labels are more than a line away from it.
    const list = await boxOf(notesCard.getByRole('list'));
    const firstItem = await boxOf(notesCard.getByRole('listitem').first());
    const heading = await boxOf(
      notesCard.getByText('Requirements', { exact: true }),
    );
    const offer = await boxOf(notesCard.getByText('Offer:', { exact: true }));
    expect(list.y - (heading.y + heading.height)).toBeGreaterThanOrEqual(
      firstItem.height,
    );
    expect(offer.y - (list.y + list.height)).toBeGreaterThanOrEqual(
      firstItem.height,
    );

    await notesCard
      .getByRole('button', { name: 'Edit notes', exact: true })
      .click();
    await expect(
      page.getByRole('textbox', { name: 'Notes', exact: true }),
    ).toHaveValue(notes);
  });

  test('adds a recruiter contact, renames it, and each change survives a reload, then deletes it', async ({
    page,
    user,
  }) => {
    const [id] = await createApplications(page, user, [
      {
        company: 'Lumo Health',
        role: 'Software Engineer',
        status: 'interview',
      },
    ]);
    await page.goto(`/applications/${id}`);
    const contacts = region(page, /^Recruiter contacts/);
    await expect(
      contacts.getByText('No contacts yet.', { exact: true }),
    ).toBeVisible();

    // Add.
    await contacts
      .getByRole('button', { name: 'Add contact', exact: true })
      .click();
    const addForm = contacts.getByRole('form', { name: 'New contact' });
    await addForm
      .getByRole('textbox', { name: 'Name', exact: true })
      .fill('Mia Laine');
    await addForm
      .getByRole('textbox', { name: 'Email', exact: true })
      .fill('mia.laine@example.com');
    await saveRequest(
      page,
      { method: 'POST', path: CONTACTS_PATH, what: 'adding the contact' },
      () =>
        addForm
          .getByRole('button', { name: 'Add contact', exact: true })
          .click(),
    );

    // Edit the name only: the email added above must survive the reload.
    await expect(
      contacts.getByText('Mia Laine', { exact: true }),
    ).toBeVisible();
    await contacts
      .getByRole('button', { name: 'Edit Mia Laine', exact: true })
      .click();
    const editForm = contacts.getByRole('form', { name: 'Edit contact' });
    await editForm
      .getByRole('textbox', { name: 'Name', exact: true })
      .fill('Mia Virta');
    await saveRequest(
      page,
      { method: 'PATCH', path: CONTACT_PATH, what: 'saving the contact' },
      () =>
        editForm
          .getByRole('button', { name: 'Save contact', exact: true })
          .click(),
    );

    await page.reload();
    const reloaded = region(page, /^Recruiter contacts/);
    await expect(
      reloaded.getByRole('heading', { name: /Recruiter contacts · 1/ }),
    ).toBeVisible();
    await expect(
      reloaded.getByText('Mia Virta', { exact: true }),
    ).toBeVisible();
    await expect(
      reloaded.getByRole('link', {
        name: 'mia.laine@example.com',
        exact: true,
      }),
    ).toHaveAttribute('href', 'mailto:mia.laine@example.com');
    await expect(reloaded.getByText('Mia Laine', { exact: true })).toHaveCount(
      0,
    );

    // Delete through the confirmation dialog.
    await reloaded
      .getByRole('button', { name: 'Delete Mia Virta', exact: true })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Delete this contact?' });
    await saveRequest(
      page,
      { method: 'DELETE', path: CONTACT_PATH, what: 'deleting the contact' },
      () => dialog.getByRole('button', { name: 'Delete', exact: true }).click(),
    );

    await page.reload();
    const afterDelete = region(page, /^Recruiter contacts/);
    await expect(
      afterDelete.getByText('No contacts yet.', { exact: true }),
    ).toBeVisible();
    await expect(
      afterDelete.getByText('Mia Virta', { exact: true }),
    ).toHaveCount(0);
  });

  test('changes the stage and shows the new history entry, also after a reload', async ({
    page,
    user,
  }) => {
    const [id] = await createApplications(page, user, [
      { company: 'Lumo Health', role: 'Software Engineer', status: 'applied' },
    ]);
    await page.goto(`/applications/${id}`);
    const interview: Stage = { status: 'interview', label: 'Interview' };

    await saveMove(page, () => chooseStage(page, interview));

    await page.reload();
    await expectStage(page, interview);
    const history = region(page, 'Status history');
    const entries = history.getByRole('listitem');
    await expect(entries).toHaveCount(2);
    // The newest entry comes first and is the current stage.
    await expect(entries.nth(0)).toContainText(
      'Moved from Applied to Interview',
    );
    await expect(entries.nth(0)).toContainText('Current');
    await expect(entries.nth(1)).toContainText('Created in Applied');
    await expect(entries.nth(1)).not.toContainText('Current');
  });

  test('deletes the application and lands on the board without it, also after a reload', async ({
    page,
    user,
  }) => {
    const [deletedId] = await createApplications(page, user, [
      {
        company: 'Lumo Health',
        role: 'Software Engineer',
        status: 'interview',
      },
      { company: 'Acme Corp', role: 'Backend Developer', status: 'interview' },
    ]);
    await page.goto(`/applications/${deletedId}`);
    await page
      .getByRole('button', { name: 'More actions', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
    const dialog = page.getByRole('dialog', {
      name: 'Delete this application?',
    });
    await saveRequest(
      page,
      {
        method: 'DELETE',
        path: APPLICATION_PATH,
        what: 'deleting the application',
      },
      () => dialog.getByRole('button', { name: 'Delete', exact: true }).click(),
    );

    await expect(page).toHaveURL(/\?stage=interview$/);
    await expect(
      page.getByText('Deleted Lumo Health.', { exact: true }),
    ).toBeVisible();
    let board = await stageOnBoard(page, 'Interview');
    await expect(card(board, 'Acme Corp')).toBeVisible();
    await expect(card(board, 'Lumo Health')).toHaveCount(0);

    await page.reload();
    await expect(page).toHaveURL(/\?stage=interview$/);
    board = await stageOnBoard(page, 'Interview');
    await expect(card(board, 'Acme Corp')).toBeVisible();
    await expect(card(board, 'Lumo Health')).toHaveCount(0);
  });

  test('keeps the page within the width and lays out the cards of the layout, with a long vacancy link', async ({
    page,
    user,
  }) => {
    const [id] = await createApplications(page, user, [
      {
        company: 'Lumo Health',
        role: 'Software Engineer',
        status: 'interview',
        notes: 'Team builds the patient booking app.',
        vacancyUrl: `https://careers.lumohealth.example/jobs/${'software-engineer-'.repeat(12)}`,
      },
    ]);
    await page.goto(`/applications/${id}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Software Engineer' }),
    ).toBeVisible();

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    const notes = await boxOf(region(page, 'Notes'));
    const contacts = await boxOf(region(page, /^Recruiter contacts/));
    const history = await boxOf(region(page, 'Status history'));
    const match = await boxOf(region(page, 'Vacancy match'));
    const badge = titleRow(page).getByText('Interview', { exact: true });

    // The badge is in the DOM on both layouts: the mobile CSS hides it, so it is counted first.
    await expect(badge).toHaveCount(1);
    if (usesMobileMenu(page)) {
      // One column: Contacts above Status history, the match card last, and no stage badge.
      await expect(badge).toBeHidden();
      expect(contacts.y).toBeLessThan(history.y);
      expect(match.y).toBeGreaterThan(history.y);
      expect(match.y).toBeGreaterThan(contacts.y);
    } else {
      // Two columns: Contacts to the right of Notes, and the stage badge shows.
      await expect(badge).toBeVisible();
      expect(contacts.x).toBeGreaterThan(notes.x);
      expect(history.x).toBeLessThan(contacts.x);
    }
  });
});
