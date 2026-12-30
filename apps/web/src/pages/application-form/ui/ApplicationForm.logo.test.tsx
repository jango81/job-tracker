import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  applicationReturns,
  buildApplication,
  createSucceeds,
  updateFails,
  updateSucceeds,
} from '../../../../test/msw/handlers/application';
import {
  availabilityReturns,
  buildDraft,
  buildDraftLogo,
  EXTRACT_URL,
  extractReturns,
  LOGO_DATA_URL,
  LOGO_DRAFT_ID,
} from '../../../../test/msw/handlers/extraction';
import { server } from '../../../../test/msw/server';
import { renderRoutes } from '../../../../test/render';
import type { VacancyDraft } from '@/entities/application';
import { ApplicationFormPage } from './ApplicationFormPage';

const LINK = 'https://jobs.example.com/ai-developer';
const APPLICATION_ID = '10000000-0000-4000-8000-000000000999';
const SAVED_LOGO_URL = 'https://storage.example.com/company-logos/5f0c.webp';

function renderForm(path: string) {
  return renderRoutes(
    [
      { path: '/', element: <h1>Board</h1> },
      {
        path: '/applications/new',
        element: <ApplicationFormPage mode="create" />,
      },
      {
        path: '/applications/:id/edit',
        element: <ApplicationFormPage mode="edit" />,
      },
      { path: '/applications/:id', element: <h1>Application detail</h1> },
    ],
    { initialEntries: [path] },
  );
}

const field = (name: string) => screen.getByRole('textbox', { name });
const removeButton = () =>
  screen.queryByRole('button', { name: 'Remove logo' });
const tile = () => screen.queryByAltText('');
const save = (name: string) => screen.getByRole('button', { name });

/** Records each request body of a `POST` or `PATCH`, parsed as JSON. */
function captureBodies() {
  const bodies: Record<string, unknown>[] = [];
  return {
    bodies,
    record: async (request: Request) => {
      bodies.push((await request.json()) as Record<string, unknown>);
    },
  };
}

/** The create form with autofill on and the link typed, ready to press Autofill. */
async function renderCreateWithLink(draft: VacancyDraft = buildDraft()) {
  const user = userEvent.setup();
  server.use(availabilityReturns(), extractReturns(draft));
  const rendered = renderForm('/applications/new');
  await screen.findByRole('button', { name: /^Autofill/ });
  await user.type(field('Vacancy link'), LINK);
  return { user, ...rendered };
}

/** Presses Autofill and waits until the run has finished and announced it. */
async function press(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Autofill from link' }));
  await waitFor(() => {
    expect(screen.getByRole('status')).toHaveTextContent('Autofill finished');
  });
}

/** Creates the application from the form, and records the body that was sent. */
async function saveCreate(user: ReturnType<typeof userEvent.setup>) {
  const sent = captureBodies();
  server.use(createSucceeds(buildApplication(), sent.record));
  await user.click(save('Add to board'));
  await waitFor(() => {
    expect(sent.bodies).toHaveLength(1);
  });
  return sent.bodies[0] ?? {};
}

describe('ApplicationForm company logo on create', () => {
  it('shows the logo under the Company field and sends its draft id on save', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );

    await press(user);

    expect(
      await screen.findByRole('button', { name: 'Remove logo' }),
    ).toBeVisible();
    expect(tile()).toHaveAttribute('src', LOGO_DATA_URL);
    expect(await saveCreate(user)).toMatchObject({
      company: 'Northwind Oy',
      logoDraftId: LOGO_DRAFT_ID,
    });
  });

  it('shows no logo and no empty space when the draft has none, and sends no logo key', async () => {
    const { user } = await renderCreateWithLink(buildDraft({ logo: null }));

    await press(user);

    expect(field('Company')).toHaveValue('Northwind Oy');
    expect(removeButton()).not.toBeInTheDocument();
    expect(tile()).not.toBeInTheDocument();
    expect(await saveCreate(user)).not.toHaveProperty('logoDraftId');
  });

  it('hides the logo when the Company field names another company, and sends no draft id', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await press(user);

    await user.clear(field('Company'));
    await user.type(field('Company'), 'Globex');

    expect(removeButton()).not.toBeInTheDocument();
    expect(await saveCreate(user)).not.toHaveProperty('logoDraftId');
  });

  it('keeps the logo hidden for a typed company that the page disagrees with, until Use this', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await user.type(field('Company'), 'Globex');

    await press(user);
    const group = await screen.findByRole('group', {
      name: 'Company found on the page',
    });

    // The draft's logo belongs to the page's company, not to the typed one.
    expect(removeButton()).not.toBeInTheDocument();

    await user.click(within(group).getByRole('button', { name: 'Use this' }));

    expect(field('Company')).toHaveValue('Northwind Oy');
    expect(
      await screen.findByRole('button', { name: 'Remove logo' }),
    ).toBeVisible();
    expect(await saveCreate(user)).toHaveProperty('logoDraftId', LOGO_DRAFT_ID);
  });

  it('keeps the logo hidden after Keep mine, and sends no draft id', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    // Typed text is the user's: Undo of the company suggestion leaves the Role alone.
    await user.type(field('Role'), 'Engineer');
    await user.type(field('Company'), 'Globex');
    await press(user);
    const group = await screen.findByRole('group', {
      name: 'Company found on the page',
    });

    await user.click(within(group).getByRole('button', { name: 'Keep mine' }));

    expect(field('Company')).toHaveValue('Globex');
    expect(removeButton()).not.toBeInTheDocument();
    expect(await saveCreate(user)).not.toHaveProperty('logoDraftId');
  });

  it('replaces the logo with the next result, and brings the previous one back on Undo', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await press(user);
    expect(
      await screen.findByRole('button', { name: 'Remove logo' }),
    ).toBeVisible();

    server.use(extractReturns(buildDraft({ logo: null })));
    await press(user);
    // The second run's announcement reads the same as the first, so wait for the logo to go.
    await waitFor(() => {
      expect(removeButton()).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(
      await screen.findByRole('button', { name: 'Remove logo' }),
    ).toBeVisible();
    expect(await saveCreate(user)).toHaveProperty('logoDraftId', LOGO_DRAFT_ID);
  });

  it('removes the logo, moves the focus to Company and sends no draft id', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await press(user);

    await user.click(
      await screen.findByRole('button', { name: 'Remove logo' }),
    );

    expect(removeButton()).not.toBeInTheDocument();
    expect(tile()).not.toBeInTheDocument();
    expect(field('Company')).toHaveFocus();
    expect(await saveCreate(user)).not.toHaveProperty('logoDraftId');
  });

  it('falls back to the initials, not a broken image, when the logo does not load', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await press(user);

    // jsdom never loads images, so the failure is the error event itself.
    fireEvent.error(await screen.findByAltText(''));

    expect(tile()).not.toBeInTheDocument();
    expect(screen.getByText('NO')).toBeInTheDocument();
    expect(removeButton()).toBeInTheDocument();
  });

  it('keeps the logo when Use this is pressed again after an Undo of the company', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    // Typed text is the user's: Undo of the company suggestion leaves the Role alone.
    await user.type(field('Role'), 'Engineer');
    await user.type(field('Company'), 'Globex');
    await press(user);
    const group = await screen.findByRole('group', {
      name: 'Company found on the page',
    });
    await user.click(within(group).getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));

    const again = await screen.findByRole('group', {
      name: 'Company found on the page',
    });
    await user.click(within(again).getByRole('button', { name: 'Use this' }));

    expect(field('Company')).toHaveValue('Northwind Oy');
    expect(
      await screen.findByRole('button', { name: 'Remove logo' }),
    ).toBeVisible();
    expect(await saveCreate(user)).toHaveProperty('logoDraftId', LOGO_DRAFT_ID);
  });

  const OTHER_DRAFT_ID = '3e8a1f0c-5d2b-4a6e-8f17-9b0c4d2e6a71';

  it('restores the logo of the previous result when Undo reverts a Role suggestion of a result with another company', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await press(user);
    await user.clear(field('Role'));
    await user.type(field('Role'), 'Own role');
    server.use(
      extractReturns(
        buildDraft({
          company: 'Acme Oy',
          logo: buildDraftLogo({ draftId: OTHER_DRAFT_ID }),
        }),
      ),
    );
    await press(user);
    const group = await screen.findByRole('group', {
      name: 'Role found on the page',
    });

    await user.click(within(group).getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));

    // Undo puts the company back, so the logo of that company comes back with it.
    expect(field('Company')).toHaveValue('Northwind Oy');
    expect(
      await screen.findByRole('button', { name: 'Remove logo' }),
    ).toBeVisible();
    expect(await saveCreate(user)).toHaveProperty('logoDraftId', LOGO_DRAFT_ID);
  });

  it('restores the logo of the previous result when the result after it has no logo', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await press(user);
    await user.clear(field('Role'));
    await user.type(field('Role'), 'Own role');
    server.use(extractReturns(buildDraft({ logo: null })));
    await press(user);
    const group = await screen.findByRole('group', {
      name: 'Role found on the page',
    });

    await user.click(within(group).getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(
      await screen.findByRole('button', { name: 'Remove logo' }),
    ).toBeVisible();
    expect(await saveCreate(user)).toHaveProperty('logoDraftId', LOGO_DRAFT_ID);
  });

  it('keeps a logo removed after an Undo out of the saved form, and does not send it', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await press(user);
    await user.clear(field('Role'));
    await user.type(field('Role'), 'Own role');
    server.use(extractReturns(buildDraft({ logo: null })));
    await press(user);
    const first = await screen.findByRole('group', {
      name: 'Role found on the page',
    });
    await user.click(within(first).getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await user.click(
      await screen.findByRole('button', { name: 'Remove logo' }),
    );

    const second = await screen.findByRole('group', {
      name: 'Role found on the page',
    });
    await user.click(within(second).getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(removeButton()).not.toBeInTheDocument();
    expect(await saveCreate(user)).not.toHaveProperty('logoDraftId');
  });

  it('keeps the logo after Company is taken, then Role, then Undo, and Company is offered again', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await user.type(field('Role'), 'Own role');
    await user.type(field('Company'), 'Globex');
    await press(user);
    const company = await screen.findByRole('group', {
      name: 'Company found on the page',
    });
    await user.click(within(company).getByRole('button', { name: 'Use this' }));
    const role = await screen.findByRole('group', {
      name: 'Role found on the page',
    });
    await user.click(within(role).getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));

    const again = await screen.findByRole('group', {
      name: 'Company found on the page',
    });
    await user.click(within(again).getByRole('button', { name: 'Use this' }));

    expect(field('Company')).toHaveValue('Northwind Oy');
    expect(await saveCreate(user)).toHaveProperty('logoDraftId', LOGO_DRAFT_ID);
  });

  it('keeps the logo after Role is taken, then Company, then Undo, and Company is offered again', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await user.type(field('Role'), 'Own role');
    await user.type(field('Company'), 'Globex');
    await press(user);
    const role = await screen.findByRole('group', {
      name: 'Role found on the page',
    });
    await user.click(within(role).getByRole('button', { name: 'Use this' }));
    const company = await screen.findByRole('group', {
      name: 'Company found on the page',
    });
    await user.click(within(company).getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));

    const again = await screen.findByRole('group', {
      name: 'Company found on the page',
    });
    await user.click(within(again).getByRole('button', { name: 'Use this' }));

    expect(field('Company')).toHaveValue('Northwind Oy');
    expect(await saveCreate(user)).toHaveProperty('logoDraftId', LOGO_DRAFT_ID);
  });

  it('restores the logo that the last result replaced when Undo follows a removal', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await press(user);
    server.use(
      extractReturns(
        buildDraft({
          logo: buildDraftLogo({
            draftId: '3e8a1f0c-5d2b-4a6e-8f17-9b0c4d2e6a71',
          }),
        }),
      ),
    );
    await press(user);
    await user.click(
      await screen.findByRole('button', { name: 'Remove logo' }),
    );

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(
      await screen.findByRole('button', { name: 'Remove logo' }),
    ).toBeVisible();
    expect(await saveCreate(user)).toHaveProperty('logoDraftId', LOGO_DRAFT_ID);
  });

  it('keeps a logo removed after Use this when the company suggestion is undone', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    // Typed text is the user's: Undo of the company suggestion leaves the Role alone.
    await user.type(field('Role'), 'Engineer');
    await user.type(field('Company'), 'Globex');
    await press(user);
    const group = await screen.findByRole('group', {
      name: 'Company found on the page',
    });
    await user.click(within(group).getByRole('button', { name: 'Use this' }));
    await user.click(
      await screen.findByRole('button', { name: 'Remove logo' }),
    );

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(field('Company')).toHaveValue('Globex');
    expect(removeButton()).not.toBeInTheDocument();
    expect(await saveCreate(user)).not.toHaveProperty('logoDraftId');
  });

  it('moves the focus to Company when an answer without a logo removes the logo while its button has the focus', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await press(user);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(EXTRACT_URL, async () => {
        await held;
        return HttpResponse.json(buildDraft({ logo: null }));
      }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Autofill from link' }),
    );
    act(() => {
      screen.getByRole('button', { name: 'Remove logo' }).focus();
    });

    await act(async () => {
      release();
    });

    await waitFor(() => {
      expect(removeButton()).not.toBeInTheDocument();
    });
    expect(field('Company')).toHaveFocus();
  });

  it('leaves the focus where it is when the logo goes and its button did not have the focus', async () => {
    const { user } = await renderCreateWithLink(
      buildDraft({ logo: buildDraftLogo() }),
    );
    await press(user);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(EXTRACT_URL, async () => {
        await held;
        return HttpResponse.json(buildDraft({ logo: null }));
      }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Autofill from link' }),
    );

    await act(async () => {
      release();
    });

    await waitFor(() => {
      expect(removeButton()).not.toBeInTheDocument();
    });
    expect(
      screen.getByRole('button', { name: 'Autofill from link' }),
    ).toHaveFocus();
  });

  it.each([
    [
      'a draft id that is not a UUID',
      { draftId: 'draft-1', dataUrl: LOGO_DATA_URL },
    ],
    [
      'a javascript: address',
      { draftId: LOGO_DRAFT_ID, dataUrl: 'javascript:alert(1)' },
    ],
    [
      'a PNG instead of WebP',
      { draftId: LOGO_DRAFT_ID, dataUrl: 'data:image/png;base64,AAAA' },
    ],
  ])(
    'fills the fields and shows no logo for a malformed logo: %s',
    async (_case, logo) => {
      const user = userEvent.setup();
      server.use(
        availabilityReturns(),
        http.post(EXTRACT_URL, () =>
          HttpResponse.json({ ...buildDraft(), logo }),
        ),
      );
      renderForm('/applications/new');
      await screen.findByRole('button', { name: /^Autofill/ });
      await user.type(field('Vacancy link'), LINK);

      await press(user);

      expect(field('Company')).toHaveValue('Northwind Oy');
      expect(removeButton()).not.toBeInTheDocument();
      expect(await saveCreate(user)).not.toHaveProperty('logoDraftId');
    },
  );
});

describe('ApplicationForm company logo on edit', () => {
  const saved = buildApplication({
    id: APPLICATION_ID,
    company: 'Acme Oy',
    logoUrl: SAVED_LOGO_URL,
  });

  async function renderEdit(application = saved) {
    const user = userEvent.setup();
    server.use(applicationReturns(application));
    const rendered = renderForm(`/applications/${APPLICATION_ID}/edit`);
    await screen.findByRole('textbox', { name: 'Company' });
    await screen.findByDisplayValue(application.company);
    return { user, ...rendered };
  }

  async function saveEdit(user: ReturnType<typeof userEvent.setup>) {
    const sent = captureBodies();
    server.use(updateSucceeds(saved, sent.record));
    await user.click(save('Save changes'));
    await waitFor(() => {
      expect(sent.bodies).toHaveLength(1);
    });
    return sent.bodies[0] ?? {};
  }

  it('shows the saved logo, and sends logoUrl null only after Remove logo', async () => {
    const { user } = await renderEdit();

    expect(tile()).toHaveAttribute('src', SAVED_LOGO_URL);

    await user.click(screen.getByRole('button', { name: 'Remove logo' }));

    expect(tile()).not.toBeInTheDocument();
    expect(field('Company')).toHaveFocus();
    expect(await saveEdit(user)).toHaveProperty('logoUrl', null);
  });

  it('sends no logo key when the saved logo stays', async () => {
    const { user } = await renderEdit();
    await user.type(field('Role'), ' lead');

    expect(await saveEdit(user)).not.toHaveProperty('logoUrl');
  });

  it('hides the saved logo when the company changes, and sends no logo key', async () => {
    const { user } = await renderEdit();

    await user.clear(field('Company'));
    await user.type(field('Company'), 'Globex');

    expect(tile()).not.toBeInTheDocument();
    expect(removeButton()).not.toBeInTheDocument();
    expect(await saveEdit(user)).not.toHaveProperty('logoUrl');
  });

  it('removes the saved logo and changes the company, and sends both', async () => {
    const { user } = await renderEdit();
    await user.click(screen.getByRole('button', { name: 'Remove logo' }));

    await user.clear(field('Company'));
    await user.type(field('Company'), 'Globex');

    expect(await saveEdit(user)).toMatchObject({
      company: 'Globex',
      logoUrl: null,
    });
  });

  it('keeps the removal after a failed save, so the retry still clears the logo', async () => {
    const { user } = await renderEdit();
    await user.click(screen.getByRole('button', { name: 'Remove logo' }));
    server.use(updateFails());

    await user.click(save('Save changes'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(tile()).not.toBeInTheDocument();

    expect(await saveEdit(user)).toHaveProperty('logoUrl', null);
  });

  it('never shows a draft logo in the edit form', async () => {
    server.use(
      availabilityReturns(),
      extractReturns(buildDraft({ logo: buildDraftLogo() })),
    );
    const { user } = await renderEdit(
      buildApplication({
        id: APPLICATION_ID,
        company: 'Acme Oy',
        logoUrl: null,
      }),
    );

    expect(
      screen.queryByRole('button', { name: /^Autofill/ }),
    ).not.toBeInTheDocument();
    expect(tile()).not.toBeInTheDocument();
    expect(removeButton()).not.toBeInTheDocument();
    expect(await saveEdit(user)).not.toHaveProperty('logoUrl');
  });
});
