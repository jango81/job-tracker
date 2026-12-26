import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StageDot } from './StageDot';

// The dot is aria-hidden, so it has no role or name to query. Its filled or hollow form is a data
// attribute, checked on purpose here: it is the only observable contract of the variant.
describe('StageDot', () => {
  it('is filled by default', () => {
    const { container } = render(<StageDot status="offer" />);

    const dot = container.firstElementChild;
    expect(dot).toHaveAttribute('data-status', 'offer');
    expect(dot).not.toHaveAttribute('data-hollow');
  });

  it('is hollow when asked to be', () => {
    const { container } = render(<StageDot status="offer" hollow />);

    expect(container.firstElementChild).toHaveAttribute('data-hollow');
  });
});
