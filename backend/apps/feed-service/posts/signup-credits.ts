import type { Prisma } from '../../../libs/database/generated/prisma/client';

/**
 * Starter credits for a brand-new account (individual, organisation or
 * institution), so testers on staging can publish without anyone topping them
 * up by hand.
 *
 * Off by default: the amount comes from SIGNUP_CREDITS, which only the staging
 * (and local) environments set. It is ignored outright when APP_ENV is
 * "production", so a copied setting can never hand out free credits there.
 * The grant is one ledger row (reason "dev_seed"), written in the same
 * transaction as the account, so an account never exists without it. An
 * organisation or institution is credited on its own account (the one its
 * posts are charged to), not on its admin's personal account.
 */

/** Most starter credits one account may be given, whatever the setting says. */
export const SIGNUP_CREDITS_MAX = 100;

export function signupCredits(env: NodeJS.ProcessEnv = process.env): number {
  if ((env.APP_ENV ?? '').trim().toLowerCase() === 'production') return 0;
  const amount = Number.parseInt((env.SIGNUP_CREDITS ?? '').trim(), 10);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.min(amount, SIGNUP_CREDITS_MAX);
}

export type CreditAccountType = 'individual' | 'organization' | 'institution';

/** Writes the starter credits for a new account; does nothing when the setting is off. */
export async function grantSignupCredits(
  tx: Pick<Prisma.TransactionClient, 'creditLedger'>,
  accountId: string,
  env: NodeJS.ProcessEnv = process.env,
  accountType: CreditAccountType = 'individual',
): Promise<void> {
  const amount = signupCredits(env);
  if (amount === 0) return;
  await tx.creditLedger.create({
    data: { accountType, accountId, amount, reason: 'dev_seed' },
  });
}
