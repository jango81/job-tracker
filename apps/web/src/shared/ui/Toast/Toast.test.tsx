import { act, render, screen, waitFor, within } from '@testing-library/react';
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

/** The toasts in the viewport; each one is a list item. */
function toasts() {
  return viewport().queryAllByRole('listitem');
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

  it('shows an error toast with its title and description', async () => {
    const user = userEvent.setup();
    renderToast({
      tone: 'error',
      title: "Couldn't save.",
      description: 'Check your connection.',
    });

    await user.click(screen.getByRole('button', { name: 'Show' }));

    const toast = await viewport().findByRole('listitem');
    expect(toast).toHaveTextContent("Couldn't save.");
    expect(toast).toHaveTextContent('Check your connection.');
  });

  it('announces a default toast politely', async () => {
    const user = userEvent.setup();
    renderToast({ title: 'Saved.' });

    await user.click(screen.getByRole('button', { name: 'Show' }));

    expect(await viewport().findByRole('listitem')).toHaveTextContent('Saved.');
    // Radix mirrors the toast in its own hidden live region.
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Saved.'),
    );
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
  });

  it('announces an error toast assertively', async () => {
    const user = userEvent.setup();
    renderToast({ tone: 'error', title: "Couldn't save." });

    await user.click(screen.getByRole('button', { name: 'Show' }));

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent("Couldn't save."),
    );
    expect(screen.getByRole('status')).toHaveAttribute(
      'aria-live',
      'assertive',
    );
  });

  it('runs the action and closes the toast', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    renderToast({
      tone: 'error',
      title: "Couldn't move.",
      action: { label: 'Retry', onClick: onAction },
    });

    await user.click(screen.getByRole('button', { name: 'Show' }));
    await user.click(await screen.findByRole('button', { name: 'Retry' }));

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(toasts()).toHaveLength(0);
  });

  it('closes with the Dismiss button', async () => {
    const user = userEvent.setup();
    renderToast({ tone: 'error', title: "Couldn't move." });

    await user.click(screen.getByRole('button', { name: 'Show' }));
    await user.click(await screen.findByRole('button', { name: 'Dismiss' }));

    expect(toasts()).toHaveLength(0);
  });

  it('closes on its own after the duration', async () => {
    vi.useFakeTimers();
    renderToast({ title: 'Saved.', duration: 3000 });

    // user-event's async wrapper waits on real timers, which hang under fake ones.
    act(() => {
      screen.getByRole('button', { name: 'Show' }).click();
    });
    expect(toasts()).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(2900);
    });
    expect(toasts()).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(toasts()).toHaveLength(0);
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
    expect(toasts()).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(toasts()).toHaveLength(0);
  });

  it('keeps a toast with an infinite duration until it is dismissed', async () => {
    vi.useFakeTimers();
    renderToast({ tone: 'error', title: "Couldn't save.", duration: Infinity });

    // user-event's async wrapper waits on real timers, which hang under fake ones.
    act(() => {
      screen.getByRole('button', { name: 'Show' }).click();
    });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(toasts()).toHaveLength(1);
  });

  it('stacks two toasts', async () => {
    const user = userEvent.setup();
    renderToast({ tone: 'error', title: "Couldn't move." });

    await user.click(screen.getByRole('button', { name: 'Show' }));
    await user.click(screen.getByRole('button', { name: 'Show' }));

    await viewport().findAllByRole('listitem');
    expect(toasts()).toHaveLength(2);
  });

  it('throws when useToast is used without a provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Trigger options={{ title: 'x' }} />)).toThrow(
      'useToast must be used inside <ToastProvider>.',
    );
  });
});
