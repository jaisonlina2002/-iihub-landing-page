import {
  registerUser,
  loginUser,
  verifyOtp,
  forgotPassword,
  resetPassword,
  confirmGoogleAccount,
} from './auth';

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
      firstName: 'Aakash',
      lastName: 'Kumar',
      email: 'aakash@example.com',
      mobile: '9876543210',
      password: 'Password123!',
      acceptTerms: true,
    });

    expect(res.message).toBe('User registered');
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/auth/register'),
      // credentials:include - the session lives in httpOnly cookies
      expect.objectContaining({ method: 'POST', credentials: 'include' })
    );

    // The API rejects unknown fields with a 400.
    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    const body = JSON.parse(init.body);
    expect(body).not.toHaveProperty('fullName');
    expect(body).not.toHaveProperty('accountRole');
    expect(body).toEqual({
      firstName: 'Aakash',
      lastName: 'Kumar',
      email: 'aakash@example.com',
      mobile: '9876543210',
      password: 'Password123!',
      acceptTerms: true,
    });
  });

  test('loginUser handles 401 sanitized error properly', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: new Headers(),
    } as Response);

    await expect(
      loginUser({ identifier: 'test@example.com', password: 'wrong' })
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

/* ======================================================================= *
 * M2-4-09 - recovery and Google confirmation endpoints
 * ======================================================================= */

describe('M2-4-09 auth endpoints', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  test('forgotPassword posts the identifier to its own route', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({ message: 'accepted' }),
    } as Response);

    await forgotPassword({ identifier: 'raj.kumar_01' });

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/auth/forgot-password'),
      expect.objectContaining({ method: 'POST', credentials: 'include' })
    );
  });

  test('resetPassword sends the code and the new password', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({ message: 'password updated' }),
    } as Response);

    await resetPassword({
      identifier: 'test@example.com',
      otp: '123456',
      password: 'Passw0rd123!',
    });

    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({
      identifier: 'test@example.com',
      otp: '123456',
      password: 'Passw0rd123!',
    });
  });

  test('resetPassword surfaces an expired code as 410', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 410,
      headers: new Headers(),
    } as Response);

    await expect(
      resetPassword({
        identifier: 'test@example.com',
        otp: '123456',
        password: 'Passw0rd123!',
      })
    ).rejects.toMatchObject({ status: 410 });
  });

  test('confirmGoogleAccount sends only what the user added', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({ message: 'account created' }),
    } as Response);

    await confirmGoogleAccount({ mobile: '9876543210', acceptTerms: true });

    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toContain('/api/auth/google/confirm');

    const body = JSON.parse(init.body);
    // Name and email came from Google and must not be re-sent.
    expect(body).not.toHaveProperty('name');
    expect(body).not.toHaveProperty('email');
    expect(body).toEqual({ mobile: '9876543210', acceptTerms: true });
  });

  test('confirmGoogleAccount omits mobile when it was left blank', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({ message: 'account created' }),
    } as Response);

    await confirmGoogleAccount({ acceptTerms: true });

    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ acceptTerms: true });
  });
});