import { createRef, useRef } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dialog, type DialogProps } from './Dialog';

function renderDialog(props: Partial<DialogProps> = {}) {
  return render(
    <Dialog
      title="Reschedule next step"
      trigger={<button type="button">Open</button>}
      {...props}
    >
      <p>Body text</p>
    </Dialog>,
  );
}

describe('Dialog', () => {
  it('opens from the trigger and is named by its title', async () => {
    const user = userEvent.setup();
    renderDialog({ description: 'Pick a new date.' });

    await user.click(screen.getByRole('button', { name: 'Open' }));

    const dialog = await screen.findByRole('dialog', {
      name: 'Reschedule next step',
    });
    expect(dialog).toHaveAccessibleDescription('Pick a new date.');
    expect(screen.getByText('Body text')).toBeInTheDocument();
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    renderDialog();
    const trigger = screen.getByRole('button', { name: 'Open' });

    await user.click(trigger);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes with the close button and reports it', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderDialog({ onOpenChange });

    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(await screen.findByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('uses a custom accessible name for the close button', async () => {
    renderDialog({ open: true, closeLabel: 'Dismiss' });

    expect(
      await screen.findByRole('button', { name: 'Dismiss' }),
    ).toBeInTheDocument();
  });

  it('renders the footer actions and hides the decorative icon', async () => {
    render(
      <Dialog
        title="Reschedule next step"
        open
        icon={<svg data-testid="tile-icon" />}
        footer={<button type="button">Save new time</button>}
      >
        <p>Body text</p>
      </Dialog>,
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('button', { name: 'Save new time' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('tile-icon').parentElement).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });

  it('renders as a controlled bottom sheet without a trigger', async () => {
    render(
      <Dialog title="Move to stage" open placement="bottom-sheet">
        <p>Stages</p>
      </Dialog>,
    );

    expect(
      await screen.findByRole('dialog', { name: 'Move to stage' }),
    ).toBeVisible();
    expect(screen.getByText('Stages')).toBeInTheDocument();
  });

  it('focuses the element from initialFocusRef when it opens', async () => {
    function Harness() {
      const secondRef = useRef<HTMLButtonElement>(null);
      return (
        <Dialog
          title="Move Acme Corp"
          open
          initialFocusRef={secondRef}
          footer={
            <>
              <button type="button">First</button>
              <button type="button" ref={secondRef}>
                Second
              </button>
            </>
          }
        >
          <p>Body text</p>
        </Dialog>
      );
    }
    render(<Harness />);

    const dialog = await screen.findByRole('dialog', {
      name: 'Move Acme Corp',
    });
    expect(
      within(dialog).getByRole('button', { name: 'Second' }),
    ).toHaveFocus();
  });

  it('lets the caller move focus when it closes', async () => {
    const user = userEvent.setup();
    const elsewhere = createRef<HTMLButtonElement>();
    render(
      <>
        <Dialog
          title="Reschedule next step"
          trigger={<button type="button">Open</button>}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            elsewhere.current?.focus();
          }}
        >
          <p>Body text</p>
        </Dialog>
        <button type="button" ref={elsewhere}>
          Elsewhere
        </button>
      </>,
    );
    const trigger = screen.getByRole('button', { name: 'Open' });

    await user.click(trigger);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
    expect(trigger).not.toHaveFocus();
  });
});
