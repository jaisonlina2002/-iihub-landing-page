import {
  ArgumentMetadata,
  ValidationPipe,
} from '@nestjs/common';

import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';

describe('Auth DTO validation', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  const metadata = (metatype: new () => unknown): ArgumentMetadata => ({
    type: 'body',
    metatype,
    data: '',
  });

  it('should accept a valid login DTO', async () => {
    const result = await pipe.transform(
      {
        email: 'user@example.com',
        password: 'password123',
      },
      metadata(LoginDto),
    );

    expect(result).toBeInstanceOf(LoginDto);
  });

  it('lower-cases and trims the login email so it matches the stored address', async () => {
    const result = (await pipe.transform(
      { email: '  Asha@Gmail.COM ', password: 'password123' },
      metadata(LoginDto),
    )) as LoginDto;

    expect(result.email).toBe('asha@gmail.com');
    expect(result.loginIdentifier).toBe('asha@gmail.com');
  });

  it('accepts a username as the login identifier (M2-4-04)', async () => {
    const result = (await pipe.transform(
      { identifier: 'Asha.K', password: 'password123' },
      metadata(LoginDto),
    )) as LoginDto;

    expect(result.loginIdentifier).toBe('asha.k');
  });

  it('rejects an identifier that is neither a valid email nor a username', async () => {
    await expect(
      pipe.transform(
        { identifier: 'not a handle', password: 'password123' },
        metadata(LoginDto),
      ),
    ).rejects.toThrow();
  });

  it('rejects a login body with no identifier at all', async () => {
    await expect(
      pipe.transform({ password: 'password123' }, metadata(LoginDto)),
    ).rejects.toThrow();
  });

  it('should reject unknown fields in login DTO', async () => {
    await expect(
      pipe.transform(
        {
          email: 'user@example.com',
          password: 'password123',
          unknownField: 'blocked',
        },
        metadata(LoginDto),
      ),
    ).rejects.toThrow();
  });

  it('should reject invalid email in login DTO', async () => {
    await expect(
      pipe.transform(
        {
          email: 'not-an-email',
          password: 'password123',
        },
        metadata(LoginDto),
      ),
    ).rejects.toThrow();
  });

  it('should reject an OTP that is not exactly six digits', async () => {
    await expect(
      pipe.transform(
        {
          identifier: 'user@example.com',
          otp: '12345',
        },
        metadata(VerifyOtpDto),
      ),
    ).rejects.toThrow();
  });

  it('should reject unknown fields in registration DTO', async () => {
    await expect(
      pipe.transform(
        {
          firstName: 'Test',
          lastName: 'User',
          email: 'user@example.com',
          mobile: '9876543210',
          password: 'Password@123',
          acceptTerms: true,
          unknownField: 'blocked',
        },
        metadata(RegisterDto),
      ),
    ).rejects.toThrow();
  });
});

