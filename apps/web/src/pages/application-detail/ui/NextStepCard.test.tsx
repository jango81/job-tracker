import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NextStepCard, type NextStepCardProps } from './NextStepCard';

const LABEL = 'Technical interview';

// Tuesday, 15:00 local time.
const NOW = new Date(2026, 10, 10, 15, 0);

/** An ISO string for a local time, so the tests do not depend on the machine's time zone. */
function localIso(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
) {
  return new Date(year, month, day, hour, minute).toISOString();
}

function renderCard(props: Partial<NextStepCardProps> = {}) {
  const onMarkDone = vi.fn();
  const onSave = vi.fn();
  render(
    <NextStepCard
      nextStepAt={null}
      nextStepLabel={null}
      status="interview"
      now={NOW}
      announcement=""
      company="Lumo Health"
      onMarkDone={onMarkDone}
      onSave={onSave}
      {...props}
    />,
  );
  return { onMarkDone, onSave };
}

describe('NextStepCard', () => {
  it('is a labelled section with the next step heading', () => {
    renderCard({
      nextStepAt: localIso(2026, 10, 11, 14),
      nextStepLabel: LABEL,
    });

    expect(
      screen.getByRole('region', { name: 'Next step' }),
    ).toBeInTheDocument();
  });

  it('says there is no next step and offers no Mark done when neither a label nor a date is set', () => {
    renderCard();

    expect(screen.getByText('No next step')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Mark done' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('No date set')).not.toBeInTheDocument();
  });

  it('shows the label and "No date set" without a chip when only a label is set', () => {
    renderCard({ nextStepLabel: LABEL });

    expect(screen.getByText(LABEL)).toBeInTheDocument();
    expect(screen.getByText('No date set')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Mark done' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^In \d+ days$/)).not.toBeInTheDocument();
    expect(screen.queryByText('Today')).not.toBeInTheDocument();
  });

  it('shows the date line and the chip without a label when only a date is set', () => {
    renderCard({ nextStepAt: localIso(2026, 10, 11, 14) });

    expect(screen.getByText('Wednesday, Nov 11 · 14:00')).toBeInTheDocument();
    expect(screen.getByText('Tomorrow')).toBeInTheDocument();
    expect(screen.queryByText(LABEL)).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Mark done' }),
    ).toBeInTheDocument();
  });

  it('shows the label, the date line and the chip when both are set', () => {
    renderCard({
      nextStepAt: localIso(2026, 10, 12, 9, 30),
      nextStepLabel: LABEL,
    });

    expect(screen.getByText(LABEL)).toBeInTheDocument();
    expect(screen.getByText('Thursday, Nov 12 · 09:30')).toBeInTheDocument();
    expect(screen.getByText('In 2 days')).toBeInTheDocument();
  });

  it.each([
    ['an overdue date', localIso(2026, 10, 9, 10), 'Overdue'],
    ['today', localIso(2026, 10, 10, 8), 'Today'],
    ['a date a week ahead', localIso(2026, 10, 17, 12), 'In 7 days'],
    ['a date a month ahead', localIso(2026, 11, 10, 12), 'In 30 days'],
  ])('gives the chip "%s" as %s', (_name, nextStepAt, chip) => {
    renderCard({ nextStepAt, nextStepLabel: LABEL });

    expect(screen.getByText(chip)).toBeInTheDocument();
  });

  it('leaves the time out of the date line at local midnight', () => {
    renderCard({ nextStepAt: localIso(2026, 10, 11, 0, 0) });

    expect(screen.getByText('Wednesday, Nov 11')).toBeInTheDocument();
  });

  it('adds the year to the date line when it is not the current one', () => {
    renderCard({ nextStepAt: localIso(2027, 0, 4, 9, 30) });

    expect(screen.getByText('Monday, Jan 4, 2027 · 09:30')).toBeInTheDocument();
  });

  it('shows a rejected application date as a plain date, without a relative chip', () => {
    renderCard({
      nextStepAt: localIso(2026, 10, 6, 12),
      nextStepLabel: LABEL,
      status: 'rejected',
    });

    const chip = screen.getByText('Nov 6');
    expect(chip).toBeInTheDocument();
    expect(screen.queryByText('Overdue')).not.toBeInTheDocument();
  });

  it('marks the next step done through onMarkDone and moves the focus to the open button', async () => {
    const user = userEvent.setup();
    const { onMarkDone } = renderCard({ nextStepLabel: LABEL });

    await user.click(screen.getByRole('button', { name: 'Mark done' }));

    expect(onMarkDone).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Set date' })).toHaveFocus();
  });

  it('reads the announcement in a polite status region', () => {
    renderCard({ announcement: 'Next step marked done.' });

    expect(
      within(screen.getByRole('status')).getByText('Next step marked done.'),
    ).toBeInTheDocument();
  });

  it.each([
    ['neither a label nor a date', {}, 'Add next step'],
    ['a label only', { nextStepLabel: LABEL }, 'Set date'],
    ['a date', { nextStepAt: localIso(2026, 10, 11, 14) }, 'Reschedule'],
  ])('gives the open button the text for %s', (_name, props, text) => {
    renderCard(props);

    expect(screen.getByRole('button', { name: text })).toBeInTheDocument();
  });

  it('offers no Mark done when there is nothing to clear', () => {
    renderCard();

    expect(
      screen.queryByRole('button', { name: 'Mark done' }),
    ).not.toBeInTheDocument();
  });

  it('opens the dialog for the open button, titled for the action', async () => {
    const user = userEvent.setup();
    renderCard({ nextStepAt: localIso(2026, 10, 11, 14) });

    await user.click(screen.getByRole('button', { name: 'Reschedule' }));

    expect(
      await screen.findByRole('dialog', { name: 'Reschedule next step' }),
    ).toBeInTheDocument();
  });
});
