import { render, screen, within } from '@testing-library/react';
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
  it('renders the label for every tone', () => {
    for (const tone of TONES) {
      const { unmount } = render(
        <StatusBadge label={`Stage ${tone}`} tone={tone} />,
      );

      expect(screen.getByText(`Stage ${tone}`)).toBeVisible();
      unmount();
    }
  });

  it('hides the dot from assistive tech so the text carries the meaning', () => {
    render(<StatusBadge label="Interview" tone="violet" />);

    const badge = screen.getByText('Interview');
    const dot = within(badge).getByText('', {
      selector: '[aria-hidden="true"]',
    });
    expect(dot).toBeEmptyDOMElement();
  });
});
