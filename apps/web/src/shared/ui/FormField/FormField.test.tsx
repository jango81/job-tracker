import { render, screen } from '@testing-library/react';
import { FormField } from './FormField';
import type { FormFieldProps } from './FormField';

function renderField(props: Partial<Omit<FormFieldProps, 'children'>> = {}) {
  return render(
    <FormField label="Company" {...props}>
      {(controlProps) => <input {...controlProps} />}
    </FormField>,
  );
}

describe('FormField', () => {
  it('connects the label to the control', () => {
    renderField();

    expect(screen.getByLabelText('Company')).toBeInstanceOf(HTMLInputElement);
  });

  it('shows the error, marks the control invalid and describes it by the error', () => {
    renderField({ error: 'Enter the company name.' });

    const input = screen.getByLabelText('Company');
    const error = screen.getByRole('alert');
    expect(error).toHaveTextContent('Enter the company name.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Enter the company name.');
    expect(input.getAttribute('aria-describedby')).toBe(error.id);
  });

  it('describes the control by the hint', () => {
    renderField({ hint: 'The name on the vacancy.' });

    expect(screen.getByLabelText('Company')).toHaveAccessibleDescription(
      'The name on the vacancy.',
    );
  });

  it('describes the control by the hint and the error together', () => {
    renderField({ hint: 'The name on the vacancy.', error: 'Too long.' });

    expect(screen.getByLabelText('Company')).toHaveAccessibleDescription(
      'The name on the vacancy. Too long.',
    );
  });

  it('has no aria-invalid, aria-describedby or alert without an error or hint', () => {
    renderField();

    const input = screen.getByLabelText('Company');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not mark the control invalid when only a hint is shown', () => {
    renderField({ hint: 'The name on the vacancy.' });

    expect(screen.getByLabelText('Company')).not.toHaveAttribute(
      'aria-invalid',
    );
  });

  it('gives each field its own control id', () => {
    render(
      <>
        <FormField label="Company">{(props) => <input {...props} />}</FormField>
        <FormField label="Role">{(props) => <input {...props} />}</FormField>
      </>,
    );

    expect(screen.getByLabelText('Company').id).not.toBe(
      screen.getByLabelText('Role').id,
    );
  });

  it('shows a required marker without adding it to the accessible name', () => {
    renderField({ required: true });

    expect(
      screen.getByRole('textbox', { name: 'Company' }),
    ).toBeInTheDocument();
    expect(screen.getByText('*')).toHaveAttribute('aria-hidden', 'true');
  });
});
