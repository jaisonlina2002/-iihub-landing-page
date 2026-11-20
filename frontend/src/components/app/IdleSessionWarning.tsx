"use client";

import { Clock, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { IDLE_TIMEOUT_MS, IDLE_WARNING_MS } from "@/components/app/useSessionKeepAlive";

/**
 * The idle warning (M2-6-17A).
 *
 * The server ends a session after an hour without real activity, so the person
 * is told five minutes before that happens and can stay signed in with one
 * click. "Sign out" ends it now, in every tab of the browser, and sends them
 * to the sign-in page with the page they were on, so they come back to it.
 *
 * Nothing here decides the rules: they are read from the hook, so the dialog
 * cannot drift away from the server's own numbers.
 */

/** How many minutes are left when the warning appears. */
export const MINUTES_LEFT = Math.round((IDLE_TIMEOUT_MS - IDLE_WARNING_MS) / 60000);

export function IdleSessionWarning({
  onStaySignedIn,
  onSignOut,
}: {
  /** Tells the server the person is still there. */
  onStaySignedIn: () => Promise<void> | void;
  /** Ends the session, here and in every other tab. */
  onSignOut: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const stay = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onStaySignedIn();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onStaySignedIn]);

  useEffect(() => {
    stay.current?.focus();
  }, []);

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) void onStaySignedIn();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="idle-warning-title"
        className="w-full max-w-sm rounded-2xl border border-[#c3ceec] bg-white p-5 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fff3e0] text-[#b45f06]"
          >
            <Clock className="h-5 w-5" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h2 id="idle-warning-title" className="font-heading text-base font-bold text-ink">
              You&apos;ll be signed out in {MINUTES_LEFT} minute{MINUTES_LEFT === 1 ? "" : "s"}
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-[#464555]">
              You have not done anything on I2HUB for a while. To keep your session, choose &ldquo;Stay signed in&rdquo;.
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void Promise.resolve(onStaySignedIn()).finally(() => setBusy(false));
            }}
            className="min-h-[40px] cursor-pointer rounded-xl border border-[#c3ceec] bg-white px-4 text-sm font-semibold text-[#0b1c30] transition-colors hover:bg-[#F8FAFC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            Stay signed in
          </button>
          <button
            ref={stay}
            type="button"
            disabled={busy}
            onClick={onSignOut}
            className="min-h-[40px] cursor-pointer rounded-xl bg-[#FF9933] px-4 text-sm font-bold text-[#0F172A] transition-colors hover:bg-[#F59E0B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            Sign out
          </button>
        </div>

        <p className="mt-3 flex items-start gap-1.5 text-[12px] leading-snug text-muted">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          Signing out ends this session in every tab of this browser.
        </p>
      </div>
    </div>
  );
}
