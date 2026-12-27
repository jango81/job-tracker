import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SearchField, type SearchFieldProps } from './SearchField';

// The field with no text and an overdue token, so Backspace in the empty field removes the token.
function renderField(overrides: Partial<SearchFieldProps> = {}) {
  const props: SearchFieldProps = {
    query: '',
    quick: 'overdue',
    inputRef: createRef<HTMLInputElement>(),
    onQueryChange: vi.fn(),
    onRemoveQuick: vi.fn(),
    onClear: vi.fn(),
    onSubmit: vi.fn(),
    ...overrides,
  };
  render(<SearchField {...props} />);
  return {
    props,
    field: screen.getByRole('searchbox', {
      name: 'Search applications and contacts',
    }),
  };
}

// fireEvent, not user-event: the composition flag and the repeat flag are set on the event itself,
// which typing cannot produce.
describe('SearchField Enter', () => {
  it('saves the search on a plain Enter', () => {
    const { props, field } = renderField({ quick: null, query: 'lumo' });

    fireEvent.keyDown(field, { key: 'Enter' });

    expect(props.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('does not save the search while an input method is composing text', () => {
    // Enter confirms a candidate in an IME; it is not a search.
    const { props, field } = renderField({ quick: null, query: 'lumo' });

    fireEvent.keyDown(field, { key: 'Enter', isComposing: true });

    expect(props.onSubmit).not.toHaveBeenCalled();
  });
});

describe('SearchField Backspace', () => {
  it('removes the quick filter token on a Backspace in an empty field', () => {
    const { props, field } = renderField();

    fireEvent.keyDown(field, { key: 'Backspace' });

    expect(props.onRemoveQuick).toHaveBeenCalledTimes(1);
  });

  it('keeps the quick filter token when Backspace is held down', () => {
    // A held key sends repeats; one press removes the token, not every repeat of it.
    const { props, field } = renderField();

    fireEvent.keyDown(field, { key: 'Backspace', repeat: true });

    expect(props.onRemoveQuick).not.toHaveBeenCalled();
  });
});
