import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { SelectField } from './AuthField';

const OPTIONS = [
  { value: 'startup', label: 'Startup' },
  { value: 'college', label: 'College or university' },
];

function Harness({ error, onBlur }: { error?: string; onBlur?: () => void }) {
  const [value, setValue] = useState('');
  return (
    <SelectField
      id="org-type"
      label="Organisation type"
      value={value}
      options={OPTIONS}
      placeholder="Choose one"
      error={error}
      required
      onChange={setValue}
      onBlur={onBlur}
    />
  );
}

describe('Sign-up dropdown (SelectField)', () => {
  it('is the app dropdown, not a native select, labelled and required', () => {
    const { container } = render(<Harness />);
    expect(container.querySelector('select')).toBeNull();

    const control = screen.getByRole('combobox', { name: 'Organisation type' });
    expect(control).toHaveTextContent('Choose one');
    expect(control).toHaveAttribute('aria-required', 'true');
  });

  it('chooses an option and shows it', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Organisation type' }));
    fireEvent.click(screen.getByRole('option', { name: 'College or university' }));
    expect(screen.getByRole('combobox', { name: 'Organisation type' })).toHaveTextContent(
      'College or university',
    );
  });

  it('shows its error and points the control at it', () => {
    render(<Harness error="Please choose an organisation type." />);
    const control = screen.getByRole('combobox', { name: 'Organisation type' });
    expect(control).toHaveAttribute('aria-invalid', 'true');
    expect(control).toHaveAttribute('aria-describedby', 'org-type-error');
    expect(screen.getByText('Please choose an organisation type.')).toHaveAttribute('id', 'org-type-error');
  });

  it('reports when focus leaves it', () => {
    const onBlur = jest.fn();
    render(<Harness onBlur={onBlur} />);
    const control = screen.getByRole('combobox', { name: 'Organisation type' });
    fireEvent.focus(control);
    fireEvent.blur(control);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });
});
