import type { PrismaService } from '../../../libs/database/postgres/prisma.service';
import type { Prisma } from '../../../libs/database/generated/prisma/client';

type Reader = Pick<PrismaService | Prisma.TransactionClient, 'user' | 'userEmail'>;

/**
 * Whether an address already belongs to another account: as someone's sign-in
 * email, or as a secondary email they have proved. An address can belong to
 * one person only, so sign-up, the account email change and Settings -> Emails
 * all ask this before taking it. (The database enforces the same rule with
 * unique indexes; this check turns a race into a clear message.)
 */
export async function emailHeldByAnother(
  db: Reader,
  email: string,
  exceptUserId?: string,
): Promise<boolean> {
  const address = email.trim().toLowerCase();
  const [asSignIn, asProved] = await Promise.all([
    db.user.findFirst({
      where: {
        email: { equals: address, mode: 'insensitive' },
        ...(exceptUserId ? { NOT: { id: exceptUserId } } : {}),
      },
      select: { id: true },
    }),
    db.userEmail.findFirst({
      where: { email: address, isVerified: true, ...(exceptUserId ? { NOT: { userId: exceptUserId } } : {}) },
      select: { id: true },
    }),
  ]);
  return Boolean(asSignIn || asProved);
}

/**
 * Whether someone has proved this address as a SECONDARY email. Sign-up and
 * Google sign-up refuse such an address like any taken email; the sign-in
 * address itself is already caught by the unique users.email index.
 */
export async function emailProvedAsSecondary(db: Reader, email: string): Promise<boolean> {
  const row = await db.userEmail.findFirst({
    where: { email: email.trim().toLowerCase(), isVerified: true, isPrimary: false },
    select: { id: true },
  });
  return Boolean(row);
}
