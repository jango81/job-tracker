import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, type HttpHandler } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APPLICATIONS_URL,
  buildApplication,
  createFails,
  createSucceeds,
} from '../../../../test/msw/handlers/application';
import { stubBadInput } from '../../../../test/bad-input';
import { installDesktopLayout } from '../../../../test/match-media';
import { renderRoutes } from '../../../../test/render';
import { server } from '../../../../test/msw/server';
import { ApplicationFormPage } from './ApplicationFormPage';

function renderCreateForm(path = '/applications/new') {
  return renderRoutes(
    [
      { path: '/', element: <h1>Board</h1> },
      {
        path: '/applications/new',
        element: <ApplicationFormPage mode="create" />,
      },
      {
        path: '/applications/:id',
        element: <h1>Application detail</h1>,
      },
    ],
    { initialEntries: [path] },
  );
}

/** Records the body of each `POST /applications`, parsed as JSON. */
function captureBodies(): { bodies: unknown[]; handler: HttpHandler } {
  const bodies: unknown[] = [];
  const handler = http.post(APPLICATIONS_URL, async ({ request }) => {
    bodies.push(await request.json());
    return HttpResponse.json(buildApplication(), { status: 201 });
  });
  return { bodies, handler };
}

async function fillCompanyAndRole(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    await screen.findByRole('textbox', { name: 'Company' }),
    'Lumo Health',
  );
  await user.type(
    screen.getByRole('textbox', { name: 'Role' }),
    'Software Engineer',
  );
}

describe('ApplicationForm', () => {
  it('preselects the stage given in the URL', async () => {
    renderCreateForm('/applications/new?stage=interview');

    expect(
      await screen.findByRole('combobox', { name: 'Stage' }),
    ).toHaveTextContent('Interview');
  });

  it('preselects Applied when the stage in the URL is unknown', async () => {
    renderCreateForm('/applications/new?stage=bogus');

    expect(
      await screen.findByRole('combobox', { name: 'Stage' }),
    ).toHaveTextContent('Applied');
  });

  it('sends the typed fields and the stage of the form, with blank optional fields as null', async () => {
    const user = userEvent.setup();
    const { bodies, handler } = captureBodies();
    server.use(handler);
    renderCreateForm('/applications/new?stage=applied');

    await fillCompanyAndRole(user);
    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      company: 'Lumo Health',
      role: 'Software Engineer',
      vacancyUrl: null,
      status: 'applied',
      nextStepAt: null,
      nextStepLabel: null,
      notes: null,
    });
  });

  it('sends the stage the user picks in the Stage select', async () => {
    const user = userEvent.setup();
    const { bodies, handler } = captureBodies();
    server.use(handler);
    renderCreateForm();

    await fillCompanyAndRole(user);
    await user.click(screen.getByRole('combobox', { name: 'Stage' }));
    await user.click(await screen.findByRole('option', { name: 'Offer' }));
    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ status: 'offer' });
  });

  it('sends the next step as the local date and time, as an instant', async () => {
    const user = userEvent.setup();
    const { bodies, handler } = captureBodies();
    server.use(handler);
    renderCreateForm();

    await fillCompanyAndRole(user);
    await user.type(
      screen.getByRole('textbox', { name: 'Next step' }),
      'Technical interview',
    );
    await user.type(screen.getByLabelText('Next step date'), '2026-11-20');
    await user.type(screen.getByLabelText('Next step time'), '14:30');
    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      nextStepLabel: 'Technical interview',
      nextStepAt: new Date(2026, 10, 20, 14, 30).toISOString(),
    });
  });

  it('shows the save button as busy while the save is pending, and sends one request', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let requests = 0;
    server.use(
      http.post(APPLICATIONS_URL, async () => {
        requests += 1;
        await gate;
        return HttpResponse.json(buildApplication(), { status: 201 });
      }),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);

    const button = screen.getByRole('button', { name: 'Add to board' });
    await user.click(button);

    expect(button).toHaveAttribute('aria-busy', 'true');
    await user.click(button);
    release();

    // The save succeeded, so the form leaves for the detail page and stays locked until then.
    expect(
      await screen.findByRole('heading', { name: 'Application detail' }),
    ).toBeInTheDocument();
    expect(requests).toBe(1);
  });

  it('keeps the entered values and shows an alert when the save fails', async () => {
    const user = userEvent.setup();
    server.use(createFails());
    renderCreateForm();
    await fillCompanyAndRole(user);

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not save the application. Try again.',
    );
    expect(screen.getByRole('textbox', { name: 'Company' })).toHaveValue(
      'Lumo Health',
    );
    expect(screen.getByRole('textbox', { name: 'Role' })).toHaveValue(
      'Software Engineer',
    );
  });

  it('shows the same alert when the answer does not match the contract', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(APPLICATIONS_URL, () =>
        HttpResponse.json({ unexpected: true }, { status: 201 }),
      ),
    );
    renderCreateForm();
    await fillCompanyAndRole(user);

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not save the application. Try again.',
    );
  });

  it('leaves the form for the detail page after a successful save, with no alert', async () => {
    const user = userEvent.setup();
    server.use(createSucceeds());
    renderCreateForm();
    await fillCompanyAndRole(user);

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(
      await screen.findByRole('heading', { name: 'Application detail' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('ApplicationForm on desktop', () => {
  it('shows Cancel next to Add to board, both at the end of the form', async () => {
    installDesktopLayout();
    renderCreateForm();

    const form = (
      await screen.findByRole('textbox', { name: 'Company' })
    ).closest('form') as HTMLFormElement;
    expect(within(form).getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      '/',
    );
    expect(
      within(form).getByRole('button', { name: 'Add to board' }),
    ).toBeInTheDocument();
  });
});

describe('ApplicationForm validation', () => {
  it('shows both required messages, focuses Company and sends no request when submitted empty', async () => {
    const user = userEvent.setup();
    const { bodies, handler } = captureBodies();
    server.use(handler);
    renderCreateForm();
    await screen.findByRole('textbox', { name: 'Company' });

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(
      await screen.findByText('Enter the company name.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Enter the role title.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Company' })).toHaveFocus();
    expect(bodies).toHaveLength(0);
  });

  it('shows no message before the first submit, even for an invalid link', async () => {
    const user = userEvent.setup();
    renderCreateForm();
    await user.type(
      await screen.findByRole('textbox', { name: 'Vacancy link' }),
      'lumo.example/jobs/1',
    );

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('clears a message as soon as the field is corrected after the first submit', async () => {
    const user = userEvent.setup();
    renderCreateForm();
    await user.click(
      await screen.findByRole('button', { name: 'Add to board' }),
    );
    expect(
      await screen.findByText('Enter the company name.'),
    ).toBeInTheDocument();

    await user.type(
      screen.getByRole('textbox', { name: 'Company' }),
      'Lumo Health',
    );

    await waitFor(() =>
      expect(
        screen.queryByText('Enter the company name.'),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Enter the role title.')).toBeInTheDocument();
  });

  it('focuses the link field and sends no request when the link is not a full https link', async () => {
    const user = userEvent.setup();
    const { bodies, handler } = captureBodies();
    server.use(handler);
    renderCreateForm();
    await fillCompanyAndRole(user);
    await user.type(
      screen.getByRole('textbox', { name: 'Vacancy link' }),
      'lumo.example/jobs/1',
    );

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(
      await screen.findByText('Enter a full link that starts with https://'),
    ).toBeInTheDocument();
    const link = screen.getByRole('textbox', { name: 'Vacancy link' });
    expect(link).toHaveFocus();
    expect(link).toHaveAttribute('aria-invalid', 'true');
    expect(bodies).toHaveLength(0);
  });
});

describe('ApplicationForm next step date and time', () => {
  it('shows the date error on the date input, focuses it and sends no request for a time without a date', async () => {
    const user = userEvent.setup();
    const { bodies, handler } = captureBodies();
    server.use(handler);
    renderCreateForm();
    await fillCompanyAndRole(user);
    await user.type(screen.getByLabelText('Next step time'), '14:30');

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(
      await screen.findByText('Choose a date for this time.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Next step date')).toHaveFocus();
    expect(bodies).toHaveLength(0);
  });

  it('clears the date error when the time is cleared, and keeps the focus on the time', async () => {
    const user = userEvent.setup();
    renderCreateForm();
    await fillCompanyAndRole(user);
    const time = screen.getByLabelText('Next step time');
    await user.type(time, '14:30');
    await user.click(screen.getByRole('button', { name: 'Add to board' }));
    expect(
      await screen.findByText('Choose a date for this time.'),
    ).toBeInTheDocument();

    await user.clear(time);

    await waitFor(() =>
      expect(
        screen.queryByText('Choose a date for this time.'),
      ).not.toBeInTheDocument(),
    );
    expect(time).toHaveFocus();
  });

  it('clears the date error when a date is added', async () => {
    const user = userEvent.setup();
    renderCreateForm();
    await fillCompanyAndRole(user);
    await user.type(screen.getByLabelText('Next step time'), '14:30');
    await user.click(screen.getByRole('button', { name: 'Add to board' }));
    expect(
      await screen.findByText('Choose a date for this time.'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Next step date'), '2026-11-20');

    await waitFor(() =>
      expect(
        screen.queryByText('Choose a date for this time.'),
      ).not.toBeInTheDocument(),
    );
  });

  it('blocks the save of a half-typed date and focuses the date input', async () => {
    const user = userEvent.setup();
    const { bodies, handler } = captureBodies();
    server.use(handler);
    renderCreateForm();
    await fillCompanyAndRole(user);
    const date = screen.getByLabelText('Next step date');
    stubBadInput(date, true);

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(
      await screen.findByText('Enter a full, valid date.'),
    ).toBeInTheDocument();
    expect(date).toHaveFocus();
    expect(bodies).toHaveLength(0);
  });

  it('blocks the save of a half-typed time and focuses the time input', async () => {
    const user = userEvent.setup();
    const { bodies, handler } = captureBodies();
    server.use(handler);
    renderCreateForm();
    await fillCompanyAndRole(user);
    await user.type(screen.getByLabelText('Next step date'), '2026-11-20');
    const time = screen.getByLabelText('Next step time');
    stubBadInput(time, true);

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(
      await screen.findByText('Enter a full, valid time, or clear it.'),
    ).toBeInTheDocument();
    expect(time).toHaveFocus();
    expect(bodies).toHaveLength(0);
  });

  it('clears the half-typed date error on blur once the input is complete, without moving focus', async () => {
    const user = userEvent.setup();
    renderCreateForm();
    await fillCompanyAndRole(user);
    const date = screen.getByLabelText('Next step date');
    stubBadInput(date, true);
    await user.click(screen.getByRole('button', { name: 'Add to board' }));
    expect(
      await screen.findByText('Enter a full, valid date.'),
    ).toBeInTheDocument();

    stubBadInput(date, false);
    const company = screen.getByRole('textbox', { name: 'Company' });
    await user.click(company);

    await waitFor(() =>
      expect(
        screen.queryByText('Enter a full, valid date.'),
      ).not.toBeInTheDocument(),
    );
    expect(company).toHaveFocus();
  });

  it('keeps the summary while the mouse is held on the submit button, so the click saves', async () => {
    const user = userEvent.setup();
    const { bodies, handler } = captureBodies();
    server.use(handler);
    renderCreateForm();
    await fillCompanyAndRole(user);
    const date = screen.getByLabelText('Next step date');
    stubBadInput(date, true);
    const submit = screen.getByRole('button', { name: 'Add to board' });
    await user.click(submit);
    expect(
      await screen.findByText('1 field needs attention'),
    ).toBeInTheDocument();

    // The date is complete now. The mouse down on the button moves the focus there and blurs the
    // date: the summary must stay until the release, or the button moves away from the pointer.
    stubBadInput(date, false);
    await user.pointer({ keys: '[MouseLeft>]', target: submit });
    expect(submit).toHaveFocus();
    expect(screen.getByText('1 field needs attention')).toBeInTheDocument();
    expect(bodies).toHaveLength(0);

    await user.pointer({ keys: '[/MouseLeft]', target: submit });

    await waitFor(() => expect(bodies).toHaveLength(1));
  });

  it('keeps the summary while the mouse is held on Cancel, so the click goes back to the board', async () => {
    installDesktopLayout();
    const user = userEvent.setup();
    renderCreateForm();
    await fillCompanyAndRole(user);
    const date = screen.getByLabelText('Next step date');
    stubBadInput(date, true);
    await user.click(screen.getByRole('button', { name: 'Add to board' }));
    expect(
      await screen.findByText('1 field needs attention'),
    ).toBeInTheDocument();

    // The mouse down on Cancel moves the focus there and blurs the date, as on the submit button.
    stubBadInput(date, false);
    const cancel = screen.getByRole('link', { name: 'Cancel' });
    await user.pointer({ keys: '[MouseLeft>]', target: cancel });
    expect(cancel).toHaveFocus();
    expect(screen.getByText('1 field needs attention')).toBeInTheDocument();

    await user.pointer({ keys: '[/MouseLeft]', target: cancel });

    expect(
      await screen.findByRole('heading', { name: 'Board' }),
    ).toBeInTheDocument();
  });
});

const SAVE_FAILED_TEXT = 'We could not save the application. Try again.';

describe('ApplicationForm error summary', () => {
  it('says how many fields need attention, in the plural', async () => {
    const user = userEvent.setup();
    renderCreateForm();
    await screen.findByRole('textbox', { name: 'Company' });

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(
      await screen.findByText('2 fields need attention'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Fix the highlighted fields, then save again.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Company' })).toHaveFocus();
  });

  it('says it in the singular for one field', async () => {
    const user = userEvent.setup();
    renderCreateForm();
    await fillCompanyAndRole(user);
    await user.type(
      screen.getByRole('textbox', { name: 'Vacancy link' }),
      'lumo.example/jobs/1',
    );

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(
      await screen.findByText('1 field needs attention'),
    ).toBeInTheDocument();
  });

  it('counts down as the fields are fixed, and goes away when none is left', async () => {
    const user = userEvent.setup();
    renderCreateForm();
    await screen.findByRole('textbox', { name: 'Company' });
    await user.click(screen.getByRole('button', { name: 'Add to board' }));
    expect(
      await screen.findByText('2 fields need attention'),
    ).toBeInTheDocument();

    await user.type(
      screen.getByRole('textbox', { name: 'Company' }),
      'Lumo Health',
    );
    expect(
      await screen.findByText('1 field needs attention'),
    ).toBeInTheDocument();

    await user.type(
      screen.getByRole('textbox', { name: 'Role' }),
      'Software Engineer',
    );
    await waitFor(() =>
      expect(
        screen.queryByText(/fields? needs? attention/),
      ).not.toBeInTheDocument(),
    );
  });

  it('is not a live alert: each field announces its own message instead', async () => {
    const user = userEvent.setup();
    renderCreateForm();
    await screen.findByRole('textbox', { name: 'Company' });

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    const summary = await screen.findByText('2 fields need attention');
    expect(summary.closest('[role], [aria-live]')).toBeNull();
    expect(screen.getAllByRole('alert')).toHaveLength(2);
  });

  it('replaces the save alert with the summary on an invalid submit', async () => {
    const user = userEvent.setup();
    server.use(createFails());
    renderCreateForm();
    await fillCompanyAndRole(user);
    await user.click(screen.getByRole('button', { name: 'Add to board' }));
    expect(await screen.findByText(SAVE_FAILED_TEXT)).toBeInTheDocument();

    await user.clear(screen.getByRole('textbox', { name: 'Company' }));
    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(
      await screen.findByText('1 field needs attention'),
    ).toBeInTheDocument();
    expect(screen.queryByText(SAVE_FAILED_TEXT)).not.toBeInTheDocument();
  });

  it('does not bring the old save alert back once the fields are fixed', async () => {
    const user = userEvent.setup();
    server.use(createFails());
    renderCreateForm();
    await fillCompanyAndRole(user);
    await user.click(screen.getByRole('button', { name: 'Add to board' }));
    expect(await screen.findByText(SAVE_FAILED_TEXT)).toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: 'Company' }));
    await user.click(screen.getByRole('button', { name: 'Add to board' }));
    expect(
      await screen.findByText('1 field needs attention'),
    ).toBeInTheDocument();

    await user.type(
      screen.getByRole('textbox', { name: 'Company' }),
      'Lumo Health',
    );

    await waitFor(() =>
      expect(
        screen.queryByText(/fields? needs? attention/),
      ).not.toBeInTheDocument(),
    );
    expect(screen.queryByText(SAVE_FAILED_TEXT)).not.toBeInTheDocument();
  });
});

describe('ApplicationForm date and time pairing', () => {
  it('keeps the time error when the date is edited after a half-typed time was submitted', async () => {
    const user = userEvent.setup();
    renderCreateForm();
    await fillCompanyAndRole(user);
    const time = screen.getByLabelText('Next step time');
    stubBadInput(time, true);
    await user.click(screen.getByRole('button', { name: 'Add to board' }));
    expect(
      await screen.findByText('Enter a full, valid time, or clear it.'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Next step date'), '2026-11-20');

    // The date change re-checks the time as well, so the time is still reported while it is incomplete.
    expect(
      await screen.findByText('Enter a full, valid time, or clear it.'),
    ).toBeInTheDocument();
    expect(time).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('ApplicationForm notes counter', () => {
  it('describes the Notes field with the full allowance when it is empty', async () => {
    renderCreateForm();

    expect(
      await screen.findByRole('textbox', { name: 'Notes' }),
    ).toHaveAccessibleDescription('10000 characters left');
  });

  it('updates the characters left as the user types', async () => {
    const user = userEvent.setup();
    renderCreateForm();
    const notes = await screen.findByRole('textbox', { name: 'Notes' });

    await user.type(notes, 'Bring the case study.');

    expect(notes).toHaveAccessibleDescription('9979 characters left');
  });

  it('keeps pasted notes over the limit whole and counts the excess', async () => {
    const user = userEvent.setup();
    renderCreateForm();
    const notes = await screen.findByRole('textbox', { name: 'Notes' });
    const pasted = 'a'.repeat(10_001);

    await user.click(notes);
    await user.paste(pasted);

    expect(notes).toHaveValue(pasted);
    expect(notes).toHaveAccessibleDescription('1 character over the limit');
  });
});

describe('ApplicationForm focus scrolling', () => {
  let scrollSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView');
  });

  it('scrolls a field clear of the sticky bars when it gets focus', async () => {
    renderCreateForm();
    const company = await screen.findByRole('textbox', { name: 'Company' });
    scrollSpy.mockClear();

    act(() => company.focus());

    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(scrollSpy).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('does not scroll the active field again when the window loses and regains focus', async () => {
    renderCreateForm();
    const company = await screen.findByRole('textbox', { name: 'Company' });
    const role = screen.getByRole('textbox', { name: 'Role' });
    act(() => company.focus());
    scrollSpy.mockClear();

    // The window loses focus: the field blurs but stays the active element. Then the window
    // returns, and the browser fires focus on the field again.
    fireEvent.blur(company);
    fireEvent.focus(company);

    expect(scrollSpy).not.toHaveBeenCalled();

    // The next real move to another field is still scrolled.
    act(() => role.focus());
    expect(scrollSpy).toHaveBeenCalledTimes(1);
  });
});
