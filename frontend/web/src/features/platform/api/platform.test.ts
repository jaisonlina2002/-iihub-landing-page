jest.mock('@/shared/api-client/client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
  getErrorMessage: (error: unknown) =>
    error instanceof Error ? error.message : 'Something went wrong',
}));

import { apiClient } from '@/shared/api-client/client';
import {
  actionsFor,
  decidePlatformOrganisation,
  listPlatformOrganisations,
  needsReason,
  PlatformSessionExpiredError,
  platformLogin,
} from './platform';

const get = apiClient.get as jest.Mock;
const post = apiClient.post as jest.Mock;

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

describe('platform admin API', () => {
  it('normalises the login email and posts to the admin door', async () => {
    post.mockResolvedValueOnce({ data: {} });
    await platformLogin('  Admin@Example.com ', 'secret');
    expect(post).toHaveBeenCalledWith('/api/platform/login', {
      email: 'admin@example.com',
      password: 'secret',
    });
  });

  it('turns a 401 into a session-expired error', async () => {
    post.mockRejectedValueOnce({ status: 401 });
    await expect(platformLogin('a@b.com', 'wrong')).rejects.toBeInstanceOf(
      PlatformSessionExpiredError,
    );
  });

  it('passes the review filters through as query params', async () => {
    get.mockResolvedValueOnce({ data: { page: 1, pageSize: 25, items: [] } });
    await listPlatformOrganisations({ status: 'pending_approval', kind: 'institution', q: 'acme' });
    expect(get).toHaveBeenCalledWith('/api/platform/organisations', {
      params: { status: 'pending_approval', kind: 'institution', q: 'acme' },
    });
  });

  it('sends a reason only when the decision needs one', async () => {
    post.mockResolvedValue({ data: {} });
    await decidePlatformOrganisation('organization', 'id-1', 'approve', 'unused');
    expect(post).toHaveBeenLastCalledWith('/api/platform/organisations/organization/id-1/decision', {
      action: 'approve',
    });
    await decidePlatformOrganisation('institution', 'id-2', 'suspend', ' policy ');
    expect(post).toHaveBeenLastCalledWith('/api/platform/organisations/institution/id-2/decision', {
      action: 'suspend',
      reason: 'policy',
    });
  });

  it('only offers transitions the server allows', () => {
    expect(actionsFor('pending_approval')).toEqual(['approve', 'reject']);
    expect(actionsFor('approved')).toEqual(['suspend']);
    expect(actionsFor('suspended')).toEqual(['reinstate']);
    expect(needsReason('reject')).toBe(true);
    expect(needsReason('approve')).toBe(false);
  });
});
