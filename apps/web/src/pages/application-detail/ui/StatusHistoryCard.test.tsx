import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ApplicationStatus, StatusChange } from '@/entities/application';
import { buildStatusChange } from '../../../../test/msw/handlers/application';
import { StatusHistoryCard } from './StatusHistoryCard';

const CREATED_AT = '2026-11-01T09:00:00.000Z';
const MOVED_AT = '2026-11-05T10:00:00.000Z';

interface CardProps {
  items: readonly StatusChange[] | undefined;
  status?: ApplicationStatus;
  failed?: boolean;
  retrying?: boolean;
  onRetry?: () => void;
}

function renderCard({
  items,
  status = 'interview',
  failed = false,
  retrying = false,
  onRetry = () => {},
}: CardProps) {
  return render(
    <StatusHistoryCard
      items={items}
      status={status}
      failed={failed}
      retrying={retrying}
      onRetry={onRetry}
    />,
  );
}

/** Created in Applied, then moved to Interview: oldest first, as the API sends it. */
function twoEntries(): StatusChange[] {
  return [
    buildStatusChange({
      fromStatus: null,
      toStatus: 'applied',
      changedAt: CREATED_AT,
    }),
    buildStatusChange({
      fromStatus: 'applied',
      toStatus: 'interview',
      changedAt: MOVED_AT,
    }),
  ];
}

function entries() {
  return screen.getAllByRole('listitem');
}

describe('StatusHistoryCard entries', () => {
  it('is a region named Status history', () => {
    renderCard({ items: twoEntries() });

    expect(
      screen.getByRole('region', { name: 'Status history' }),
    ).toBeInTheDocument();
  });

  it('lists the newest change first, with its text and its date', () => {
    renderCard({ items: twoEntries() });

    const [newest, oldest] = entries();
    expect(newest).toHaveTextContent(
      'Moved from Applied to Interview Nov 5, 2026',
    );
    expect(oldest).toHaveTextContent('Created in Applied Nov 1, 2026');
  });

  it('keeps the order of the API for two changes with the same time', () => {
    const sameTime = '2026-11-05T10:00:00.000Z';
    renderCard({
      items: [
        buildStatusChange({
          fromStatus: null,
          toStatus: 'applied',
          changedAt: CREATED_AT,
        }),
        buildStatusChange({
          fromStatus: 'applied',
          toStatus: 'screening',
          changedAt: sameTime,
        }),
        buildStatusChange({
          fromStatus: 'screening',
          toStatus: 'interview',
          changedAt: sameTime,
        }),
      ],
    });

    const [newest, middle] = entries();
    expect(newest).toHaveTextContent('Moved from Screening to Interview');
    expect(middle).toHaveTextContent('Moved from Applied to Screening');
  });

  it('gives the time as the ISO value of the change', () => {
    renderCard({ items: twoEntries() });

    expect(screen.getByText('Nov 5, 2026')).toHaveAttribute(
      'dateTime',
      MOVED_AT,
    );
  });

  it('marks the newest entry as current when it is the stage the application has', () => {
    renderCard({ items: twoEntries(), status: 'interview' });

    const [newest, oldest] = entries();
    expect(newest).toHaveTextContent('Current');
    expect(oldest).not.toHaveTextContent('Current');
  });

  it('marks no entry as current when the newest one is not the stage the application has', () => {
    renderCard({
      items: [
        buildStatusChange({
          fromStatus: null,
          toStatus: 'applied',
          changedAt: CREATED_AT,
        }),
        buildStatusChange({
          fromStatus: 'applied',
          toStatus: 'offer',
          changedAt: '2026-11-04T10:00:00.000Z',
        }),
        buildStatusChange({
          fromStatus: 'offer',
          toStatus: 'interview',
          changedAt: MOVED_AT,
        }),
      ],
      status: 'offer',
    });

    expect(screen.queryByText('Current')).not.toBeInTheDocument();
  });

  it('draws only the current entry with a filled dot, and the others hollow', () => {
    renderCard({ items: twoEntries(), status: 'interview' });

    // The dots are aria-hidden, so they have no role to query. Their hollow marker is a data attribute
    // checked here on purpose; the Current tag is what a user reads.
    const [newest, oldest] = entries();
    expect(newest?.querySelector('[data-hollow]')).toBeNull();
    expect(oldest?.querySelector('[data-hollow]')).not.toBeNull();
  });
});

describe('StatusHistoryCard states', () => {
  it('shows a loading placeholder with no entries before the history has data', () => {
    renderCard({ items: undefined });

    const loading = screen.getByRole('status', {
      name: 'Loading status history',
    });
    expect(loading).toHaveAttribute('aria-busy', 'true');
    expect(
      screen.getByRole('heading', { name: 'Status history' }),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('shows the failure with Try again, and Try again calls onRetry', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    renderCard({ items: undefined, failed: true, onRetry });

    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't load the status history.",
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('keeps Try again on screen and busy while the retry runs', () => {
    renderCard({ items: undefined, failed: true, retrying: true });

    expect(screen.getByRole('button', { name: 'Try again' })).toHaveAttribute(
      'aria-busy',
      'true',
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('says there are no changes yet when the history is empty', () => {
    renderCard({ items: [] });

    expect(screen.getByText('No status changes yet.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the cached entries, and no failure, when a refetch failed', () => {
    renderCard({ items: twoEntries(), failed: true });

    expect(entries()).toHaveLength(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Try again' }),
    ).not.toBeInTheDocument();
  });
});

describe('StatusHistoryCard focus after Try again', () => {
  it('moves the focus to the heading when the list arrives and the focus was lost', async () => {
    const user = userEvent.setup();
    const props = {
      status: 'interview' as const,
      failed: true,
      retrying: false,
      onRetry: () => {},
    };
    const { rerender } = render(
      <StatusHistoryCard items={undefined} {...props} />,
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    // The real sequence: the retry starts, then the list arrives.
    rerender(
      <StatusHistoryCard items={undefined} {...props} retrying={true} />,
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus();

    rerender(<StatusHistoryCard items={twoEntries()} {...props} />);

    expect(
      screen.getByRole('heading', { name: 'Status history' }),
    ).toHaveFocus();
  });

  it('leaves the focus where the user moved it while the retry ran', async () => {
    const user = userEvent.setup();
    const props = {
      status: 'interview' as const,
      failed: true,
      retrying: false,
      onRetry: () => {},
    };
    const page = (items: readonly StatusChange[] | undefined) => (
      <>
        <StatusHistoryCard items={items} {...props} />
        <button type="button">Elsewhere</button>
      </>
    );
    const { rerender } = render(page(undefined));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    rerender(
      <>
        <StatusHistoryCard items={undefined} {...props} retrying={true} />
        <button type="button">Elsewhere</button>
      </>,
    );

    rerender(page(twoEntries()));

    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
    expect(
      screen.getByRole('heading', { name: 'Status history' }),
    ).not.toHaveFocus();
  });
});
