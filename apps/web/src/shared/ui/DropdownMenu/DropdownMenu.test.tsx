import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from './DropdownMenu';

type Handlers = {
  onEdit?: () => void;
  onDelete?: () => void;
  onArchive?: () => void;
};

function renderMenu({ onEdit, onDelete, onArchive }: Handlers) {
  return render(
    <DropdownMenu
      trigger={
        <button type="button" aria-label="More actions">
          ...
        </button>
      }
    >
      <DropdownMenuLabel>Actions</DropdownMenuLabel>
      <DropdownMenuItem icon={<svg data-testid="icon" />} onSelect={onEdit}>
        Edit
      </DropdownMenuItem>
      <DropdownMenuItem disabled onSelect={onArchive}>
        Archive
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem tone="danger" onSelect={onDelete}>
        Delete
      </DropdownMenuItem>
    </DropdownMenu>,
  );
}

describe('DropdownMenu', () => {
  it('opens on click and calls the handler of the chosen item', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    renderMenu({ onEdit });

    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));

    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens with the keyboard and moves past a disabled item and selects with Enter', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderMenu({ onDelete });

    screen.getByRole('button', { name: 'More actions' }).focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');

    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('does not call the handler of a disabled item', async () => {
    const user = userEvent.setup();
    const onArchive = vi.fn();
    renderMenu({ onArchive });

    await user.click(screen.getByRole('button', { name: 'More actions' }));
    const item = await screen.findByRole('menuitem', { name: 'Archive' });
    await user.click(item);

    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(onArchive).not.toHaveBeenCalled();
  });

  it('hides the item icon from screen readers', async () => {
    const user = userEvent.setup();
    renderMenu({});

    await user.click(screen.getByRole('button', { name: 'More actions' }));
    const icon = await screen.findByTestId('icon');

    expect(icon.parentElement).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('DropdownMenu close focus', () => {
  it('calls onCloseAutoFocus when an item closes the menu, so the caller can keep the focus', async () => {
    const user = userEvent.setup();
    const onCloseAutoFocus = vi.fn();
    render(
      <DropdownMenu
        onCloseAutoFocus={onCloseAutoFocus}
        trigger={<button type="button">More actions</button>}
      >
        <DropdownMenuItem>Edit</DropdownMenuItem>
      </DropdownMenu>,
    );

    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));

    await vi.waitFor(() => expect(onCloseAutoFocus).toHaveBeenCalledTimes(1));
  });
});
