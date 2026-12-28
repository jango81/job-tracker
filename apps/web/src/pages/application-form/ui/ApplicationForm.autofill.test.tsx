import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  applicationReturns,
  buildApplication,
  createSucceeds,
} from '../../../../test/msw/handlers/application';
import { unavailableResponse } from '../../../../test/msw/handlers/auth';
import {
  AVAILABILITY_URL,
  availabilityReturns,
  buildDraft,
  buildQuota,
  EXTRACT_URL,
  extractFails,
  extractReturns,
} from '../../../../test/msw/handlers/extraction';
import { server } from '../../../../test/msw/server';
import { renderRoutes } from '../../../../test/render';
import { ApplicationFormPage } from './ApplicationFormPage';

const LINK = 'https://jobs.example.com/ai-developer';
const APPLICATION_ID = '10000000-0000-4000-8000-000000000999';

function renderForm(path = '/applications/new') {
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
const autofillButton = () =>
  screen.getByRole('button', { name: /^(Cancel )?autofill/i });
const announcement = () => screen.getByRole('status');

/** The form with autofill on and the link already typed. */
async function renderWithLink(availability = availabilityReturns()) {
  const user = userEvent.setup();
  server.use(availability);
  const rendered = renderForm();
  await screen.findByRole('button', { name: /^Autofill/ });
  await user.type(field('Vacancy link'), LINK);
  return { user, ...rendered };
}

/** An extraction that answers only when the test says so. */
function heldExtraction(draft = buildDraft()) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requests: Request[] = [];
  const handler = http.post(EXTRACT_URL, async ({ request }) => {
    requests.push(request);
    await held;
    return HttpResponse.json(draft);
  });
  return { handler, requests, release: () => release() };
}

async function press(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Autofill from link' }));
}

describe('ApplicationForm without autofill', () => {
  it('has no Autofill button and keeps the order of the fields when the feature is off', async () => {
    let asked = false;
    server.use(
      availabilityReturns({ status: 'disabled', quota: null }, () => {
        asked = true;
      }),
    );
    renderForm();

    await screen.findByRole('textbox', { name: 'Vacancy link' });
    await waitFor(() => expect(asked).toBe(true));

    expect(
      screen.queryByRole('button', { name: /autofill/i }),
    ).not.toBeInTheDocument();
    expect(
      field('Company').compareDocumentPosition(field('Vacancy link')),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(field('Vacancy link')).toHaveAccessibleDescription(
      'Paste the link from the job ad so you can reopen it later.',
    );
    expect(field('Role').tagName).toBe('INPUT');
  });

  it('keeps the plain form when the availability cannot be read', async () => {
    let asked = false;
    server.use(
      http.get(AVAILABILITY_URL, () => {
        asked = true;
        return unavailableResponse(AVAILABILITY_URL);
      }),
    );
    renderForm();

    await screen.findByRole('textbox', { name: 'Vacancy link' });
    await waitFor(() => expect(asked).toBe(true));

    expect(
      screen.queryByRole('button', { name: /autofill/i }),
    ).not.toBeInTheDocument();
  });

  it('does not ask for autofill in the edit form', async () => {
    let asked = 0;
    server.use(
      availabilityReturns({}, () => {
        asked += 1;
      }),
      applicationReturns(buildApplication({ id: APPLICATION_ID })),
    );
    renderForm(`/applications/${APPLICATION_ID}/edit`);

    await screen.findByRole('textbox', { name: 'Vacancy link' });

    expect(
      screen.queryByRole('button', { name: /autofill/i }),
    ).not.toBeInTheDocument();
    expect(asked).toBe(0);
  });
});

describe('ApplicationForm autofill', () => {
  it('puts the link first and shows the attempts left', async () => {
    server.use(availabilityReturns());
    renderForm();

    await screen.findByRole('button', { name: 'Autofill, not available yet' });

    expect(
      field('Vacancy link').compareDocumentPosition(field('Company')),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByText('27 of 30 autofills left today')).toBeVisible();
    expect(field('Vacancy link')).toHaveAccessibleDescription(
      'Paste the link from the job ad. Autofill can then fill in company, role and notes.',
    );
  });

  it('warns when five or fewer attempts are left', async () => {
    server.use(availabilityReturns({ quota: buildQuota({ remaining: 5 }) }));
    renderForm();

    expect(
      await screen.findByText('Only 5 of 30 autofills left today'),
    ).toBeVisible();
  });

  it('tells that the page text goes to an AI service once a link is there', async () => {
    await renderWithLink();

    expect(field('Vacancy link')).toHaveAccessibleDescription(
      /The page text is sent to an external AI service\./,
    );
  });

  it('moves the focus to the link when pressed without one', async () => {
    const user = userEvent.setup();
    server.use(availabilityReturns());
    renderForm();

    await user.click(
      await screen.findByRole('button', {
        name: 'Autofill, not available yet',
      }),
    );

    expect(field('Vacancy link')).toHaveFocus();
  });

  it('shows the link error after leaving the field, not while typing, and sends nothing', async () => {
    const user = userEvent.setup();
    server.use(availabilityReturns());
    renderForm();
    await screen.findByRole('button', { name: /^Autofill/ });

    await user.type(field('Vacancy link'), 'jobs.example.com/ai');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.tab();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a full link that starts with https://',
    );
    // An unhandled request would fail the test.
    await user.click(autofillButton());
  });

  it('fills the empty fields, marks them and updates the counter', async () => {
    let body: unknown;
    server.use(
      extractReturns(buildDraft(), async (request) => {
        body = await request.json();
      }),
    );
    const { user } = await renderWithLink();

    await press(user);

    expect(
      await screen.findByDisplayValue('Northwind Oy'),
    ).toHaveAccessibleDescription('From link');
    expect(body).toEqual({ url: LINK, language: 'en' });
    expect(field('Role')).toHaveValue('AI Developer');
    expect(field('Notes')).toHaveValue('Python, Azure. Hybrid, Vantaa.');
    expect(screen.getByText('26 of 30 autofills left today')).toBeVisible();
    expect(announcement()).toHaveTextContent(
      'Autofill finished. Filled in company, role and notes from the job ad. Check them before you save.',
    );
    expect(autofillButton()).toHaveFocus();
  });

  it('saves the filled values only when the user adds the application', async () => {
    const bodies: unknown[] = [];
    server.use(
      extractReturns(),
      createSucceeds(buildApplication(), async (request) => {
        bodies.push(await request.json());
      }),
    );
    const { user } = await renderWithLink();
    await press(user);
    await screen.findByDisplayValue('Northwind Oy');
    expect(bodies).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      company: 'Northwind Oy',
      role: 'AI Developer',
      vacancyUrl: LINK,
      notes: 'Python, Azure. Hybrid, Vantaa.',
    });
  });

  it('never overwrites typed text and lets the user choose', async () => {
    server.use(extractReturns());
    const { user } = await renderWithLink();
    await user.type(field('Company'), 'Northwind');
    await user.type(field('Role'), 'ML engineer');

    await press(user);

    const role = await screen.findByRole('group', {
      name: 'Role found on the page',
    });
    expect(field('Company')).toHaveValue('Northwind');
    expect(field('Role')).toHaveValue('ML engineer');
    expect(role).toHaveTextContent('On the page: AI Developer');
    expect(field('Role')).toHaveAccessibleDescription(
      'On the page: AI Developer',
    );

    await user.click(within(role).getByRole('button', { name: 'Use this' }));
    await user.click(
      within(
        screen.getByRole('group', { name: 'Company found on the page' }),
      ).getByRole('button', { name: 'Keep mine' }),
    );

    expect(field('Role')).toHaveValue('AI Developer');
    expect(field('Company')).toHaveValue('Northwind');
    expect(
      screen.queryByRole('group', { name: /found/ }),
    ).not.toBeInTheDocument();
  });

  it('replaces only untouched values on the next autofill and marks what is not found', async () => {
    server.use(extractReturns());
    const { user } = await renderWithLink();
    await press(user);
    await screen.findByDisplayValue('Northwind Oy');
    await user.clear(field('Role'));
    await user.type(field('Role'), 'My own role');
    server.use(
      extractReturns(
        buildDraft({ company: null, role: 'Other role', notes: 'New notes' }),
      ),
    );

    await press(user);

    await screen.findByDisplayValue('New notes');
    expect(field('Company')).toHaveValue('');
    expect(field('Company')).toHaveAccessibleDescription(
      'Not found on the page. Add it yourself.',
    );
    expect(field('Role')).toHaveValue('My own role');
    expect(
      screen.getByRole('group', { name: 'Role found on the page' }),
    ).toHaveTextContent('Other role');
  });

  it('undoes only the fields that still have the tag', async () => {
    server.use(extractReturns());
    const { user } = await renderWithLink();
    await press(user);
    await screen.findByDisplayValue('Northwind Oy');
    await user.type(field('Role'), ' (senior)');

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(field('Company')).toHaveValue('');
    expect(field('Notes')).toHaveValue('');
    expect(field('Role')).toHaveValue('AI Developer (senior)');
    expect(screen.queryByText('From link')).not.toBeInTheDocument();
    expect(announcement()).toHaveTextContent('Autofill undone.');
  });

  it('keeps what was typed while it was loading', async () => {
    const extraction = heldExtraction();
    server.use(extraction.handler);
    const { user } = await renderWithLink();
    await press(user);
    await user.type(field('Company'), 'Mine');

    extraction.release();

    await screen.findByRole('group', { name: 'Company found on the page' });
    expect(field('Company')).toHaveValue('Mine');
    expect(field('Company')).toHaveFocus();
  });

  it('clears the field errors of a submitted form that autofill fills', async () => {
    server.use(extractReturns());
    const { user } = await renderWithLink();
    await user.click(screen.getByRole('button', { name: 'Add to board' }));
    await screen.findByText('Enter the company name.');

    await press(user);

    await waitFor(() =>
      expect(
        screen.queryByText('Enter the company name.'),
      ).not.toBeInTheDocument(),
    );
  });

  it('cancels on Cancel, keeps the focus and ignores the late answer', async () => {
    const extraction = heldExtraction();
    server.use(extraction.handler);
    const { user } = await renderWithLink();
    await press(user);
    expect(screen.getByText('Opening the page…')).toBeInTheDocument();
    expect(announcement()).toHaveTextContent(
      'Autofill started. Reading the page. You can keep editing the form.',
    );
    expect(field('Company')).toHaveAttribute(
      'placeholder',
      'Looking for the company…',
    );

    await user.click(screen.getByRole('button', { name: 'Cancel autofill' }));

    expect(announcement()).toHaveTextContent('Autofill cancelled.');
    expect(autofillButton()).toHaveFocus();
    expect(extraction.requests[0]?.signal.aborted).toBe(true);
    await act(async () => extraction.release());
    expect(field('Company')).toHaveValue('');
  });

  it('cancels when the link changes during loading', async () => {
    const extraction = heldExtraction();
    server.use(extraction.handler);
    const { user } = await renderWithLink();
    await press(user);

    await user.type(field('Vacancy link'), '-2');

    expect(announcement()).toHaveTextContent('Autofill cancelled.');
    expect(extraction.requests[0]?.signal.aborted).toBe(true);
    await act(async () => extraction.release());
    expect(field('Company')).toHaveValue('');
  });

  it('runs on Enter in the link field and does not save', async () => {
    server.use(extractReturns());
    const { user } = await renderWithLink();

    await user.type(field('Vacancy link'), '{Enter}');

    expect(await screen.findByDisplayValue('Northwind Oy')).toBeVisible();
  });

  it('cancels the request when the form is saved during loading', async () => {
    const extraction = heldExtraction();
    server.use(extraction.handler, createSucceeds());
    const { user } = await renderWithLink();
    await press(user);
    await user.type(field('Company'), 'Lumo');
    await user.type(field('Role'), 'Engineer');

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    await screen.findByRole('heading', { name: 'Application detail' });
    expect(extraction.requests[0]?.signal.aborted).toBe(true);
    extraction.release();
  });

  it('cancels the request when the user leaves the form', async () => {
    const extraction = heldExtraction();
    server.use(extraction.handler);
    const { user, router } = await renderWithLink();
    await press(user);
    await waitFor(() => expect(extraction.requests).toHaveLength(1));

    await act(() => router.navigate('/'));

    expect(extraction.requests[0]?.signal.aborted).toBe(true);
    extraction.release();
  });

  it('cannot run without attempts left and says when they reset', async () => {
    const { user } = await renderWithLink(
      availabilityReturns({ quota: buildQuota({ remaining: 0 }) }),
    );
    const button = screen.getByRole('button', {
      name: 'Autofill, no autofills left today',
    });

    // An unhandled request would fail the test.
    await user.click(button);

    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(
      /^No autofills left today\. Resets at .+\.$/,
    );
    expect(field('Vacancy link')).toHaveAccessibleDescription(
      'You can still fill in the form yourself and save it as usual.',
    );
  });

  it('shows the daily limit, not a message, when the request hits it', async () => {
    let remaining = 1;
    server.use(
      http.get(AVAILABILITY_URL, () =>
        HttpResponse.json({
          status: 'available',
          quota: buildQuota({ remaining }),
        }),
      ),
      extractFails(429, 'rate-limited', { retryAfterSeconds: 3600 }, () => {
        remaining = 0;
      }),
    );
    const user = userEvent.setup();
    renderForm();
    await screen.findByRole('button', { name: /^Autofill/ });
    await user.type(field('Vacancy link'), LINK);

    await press(user);

    await screen.findByRole('button', {
      name: 'Autofill, no autofills left today',
    });
    expect(
      screen.queryByText('Too many tries in a row'),
    ).not.toBeInTheDocument();
  });

  it('says that autofill is unavailable today', async () => {
    server.use(availabilityReturns({ status: 'unavailable-today' }));
    renderForm();

    expect(
      await screen.findByText('Autofill is unavailable today'),
    ).toBeVisible();
    expect(screen.getByText('Fill in the details yourself.')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Autofill, unavailable today' }),
    ).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByText(/autofills left/)).not.toBeInTheDocument();
  });

  it('shows unavailable today when the global limit is used up by then', async () => {
    let status = 'available';
    server.use(
      http.get(AVAILABILITY_URL, () =>
        HttpResponse.json({ status, quota: buildQuota() }),
      ),
      extractFails(503, 'service-unavailable', {}, () => {
        status = 'unavailable-today';
      }),
    );
    const user = userEvent.setup();
    renderForm();
    await screen.findByRole('button', { name: /^Autofill/ });
    await user.type(field('Vacancy link'), LINK);

    await press(user);

    expect(
      await screen.findByText('Autofill is unavailable today'),
    ).toBeVisible();
  });

  it.each([
    {
      failure: extractFails(422, 'vacancy-page-unavailable'),
      title: 'We couldn’t read this page',
      spoken:
        'Autofill couldn’t read this page. This didn’t use an autofill. Fill in the fields yourself, or try the link from the company’s careers page.',
      free: true,
      retry: false,
    },
    {
      failure: extractFails(422, 'vacancy-not-recognized'),
      title: 'No single job ad on this page',
      spoken:
        'Autofill found no single job ad on this page. Paste the link to the ad itself, or fill in the fields yourself.',
      free: false,
      retry: false,
    },
    {
      failure: extractFails(429, 'rate-limited', { retryAfterSeconds: 5 }),
      title: 'Too many tries in a row',
      spoken:
        'Too many autofill tries in a row. This didn’t use an autofill. Wait a minute, then try again.',
      free: true,
      retry: true,
    },
    {
      failure: extractFails(503, 'service-unavailable'),
      title: 'Autofill didn’t work this time',
      spoken:
        'Autofill didn’t work this time. This didn’t use an autofill. Try again, or fill in the fields yourself.',
      free: true,
      retry: true,
    },
    {
      failure: http.post(EXTRACT_URL, () => HttpResponse.error()),
      title: 'We didn’t get an answer',
      spoken:
        'Autofill didn’t get an answer. Check your connection and try again, or fill in the fields yourself.',
      free: false,
      retry: true,
    },
  ])(
    'shows "$title" and keeps the link',
    async ({ failure, title, spoken, free, retry }) => {
      server.use(failure);
      const { user } = await renderWithLink();

      await press(user);

      expect(await screen.findByText(title)).toBeVisible();
      expect(announcement()).toHaveTextContent(spoken);
      expect(screen.queryByText('This didn’t use an autofill.') !== null).toBe(
        free,
      );
      expect(screen.queryByRole('button', { name: 'Try again' }) !== null).toBe(
        retry,
      );
      expect(field('Vacancy link')).toHaveValue(LINK);
    },
  );

  it('does not say the attempt was free when the counter went down', async () => {
    let remaining = 27;
    server.use(
      http.get(AVAILABILITY_URL, () =>
        HttpResponse.json({
          status: 'available',
          quota: buildQuota({ remaining }),
        }),
      ),
      extractFails(503, 'service-unavailable', {}, () => {
        remaining = 26;
      }),
    );
    const user = userEvent.setup();
    renderForm();
    await screen.findByRole('button', { name: /^Autofill/ });
    await user.type(field('Vacancy link'), LINK);

    await press(user);

    await screen.findByText('Autofill didn’t work this time');
    expect(screen.getByText('26 of 30 autofills left today')).toBeVisible();
    expect(
      screen.queryByText('This didn’t use an autofill.'),
    ).not.toBeInTheDocument();
  });

  it('sends again on Try again and moves the focus to the Autofill button', async () => {
    server.use(extractFails(503, 'service-unavailable'));
    const { user } = await renderWithLink();
    await press(user);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    const extraction = heldExtraction();
    server.use(extraction.handler);

    await user.click(retry);

    expect(autofillButton()).toHaveFocus();
    extraction.release();
    expect(await screen.findByDisplayValue('Northwind Oy')).toBeVisible();
  });

  it('shows the link error when the API refuses the link', async () => {
    server.use(extractFails(400, 'validation-error'));
    const { user } = await renderWithLink();

    await press(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a full link that starts with https://',
    );
  });

  it('saves as usual after a failed autofill', async () => {
    server.use(extractFails(422, 'vacancy-page-unavailable'), createSucceeds());
    const { user } = await renderWithLink();
    await press(user);
    await screen.findByText('We couldn’t read this page');
    await user.type(field('Company'), 'Lumo');
    await user.type(field('Role'), 'Engineer');

    await user.click(screen.getByRole('button', { name: 'Add to board' }));

    expect(
      await screen.findByRole('heading', { name: 'Application detail' }),
    ).toBeVisible();
  });

  it('shows the notes as text, not as markup', async () => {
    server.use(extractReturns(buildDraft({ notes: '<a href="x">link</a>' })));
    const { user } = await renderWithLink();

    await press(user);

    expect(
      await screen.findByDisplayValue('<a href="x">link</a>'),
    ).toBeVisible();
    expect(
      screen.queryByRole('link', { name: 'link' }),
    ).not.toBeInTheDocument();
  });

  it('keeps the role on one line', async () => {
    const { user } = await renderWithLink();
    await user.type(field('Company'), 'Lumo');

    await user.type(field('Role'), 'Senior{Enter}engineer');
    await user.clear(field('Role'));
    await user.click(field('Role'));
    await user.paste('Senior\nengineer');

    expect(field('Role').tagName).toBe('TEXTAREA');
    expect(field('Role')).toHaveValue('Senior engineer');
  });

  it('keeps the focus in the role field when autofill turns out to be on', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(availabilityReturns({}, () => held));
    const user = userEvent.setup();
    renderForm();
    await user.click(await screen.findByRole('textbox', { name: 'Role' }));
    await user.keyboard('AI');

    release();
    await screen.findByRole('button', { name: /^Autofill/ });
    await user.keyboard(' developer');

    expect(field('Role')).toHaveFocus();
    expect(field('Role')).toHaveValue('AI developer');
  });
});
