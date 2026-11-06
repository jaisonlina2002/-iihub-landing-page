import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';

import { suggestAccounts } from '@/lib/api/account';

import TypeFields from './TypeFields';

jest.mock('@/lib/api/account', () => ({ suggestAccounts: jest.fn() }));

const suggest = suggestAccounts as jest.Mock;

/**
 * The form around the field: the values live here, exactly like the create
 * page. `fieldKey` picks which person field is under test - the list-shaped
 * Team members or the single-name Faculty mentor.
 */
function Harness({
  initial = '',
  fieldKey = 'teamMembers',
  onValue,
}: {
  initial?: string;
  fieldKey?: 'teamMembers' | 'mentor';
  onValue?: (value: string) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({ [fieldKey]: initial });
  return (
    <TypeFields
      typeId="ug_stem_project"
      values={values}
      errors={{}}
      onChange={(key, value) => {
        setValues((previous) => ({ ...previous, [key]: value }));
        onValue?.(value);
      }}
    />
  );
}

/** Focus the Team members input and type over whatever is in it. */
function typeInTeamField(text: string): HTMLInputElement {
  const input = screen.getByLabelText('Team members') as HTMLInputElement;
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: text } });
  return input;
}

const asha = { username: 'asha', fullName: 'Asha Rao', avatarUrl: 'https://cdn.example/asha.png', affiliation: 'IIT Madras' };
const ravi = { username: 'ravi.k', fullName: 'Ravi Kumar', avatarUrl: null, affiliation: null };
const rohan = { username: 'rohan.s', fullName: 'Rohan Sharma', avatarUrl: null, affiliation: 'NIT Trichy' };
const drRao = { username: 'dr.rao', fullName: 'Dr. Rao', avatarUrl: null, affiliation: 'IISc' };

describe('TypeFields: the Team members typeahead', () => {
  beforeEach(() => suggest.mockReset());

  it('suggests matching platform members with their picture, name and affiliation', async () => {
    suggest.mockResolvedValue([asha]);
    render(<Harness />);

    typeInTeamField('Asha');

    await waitFor(() => expect(suggest).toHaveBeenCalledWith('Asha'));
    const option = await screen.findByRole('option', { name: /Asha Rao/ });
    expect(option).toHaveTextContent('IIT Madras');
    expect(option.querySelector('img')).not.toBeNull();
  });

  it('tags the full name into the comma-separated list when picked', async () => {
    suggest.mockResolvedValue([rohan]);
    const onValue = jest.fn();
    render(<Harness initial="Vikram Malhotra (Firmware)" onValue={onValue} />);

    typeInTeamField('Vikram Malhotra (Firmware), Roh');
    const option = await screen.findByRole('option', { name: /Rohan Sharma/ });
    // The initials badge stands in when the member has no picture.
    expect(option.querySelector('img')).toBeNull();
    fireEvent.click(option);

    expect(onValue).toHaveBeenLastCalledWith('Vikram Malhotra (Firmware), Rohan Sharma');
    expect(screen.queryByTestId('team-typeahead')).toBeNull();
  });

  it('moves the highlight with the arrow keys and tags on Enter', async () => {
    suggest.mockResolvedValue([asha, ravi]);
    const onValue = jest.fn();
    render(<Harness onValue={onValue} />);

    const input = typeInTeamField('Ra');
    await screen.findByRole('option', { name: /Asha Rao/ });

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: /Asha Rao/ })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: /Ravi Kumar/ })).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onValue).toHaveBeenLastCalledWith('Ravi Kumar');
    expect(screen.queryByTestId('team-typeahead')).toBeNull();
  });

  it('closes the suggestions on Escape', async () => {
    suggest.mockResolvedValue([asha]);
    render(<Harness />);

    const input = typeInTeamField('Asha');
    await screen.findByRole('option', { name: /Asha Rao/ });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(screen.queryByTestId('team-typeahead')).toBeNull();
  });

  it('searches nothing for a one-character query', () => {
    render(<Harness />);
    typeInTeamField('R');
    expect(suggest).not.toHaveBeenCalled();
    expect(screen.queryByTestId('team-typeahead')).toBeNull();
  });

  it('says so when nobody on the platform matches', async () => {
    suggest.mockResolvedValue([]);
    render(<Harness />);

    typeInTeamField('Zzz');
    await waitFor(() => expect(suggest).toHaveBeenCalledWith('Zzz'));

    expect(await screen.findByText(/No users found/)).toBeInTheDocument();
    expect(screen.getByTestId('team-typeahead').querySelectorAll('[role="option"]')).toHaveLength(0);
  });

  it('never lets a name the directory does not know reach the form value', async () => {
    suggest.mockResolvedValue([]);
    const onValue = jest.fn();
    render(<Harness onValue={onValue} />);

    // While it is being typed it stays in the input - the value never gets it.
    const input = typeInTeamField('Nobody Real');
    expect(input).toHaveValue('Nobody Real');
    expect(onValue).not.toHaveBeenCalled();
    await screen.findByText(/No users found/);

    // Leaving the field drops it and says why.
    fireEvent.blur(input);
    await waitFor(() => expect(input).toHaveValue(''));
    expect(onValue).not.toHaveBeenCalled();
    expect(screen.getByTestId('person-rejected')).toHaveTextContent(/No users found/);
  });

  it('keeps a name typed out in full once the directory has confirmed it', async () => {
    suggest.mockResolvedValue([rohan]);
    const onValue = jest.fn();
    render(<Harness onValue={onValue} />);

    typeInTeamField('Rohan Sharma');
    await waitFor(() => expect(onValue).toHaveBeenLastCalledWith('Rohan Sharma'));
  });

  it('accepts a role suffix after a name the directory confirmed', async () => {
    suggest.mockResolvedValue([rohan]);
    const onValue = jest.fn();
    render(<Harness onValue={onValue} />);

    typeInTeamField('Rohan Sharma');
    await waitFor(() => expect(onValue).toHaveBeenLastCalledWith('Rohan Sharma'));

    // The name part is confirmed, so a "(role)" suffix after it is free text.
    typeInTeamField('Rohan Sharma (Mechatronics)');
    expect(onValue).toHaveBeenLastCalledWith('Rohan Sharma (Mechatronics)');
  });

  it('passes a previously saved draft name through untouched', async () => {
    suggest.mockResolvedValue([]);
    const onValue = jest.fn();
    render(<Harness initial="Old Colleague (Visitor)" onValue={onValue} />);

    const input = screen.getByLabelText('Team members') as HTMLInputElement;
    expect(input).toHaveValue('Old Colleague (Visitor)');

    // The saved name stays committed; the unknown one never reaches the value.
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Old Colleague (Visitor), New Person' } });
    expect(onValue).not.toHaveBeenCalled();

    fireEvent.blur(input);
    await waitFor(() => expect(input).toHaveValue('Old Colleague (Visitor)'));
    expect(onValue).not.toHaveBeenCalled();
    expect(screen.getByTestId('person-rejected')).toHaveTextContent('New Person');
  });
});

describe('TypeFields: the Faculty mentor field is pick-to-add too', () => {
  beforeEach(() => suggest.mockReset());

  it('commits a mentor typed with its affiliation once the directory confirms the name', async () => {
    suggest.mockResolvedValue([drRao]);
    const onValue = jest.fn();
    render(<Harness fieldKey="mentor" onValue={onValue} />);

    const input = screen.getByLabelText('Faculty mentor') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Dr. Rao (IISc)' } });
    // Nothing is kept before the directory has answered.
    expect(onValue).not.toHaveBeenCalled();

    await waitFor(() => expect(onValue).toHaveBeenLastCalledWith('Dr. Rao (IISc)'));
    expect(suggest).toHaveBeenCalledWith('Dr. Rao');
  });

  it('picks a mentor from the directory and writes the name with its affiliation', async () => {
    suggest.mockResolvedValue([drRao]);
    const onValue = jest.fn();
    render(<Harness fieldKey="mentor" onValue={onValue} />);

    const input = screen.getByLabelText('Faculty mentor') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Dr. R' } });
    const option = await screen.findByRole('option', { name: /Dr\. Rao/ });
    fireEvent.click(option);

    expect(onValue).toHaveBeenLastCalledWith('Dr. Rao (IISc)');
    expect(screen.queryByTestId('team-typeahead')).toBeNull();
  });

  it('refuses a mentor the directory does not know', async () => {
    suggest.mockResolvedValue([]);
    const onValue = jest.fn();
    render(<Harness fieldKey="mentor" onValue={onValue} />);

    const input = screen.getByLabelText('Faculty mentor') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Nobody Real' } });
    await screen.findByText(/No users found/);
    expect(onValue).not.toHaveBeenCalled();

    fireEvent.blur(input);
    await waitFor(() => expect(input).toHaveValue(''));
    expect(screen.getByTestId('person-rejected')).toHaveTextContent(/No users found/);
    expect(onValue).not.toHaveBeenCalled();
  });
});
