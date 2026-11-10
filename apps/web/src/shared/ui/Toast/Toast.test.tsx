import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastProvider } from './Toast';
import { useToast, type ToastOptions } from './toast-context';

function Trigger({ options }: { options: ToastOptions }) {
  const { show } = useToast();
  return (
    <button type="button" onClick={() => show(options)}>
      Show
    </button>
  );
}

/** Radix also announces each toast in a hidden live region, so query inside the viewport. */
function viewport() {
  return within(screen.getByRole('region', { name: 'Notifications' }));
}

function renderToast(options: ToastOptions) {
  return render(
    <ToastProvider>
      <Trigger options={options} />
    </ToastProvider>,
  );
}

describe('Toast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows an error toast as an alert with its title and description', async () => {
    const user = userEvent.setup();
    renderToast({
      tone: 'error',
      title: "Couldn't save.",
      description: 'Check your connection.',
    });

    await user.click(screen.getByRole('button', { name: 'Show' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Couldn't save.");
    expect(alert).toHaveTextContent('Check your connection.');
  });

  it('shows a default toast as a status', async () => {
    const user = userEvent.setup();
    renderToast({ title: 'Saved.' });

    await user.click(screen.getByRole('button', { name: 'Show' }));

    expect(await viewport().findByRole('status')).toHaveTextContent('Saved.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('runs the action and closes the toast', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    renderToast({
      tone: 'error',
      title: "Couldn't move.",
      actionLabel: 'Retry',
      onAction,
    });

    await user.click(screen.getByRole('button', { name: 'Show' }));
    await user.click(await screen.findByRole('button', { name: 'Retry' }));

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('closes with the Dismiss button', async () => {
    const user = userEvent.setup();
    renderToast({ tone: 'error', title: "Couldn't move." });

    await user.click(screen.getByRole('button', { name: 'Show' }));
    await user.click(await screen.findByRole('button', { name: 'Dismiss' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('closes on its own after the duration', async () => {
    vi.useFakeTimers();
    renderToast({ title: 'Saved.', duration: 3000 });

    // user-event's async wrapper waits on real timers, which hang under fake ones.
    act(() => {
      screen.getByRole('button', { name: 'Show' }).click();
    });
    expect(viewport().getByRole('status')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2900);
    });
    expect(viewport().getByRole('status')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(viewport().queryByRole('status')).not.toBeInTheDocument();
  });

  it('keeps an error toast longer than a default one', async () => {
    vi.useFakeTimers();
    renderToast({ tone: 'error', title: "Couldn't move." });

    // user-event's async wrapper waits on real timers, which hang under fake ones.
    act(() => {
      screen.getByRole('button', { name: 'Show' }).click();
    });
    act(() => {
      vi.advanceTimersByTime(7000);
    });
    expect(screen.getByRole('alert')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('stacks two toasts', async () => {
    const user = userEvent.setup();
    renderToast({ tone: 'error', title: "Couldn't move." });

    await user.click(screen.getByRole('button', { name: 'Show' }));
    await user.click(screen.getByRole('button', { name: 'Show' }));

    expect(await screen.findAllByRole('alert')).toHaveLength(2);
  });

  it('throws when useToast is used without a provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Trigger options={{ title: 'x' }} />)).toThrow(
      'useToast must be used inside <ToastProvider>.',
    );
  });
});
