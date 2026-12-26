import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DeleteApplicationDialog } from './DeleteApplicationDialog';

const DIALOG_TITLE = 'Delete this application?';

function renderDialog(
  overrides: Partial<{ locked: boolean; failure: string | null }> = {},
) {
  const props = {
    open: true,
    role: 'Software Engineer',
    company: 'Lumo Health',
    locked: false,
    failure: null,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    onCloseAutoFocus: vi.fn(),
    ...overrides,
  };
  const view = render(<DeleteApplicationDialog {...props} />);
  return {
    ...view,
    dialog: () => screen.getByRole('dialog', { name: DIALOG_TITLE }),
    rerenderWith: (next: Partial<typeof props>) =>
      view.rerender(<DeleteApplicationDialog {...props} {...next} />),
  };
}

describe('DeleteApplicationDialog', () => {
  it('renders no body while idle: the dialog holds only its header and its footer', () => {
    const { dialog } = renderDialog();

    // An empty body would leave a blank strip between the two.
    expect(Array.from(dialog().children)).toHaveLength(2);
  });

  it('keeps one status region mounted and changes only its text when the delete starts', () => {
    const { dialog, rerenderWith } = renderDialog();
    const status = within(dialog()).getByRole('status');
    expect(status).toHaveTextContent('');

    rerenderWith({ locked: true });

    expect(within(dialog()).getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('Deleting…');
  });

  it('shows the failure as an alert in a body of its own', () => {
    const { dialog } = renderDialog({
      failure:
        'Could not reach the server. Check your connection and try again.',
    });

    expect(within(dialog()).getByRole('alert')).toHaveTextContent(
      'Could not reach the server.',
    );
    expect(Array.from(dialog().children)).toHaveLength(3);
  });
});
