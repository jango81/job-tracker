import { createRef } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NextStepFilter, type NextStepFilterProps } from './NextStepFilter';

const COUNTS = { all: 5, overdue: 1, soon: 2 };

function renderFilter(props: Partial<NextStepFilterProps> = {}) {
  const onSelect = vi.fn();
  render(
    <NextStepFilter
      filter="all"
      counts={COUNTS}
      onSelect={onSelect}
      {...props}
    />,
  );
  return { onSelect };
}

describe('NextStepFilter', () => {
  it('groups the chips under one name', () => {
    renderFilter();

    expect(
      screen.getByRole('group', { name: 'Filter by next step' }),
    ).toBeInTheDocument();
  });

  it('names each chip by its label and its count', () => {
    renderFilter();

    const group = screen.getByRole('group', { name: 'Filter by next step' });
    expect(
      within(group).getByRole('button', { name: 'All 5 applications' }),
    ).toBeInTheDocument();
    expect(
      within(group).getByRole('button', { name: 'Overdue 1 application' }),
    ).toBeInTheDocument();
    expect(
      within(group).getByRole('button', {
        name: 'Due in 2 days 2 applications',
      }),
    ).toBeInTheDocument();
  });

  it('marks only the chip of the current filter as pressed', () => {
    renderFilter({ filter: 'overdue' });

    expect(
      screen.getByRole('button', { name: 'Overdue 1 application' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('button', { name: 'All 5 applications' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.getByRole('button', { name: 'Due in 2 days 2 applications' }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('selects an inactive chip', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderFilter();

    await user.click(
      screen.getByRole('button', { name: 'Due in 2 days 2 applications' }),
    );

    expect(onSelect).toHaveBeenCalledWith('soon');
  });

  it('returns to All when the active chip is pressed again', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderFilter({ filter: 'overdue' });

    await user.click(
      screen.getByRole('button', { name: 'Overdue 1 application' }),
    );

    expect(onSelect).toHaveBeenCalledWith('all');
  });

  it('asks for All when the active All chip is pressed', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderFilter();

    await user.click(
      screen.getByRole('button', { name: 'All 5 applications' }),
    );

    expect(onSelect).toHaveBeenCalledWith('all');
  });

  it('gives the All chip to the page through its ref', () => {
    const allRef = createRef<HTMLButtonElement>();
    renderFilter({ allRef });

    expect(allRef.current).toHaveAccessibleName('All 5 applications');
  });
});
