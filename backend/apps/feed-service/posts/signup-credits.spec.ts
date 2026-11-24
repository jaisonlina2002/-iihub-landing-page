import { grantSignupCredits, signupCredits, SIGNUP_CREDITS_MAX } from './signup-credits';

const env = (values: Record<string, string>) => values as unknown as NodeJS.ProcessEnv;

describe('signup credits', () => {
  it('is off unless SIGNUP_CREDITS is a positive number', () => {
    expect(signupCredits(env({}))).toBe(0);
    expect(signupCredits(env({ SIGNUP_CREDITS: '' }))).toBe(0);
    expect(signupCredits(env({ SIGNUP_CREDITS: '0' }))).toBe(0);
    expect(signupCredits(env({ SIGNUP_CREDITS: '-2' }))).toBe(0);
    expect(signupCredits(env({ SIGNUP_CREDITS: 'lots' }))).toBe(0);
  });

  it('gives the configured amount on staging, capped', () => {
    expect(signupCredits(env({ APP_ENV: 'staging', SIGNUP_CREDITS: '3' }))).toBe(3);
    expect(signupCredits(env({ SIGNUP_CREDITS: '5000' }))).toBe(SIGNUP_CREDITS_MAX);
  });

  it('is ignored in production, whatever the setting says', () => {
    expect(signupCredits(env({ APP_ENV: 'production', SIGNUP_CREDITS: '3' }))).toBe(0);
    expect(signupCredits(env({ APP_ENV: ' Production ', SIGNUP_CREDITS: '3' }))).toBe(0);
  });

  it('writes one dev_seed ledger row for the new individual account, or nothing when off', async () => {
    const calls: unknown[] = [];
    const tx = {
      creditLedger: {
        create: async (args: unknown) => {
          calls.push(args);
          return {};
        },
      },
    } as never;

    await grantSignupCredits(tx, 'user-1', env({ APP_ENV: 'staging', SIGNUP_CREDITS: '3' }));
    expect(calls).toEqual([
      { data: { accountType: 'individual', accountId: 'user-1', amount: 3, reason: 'dev_seed' } },
    ]);

    await grantSignupCredits(tx, 'user-2', env({}));
    expect(calls).toHaveLength(1);
  });

  it('credits an organisation or institution on its own account', async () => {
    const calls: unknown[] = [];
    const tx = {
      creditLedger: {
        create: async (args: unknown) => {
          calls.push(args);
          return {};
        },
      },
    } as never;
    const on = env({ APP_ENV: 'staging', SIGNUP_CREDITS: '3' });

    await grantSignupCredits(tx, 'org-1', on, 'organization');
    await grantSignupCredits(tx, 'inst-1', on, 'institution');
    await grantSignupCredits(tx, 'inst-2', env({ APP_ENV: 'production', SIGNUP_CREDITS: '3' }), 'institution');
    expect(calls).toEqual([
      { data: { accountType: 'organization', accountId: 'org-1', amount: 3, reason: 'dev_seed' } },
      { data: { accountType: 'institution', accountId: 'inst-1', amount: 3, reason: 'dev_seed' } },
    ]);
  });
});
