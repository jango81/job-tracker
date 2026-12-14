import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SideSheet } from './SideSheet';

describe('SideSheet', () => {
  it('is a dialog named by its title while open', () => {
    render(
      <SideSheet open title="Menu" onOpenChange={() => {}}>
        <button type="button">Inside</button>
      </SideSheet>,
    );

    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Inside' })).toBeInTheDocument();
  });

  it('renders nothing while closed', () => {
    render(
      <SideSheet open={false} title="Menu" onOpenChange={() => {}}>
        <button type="button">Inside</button>
      </SideSheet>,
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Inside' }),
    ).not.toBeInTheDocument();
  });

  it('asks to close on Escape', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <SideSheet open title="Menu" onOpenChange={onOpenChange}>
        <button type="button">Inside</button>
      </SideSheet>,
    );

    await user.keyboard('{Escape}');

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('calls onCloseAutoFocus when it closes, so the caller can choose where focus goes', () => {
    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    document.body.append(outside);
    const onCloseAutoFocus = vi.fn((event: Event) => {
      event.preventDefault();
      outside.focus();
    });
    const { rerender } = render(
      <SideSheet
        open
        title="Menu"
        onOpenChange={() => {}}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <button type="button">Inside</button>
      </SideSheet>,
    );

    rerender(
      <SideSheet
        open={false}
        title="Menu"
        onOpenChange={() => {}}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <button type="button">Inside</button>
      </SideSheet>,
    );

    return waitFor(() => {
      expect(onCloseAutoFocus).toHaveBeenCalledTimes(1);
      expect(outside).toHaveFocus();
    }).finally(() => {
      outside.remove();
    });
  });
});
