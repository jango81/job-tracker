import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NotesCard, type NotesCardProps } from './NotesCard';

function renderCard(props: Partial<NotesCardProps> = {}) {
  const onSave = vi.fn();
  render(<NotesCard notes={null} announcement="" onSave={onSave} {...props} />);
  return { onSave };
}

function section() {
  return screen.getByRole('region', { name: 'Notes' });
}

function editor(): HTMLTextAreaElement {
  const element = within(section()).getByRole('textbox', { name: 'Notes' });
  if (!(element instanceof HTMLTextAreaElement)) {
    throw new Error('The notes field is not a textarea.');
  }
  return element;
}

describe('NotesCard', () => {
  it('offers Add notes and says there are none when no notes are saved', () => {
    renderCard();

    expect(
      within(section()).getByRole('button', { name: 'Add notes' }),
    ).toBeInTheDocument();
    expect(within(section()).getByText('No notes yet.')).toBeInTheDocument();
  });

  it('offers Edit notes and shows the text as plain text when notes are saved', () => {
    renderCard({ notes: 'Ask about <b>the</b> team' });

    expect(
      within(section()).getByRole('button', { name: 'Edit notes' }),
    ).toBeInTheDocument();
    expect(
      within(section()).getByText('Ask about <b>the</b> team'),
    ).toBeInTheDocument();
    expect(section().querySelector('b')).toBeNull();
  });

  it('shows bold labels and list items without their markers', () => {
    renderCard({
      notes:
        '**Location:** Oulu\n\n**Requirements**\n- Java\n- **SQL:** basics',
    });

    const items = within(section()).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toStrictEqual([
      'Java',
      'SQL: basics',
    ]);
    const labels = within(section()).getAllByRole('strong');
    expect(labels.map((label) => label.textContent)).toStrictEqual([
      'Location:',
      'Requirements',
      'SQL:',
    ]);
    // The labels are not headings: "Notes" stays the only one.
    expect(within(section()).getAllByRole('heading')).toHaveLength(1);
  });

  it('adds no line break after the last text, so a trailing one stays invisible', () => {
    renderCard({ notes: 'Call on Friday\n' });

    expect(within(section()).getByText('Call on Friday').textContent).toBe(
      'Call on Friday\n',
    );
  });

  it('makes no link of a markdown link, a URL or HTML', () => {
    const notes =
      '[x](https://evil.example) https://evil.example <a href="https://evil.example">y</a>';
    renderCard({ notes: `${notes}\n- ${notes}` });

    expect(within(section()).queryByRole('link')).toBeNull();
    expect(within(section()).getAllByText(notes)).toHaveLength(2);
  });

  it('opens the editor with the raw markers', async () => {
    const user = userEvent.setup();
    const notes = '**Requirements**\n- Java';
    renderCard({ notes });

    await user.click(
      within(section()).getByRole('button', { name: 'Edit notes' }),
    );

    expect(editor()).toHaveValue(notes);
  });

  it('opens the editor with the saved text, focused, with the caret at the end', async () => {
    const user = userEvent.setup();
    renderCard({ notes: 'Ask about the team' });

    await user.click(
      within(section()).getByRole('button', { name: 'Edit notes' }),
    );

    expect(editor()).toHaveValue('Ask about the team');
    expect(editor()).toHaveFocus();
    expect(editor().selectionStart).toBe('Ask about the team'.length);
    expect(within(section()).getByText('Editing')).toBeInTheDocument();
    expect(
      within(section()).queryByRole('button', { name: /^(Add|Edit) notes$/ }),
    ).not.toBeInTheDocument();
  });

  it('opens an empty editor for Add notes', async () => {
    const user = userEvent.setup();
    renderCard();

    await user.click(
      within(section()).getByRole('button', { name: 'Add notes' }),
    );

    expect(editor()).toHaveValue('');
    expect(editor()).toHaveFocus();
  });

  it('closes on Cancel without a save and returns the focus to the edit button', async () => {
    const user = userEvent.setup();
    const { onSave } = renderCard({ notes: 'Old text' });
    await user.click(
      within(section()).getByRole('button', { name: 'Edit notes' }),
    );
    await user.type(editor(), ' and more');

    await user.click(within(section()).getByRole('button', { name: 'Cancel' }));

    expect(onSave).not.toHaveBeenCalled();
    expect(within(section()).getByText('Old text')).toBeInTheDocument();
    expect(
      within(section()).getByRole('button', { name: 'Edit notes' }),
    ).toHaveFocus();
  });

  it('closes on Escape without a save and returns the focus to the edit button', async () => {
    const user = userEvent.setup();
    const { onSave } = renderCard({ notes: 'Old text' });
    await user.click(
      within(section()).getByRole('button', { name: 'Edit notes' }),
    );
    await user.type(editor(), ' and more');

    await user.keyboard('{Escape}');

    expect(onSave).not.toHaveBeenCalled();
    expect(
      within(section()).getByRole('button', { name: 'Edit notes' }),
    ).toHaveFocus();
  });

  it('saves the text as typed on Save notes and announces it', async () => {
    const user = userEvent.setup();
    const { onSave } = renderCard();
    await user.click(
      within(section()).getByRole('button', { name: 'Add notes' }),
    );
    await user.type(editor(), '  Ask about the team');

    await user.click(
      within(section()).getByRole('button', { name: 'Save notes' }),
    );

    expect(onSave).toHaveBeenCalledWith('  Ask about the team', 'Notes saved.');
    // The card keeps the notes it was given, so the open button still says Add notes here.
    expect(
      within(section()).getByRole('button', { name: 'Add notes' }),
    ).toHaveFocus();
  });

  it('sends null and announces the clearing for a blank draft', async () => {
    const user = userEvent.setup();
    const { onSave } = renderCard({ notes: 'Old text' });
    await user.click(
      within(section()).getByRole('button', { name: 'Edit notes' }),
    );
    await user.clear(editor());
    await user.type(editor(), '   ');

    await user.click(
      within(section()).getByRole('button', { name: 'Save notes' }),
    );

    expect(onSave).toHaveBeenCalledWith(null, 'Notes cleared.');
  });

  it('closes without a save for an unchanged draft', async () => {
    const user = userEvent.setup();
    const { onSave } = renderCard({ notes: 'Old text' });
    await user.click(
      within(section()).getByRole('button', { name: 'Edit notes' }),
    );

    await user.click(
      within(section()).getByRole('button', { name: 'Save notes' }),
    );

    expect(onSave).not.toHaveBeenCalled();
    expect(
      within(section()).getByRole('button', { name: 'Edit notes' }),
    ).toHaveFocus();
  });

  it('shows the counter with the characters used and the keyboard hints', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(
      within(section()).getByRole('button', { name: 'Add notes' }),
    );

    await user.type(editor(), 'Hello');

    expect(
      within(section()).getByText(
        '5 / 10000 · Ctrl + Enter to save · Esc to cancel',
      ),
    ).toBeInTheDocument();
    expect(editor()).toHaveAccessibleDescription(
      '5 / 10000 · Ctrl + Enter to save · Esc to cancel',
    );
  });

  it('shows the counter in the danger state over the limit, and sends nothing on Save', async () => {
    const user = userEvent.setup();
    const { onSave } = renderCard();
    await user.click(
      within(section()).getByRole('button', { name: 'Add notes' }),
    );

    await user.click(editor());
    await user.paste('a'.repeat(10001));

    const counter = within(section()).getByText(
      '10001 / 10000 · Ctrl + Enter to save · Esc to cancel',
    );
    expect(counter).toHaveAttribute('data-over', 'true');

    await user.click(
      within(section()).getByRole('button', { name: 'Save notes' }),
    );

    expect(
      within(section()).getByText('Notes must be at most 10000 characters.'),
    ).toBeInTheDocument();
    expect(editor()).toHaveFocus();
    expect(editor()).toHaveAttribute('aria-invalid', 'true');
    expect(editor()).toHaveAccessibleDescription(
      expect.stringContaining('Notes must be at most 10000 characters.'),
    );
    expect(onSave).not.toHaveBeenCalled();
  });

  it('clears the error on the next valid edit after a failed save attempt', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(
      within(section()).getByRole('button', { name: 'Add notes' }),
    );
    await user.click(editor());
    await user.paste('a'.repeat(10001));
    await user.click(
      within(section()).getByRole('button', { name: 'Save notes' }),
    );
    expect(within(section()).getByRole('alert')).toBeInTheDocument();

    await user.click(editor());
    await user.keyboard('{Backspace}');

    expect(within(section()).queryByRole('alert')).toBeNull();
    expect(editor()).not.toHaveAttribute('aria-invalid');
  });

  it('shows the announcement in its live region', () => {
    renderCard({ notes: 'Text', announcement: 'Notes saved.' });

    expect(within(section()).getByRole('status')).toHaveTextContent(
      'Notes saved.',
    );
  });
});
