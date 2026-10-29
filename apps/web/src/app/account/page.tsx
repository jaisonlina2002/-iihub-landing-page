"use client";

import Link from "next/link";
import AppShell from "@/components/app/AppShell";
import {
  AccountDetailsCard,
  ComingSoonCard,
  ProfileCard,
  ResumeCard,
  SecurityCard,
  card,
  SectionTitle,
  useAccountDetails,
} from "@/components/account/AccountSections";
import PrivacySection from "@/components/account/PrivacySection";
import { useMe } from "@/components/app/useMe";
import { usePrivacySettings } from "@/lib/profile/usePrivacySettings";

/**
 * My account: who the account belongs to, the profile summary, privacy (who can
 * see the profile and whether contact details stay hidden), password, the
 * stored resume, and what is still to come. Privacy lives here rather than in
 * profile setup because it is about the account, not the profile's content,
 * and a person comes back to change it.
 */
export default function AccountPage() {
  const { values, saved, loadError, fieldError, saveError, saving, justSaved, changed, change, save: onSave } =
    usePrivacySettings();

  // Declared after the privacy request so that one is always the first to go out.
  const details = useAccountDetails();
  const { me } = useMe();

  const shell = (children: React.ReactNode) => (
    <AppShell>
      <div className="mx-auto max-w-2xl px-4 py-8">{children}</div>
    </AppShell>
  );

  if (loadError) {
    return shell(
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <p role="alert" className="text-sm font-medium text-rose-700">
          {loadError.message}
        </p>
        {loadError.status === 401 ? (
          <Link
            href="/login"
            className="inline-block rounded-xl bg-brand-navy px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-ink"
          >
            Log in
          </Link>
        ) : null}
      </section>,
    );
  }

  if (!saved) {
    return shell(<p className="text-center text-sm text-slate-500">Loading…</p>);
  }

  return shell(
    <div className="space-y-5">
      <header className={card}>
        <div>
          <h1 className="text-lg font-extrabold text-[#0F172A]">My account</h1>
          <p className="mt-1 text-xs text-slate-500">Your details, privacy, password and resume in one place.</p>
        </div>
        
      </header>

      <AccountDetailsCard details={details} />
      <ProfileCard me={me} />

      <section
        aria-labelledby="privacy-heading"
        className={`${card} space-y-5`}
      >
        <SectionTitle id="privacy-heading" tone="text-sky-500">Privacy</SectionTitle>

        <PrivacySection values={values} onChange={change} error={fieldError} />

        {saveError ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
          >
            {saveError}
          </p>
        ) : null}
        {justSaved ? (
          <p
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
          >
            Saved.
          </p>
        ) : null}

        <div className="flex justify-end border-t border-slate-100 pt-5">
          <button
            type="button"
            onClick={onSave}
            disabled={saving || !changed}
            className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </section>

      <SecurityCard email={details?.email ?? null} />
      <ResumeCard />
      <ComingSoonCard />
    </div>,
  );
}
