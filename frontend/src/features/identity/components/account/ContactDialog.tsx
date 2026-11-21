"use client";

import { useEffect, useState } from "react";

import { announceAccountUpdated } from "@/features/profile/components/profileEvents";
import { inputClass, labelClass } from "@/app/profile-setup/ui";
import { sendContactCode, verifyContact, type ContactChannel } from "@/features/identity/api/account";
import { displayMessage } from "@/shared/api-client/user-message";
import { validateEmail } from "@/shared/validation/auth";

/**
 * Verify, or change, the email or the mobile number. Verifying sends a code to
 * the one already on the account. Changing asks for the new one and the current
 * password, sends the code to the NEW one, and changes it only once the code
 * is entered. Sign-up only verifies the email, so the mobile starts unverified.
 */

const RESEND_SECONDS = 60;
const LABELS: Record<ContactChannel, string> = { email: "email", phone: "mobile number" };

const maskEmail = (email: string) => `${email.slice(0, 1)}***@${email.split("@")[1] ?? ""}`;
const maskPhone = (phone: string) => `${phone.slice(0, 3)} ••••••${phone.slice(-4)}`;

export default function ContactDialog({
  channel,
  mode,
  current,
  onClose,
}: {
  channel: ContactChannel;
  mode: "verify" | "change";
  /** The email or mobile number on the account now ("" when there is none). */
  current: string;
  onClose: () => void;
}) {
  const [step, setStep] = useState<"enter" | "code" | "done">("enter");
  const [value, setValue] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const noun = LABELS[channel];
  const changing = mode === "change";

  async function send() {
    setError(null);
    if (changing) {
      if (channel === "email") {
        const problem = validateEmail(value);
        if (problem) return setError(problem);
      } else if (!/^[6-9]\d{9}$/.test(value.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, ""))) {
        return setError("Enter a 10-digit mobile number starting with 6, 7, 8 or 9.");
      }
      if (!password) return setError("Enter your password to confirm it is you.");
    }
    setBusy(true);
    try {
      const sent = await sendContactCode(channel, changing ? value : undefined, changing ? password : undefined);
      setSentTo(sent.sentTo);
      setStep("code");
      setCode("");
      setWait(RESEND_SECONDS);
    } catch (e) {
      setError(displayMessage(e, "Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setError(null);
    if (!/^\d{6}$/.test(code)) return setError("Enter the 6-digit code.");
    setBusy(true);
    try {
      await verifyContact(channel, code);
      announceAccountUpdated();
      setStep("done");
    } catch (e) {
      setError(displayMessage(e, "Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const title = changing ? `Change ${noun}` : `Verify your ${noun}`;
  const shown = current ? (channel === "email" ? maskEmail(current) : maskPhone(current)) : "";

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base font-extrabold text-[#0F172A]">{title}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="cursor-pointer rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        {step === "enter" ? (
          <div className="mt-4 space-y-4">
            {changing ? (
              <>
                <p className="text-sm text-slate-600">
                  Enter your new {noun} and your password. We send a code to the new {noun}; it only changes once you enter it.
                </p>
                <div>
                  <label htmlFor="contact-new" className={labelClass}>New {noun}</label>
                  {channel === "phone" ? (
                    <div className="flex">
                      <span className="flex h-11 items-center rounded-l-xl border border-r-0 border-slate-300 bg-slate-50 px-3 text-sm font-semibold text-slate-600">+91</span>
                      <input id="contact-new" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))} placeholder="98765 43210" className={`${inputClass()} rounded-l-none`} />
                    </div>
                  ) : (
                    <input id="contact-new" type="email" autoComplete="email" value={value} onChange={(e) => setValue(e.target.value)} placeholder="you@example.com" className={inputClass()} />
                  )}
                </div>
                <div>
                  <label htmlFor="contact-password" className={labelClass}>Your password</label>
                  <input id="contact-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass()} />
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-600">
                We will send a 6-digit code {channel === "email" ? "to" : "by SMS to"} <strong className="text-slate-800">{shown}</strong>. Enter it to confirm this {noun} is yours.
              </p>
            )}
            {error ? <p role="alert" className="text-sm font-medium text-rose-600">{error}</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} disabled={busy} className="min-h-[40px] cursor-pointer rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={send} disabled={busy} className="min-h-[40px] cursor-pointer rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-60">
                {busy ? "Sending…" : "Send code"}
              </button>
            </div>
          </div>
        ) : null}

        {step === "code" ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-slate-600">
              We sent a 6-digit code to <strong className="text-slate-800">{sentTo}</strong>. It is valid for 10 minutes.
            </p>
            <div>
              <label htmlFor="contact-code" className={labelClass}>Verification code</label>
              <input id="contact-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" className={`${inputClass()} text-center font-mono text-lg tracking-[0.4em]`} />
            </div>
            {error ? <p role="alert" className="text-sm font-medium text-rose-600">{error}</p> : null}
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={send} disabled={busy || wait > 0} className="cursor-pointer text-xs font-bold text-indigo-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline">
                {wait > 0 ? `Resend code in ${wait}s` : "Resend code"}
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={onClose} disabled={busy} className="min-h-[40px] cursor-pointer rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50">Cancel</button>
                <button type="button" onClick={confirm} disabled={busy} className="min-h-[40px] cursor-pointer rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-60">
                  {busy ? "Checking…" : changing ? "Confirm change" : "Verify"}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {step === "done" ? (
          <div className="mt-4 space-y-4">
            <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
              {changing ? `Your ${noun} was changed and verified.` : `Your ${noun} is verified.`}
            </p>
            <div className="flex justify-end">
              <button type="button" onClick={onClose} className="min-h-[40px] cursor-pointer rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white hover:bg-indigo-700">Done</button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
