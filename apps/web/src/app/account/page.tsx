"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
  ACCOUNT_TYPES,
  AccountDetailsCard,
  ResumeCard,
  SecurityCard,
  SectionTitle,
  card,
  useAccountDetails,
} from "@/components/account/AccountSections";
import AppShell from "@/components/app/AppShell";
import Avatar from "@/components/app/Avatar";
import Glyph from "@/components/app/Glyph";
import { ICON } from "@/components/app/icons";
import { editProfileSection, openProfilePanel } from "@/components/app/profileEvents";
import { useMe } from "@/components/app/useMe";
import NameEditor from "@/components/account/NameEditor";
import { fetchCreditState, topUpRoute, type CreditState } from "@/lib/posts/credits";
import { usePrivacySettings } from "@/lib/profile/usePrivacySettings";

/**
 * My account: who the account belongs to and how it is looked after. The left
 * column is the person (photo, name, type, shortcuts, credits); the right holds
 * the account details, a read-only summary of privacy, the password, and the
 * stored resume. Changing privacy happens in Settings, and changing what the
 * profile says happens in the profile editor, so neither is repeated here.
 */

const linkRow =
  "flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50";

function Shell({ children }: { children: ReactNode }) {
  return (
    <AppShell>
      <div className="mx-auto max-w-2xl px-4 py-8">{children}</div>
    </AppShell>
  );
}

export default function AccountPage() {
  const privacy = usePrivacySettings();
  // Declared after the privacy request so that one is always the first to go out.
  const details = useAccountDetails();
  const { me } = useMe();
  const [credit, setCredit] = useState<CreditState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetchCreditState().then((s) => !cancelled && setCredit(s));
    return () => {
      cancelled = true;
    };
  }, []);

  if (privacy.loadError) {
    return (
      <Shell>
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <p role="alert" className="text-sm font-medium text-rose-700">
            {privacy.loadError.message}
          </p>
          {privacy.loadError.status === 401 ? (
            <Link href="/login" className="inline-block rounded-xl bg-brand-navy px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-ink">
              Log in
            </Link>
          ) : null}
        </section>
      </Shell>
    );
  }

  if (!privacy.saved) {
    return (
      <Shell>
        <p className="text-center text-sm text-slate-500">Loading…</p>
      </Shell>
    );
  }

  const balance = credit.status === "ready" ? credit.summary.balance : null;
  const topUp = topUpRoute();
  const username = me?.username ?? "";
  const displayName = details?.fullName || (username ? `@${username}` : "Your account");
  const { visibility, visibilityAudience, visibilityPeople, hideContactInfo } = privacy.saved;
  const shownTo =
    visibility === "Custom"
      ? [...visibilityAudience, ...visibilityPeople.map((p) => `@${p}`)].join(", ")
      : visibility === "Private"
        ? "Only you"
        : "Everyone on the platform";

  return (
    <AppShell credits={balance}>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* ---------------------------------------------- left */}
          <aside aria-label="You" className="space-y-4 lg:sticky lg:top-[132px] lg:col-span-4 xl:col-span-3">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="h-20 bg-gradient-to-r from-indigo-500 via-[#0D9488] to-emerald-500" aria-hidden="true" />
              <div className="px-5 pb-5">
                <Avatar src={me?.avatarUrl} name={username} size={72} className="-mt-9 border-2 border-white shadow-md" />
                <NameEditor
                  fullName={details?.fullName ?? ""}
                  fallback={displayName}
                  badge={details?.emailVerified ? <Glyph d={ICON.check} className="h-4 w-4 shrink-0 text-emerald-600" /> : null}
                />
                {username ? <p className="text-xs text-slate-500">@{username}</p> : null}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {details?.accountType ? (
                    <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700">
                      {ACCOUNT_TYPES[details.accountType] ?? details.accountType}
                    </span>
                  ) : null}
                  {details?.emailVerified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                      <Glyph d={ICON.check} className="h-3 w-3" /> Verified user
                    </span>
                  ) : null}
                </div>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => editProfileSection("about")}
                    className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white shadow-md shadow-indigo-600/20 hover:bg-indigo-700"
                  >
                    <Glyph d={ICON.edit} className="h-3.5 w-3.5" /> Edit profile
                  </button>
                  <button
                    type="button"
                    onClick={openProfilePanel}
                    className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    View
                  </button>
                </div>
              </div>
            </div>

            <nav aria-label="Account shortcuts" className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <Link href="/settings" className={linkRow}>
                <span className="flex items-center gap-2.5"><Glyph d={ICON.sliders} className="h-[18px] w-[18px] text-sky-500" /> Settings &amp; privacy</span>
                <Glyph d={ICON.arrow} className="h-3.5 w-3.5 text-slate-400" />
              </Link>
              <Link href="/create" className={linkRow}>
                <span className="flex items-center gap-2.5"><Glyph d={ICON.edit} className="h-[18px] w-[18px] text-amber-500" /> Create a post</span>
                <Glyph d={ICON.arrow} className="h-3.5 w-3.5 text-slate-400" />
              </Link>
            </nav>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-[#FF9933]">
                  <Glyph d={ICON.coins} className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-slate-500">Credit balance</p>
                  <p className="text-base font-extrabold text-[#0F172A]">
                    {balance === null ? "—" : `${balance} credit${balance === 1 ? "" : "s"}`}
                  </p>
                </div>
              </div>
              {topUp ? (
                <Link href={topUp} className="rounded-xl bg-gradient-to-r from-[#FF9933] to-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:brightness-110">
                  Top up
                </Link>
              ) : (
                <span className="text-[11px] text-slate-500">Top up soon</span>
              )}
            </div>
          </aside>

          {/* ---------------------------------------------- right */}
          <div className="min-w-0 space-y-5 lg:col-span-8 xl:col-span-9">
            <header className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-r from-[#0F172A] to-[#1E1B4B] p-6 text-white shadow-sm">
              <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-[radial-gradient(closest-side,rgba(255,153,51,0.35),transparent)]" />
              <h1 className="relative text-2xl font-extrabold tracking-tight">My account</h1>
              <p className="relative mt-1 max-w-xl text-sm leading-relaxed text-slate-300">
                Your details, sign-in and resume in one place. Profile content has its own editor, and privacy lives in Settings.
              </p>
            </header>

            <AccountDetailsCard details={details} username={username} />

            <section aria-labelledby="privacy-heading" className={card}>
              <SectionTitle
                id="privacy-heading"
                icon={ICON.eye}
                tile="bg-amber-50 text-amber-600"
                title="Privacy"
                text="Who can see your profile right now."
              >
                <Link href="/settings#privacy-visibility" className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline">
                  Change in Settings <Glyph d={ICON.arrow} className="h-3 w-3" />
                </Link>
              </SectionTitle>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-3">
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Profile visibility</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-slate-800">{visibility}</dd>
                  <dd className="text-xs text-slate-500">{shownTo}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Email and mobile</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-slate-800">{hideContactInfo ? "Hidden from your profile" : "Shown on your profile"}</dd>
                </div>
              </dl>
            </section>

            <SecurityCard email={details?.email ?? null} />
            <ResumeCard />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
