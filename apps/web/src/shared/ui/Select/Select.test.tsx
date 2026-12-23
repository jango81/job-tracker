import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { FormField } from '../FormField';
import { Select, type SelectProps } from './Select';

const OPTIONS = [
  { value: 'wishlist', label: 'Wishlist' },
  { value: 'applied', label: 'Applied' },
  { value: 'interview', label: 'Interview', disabled: true },
  { value: 'offer', label: 'Offer' },
];

function ControlledSelect(
  props: Partial<SelectProps> & { onChange?: (value: string) => void },
) {
  const { onChange, ...rest } = props;
  const [value, setValue] = useState<string | undefined>(undefined);
  return (
    <Select
      aria-label="Stage"
      placeholder="Choose a stage"
      options={OPTIONS}
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
      {...rest}
    />
  );
}

describe('Select', () => {
  it('shows the placeholder until an option is chosen', () => {
    render(<ControlledSelect />);

    expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveTextContent(
      'Choose a stage',
    );
  });

  it('opens by click and selecting an option reports it and shows its label', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ControlledSelect onChange={onChange} />);

    await user.click(screen.getByRole('combobox', { name: 'Stage' }));
    await user.click(await screen.findByRole('option', { name: 'Applied' }));

    expect(onChange).toHaveBeenCalledWith('applied');
    expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveTextContent(
      'Applied',
    );
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('opens and selects from the keyboard', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ControlledSelect onChange={onChange} />);

    await user.tab();
    await user.keyboard('{Enter}');
    await screen.findByRole('listbox');
    await user.keyboard('{ArrowDown}{Enter}');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('does not select a disabled option', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ControlledSelect onChange={onChange} />);

    await user.click(screen.getByRole('combobox', { name: 'Stage' }));
    const option = await screen.findByRole('option', { name: 'Interview' });
    await user.click(option);

    expect(onChange).not.toHaveBeenCalled();
    expect(option).toHaveAttribute('aria-disabled', 'true');
  });

  it('does not open when disabled', async () => {
    const user = userEvent.setup();
    render(<ControlledSelect disabled />);

    const trigger = screen.getByRole('combobox', { name: 'Stage' });
    await user.click(trigger);

    expect(trigger).toBeDisabled();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('is named by the FormField label and wired to its error', () => {
    render(
      <FormField label="Stage" error="Choose a stage.">
        {(controlProps) => (
          <Select
            {...controlProps}
            options={OPTIONS}
            placeholder="Choose a stage"
          />
        )}
      </FormField>,
    );

    const trigger = screen.getByRole('combobox', { name: 'Stage' });
    expect(trigger).toHaveAttribute('aria-invalid', 'true');
    expect(trigger).toHaveAccessibleDescription('Choose a stage.');
  });
});

describe('Select prefix', () => {
  it('shows the prefix before the value, hidden from assistive technology', () => {
    render(
      <Select
        aria-label="Stage"
        prefix="Stage"
        options={OPTIONS}
        value="applied"
      />,
    );

    const trigger = screen.getByRole('combobox', { name: 'Stage' });
    expect(trigger).toHaveTextContent('Stage');
    expect(trigger).toHaveTextContent('Applied');
    expect(screen.getByText('Stage')).toHaveAttribute('aria-hidden', 'true');
  });

  it('leaves the trigger without a prefix when none is given', () => {
    render(<Select aria-label="Stage" options={OPTIONS} value="applied" />);

    expect(screen.getByRole('combobox', { name: 'Stage' })).toHaveTextContent(
      /^Applied$/,
    );
  });
});
