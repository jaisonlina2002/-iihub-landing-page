import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { listAcademic, updatePatents } from '@/features/organization/api/academic';
import PatentStatsForm, { parseCount } from './PatentStats';

jest.mock('@/features/organization/api/academic', () => ({
  ...jest.requireActual('@/features/organization/api/academic'),
  listAcademic: jest.fn(),
  updatePatents: jest.fn(),
}));

const mockedList = listAcademic as jest.MockedFunction<typeof listAcademic>;
const mockedUpdate = updatePatents as jest.MockedFunction<typeof updatePatents>;

beforeEach(() => {
  jest.clearAllMocks();
  mockedList.mockResolvedValue({
    departments: [],
    courses: [],
    patents: { filed: 10, published: 5, granted: 1, updatedAt: null },
  });
});

describe('parseCount', () => {
  it('takes whole numbers from 0 up, and nothing else', () => {
    expect(parseCount('0')).toBe(0);
    expect(parseCount(' 642 ')).toBe(642);
    for (const bad of ['', '-1', '1.5', 'abc', '1e3', '99999999']) expect(parseCount(bad)).toBeNull();
  });
});

describe('Patent statistics form', () => {
  it('loads the saved figures and saves new ones', async () => {
    mockedUpdate.mockResolvedValue({ filed: 642, published: 503, granted: 0, updatedAt: '2026-11-19T00:00:00.000Z' });
    render(<PatentStatsForm />);
    const filed = await screen.findByLabelText('Patents filed');
    expect(filed).toHaveValue('10');

    fireEvent.change(filed, { target: { value: '642' } });
    fireEvent.change(screen.getByLabelText('Patents published'), { target: { value: '503' } });
    fireEvent.change(screen.getByLabelText('Patents granted'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledWith({ filed: 642, published: 503, granted: 0 }));
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.');
  });

  it('refuses negative and decimal numbers before calling the server', async () => {
    render(<PatentStatsForm />);
    fireEvent.change(await screen.findByLabelText('Patents filed'), { target: { value: '-3' } });
    fireEvent.change(screen.getByLabelText('Patents granted'), { target: { value: '2.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('whole numbers, 0 or more');
    expect(screen.getByLabelText('Patents filed')).toHaveAttribute('aria-invalid', 'true');
    expect(mockedUpdate).not.toHaveBeenCalled();
  });
});
