import { registerUser, loginUser, verifyOtp } from './auth';

describe('Auth API Client Verification', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  test('registerUser successfully sends payload', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({ message: 'User registered' }),
    } as Response);

    const res = await registerUser({
      fullName: 'Aakash',
      email: 'aakash@example.com',
      mobile: '9876543210',
      password: 'Password123!',
      accountRole: 'student',
      acceptTerms: true,
    });

    expect(res.message).toBe('User registered');
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/auth/register'),
      // credentials:include - the session lives in httpOnly cookies
      expect.objectContaining({ method: 'POST', credentials: 'include' })
    );
  });

  test('loginUser handles 401 sanitized error properly', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: new Headers(),
    } as Response);

    await expect(
      loginUser({ email: 'test@example.com', password: 'wrong' })
    ).rejects.toThrow('Email or password is incorrect.');
  });

  test('handles network failure cleanly', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('Failed to fetch'));

    await expect(
      verifyOtp({ identifier: 'test@example.com', otp: '123456' })
    ).rejects.toThrow(
      'We could not reach the server. Check your connection and try again.'
    );
  });
});
