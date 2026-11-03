'use client';

import type { ReactNode } from 'react';
import AppShell from '@/components/app/AppShell';
import { SecurityCard, useAccountDetails } from '@/components/account/AccountSections';
import OrgWorkspace from '@/components/org/OrgWorkspace';
import { ACCOUNT_TYPES } from '@/components/settings/AccountDetailsTiles';
import { ADMIN_CAN } from '@/lib/org/settings';

/**
 * Security settings for an organisation admin. The password card is the one
 * individuals use (POST /api/account/password - changing it signs out every
 * other device), so there is one password flow. Access and permissions are
 * stated as they really are: one admin per organisation, no team roles yet.
 */

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-slate-900">{children}</dd>
    </div>
  );
}

export default function OrgSecuritySettingsPage() {
  const details = useAccountDetails();

  return (
    <AppShell variant="org">
      <OrgWorkspace>
        <header className={`${card} p-5 sm:p-6`}>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">Security settings</h1>
          <p className="mt-1 text-sm text-slate-600">Your password, your sign-in, and what your role can do.</p>
        </header>

        <SecurityCard email={details?.email ?? null} />

        <section className={`${card} p-5 sm:p-6`} aria-labelledby="security-devices">
          <h2 id="security-devices" className="font-heading text-lg font-bold text-slate-900">
            Signed-in devices
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Changing your password signs you out on every other device. A list of the devices you are signed in on is not
            available yet.
          </p>
        </section>

        <section className={`${card} p-5 sm:p-6`} aria-labelledby="security-access">
          <h2 id="security-access" className="font-heading text-lg font-bold text-slate-900">
            Access and permissions
          </h2>
          <dl className="mt-2 divide-y divide-slate-100">
            <Row label="Account type">
              {details ? ACCOUNT_TYPES[details.accountType] ?? details.accountType : '…'}
            </Row>
            <Row label="Your role">Admin</Row>
          </dl>
          <p className="mt-3 text-sm font-semibold text-slate-900">As the admin you can:</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
            {ADMIN_CAN.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-slate-600">
            Each organisation has one admin today, so inviting team members and assigning roles are not available.
          </p>
        </section>
      </OrgWorkspace>
    </AppShell>
  );
}
