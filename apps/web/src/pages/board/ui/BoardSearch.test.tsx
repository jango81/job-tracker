import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BoardSearch } from './BoardSearch';

describe('BoardSearch', () => {
  it('is named "Search applications" and hints at company and role', () => {
    render(<BoardSearch query="" onChange={vi.fn()} />);

    expect(
      screen.getByRole('searchbox', { name: 'Search applications' }),
    ).toHaveAttribute('placeholder', 'Search company or role');
  });

  it('shows the text exactly as given, spaces included', () => {
    render(<BoardSearch query="  lumo  " onChange={vi.fn()} />);

    expect(
      screen.getByRole('searchbox', { name: 'Search applications' }),
    ).toHaveValue('  lumo  ');
  });

  it('reports each change of the text', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<BoardSearch query="" onChange={onChange} />);

    await user.type(
      screen.getByRole('searchbox', { name: 'Search applications' }),
      'a',
    );

    expect(onChange).toHaveBeenCalledWith('a');
  });
});
