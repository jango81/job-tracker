import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import {
  applicationReturns,
  buildApplication,
  createSucceeds,
  updateSucceeds,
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
import { installDesktopLayout } from '../../../../test/match-media';
import { renderRoutes, type RenderedRoutes } from '../../../../test/render';
import { logger } from '@/shared/lib';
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

/** Waits until the availability query has its answer or its error. */
async function availabilitySettled({ queryClient }: RenderedRoutes) {
  await waitFor(() => {
    const state = queryClient.getQueryState(['extraction-availability']);
    expect(state?.status).not.toBe('pending');
    expect(state?.fetchStatus).toBe('idle');
  });
}

/** An availability answer that waits until the test releases it. */
function heldAvailability() {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    handler: availabilityReturns({}, () => held),
    release: () => release(),
  };
}

/** A handler that counts the extraction requests. */
function countedExtraction() {
  const count = { sent: 0 };
  const handler = extractReturns(buildDraft(), () => {
    count.sent += 1;
  });
  return { count, handler };
}

async function press(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Autofill from link' }));
}

describe('ApplicationForm without autofill', () => {
  it('has no Autofill button and keeps the order of the fields when the feature is off', async () => {
    server.use(availabilityReturns({ status: 'disabled', quota: null }));
    const rendered = renderForm();

    await screen.findByRole('textbox', { name: 'Vacancy link' });
    await availabilitySettled(rendered);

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
    server.use(
      http.get(AVAILABILITY_URL, () => unavailableResponse(AVAILABILITY_URL)),
    );
    const rendered = renderForm();

    await screen.findByRole('textbox', { name: 'Vacancy link' });
    await availabilitySettled(rendered);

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
      'Paste the link from the job ad. Autofill can then fill in company, role and notes, and add the company logo.',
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
    expect(field('Vacancy link')).toHaveAccessibleDescription(
      /No application is saved until you add it to the board\./,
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
    const extraction = countedExtraction();
    server.use(availabilityReturns(), extraction.handler);
    renderForm();
    await screen.findByRole('button', { name: /^Autofill/ });

    await user.type(field('Vacancy link'), 'jobs.example.com/ai');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.tab();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a full link that starts with https://',
    );
    await user.click(autofillButton());

    expect(extraction.count.sent).toBe(0);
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
    let created = 0;
    server.use(
      extractReturns(),
      createSucceeds(buildApplication(), () => {
        created += 1;
      }),
    );
    const { user } = await renderWithLink();
    // With the required fields filled, a submit would reach the API.
    await user.type(field('Company'), 'Lumo');
    await user.type(field('Role'), 'Engineer');

    await user.type(field('Vacancy link'), '{Enter}');

    expect(
      await screen.findByDisplayValue('Python, Azure. Hybrid, Vantaa.'),
    ).toBeVisible();
    expect(created).toBe(0);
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
    const extraction = countedExtraction();
    server.use(extraction.handler);
    const { user } = await renderWithLink(
      availabilityReturns({ quota: buildQuota({ remaining: 0 }) }),
    );
    const button = screen.getByRole('button', {
      name: 'Autofill, no autofills left today',
    });

    await user.click(button);

    expect(extraction.count.sent).toBe(0);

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

  it('keeps the request running on an invalid submit and fills the fields', async () => {
    const extraction = heldExtraction();
    server.use(extraction.handler);
    const { user } = await renderWithLink();
    await press(user);

    await user.click(screen.getByRole('button', { name: 'Add to board' }));
    await screen.findByText('Enter the company name.');
    extraction.release();

    expect(await screen.findByDisplayValue('Northwind Oy')).toBeVisible();
    expect(extraction.requests[0]?.signal.aborted).toBe(false);
  });

  it('brings back text typed before Use this on Undo', async () => {
    server.use(extractReturns());
    const { user } = await renderWithLink();
    await user.type(field('Role'), 'ML');
    await press(user);
    const group = await screen.findByRole('group', {
      name: 'Role found on the page',
    });
    await user.type(field('Role'), ' engineer');

    await user.click(within(group).getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(field('Role')).toHaveValue('ML engineer');
    expect(
      screen.getByRole('group', { name: 'Role found on the page' }),
    ).toHaveTextContent('AI Developer');
  });

  it('keeps Undo of the earlier result after a failed and a cancelled run', async () => {
    server.use(extractReturns());
    const { user } = await renderWithLink();
    await press(user);
    await screen.findByDisplayValue('Northwind Oy');

    server.use(extractFails(503, 'service-unavailable'));
    await press(user);
    await screen.findByText('Autofill didn’t work this time');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible();

    const extraction = heldExtraction();
    server.use(extraction.handler);
    await press(user);
    expect(
      screen.queryByRole('button', { name: 'Undo' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel autofill' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    extraction.release();

    expect(field('Company')).toHaveValue('');
  });

  it('brings back what the last run cleared on Undo, unless typed over', async () => {
    server.use(extractReturns());
    const { user } = await renderWithLink();
    await press(user);
    await screen.findByDisplayValue('Northwind Oy');
    server.use(
      extractReturns(
        buildDraft({ company: null, role: 'Other role', notes: null }),
      ),
    );
    await press(user);
    await screen.findByDisplayValue('Other role');

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(field('Company')).toHaveValue('Northwind Oy');
    expect(field('Role')).toHaveValue('AI Developer');
    expect(field('Notes')).toHaveValue('Python, Azure. Hybrid, Vantaa.');
    expect(screen.queryByText('Not found')).not.toBeInTheDocument();
  });

  it('keeps text typed into a cleared field on Undo', async () => {
    server.use(extractReturns());
    const { user } = await renderWithLink();
    await press(user);
    await screen.findByDisplayValue('Northwind Oy');
    server.use(extractReturns(buildDraft({ company: null, role: 'Other' })));
    await press(user);
    await screen.findByDisplayValue('Other');
    await user.type(field('Company'), 'Mine');

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(field('Company')).toHaveValue('Mine');
  });

  it('moves the focus to the field after Use this and Keep mine, and to Autofill after Undo', async () => {
    server.use(extractReturns());
    const { user } = await renderWithLink();
    await user.type(field('Company'), 'Mine');
    await user.type(field('Role'), 'ML');
    await press(user);
    const role = await screen.findByRole('group', {
      name: 'Role found on the page',
    });

    await user.click(within(role).getByRole('button', { name: 'Use this' }));
    expect(field('Role')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Keep mine' }));
    expect(field('Company')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(autofillButton()).toHaveFocus();
  });

  it('drops the request on leaving without a warning or a further read', async () => {
    let reads = 0;
    const extraction = heldExtraction();
    server.use(extraction.handler);
    const warn = vi.spyOn(logger, 'warn');
    const { user, router, queryClient } = await renderWithLink(
      availabilityReturns({}, () => {
        reads += 1;
      }),
    );
    await press(user);
    await waitFor(() => expect(extraction.requests).toHaveLength(1));
    const readsBefore = reads;

    await act(() => router.navigate('/'));
    // The aborted request has been rejected, so what follows it has run: a read would be running.
    await waitFor(() =>
      expect(queryClient.getMutationCache().getAll()[0]?.state.status).toBe(
        'error',
      ),
    );

    expect(warn).not.toHaveBeenCalled();
    expect(
      queryClient.isFetching({ queryKey: ['extraction-availability'] }),
    ).toBe(0);
    expect(reads).toBe(readsBefore);
    extraction.release();
    warn.mockRestore();
  });

  it('does not show the link error when the focus moves to the footer', async () => {
    installDesktopLayout();
    server.use(availabilityReturns());
    const user = userEvent.setup();
    renderForm();
    await screen.findByRole('button', { name: /^Autofill/ });
    await user.type(field('Vacancy link'), 'jobs.example.com');

    act(() => screen.getByRole('button', { name: 'Add to board' }).focus());

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not pull the focus back to a field the user has left', async () => {
    const availability = heldAvailability();
    server.use(availability.handler);
    const user = userEvent.setup();
    renderForm();
    const role = await screen.findByRole('textbox', { name: 'Role' });
    await user.click(role);
    act(() => role.blur());

    availability.release();
    await screen.findByRole('button', { name: /^Autofill/ });

    expect(document.body).toHaveFocus();
  });

  it('shows the daily limit when the availability cannot be read after it', async () => {
    let limited = false;
    server.use(
      http.get(AVAILABILITY_URL, () =>
        limited
          ? unavailableResponse(AVAILABILITY_URL)
          : HttpResponse.json({ status: 'available', quota: buildQuota() }),
      ),
      extractFails(429, 'rate-limited', { retryAfterSeconds: 3600 }, () => {
        limited = true;
      }),
    );
    const user = userEvent.setup();
    renderForm();
    await screen.findByRole('button', { name: /^Autofill/ });
    await user.type(field('Vacancy link'), LINK);

    await press(user);

    expect(
      await screen.findByRole('button', {
        name: 'Autofill, no autofills left today',
      }),
    ).toHaveAccessibleDescription(/^No autofills left today\. Resets at .+\.$/);
    expect(field('Vacancy link')).toHaveAccessibleDescription(
      'You can still fill in the form yourself and save it as usual.',
    );
  });

  it('asks again and runs when the reset time has passed', async () => {
    let remaining = 0;
    server.use(
      http.get(AVAILABILITY_URL, () =>
        HttpResponse.json({
          status: 'available',
          quota: buildQuota({ remaining, resetsAt: '2000-01-01T00:00:00Z' }),
        }),
      ),
      extractReturns(),
    );
    const user = userEvent.setup();
    renderForm();
    await screen.findByRole('button', { name: /^Autofill/ });
    await user.type(field('Vacancy link'), LINK);
    remaining = 30;

    await user.click(autofillButton());

    expect(await screen.findByDisplayValue('Northwind Oy')).toBeVisible();
  });

  it('offers Undo again when a value is taken after an Undo', async () => {
    server.use(extractReturns());
    const { user } = await renderWithLink();
    await user.type(field('Role'), 'ML');
    await press(user);
    await screen.findByRole('group', { name: 'Role found on the page' });
    const useThis = () =>
      user.click(screen.getByRole('button', { name: 'Use this' }));
    const undo = () => user.click(screen.getByRole('button', { name: 'Undo' }));
    await useThis();
    await undo();

    await useThis();

    expect(
      screen.getByText(
        'Filled in role from the job ad. Check it before you save.',
      ),
    ).toBeVisible();
    await undo();
    expect(field('Role')).toHaveValue('ML');
  });

  it('forgets the daily limit once the availability is read again', async () => {
    let failing = false;
    server.use(
      http.get(AVAILABILITY_URL, () =>
        failing
          ? unavailableResponse(AVAILABILITY_URL)
          : HttpResponse.json({ status: 'available', quota: buildQuota() }),
      ),
      extractFails(429, 'rate-limited', { retryAfterSeconds: 3600 }, () => {
        failing = true;
      }),
    );
    const user = userEvent.setup();
    const { queryClient } = renderForm();
    await screen.findByRole('button', { name: /^Autofill/ });
    await user.type(field('Vacancy link'), LINK);
    await press(user);
    await screen.findByRole('button', {
      name: 'Autofill, no autofills left today',
    });
    const read = () =>
      act(() =>
        queryClient.refetchQueries({ queryKey: ['extraction-availability'] }),
      );
    failing = false;
    await read();
    await screen.findByText('27 of 30 autofills left today');

    failing = true;
    await read();

    // The live region still holds what was announced then, so it is not looked at.
    await waitFor(() =>
      expect(
        screen.queryByText(/autofills left/, { ignore: '[role="status"]' }),
      ).not.toBeInTheDocument(),
    );
    expect(autofillButton()).not.toHaveAccessibleName(/no autofills left/);
  });

  it.each([
    {
      outcome: 'the read fails',
      answer: () => unavailableResponse(AVAILABILITY_URL),
      spoken: 'Autofill didn’t work this time. Try again, or fill in',
    },
    {
      outcome: 'autofill is unavailable today',
      answer: () =>
        HttpResponse.json({
          status: 'unavailable-today',
          quota: buildQuota(),
        }),
      spoken: 'Autofill is unavailable today. Fill in the details yourself.',
    },
    {
      outcome: 'no attempts are left',
      answer: () =>
        HttpResponse.json({
          status: 'available',
          quota: buildQuota({ remaining: 0 }),
        }),
      spoken: 'No autofills left today. Resets at',
    },
  ])(
    'says why nothing ran after the reset time when $outcome',
    async ({ answer, spoken }) => {
      let pressed = false;
      server.use(
        http.get(AVAILABILITY_URL, () =>
          pressed
            ? answer()
            : HttpResponse.json({
                status: 'available',
                quota: buildQuota({
                  remaining: 0,
                  resetsAt: '2000-01-01T00:00:00Z',
                }),
              }),
        ),
      );
      const user = userEvent.setup();
      renderForm();
      await screen.findByRole('button', { name: /^Autofill/ });
      await user.type(field('Vacancy link'), LINK);
      pressed = true;

      await user.click(autofillButton());

      await waitFor(() => expect(announcement()).toHaveTextContent(spoken));
    },
  );

  it('offers Try again when the read after the reset time fails', async () => {
    let pressed = false;
    server.use(
      http.get(AVAILABILITY_URL, () =>
        pressed
          ? unavailableResponse(AVAILABILITY_URL)
          : HttpResponse.json({
              status: 'available',
              quota: buildQuota({
                remaining: 0,
                resetsAt: '2000-01-01T00:00:00Z',
              }),
            }),
      ),
    );
    const user = userEvent.setup();
    renderForm();
    await screen.findByRole('button', { name: /^Autofill/ });
    await user.type(field('Vacancy link'), LINK);
    pressed = true;

    await user.click(autofillButton());

    expect(
      await screen.findByRole('button', { name: 'Try again' }),
    ).toBeVisible();
    expect(
      screen.queryByText('This didn’t use an autofill.'),
    ).not.toBeInTheDocument();
  });
});

describe('ApplicationForm autofill when some details did not fit in Notes', () => {
  const SHORTENED = /didn’t fit in Notes/;
  /** The sentence on screen; the announcement is a live region and is not counted. */
  const shortenedNotices = () =>
    screen.queryAllByText(SHORTENED, { ignore: '[role="status"]' });

  it('says so with the filled notes, in the notice and in the announcement', async () => {
    server.use(extractReturns(buildDraft({ notesShortened: true })));
    const { user } = await renderWithLink();

    await press(user);

    await screen.findByDisplayValue('Northwind Oy');
    expect(shortenedNotices()).toHaveLength(1);
    expect(announcement()).toHaveTextContent(
      'Autofill finished. Filled in company, role and notes from the job ad. Check them before you save. Some details didn’t fit in Notes. Check the vacancy page for the rest.',
    );
  });

  it('says so when the found notes are only offered, and keeps the typed notes', async () => {
    server.use(extractReturns(buildDraft({ notesShortened: true })));
    const { user } = await renderWithLink();
    await user.type(field('Notes'), 'My own notes');

    await press(user);

    await screen.findByRole('group', { name: 'Notes found on the page' });
    expect(field('Notes')).toHaveValue('My own notes');
    expect(shortenedNotices()).toHaveLength(1);
    expect(announcement()).toHaveTextContent(
      'Some details didn’t fit in Notes. Check the vacancy page for the rest.',
    );
  });

  it('does not say so when the notes were not shortened', async () => {
    server.use(extractReturns(buildDraft({ notesShortened: false })));
    const { user } = await renderWithLink();

    await press(user);

    await screen.findByDisplayValue('Northwind Oy');
    expect(shortenedNotices()).toHaveLength(0);
    expect(announcement()).not.toHaveTextContent(SHORTENED);
  });

  it('does not say so when an older API leaves the flag out', async () => {
    server.use(
      http.post(EXTRACT_URL, () =>
        HttpResponse.json({
          company: 'Northwind Oy',
          role: 'AI Developer',
          notes: 'Python, Azure. Hybrid, Vantaa.',
          quota: buildQuota({ remaining: 26 }),
        }),
      ),
    );
    const { user } = await renderWithLink();

    await press(user);

    await screen.findByDisplayValue('Northwind Oy');
    expect(shortenedNotices()).toHaveLength(0);
    expect(announcement()).not.toHaveTextContent(SHORTENED);
  });

  it('removes the sentence on Undo', async () => {
    server.use(extractReturns(buildDraft({ notesShortened: true })));
    const { user } = await renderWithLink();
    await press(user);
    await screen.findByDisplayValue('Northwind Oy');
    expect(shortenedNotices()).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(shortenedNotices()).toHaveLength(0);
    expect(announcement()).toHaveTextContent('Autofill undone.');
  });

  it('keeps the sentence once when the offered shortened notes are taken', async () => {
    server.use(extractReturns(buildDraft({ notesShortened: true })));
    const { user } = await renderWithLink();
    await user.type(field('Notes'), 'My own notes');
    await press(user);
    const notes = await screen.findByRole('group', {
      name: 'Notes found on the page',
    });

    await user.click(within(notes).getByRole('button', { name: 'Use this' }));

    expect(field('Notes')).toHaveValue('Python, Azure. Hybrid, Vantaa.');
    expect(shortenedNotices()).toHaveLength(1);
  });

  it('brings the sentence back once when the offered notes are taken again after Undo', async () => {
    server.use(extractReturns(buildDraft({ notesShortened: true })));
    const { user } = await renderWithLink();
    await user.type(field('Notes'), 'My own notes');
    await press(user);
    const notes = await screen.findByRole('group', {
      name: 'Notes found on the page',
    });
    await user.click(within(notes).getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(shortenedNotices()).toHaveLength(0);
    expect(field('Notes')).toHaveValue('My own notes');

    const again = await screen.findByRole('group', {
      name: 'Notes found on the page',
    });
    await user.click(within(again).getByRole('button', { name: 'Use this' }));

    expect(field('Notes')).toHaveValue('Python, Azure. Hybrid, Vantaa.');
    expect(shortenedNotices()).toHaveLength(1);
  });

  it('shows the sentence once when company and shortened notes are taken after Undo, company first', async () => {
    server.use(extractReturns(buildDraft({ notesShortened: true })));
    const { user } = await renderWithLink();
    await user.type(field('Company'), 'My company');
    await user.type(field('Notes'), 'My own notes');
    await press(user);
    const company = await screen.findByRole('group', {
      name: 'Company found on the page',
    });
    await user.click(within(company).getByRole('button', { name: 'Use this' }));
    const notes = screen.getByRole('group', {
      name: 'Notes found on the page',
    });
    await user.click(within(notes).getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(shortenedNotices()).toHaveLength(0);

    await user.click(
      within(
        await screen.findByRole('group', { name: 'Company found on the page' }),
      ).getByRole('button', { name: 'Use this' }),
    );
    expect(shortenedNotices()).toHaveLength(0);
    await user.click(
      within(
        await screen.findByRole('group', { name: 'Notes found on the page' }),
      ).getByRole('button', { name: 'Use this' }),
    );

    expect(field('Company')).toHaveValue('Northwind Oy');
    expect(field('Notes')).toHaveValue('Python, Azure. Hybrid, Vantaa.');
    expect(shortenedNotices()).toHaveLength(1);
    expect(
      screen.getByText(
        'Filled in company from the job ad. Check it before you save. Some details didn’t fit in Notes. Check the vacancy page for the rest.',
        { exact: true },
      ),
    ).toBeVisible();
  });

  it('brings back an earlier shortened offer after Undo of the last run, with the sentence', async () => {
    server.use(extractReturns(buildDraft({ notesShortened: true })));
    const { user } = await renderWithLink();
    await user.type(field('Notes'), 'My own notes');
    await press(user);
    await screen.findByRole('group', { name: 'Notes found on the page' });
    await user.clear(field('Notes'));
    server.use(
      extractReturns(
        buildDraft({ notes: 'Other notes', notesShortened: false }),
      ),
    );
    await press(user);
    await screen.findByDisplayValue('Other notes');
    expect(shortenedNotices()).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await user.click(
      within(
        await screen.findByRole('group', { name: 'Notes found on the page' }),
      ).getByRole('button', { name: 'Use this' }),
    );

    expect(field('Notes')).toHaveValue('Python, Azure. Hybrid, Vantaa.');
    expect(shortenedNotices()).toHaveLength(1);
  });

  it('shows no sentence when an earlier offer that was not shortened is taken after Undo', async () => {
    server.use(extractReturns(buildDraft({ notesShortened: false })));
    const { user } = await renderWithLink();
    await user.type(field('Notes'), 'My own notes');
    await press(user);
    await screen.findByRole('group', { name: 'Notes found on the page' });
    await user.clear(field('Notes'));
    server.use(
      extractReturns(
        buildDraft({ notes: 'Other notes', notesShortened: true }),
      ),
    );
    await press(user);
    await screen.findByDisplayValue('Other notes');
    expect(shortenedNotices()).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await user.click(
      within(
        await screen.findByRole('group', { name: 'Notes found on the page' }),
      ).getByRole('button', { name: 'Use this' }),
    );

    expect(field('Notes')).toHaveValue('Python, Azure. Hybrid, Vantaa.');
    expect(shortenedNotices()).toHaveLength(0);
    expect(
      screen.getByText(
        'Filled in notes from the job ad. Check them before you save.',
        { exact: true },
      ),
    ).toBeVisible();
  });

  it('removes the sentence when a new autofill brings no shortened notes', async () => {
    server.use(extractReturns(buildDraft({ notesShortened: true })));
    const { user } = await renderWithLink();
    await press(user);
    await screen.findByDisplayValue('Northwind Oy');
    expect(shortenedNotices()).toHaveLength(1);
    server.use(extractReturns(buildDraft({ notesShortened: false })));

    await press(user);

    await waitFor(() =>
      expect(announcement()).toHaveTextContent('Autofill finished.'),
    );
    expect(shortenedNotices()).toHaveLength(0);
  });
});

const FIRST_LOGO = 'a'.repeat(64);
const SECOND_LOGO = 'b'.repeat(64);

const removeLogoButton = () =>
  screen.queryByRole('button', { name: 'Remove logo' });
// The image is decorative, so it has no role or name to find it by.
const logoSource = () =>
  document.querySelector('form img')?.getAttribute('src') ?? null;

/** Records the body of each `POST /applications`; the answer has no logo. */
function capturedCreate() {
  const bodies: unknown[] = [];
  const handler = createSucceeds(
    buildApplication({ id: APPLICATION_ID }),
    async (request) => {
      bodies.push(await request.json());
    },
  );
  return { bodies, handler };
}

/** The create form after an autofill that brought the first logo. */
async function renderWithLogo() {
  server.use(extractReturns(buildDraft({ logoKey: FIRST_LOGO })));
  const rendered = await renderWithLink();
  await press(rendered.user);
  await screen.findByRole('button', { name: 'Remove logo' });
  return rendered;
}

const submit = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: 'Add to board' }));

describe('ApplicationForm company logo', () => {
  it('shows the found logo, says so and saves its key', async () => {
    const create = capturedCreate();
    server.use(create.handler);
    const { user } = await renderWithLogo();

    expect(logoSource()).toBe(`/logos/${FIRST_LOGO}`);
    expect(screen.getByText('Company logo')).toBeVisible();
    expect(announcement()).toHaveTextContent('Added the company logo.');
    await submit(user);

    await screen.findByRole('heading', { name: 'Application detail' });
    expect(create.bodies[0]).toMatchObject({ logoKey: FIRST_LOGO });
  });

  it('removes the logo, moves the focus to Company and saves without a key', async () => {
    const create = capturedCreate();
    server.use(create.handler);
    const { user } = await renderWithLogo();

    await user.click(screen.getByRole('button', { name: 'Remove logo' }));

    expect(removeLogoButton()).not.toBeInTheDocument();
    expect(field('Company')).toHaveFocus();
    await submit(user);
    await screen.findByRole('heading', { name: 'Application detail' });
    expect(create.bodies[0]).not.toHaveProperty('logoKey');
  });

  it('keeps the logo when the company is edited', async () => {
    const { user } = await renderWithLogo();

    await user.clear(field('Company'));
    await user.type(field('Company'), 'Other name');

    expect(logoSource()).toBe(`/logos/${FIRST_LOGO}`);
  });

  it('replaces the logo with the next result, and Undo restores the earlier one', async () => {
    const { user } = await renderWithLogo();
    server.use(extractReturns(buildDraft({ logoKey: SECOND_LOGO })));
    await press(user);
    await waitFor(() => expect(logoSource()).toBe(`/logos/${SECOND_LOGO}`));

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(logoSource()).toBe(`/logos/${FIRST_LOGO}`);
  });

  it('brings no logo back on Undo after it was removed', async () => {
    const { user } = await renderWithLogo();
    server.use(extractReturns(buildDraft({ logoKey: SECOND_LOGO })));
    await press(user);
    await waitFor(() => expect(logoSource()).toBe(`/logos/${SECOND_LOGO}`));
    await user.click(screen.getByRole('button', { name: 'Remove logo' }));

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(removeLogoButton()).not.toBeInTheDocument();
  });

  it('keeps the earlier logo for Undo after a value is taken', async () => {
    const { user } = await renderWithLogo();
    await user.type(field('Role'), ' (senior)');
    server.use(extractReturns(buildDraft({ logoKey: SECOND_LOGO })));
    await press(user);
    await screen.findByRole('group', { name: 'Role found on the page' });

    await user.click(screen.getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(logoSource()).toBe(`/logos/${FIRST_LOGO}`);
  });

  it('shows no logo and sends no key when an older API leaves the field out', async () => {
    const create = capturedCreate();
    const { logoKey: _omitted, ...oldDraft } = buildDraft();
    server.use(
      create.handler,
      http.post(EXTRACT_URL, () => HttpResponse.json(oldDraft)),
    );
    const { user } = await renderWithLink();
    await press(user);
    await screen.findByDisplayValue('Northwind Oy');

    expect(removeLogoButton()).not.toBeInTheDocument();
    expect(announcement()).not.toHaveTextContent('logo');
    await submit(user);

    await screen.findByRole('heading', { name: 'Application detail' });
    expect(create.bodies[0]).not.toHaveProperty('logoKey');
  });

  it('sets no logo from a cancelled request', async () => {
    const extraction = heldExtraction(buildDraft({ logoKey: FIRST_LOGO }));
    server.use(extraction.handler);
    const { user, queryClient } = await renderWithLink();
    await press(user);
    await user.click(screen.getByRole('button', { name: 'Cancel autofill' }));

    extraction.release();
    await waitFor(() =>
      expect(queryClient.getMutationCache().getAll()[0]?.state.status).toBe(
        'error',
      ),
    );

    expect(removeLogoButton()).not.toBeInTheDocument();
  });

  it('leaves for the detail page without caching the sent key when the API saved no logo', async () => {
    const create = capturedCreate();
    server.use(create.handler);
    const { user, queryClient } = await renderWithLogo();

    await submit(user);

    await screen.findByRole('heading', { name: 'Application detail' });
    expect(create.bodies[0]).toMatchObject({ logoKey: FIRST_LOGO });
    const cached = queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.state.data);
    expect(JSON.stringify(cached)).not.toContain(FIRST_LOGO);
  });
});

describe('ApplicationForm company logo on edit', () => {
  const saved = (logoKey: string | null) =>
    buildApplication({ id: APPLICATION_ID, logoKey });

  async function renderEdit(logoKey: string | null) {
    const bodies: unknown[] = [];
    server.use(
      applicationReturns(saved(logoKey)),
      updateSucceeds(saved(logoKey), async (request) => {
        bodies.push(await request.json());
      }),
    );
    const rendered = renderForm(`/applications/${APPLICATION_ID}/edit`);
    await screen.findByRole('textbox', { name: 'Company' });
    const save = async () => {
      await user.click(screen.getByRole('button', { name: 'Save changes' }));
      await screen.findByRole('heading', { name: 'Application detail' });
    };
    const user = userEvent.setup();
    return { ...rendered, user, bodies, save };
  }

  it('shows the saved logo and sends nothing about it when untouched', async () => {
    const { bodies, save } = await renderEdit(FIRST_LOGO);

    expect(logoSource()).toBe(`/logos/${FIRST_LOGO}`);
    await save();

    expect(bodies[0]).not.toHaveProperty('logoKey');
  });

  it('sends a null logo key after the logo was removed', async () => {
    const { user, bodies, save } = await renderEdit(FIRST_LOGO);

    await user.click(screen.getByRole('button', { name: 'Remove logo' }));
    await save();

    expect(bodies[0]).toHaveProperty('logoKey', null);
  });

  it('shows no preview for an application without a logo', async () => {
    await renderEdit(null);

    expect(removeLogoButton()).not.toBeInTheDocument();
    expect(screen.queryByText('Company logo')).not.toBeInTheDocument();
  });

  it('does not remove a logo that arrived after the form was opened', async () => {
    const { bodies, save, queryClient } = await renderEdit(null);
    let refetched = 0;
    server.use(
      applicationReturns(saved(FIRST_LOGO), () => {
        refetched += 1;
      }),
    );
    await act(() => queryClient.refetchQueries());
    expect(refetched).toBe(1);

    await save();

    expect(bodies[0]).not.toHaveProperty('logoKey');
  });
});
