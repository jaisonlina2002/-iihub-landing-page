import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';

import TypeFields from './TypeFields';
import { searchAccounts, suggestAccounts } from '@/features/identity/api/account';

jest.mock('@/features/identity/api/account', () => ({ suggestAccounts: jest.fn(), searchAccounts: jest.fn() }));
const suggest = suggestAccounts as jest.MockedFunction<typeof suggestAccounts>;
const search = searchAccounts as jest.MockedFunction<typeof searchAccounts>;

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
  search.mockReset();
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

describe('Co-authors and mentor: click a name to see the platform account', () => {
  const rohan = { id: 'r1', fullName: 'Rohan Sharma', username: 'rohan.s', affiliation: 'IIT Patna', avatarUrl: null };

  it('opens the matching account details when an entered co-author is clicked', async () => {
    suggest.mockResolvedValue([rohan]);
    render(<Form typeId="research_paper" initial={{ coauthors: 'Asha Rao, Rohan Sharma (Firmware)' }} />);
    const box = screen.getByLabelText('Co-authors') as HTMLInputElement;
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
    expect(valuesNow().coauthors).toBe('Asha Rao, Rohan Sharma (Firmware)');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('replaces only the clicked name when a different account is picked', async () => {
    suggest.mockResolvedValue([
      { id: 'r1', fullName: 'Rohan Sharma', username: 'rohan.s', affiliation: 'IIT Patna', avatarUrl: null },
      { id: 'r2', fullName: 'Rohan Sharmaa', username: 'rohan.s1', affiliation: 'NIT Trichy', avatarUrl: null },
    ]);
    render(<Form typeId="research_paper" initial={{ coauthors: 'Asha Rao, Rohan Sharma' }} />);
    const box = screen.getByLabelText('Co-authors') as HTMLInputElement;
    box.focus();
    box.setSelectionRange(12, 12);
    fireEvent.click(box);
    await flush();
    fireEvent.click(screen.getByRole('option', { name: /NIT Trichy/ }));
    expect(valuesNow().coauthors).toBe('Asha Rao, Rohan Sharmaa');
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
    suggest.mockResolvedValue([{ id: 'k1', fullName: 'Dr. K. Venkataraman', username: 'k.venkataraman', affiliation: 'IISc', avatarUrl: null }]);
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
    render(<Form typeId="research_paper" />);
    fireEvent.change(screen.getByLabelText('Co-authors'), { target: { value: 'Roh' } });
    await flush();
    const option = within(screen.getByRole('listbox')).getByRole('option');
    expect(option).toHaveTextContent('Rohan Sharma');
    expect(option).not.toHaveTextContent('Tagged');
  });
});

describe('Team members: platform members and people not on I2HUB, in one list', () => {
  const rohan = { id: 'r1', fullName: 'Rohan Sharma', username: 'rohan.s', affiliation: 'IIT Patna', avatarUrl: null };
  const team = () => JSON.parse(valuesNow().teamMembers || '[]');
  const typeName = async (text: string) => {
    fireEvent.change(screen.getByLabelText('Team members'), { target: { value: text } });
    await flush();
  };

  it('finds a member, adds them by account id, and removes them', async () => {
    search.mockResolvedValue([rohan]);
    render(<Form typeId="ug_stem_project" />);
    await typeName('M.Roh');
    expect(search).toHaveBeenCalledWith('M.Roh');
    fireEvent.click(screen.getByRole('button', { name: 'Add Rohan Sharma' }));

    expect(team()).toEqual([{ userId: 'r1', name: 'Rohan Sharma', username: 'rohan.s' }]);
    const added = screen.getByRole('list', { name: 'Team members: added' });
    expect(added).toHaveTextContent('Rohan Sharma');

    fireEvent.click(screen.getByRole('button', { name: 'Remove Rohan Sharma' }));
    expect(valuesNow().teamMembers).toBe('');
  });

  it('never adds the same person twice', async () => {
    search.mockResolvedValue([rohan]);
    render(<Form typeId="ug_stem_project" initial={{ teamMembers: JSON.stringify([{ userId: 'r1', name: 'Rohan Sharma', username: 'rohan.s' }]) }} />);
    await typeName('Rohan');
    fireEvent.click(screen.getByRole('button', { name: 'Add Rohan Sharma' }));
    expect(team()).toHaveLength(1);
    expect(screen.getByText('Rohan Sharma is already added.')).toBeInTheDocument();
  });

  it('adds someone who is not on I2HUB, with an email that is kept but checked', async () => {
    search.mockResolvedValue([]);
    render(<Form typeId="ug_stem_project" />);
    await typeName('Meera Iyer');
    expect(within(screen.getByTestId('team-typeahead')).getByRole('status')).toHaveTextContent('No match');
    fireEvent.click(screen.getByRole('button', { name: '+ Add new person' }));

    expect(screen.getByLabelText('Full name')).toHaveValue('Meera Iyer');
    fireEvent.change(screen.getByLabelText('Organisation'), { target: { value: 'IISc' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('Enter a valid email.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'meera@iisc.ac.in' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(team()).toEqual([{ name: 'Meera Iyer', organisation: 'IISc', email: 'meera@iisc.ac.in' }]);
  });

  it('keeps platform members and people added by hand together', async () => {
    search.mockResolvedValue([rohan]);
    render(<Form typeId="ug_stem_project" initial={{ teamMembers: JSON.stringify([{ name: 'Meera Iyer', role: 'Advisor' }]) }} />);
    await typeName('Rohan');
    fireEvent.click(screen.getByRole('button', { name: 'Add Rohan Sharma' }));
    expect(team().map((m: { name: string }) => m.name)).toEqual(['Meera Iyer', 'Rohan Sharma']);
  });

  it('says the search failed instead of "no match" when the request fails', async () => {
    search.mockRejectedValue(new Error('offline'));
    render(<Form typeId="ug_stem_project" />);
    await typeName('Rohan');
    expect(within(screen.getByTestId('team-typeahead')).getByRole('status')).toHaveTextContent('Search failed. Try again.');
  });

  it('shows an older plain team line as added people', () => {
    render(<Form typeId="ug_stem_project" initial={{ teamMembers: 'Asha Rao, Rohan Sharma (Firmware)' }} />);
    const added = screen.getByRole('list', { name: 'Team members: added' });
    expect(within(added).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['ARAsha Rao', 'RSRohan SharmaFirmware']);
  });
});

describe('Date, time, availability and map pickers', () => {
  it('saves an event start as a date, then with its time', () => {
    render(<Form typeId="event" />);
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2027-01-10' } });
    expect(valuesNow().startDate).toBe('2027-01-10');
    fireEvent.change(screen.getByLabelText('Starts time'), { target: { value: '10:30' } });
    expect(valuesNow().startDate).toBe('2027-01-10T10:30');
  });

  it('builds lab availability from day buttons and opening hours', () => {
    render(<Form typeId="lab_resource" />);
    for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']) fireEvent.click(screen.getByRole('button', { name: day }));
    fireEvent.change(screen.getByLabelText('Availability: opens'), { target: { value: '10:00' } });
    fireEvent.change(screen.getByLabelText('Availability: closes'), { target: { value: '17:00' } });
    expect(valuesNow().availability).toBe('Mon–Fri, 10:00–17:00');
  });

  it('reads saved availability back into the pickers', () => {
    render(<Form typeId="lab_resource" initial={{ availability: 'Mon, Wed, Fri, 09:00–13:00' }} />);
    expect(screen.getByRole('button', { name: 'Wed' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Tue' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByLabelText('Availability: opens')).toHaveValue('09:00');
  });

  it('folds the map location away; a pasted link is saved and shown as one line', () => {
    render(<Form typeId="lab_resource" />);
    fireEvent.click(screen.getByRole('button', { name: '+ Add map location' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Paste link' }));
    fireEvent.change(screen.getByLabelText('Map location link'), { target: { value: 'https://maps.google.com/?q=IIT+Madras' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(valuesNow().gpsLink).toBe('https://maps.google.com/?q=IIT+Madras');
    expect(screen.getByRole('link', { name: 'Open in Maps' })).toHaveAttribute('href', 'https://maps.google.com/?q=IIT+Madras');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(valuesNow().gpsLink).toBe('');
  });
});
