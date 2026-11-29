import { searchAccounts, suggestAccounts } from './account';
import { apiClient } from '../../../shared/api-client/client';

jest.mock('../../../shared/api-client/client', () => ({
  API_BASE_URL: 'http://localhost:4000',
  apiClient: { get: jest.fn() },
}));

const get = apiClient.get as jest.Mock;

describe('suggestAccounts: the team-member typeahead lookup', () => {
  beforeEach(() => get.mockReset());

  it('never calls the server for a blank or one-character query', async () => {
    await expect(suggestAccounts('')).resolves.toEqual([]);
    await expect(suggestAccounts('  a  ')).resolves.toEqual([]);
    expect(get).not.toHaveBeenCalled();
  });

  it('trims the query and returns the taggable details of each match', async () => {
    get.mockResolvedValue({
      data: {
        results: [
          { id: 'a1', username: 'asha', fullName: 'Asha Rao', avatarUrl: null, affiliation: 'IIT Madras' },
          { username: 'rohan.s', fullName: 'Rohan Sharma', avatarUrl: 'https://cdn.example/rohan.png', affiliation: null },
          { fullName: 42 }, // junk rows are dropped, not crashed on
        ],
      },
    });

    await expect(suggestAccounts('  ash  ')).resolves.toEqual([
      { id: 'a1', username: 'asha', fullName: 'Asha Rao', avatarUrl: null, affiliation: 'IIT Madras' },
      { id: '', username: 'rohan.s', fullName: 'Rohan Sharma', avatarUrl: 'https://cdn.example/rohan.png', affiliation: null },
    ]);
    expect(get).toHaveBeenCalledWith('/api/account/suggest', { params: { q: 'ash' } });
  });

  it('answers with an empty list when the body has no results', async () => {
    get.mockResolvedValue({ data: {} });
    await expect(suggestAccounts('asha')).resolves.toEqual([]);
  });

  it('degrades to plain free text when the lookup fails', async () => {
    get.mockRejectedValue(new Error('cannot reach the server'));
    await expect(suggestAccounts('asha')).resolves.toEqual([]);
  });

  it('lets the Team members field tell a failed search from no match', async () => {
    get.mockRejectedValue(new Error('cannot reach the server'));
    await expect(searchAccounts('asha')).rejects.toThrow('cannot reach the server');
  });
});
