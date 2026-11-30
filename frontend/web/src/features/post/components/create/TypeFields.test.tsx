import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';

import TypeFields from './TypeFields';
import { searchAccounts } from '@/features/identity/api/account';

jest.mock('@/features/identity/api/account', () => ({ searchAccounts: jest.fn() }));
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

const PERSON_FIELDS = [
  { typeId: 'ug_stem_project', key: 'mentor', label: 'Faculty mentor', single: true },
  { typeId: 'pg_project', key: 'guide', label: 'Thesis guide', single: true },
  { typeId: 'thesis', key: 'supervisor', label: 'Supervisor', single: true },
  { typeId: 'research_paper', key: 'coauthors', label: 'Co-authors', single: false },
] as const;

describe.each(PERSON_FIELDS)('$label person field', ({ typeId, key, label, single }) => {
  const person = { id: '11111111-2222-4333-8444-555555555555', fullName: 'Rohan Sharma', username: 'rohan.s', affiliation: 'IIT Patna', avatarUrl: null };
  const members = () => JSON.parse(valuesNow()[key] || '[]');
  const searchFor = async (name: string) => {
    fireEvent.change(screen.getByLabelText(label), { target: { value: name } });
    await flush();
  };

  it('adds and removes a platform member', async () => {
    search.mockResolvedValue([person]);
    render(<Form typeId={typeId} />);
    await searchFor('Rohan');
    fireEvent.click(screen.getByRole('button', { name: 'Add Rohan Sharma' }));
    expect(members()).toEqual([{ userId: person.id, name: person.fullName, username: person.username }]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Rohan Sharma' }));
    expect(valuesNow()[key]).toBe('');
  });

  it('adds an outside person with the shared details form', async () => {
    search.mockResolvedValue([]);
    render(<Form typeId={typeId} />);
    await searchFor('Meera Iyer');
    fireEvent.click(screen.getByRole('button', { name: '+ Add new person' }));
    expect(screen.getByLabelText('Full name')).toHaveValue('Meera Iyer');
    fireEvent.change(screen.getByLabelText('Organisation'), { target: { value: 'IISc' } });
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'Advisor' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'meera@iisc.ac.in' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(members()).toEqual([{ name: 'Meera Iyer', organisation: 'IISc', role: 'Advisor', email: 'meera@iisc.ac.in' }]);
  });

  it('reads legacy plain text as removable person chips', () => {
    const legacy = key === 'coauthors' ? 'Asha Rao, Rohan Sharma' : 'Dr. K. Venkataraman (IISc)';
    const firstName = key === 'coauthors' ? 'Asha Rao' : 'Dr. K. Venkataraman';
    render(<Form typeId={typeId} initial={{ [key]: legacy }} />);
    const added = screen.getByRole('list', { name: `${label}: added` });
    expect(added).toHaveTextContent(firstName);
    expect(added).not.toHaveTextContent('[');
    fireEvent.click(within(added).getByRole('button', { name: `Remove ${firstName}` }));
    expect(valuesNow()[key]).toBe(key === 'coauthors' ? JSON.stringify([{ name: 'Rohan Sharma' }]) : '');
  });

  if (single) {
    it('replaces the existing person when a new platform member is added', async () => {
      search.mockResolvedValue([person]);
      render(<Form typeId={typeId} initial={{ [key]: JSON.stringify([{ userId: 'old-account', name: 'Old person' }]) }} />);
      await searchFor('Rohan');
      fireEvent.click(screen.getByRole('button', { name: 'Add Rohan Sharma' }));
      expect(members()).toEqual([{ userId: person.id, name: person.fullName, username: person.username }]);
      expect(members()).toHaveLength(1);
    });
  }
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
    fireEvent.click(screen.getByRole('button', { name: 'Add map location' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Paste link' }));
    fireEvent.change(screen.getByLabelText('Map location link'), { target: { value: 'https://maps.google.com/?q=IIT+Madras' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(valuesNow().gpsLink).toBe('https://maps.google.com/?q=IIT+Madras');
    expect(screen.getByRole('link', { name: 'Open in Maps' })).toHaveAttribute('href', 'https://maps.google.com/?q=IIT+Madras');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(valuesNow().gpsLink).toBe('');
  });
});
