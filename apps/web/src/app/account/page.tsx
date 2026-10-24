"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AppShell from "@/components/app/AppShell";
import PrivacySection from "@/components/account/PrivacySection";
import { PrivacyError, getPrivacy, savePrivacy } from "@/lib/api/privacy";
import {
  DEFAULT_PRIVACY,
  validatePrivacy,
  type PrivacyValues,
} from "@/lib/profile/privacy";

/**
 * My account. For now it holds the privacy settings: who can see the profile,
 * and whether contact details stay hidden. They live here rather than in
 * profile setup because they are about the account, not about the profile's
 * content, and a person comes back to change them.
 */
export default function AccountPage() {
  const [values, setValues] = useState<PrivacyValues>(DEFAULT_PRIVACY);
  const [saved, setSaved] = useState<PrivacyValues | null>(null);
  const [loadError, setLoadError] = useState<PrivacyError | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getPrivacy()
      .then((data) => {
        if (cancelled) return;
        setValues(data);
        setSaved(data);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(
            error instanceof PrivacyError
              ? error
              : new PrivacyError("Something went wrong. Please try again."),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function change(partial: Partial<PrivacyValues>) {
    setValues((current) => ({ ...current, ...partial }));
    setFieldError(null);
    setSaveError(null);
    setJustSaved(false);
  }

  async function onSave() {
    const problem = validatePrivacy(values);
    if (problem) {
      setFieldError(problem);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const next = await savePrivacy(values);
      setValues(next);
      setSaved(next);
      setJustSaved(true);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Something went wrong. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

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

  const changed = JSON.stringify(values) !== JSON.stringify(saved);

  return shell(
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl font-extrabold tracking-tight text-slate-900">
            My account
          </h1>
          <p className="mt-1 text-sm text-slate-600">Control who sees your profile and your contact details.</p>
        </div>
        <Link
          href="/profile-setup"
          className="text-sm font-semibold text-brand-navy underline-offset-4 hover:underline"
        >
          Edit my profile
        </Link>
      </header>

      <section
        aria-labelledby="privacy-heading"
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
      >
        <h2 id="privacy-heading" className="font-heading text-xl font-bold text-slate-900">
          Privacy
        </h2>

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
            className="rounded-xl bg-brand-navy px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand-navy/25 transition hover:bg-brand-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </section>
    </div>,
  );
}
