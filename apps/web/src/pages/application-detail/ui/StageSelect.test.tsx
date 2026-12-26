import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  installMatchMedia,
  installTouchMobileLayout,
} from '../../../../test/match-media';
import { COARSE_POINTER_QUERY, DESKTOP_QUERY } from '@/shared/lib';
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

const STAGE_NAMES = [
  'Wishlist',
  'Applied',
  'Screening',
  'Interview',
  'Offer',
  'Rejected',
];

describe('StageSelect on a touch phone', () => {
  it('shows a native select with the six stages in order', () => {
    installTouchMobileLayout();
    renderStageSelect();

    const select = screen.getByRole('combobox', { name: 'Stage' });
    expect(select.tagName).toBe('SELECT');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(STAGE_NAMES);
  });

  it('clears the announcement when the native select is pressed', async () => {
    installTouchMobileLayout();
    const user = userEvent.setup();
    const { onOpen } = renderStageSelect();

    await user.click(screen.getByRole('combobox', { name: 'Stage' }));

    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('chooses the stage that is picked in the native select', async () => {
    installTouchMobileLayout();
    const user = userEvent.setup();
    const onChoose = vi.fn();
    render(
      <StageSelect
        status="applied"
        announcement=""
        onChoose={onChoose}
        onOpen={vi.fn()}
      />,
    );

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Stage' }),
      'Offer',
    );

    expect(onChoose).toHaveBeenCalledWith('offer');
  });

  it('keeps the Radix list on a narrow window with a fine pointer', () => {
    installMatchMedia();
    renderStageSelect();

    expect(screen.getByRole('combobox', { name: 'Stage' }).tagName).not.toBe(
      'SELECT',
    );
  });

  it('keeps the Radix list on a wide window with a coarse pointer', () => {
    const media = installMatchMedia();
    media.setMatch(DESKTOP_QUERY, true);
    media.setMatch(COARSE_POINTER_QUERY, true);
    renderStageSelect();

    expect(screen.getByRole('combobox', { name: 'Stage' }).tagName).not.toBe(
      'SELECT',
    );
  });

  it('keeps the focus on the control when the layout swaps to the native select', () => {
    const media = installMatchMedia();
    renderStageSelect();
    act(() => screen.getByRole('combobox', { name: 'Stage' }).focus());

    act(() => media.setMatch(COARSE_POINTER_QUERY, true));

    const select = screen.getByRole('combobox', { name: 'Stage' });
    expect(select.tagName).toBe('SELECT');
    expect(select).toHaveFocus();
  });

  it('keeps the announcement when the layout swaps', () => {
    const media = installMatchMedia();
    renderStageSelect();

    act(() => media.setMatch(COARSE_POINTER_QUERY, true));

    expect(
      screen.getByText('Moved Lumo Health to the end of Offer.'),
    ).toBeInTheDocument();
  });

  it('does not take the focus back when the focus left the page before the swap', () => {
    const media = installMatchMedia();
    renderStageSelect();
    const control = screen.getByRole('combobox', { name: 'Stage' });
    act(() => control.focus());
    // A tap on an empty part of the page: the focus goes to the body.
    act(() => control.blur());
    expect(document.body).toHaveFocus();

    act(() => media.setMatch(COARSE_POINTER_QUERY, true));

    expect(screen.getByRole('combobox', { name: 'Stage' })).not.toHaveFocus();
  });

  it('does not take the focus from another element when the layout swaps', () => {
    const media = installMatchMedia();
    render(
      <>
        <button type="button">Elsewhere</button>
        <StageSelect
          status="applied"
          announcement=""
          onChoose={vi.fn()}
          onOpen={vi.fn()}
        />
      </>,
    );
    // The control had the focus first, then the focus moved to another element.
    act(() => screen.getByRole('combobox', { name: 'Stage' }).focus());
    act(() => screen.getByRole('button', { name: 'Elsewhere' }).focus());

    act(() => media.setMatch(COARSE_POINTER_QUERY, true));

    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
  });

  it('keeps the focus on the new control when the layout swaps from the native select to the Radix list', () => {
    const media = installMatchMedia();
    media.setMatch(COARSE_POINTER_QUERY, true);
    renderStageSelect();
    act(() => screen.getByRole('combobox', { name: 'Stage' }).focus());

    act(() => media.setMatch(DESKTOP_QUERY, true));

    const control = screen.getByRole('combobox', { name: 'Stage' });
    expect(control.tagName).not.toBe('SELECT');
    expect(control).toHaveFocus();
  });

  it('swaps while the Radix list is open, without a stuck list or a frozen page', async () => {
    const media = installMatchMedia();
    const user = userEvent.setup();
    renderStageSelect();
    await user.click(screen.getByRole('combobox', { name: 'Stage' }));
    expect(screen.getByRole('option', { name: 'Offer' })).toBeInTheDocument();

    act(() => media.setMatch(COARSE_POINTER_QUERY, true));

    expect(screen.getByRole('combobox', { name: 'Stage' }).tagName).toBe(
      'SELECT',
    );
    // The native select's options are options too, so the Radix list is found by its listbox.
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(document.body.style.pointerEvents).not.toBe('none');
    // The list was closed by the swap; the focus ends on the new control.
    expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveFocus();
  });
});
