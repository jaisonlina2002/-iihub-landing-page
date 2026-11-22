import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';

import PagePicker, { PICKER_DEBOUNCE_MS } from './PagePicker';
import { searchPages } from '@/features/organization/api/affiliations';
import type { PageLink } from '@/features/profile/entries';

jest.mock('@/features/organization/api/affiliations', () => ({ searchPages: jest.fn() }));
const mockedSearch = searchPages as jest.Mock;

const ACME = { kind: 'organization', id: 'o1', slug: 'acme-labs', name: 'Acme Labs', logoUrl: null, city: 'Bengaluru' };
const KAVERI = { kind: 'institution', id: 'i1', slug: 'kaveri', name: 'Kaveri College', logoUrl: null, city: null };

let last: { text: string; page: PageLink | null } = { text: '', page: null };

function Harness({ start = '', startPage = null as PageLink | null, kind }: { start?: string; startPage?: PageLink | null; kind?: 'institution' }) {
  const [text, setText] = useState(start);
  const [page, setPage] = useState<PageLink | null>(startPage);
  return (
    <PagePicker
      id="org"
      value={text}
      page={page}
      kind={kind}
      onChange={(next) => {
        last = next;
        setText(next.text);
        setPage(next.page);
      }}
    />
  );
}

const type = async (value: string) => {
  fireEvent.change(screen.getByRole('combobox'), { target: { value } });
  await act(async () => {
    jest.advanceTimersByTime(PICKER_DEBOUNCE_MS);
  });
};

describe('PagePicker', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockedSearch.mockReset().mockResolvedValue([ACME, KAVERI]);
    last = { text: '', page: null };
  });
  afterEach(() => jest.useRealTimers());

  it('does not search on load, nor for one letter', async () => {
    render(<Harness start="Acme" />);
    await act(async () => {
      jest.advanceTimersByTime(PICKER_DEBOUNCE_MS * 2);
    });
    expect(mockedSearch).not.toHaveBeenCalled();

    await type('A');
    expect(mockedSearch).not.toHaveBeenCalled();
  });

  it('suggests I2HUB pages and links the entry when one is picked', async () => {
    render(<Harness />);
    await type('ac');

    expect(mockedSearch).toHaveBeenCalledWith('ac', undefined);
    const option = await screen.findByRole('option', { name: /Acme Labs/ });
    expect(option).toHaveTextContent('Organisation · Bengaluru');
    fireEvent.mouseDown(option);

    expect(last).toEqual({ text: 'Acme Labs', page: { kind: 'organization', id: 'o1', name: 'Acme Labs', slug: 'acme-labs' } });
    expect(screen.getByText('Linked to the I2HUB page')).toBeInTheDocument();
    // The notice at the point of choice: what shows, the conditions, and the privacy notice.
    expect(screen.getByText(/show on its People tab while your profile is public and you are 18 or older/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy notice' })).toHaveAttribute('href', '/privacy');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('editing the text after linking unlinks it', async () => {
    render(<Harness start="Acme Labs" startPage={{ kind: 'organization', id: 'o1', name: 'Acme Labs', slug: 'acme-labs' }} />);
    expect(screen.getByText('Linked to the I2HUB page')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Acme Labs Ltd' } });
    expect(last).toEqual({ text: 'Acme Labs Ltd', page: null });
    expect(screen.queryByText('Linked to the I2HUB page')).toBeNull();
  });

  it('Unlink keeps the name as plain text', () => {
    render(<Harness start="Acme Labs" startPage={{ kind: 'organization', id: 'o1', name: 'Acme Labs', slug: 'acme-labs' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));
    expect(last).toEqual({ text: 'Acme Labs', page: null });
  });

  it('works from the keyboard: arrows move, Enter picks', async () => {
    render(<Harness />);
    await type('co');
    await screen.findAllByRole('option');

    const box = screen.getByRole('combobox');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: /Kaveri College/ })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(last.page).toMatchObject({ kind: 'institution', id: 'i1' });
  });

  it('limits education to institutions and says when nothing matches', async () => {
    mockedSearch.mockResolvedValue([]);
    render(<Harness kind="institution" />);
    await type('zz');

    expect(mockedSearch).toHaveBeenCalledWith('zz', 'institution');
    expect(await screen.findByText(/No I2HUB page matches. It will be saved as typed./)).toBeInTheDocument();
  });
});
