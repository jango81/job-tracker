import { render, screen } from '@testing-library/react';
import { StatusBadge } from './StatusBadge';
import type { StatusBadgeTone } from './StatusBadge';

const TONES: StatusBadgeTone[] = [
  'neutral',
  'teal',
  'blue',
  'violet',
  'green',
  'muted',
];

describe('StatusBadge', () => {
  it.each(TONES)('renders the label for the %s tone', (tone) => {
    render(<StatusBadge label="Some stage" tone={tone} />);

    expect(screen.getByText('Some stage')).toBeVisible();
  });

  it('hides the dot from assistive tech so the text carries the meaning', () => {
    const { container } = render(
      <StatusBadge label="Interview" tone="violet" />,
    );

    const dot = container.querySelector('[aria-hidden="true"]');
    expect(dot).toBeInTheDocument();
    expect(dot).toBeEmptyDOMElement();
    expect(screen.getByText('Interview')).toBeInTheDocument();
  });
});
