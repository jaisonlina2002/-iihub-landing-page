import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';

import TypeFields from './TypeFields';
import { suggestAccounts } from '@/features/identity/api/account';

jest.mock('@/features/identity/api/account', () => ({ suggestAccounts: jest.fn() }));
const suggest = suggestAccounts as jest.MockedFunction<typeof suggestAccounts>;

function Form({ typeId, initial = {} }: { typeId: string; initial?: Record<string, string> }) {
  const [values, setValues] = useState<Record<string, string>>(initial);
  return (
    <>
      <TypeFields typeId={typeId} values={values} errors={{}} onChange={(k, v) => setValues((p) => ({ ...p, [k]: v }))} />
      <output data-testid="values">{JSON.stringify(values)}</output>
    </>
  );
}
const valuesNow = () => JSON.parse(screen.getByTestId('values').textContent ?? '{}');

beforeEach(() => {
  jest.useFakeTimers();
  suggest.mockReset();
});
afterEach(() => jest.useRealTimers());

const flush = async () => {
  await act(async () => {
    jest.advanceTimersByTime(300);
  });
  await act(async () => {});
};

describe('Looking for: several picks', () => {
  it('adds picks one at a time as chips, and removes them', () => {
    render(<Form typeId="startup_idea" />);
    const select = screen.getByLabelText('Looking for') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'Tech lead' } });
    fireEvent.change(select, { target: { value: 'Funding' } });
    expect(valuesNow().lookingFor).toBe('Tech lead, Funding');
    const chips = screen.getByRole('list', { name: 'Looking for: selected' });
    expect(within(chips).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Tech lead', 'Funding']);
    // A picked option is not offered again.
    expect(within(select).queryByRole('option', { name: 'Tech lead' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Tech lead' }));
    expect(valuesNow().lookingFor).toBe('Funding');
  });

  it('shows a single saved pick from an older draft', () => {
    render(<Form typeId="startup_idea" initial={{ lookingFor: 'Domain mentor' }} />);
    expect(screen.getByRole('button', { name: 'Remove Domain mentor' })).toBeInTheDocument();
  });
});

describe('Application link or email', () => {
  it('is a plain text box so an email is not refused by the browser', () => {
    render(<Form typeId="internship_opening" />);
    const box = screen.getByLabelText('Application link or email');
    expect(box).toHaveAttribute('type', 'text');
    fireEvent.change(box, { target: { value: 'careers@acme.example' } });
    expect(valuesNow().applyLink).toBe('careers@acme.example');
  });

  it('stays a link box on other types', () => {
    render(<Form typeId="freelance_gig" />);
    expect(screen.getByLabelText('Application link')).toHaveAttribute('type', 'url');
  });

  it('takes a stipend range', () => {
    render(<Form typeId="internship_opening" />);
    const stipend = screen.getByLabelText('Monthly stipend');
    expect(stipend).toHaveAttribute('type', 'text');
    fireEvent.change(stipend, { target: { value: '10,000 – 20,000' } });
    expect(valuesNow().stipend).toBe('10,000 – 20,000');
  });
});

describe('Team members and mentor: click a name to see the platform account', () => {
  const rohan = { fullName: 'Rohan Sharma', username: 'rohan.s', affiliation: 'IIT Patna', avatarUrl: null };

  it('opens the matching account details when an entered team member is clicked', async () => {
    suggest.mockResolvedValue([rohan]);
    render(<Form typeId="ug_stem_project" initial={{ teamMembers: 'Asha Rao, Rohan Sharma (Firmware)' }} />);
    const box = screen.getByLabelText('Team members') as HTMLInputElement;
    expect(screen.queryByRole('listbox')).toBeNull();

    box.focus();
    box.setSelectionRange(13, 13); // inside "Rohan Sharma"
    fireEvent.click(box);
    await flush();

    expect(suggest).toHaveBeenCalledWith('Rohan Sharma');
    const option = within(screen.getByRole('listbox')).getByRole('option');
    expect(option).toHaveTextContent('Rohan Sharma');
    expect(option).toHaveTextContent('IIT Patna');
    expect(option).toHaveTextContent('Tagged');

    // Confirming the same person keeps their "(role)" and the other names.
    fireEvent.click(option);
    expect(valuesNow().teamMembers).toBe('Asha Rao, Rohan Sharma (Firmware)');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('replaces only the clicked name when a different account is picked', async () => {
    suggest.mockResolvedValue([
      { fullName: 'Rohan Sharma', username: 'rohan.s', affiliation: 'IIT Patna', avatarUrl: null },
      { fullName: 'Rohan Sharmaa', username: 'rohan.s1', affiliation: 'NIT Trichy', avatarUrl: null },
    ]);
    render(<Form typeId="ug_stem_project" initial={{ teamMembers: 'Asha Rao, Rohan Sharma' }} />);
    const box = screen.getByLabelText('Team members') as HTMLInputElement;
    box.focus();
    box.setSelectionRange(12, 12);
    fireEvent.click(box);
    await flush();
    fireEvent.click(screen.getByRole('option', { name: /NIT Trichy/ }));
    expect(valuesNow().teamMembers).toBe('Asha Rao, Rohan Sharmaa');
  });

  it('shows nothing invented for a name with no platform account', async () => {
    suggest.mockResolvedValue([]);
    render(<Form typeId="ug_stem_project" initial={{ mentor: 'Dr. Unknown Person' }} />);
    const box = screen.getByLabelText('Faculty mentor') as HTMLInputElement;
    box.focus();
    box.setSelectionRange(3, 3);
    fireEvent.click(box);
    await flush();
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByTestId('team-typeahead')).toHaveTextContent('No users found for “Dr. Unknown Person”');
  });

  it('opens the mentor’s account on click (single-person field)', async () => {
    suggest.mockResolvedValue([{ fullName: 'Dr. K. Venkataraman', username: 'k.venkataraman', affiliation: 'IISc', avatarUrl: null }]);
    render(<Form typeId="ug_stem_project" initial={{ mentor: 'Dr. K. Venkataraman (IISc)' }} />);
    const box = screen.getByLabelText('Faculty mentor') as HTMLInputElement;
    box.focus();
    box.setSelectionRange(5, 5);
    fireEvent.click(box);
    await flush();
    expect(suggest).toHaveBeenCalledWith('Dr. K. Venkataraman');
    expect(within(screen.getByRole('listbox')).getByRole('option')).toHaveTextContent('Tagged');
  });

  it('still opens on typing, as before', async () => {
    suggest.mockResolvedValue([rohan]);
    render(<Form typeId="ug_stem_project" />);
    fireEvent.change(screen.getByLabelText('Team members'), { target: { value: 'Roh' } });
    await flush();
    const option = within(screen.getByRole('listbox')).getByRole('option');
    expect(option).toHaveTextContent('Rohan Sharma');
    expect(option).not.toHaveTextContent('Tagged');
  });
});
