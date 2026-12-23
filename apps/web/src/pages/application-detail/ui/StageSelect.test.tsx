import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { StageSelect } from './StageSelect';

function renderStageSelect(onOpen = vi.fn()) {
  render(
    <StageSelect
      status="applied"
      announcement="Moved Lumo Health to the end of Offer."
      onChoose={vi.fn()}
      onOpen={onOpen}
    />,
  );
  return { onOpen };
}

describe('StageSelect', () => {
  it('clears the announcement when the select is pressed', async () => {
    const user = userEvent.setup();
    const { onOpen } = renderStageSelect();

    await user.click(screen.getByRole('combobox', { name: 'Stage' }));

    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('does not clear the announcement when a choice is pressed in the open list', async () => {
    const user = userEvent.setup();
    const { onOpen } = renderStageSelect();
    await user.click(screen.getByRole('combobox', { name: 'Stage' }));

    await user.click(screen.getByRole('option', { name: 'Offer' }));

    // Only the press that opened the list cleared it.
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('clears the announcement when the select is opened from the keyboard', async () => {
    const user = userEvent.setup();
    const { onOpen } = renderStageSelect();
    screen.getByRole('combobox', { name: 'Stage' }).focus();

    await user.keyboard('{Enter}');

    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
