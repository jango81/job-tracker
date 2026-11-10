import { render, screen } from '@testing-library/react';
import type { NextStepTone } from '@/shared/lib';
import { DateChip } from './DateChip';

const TONES: NextStepTone[] = ['overdue', 'soon', 'later', 'none'];

describe('DateChip', () => {
  it.each(TONES)(
    'renders the label and a hidden icon for the %s tone',
    (tone) => {
      render(<DateChip tone={tone} label="Nov 18" />);

      const chip = screen.getByText('Nov 18');
      const icon = chip.querySelector('svg');
      expect(chip).toHaveAttribute('data-tone', tone);
      expect(icon).toHaveAttribute('aria-hidden', 'true');
    },
  );

  it('uses a different icon for every tone, so no tone relies on color only', () => {
    const icons = TONES.map((tone) => {
      const { container, unmount } = render(<DateChip tone={tone} label="x" />);
      const markup = container.querySelector('svg')?.innerHTML;
      unmount();
      return markup;
    });

    expect(new Set(icons).size).toBe(TONES.length);
  });
});
