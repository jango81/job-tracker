import { render, screen } from '@testing-library/react';
import { StatusBadge } from './StatusBadge';
import type { StatusBadgeStage } from './StatusBadge';

const STAGES: StatusBadgeStage[] = [
  'wishlist',
  'applied',
  'screening',
  'interview',
  'offer',
  'rejected',
];

describe('StatusBadge', () => {
  it.each(STAGES)('renders the label with a %s dot', (stage) => {
    render(<StatusBadge label="Some stage" stage={stage} />);

    const label = screen.getByText('Some stage');
    const dot = label.querySelector('[data-stage]');
    expect(dot).toHaveAttribute('data-stage', stage);
  });

  it('hides the dot from assistive tech so the text carries the meaning', () => {
    render(<StatusBadge label="Interview" stage="interview" />);

    const dot = screen.getByText('Interview').querySelector('[data-stage]');
    expect(dot).toHaveAttribute('aria-hidden', 'true');
    expect(dot).toBeEmptyDOMElement();
  });
});
