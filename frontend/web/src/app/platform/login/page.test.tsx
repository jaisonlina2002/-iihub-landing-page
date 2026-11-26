import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

jest.mock('@/features/platform/api/platform', () => ({
  platformLogin: jest.fn(),
}));
jest.mock('@/shared/api-client/client', () => ({
  getErrorMessage: (error: unknown) =>
    error instanceof Error ? error.message : 'Something went wrong',
}));

import { platformLogin } from '@/features/platform/api/platform';
import PlatformLoginPage from './page';

const login = platformLogin as jest.Mock;

beforeEach(() => {
  push.mockReset();
  login.mockReset().mockResolvedValue(undefined);
});

describe('platform admin login', () => {
  it('signs in and opens the review screen', async () => {
    render(<PlatformLoginPage />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'admin@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(login).toHaveBeenCalledWith('admin@example.com', 'secret'));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/platform'));
  });

  it('keeps the admin on the door and shows bad credentials', async () => {
    login.mockRejectedValueOnce(new Error('Invalid email or password'));
    render(<PlatformLoginPage />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'admin@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(push).not.toHaveBeenCalled();
  });
});
