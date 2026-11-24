"use client";

import { useState } from "react";

import { deleteAccount } from "@/features/identity/api/account";
import { displayMessage } from "@shared/api/user-message";
import { navigateTo } from "@/shared/layout/navigation";
import { setSignedInHint } from "@/shared/session/signedInHint";

/**
 * Erase the account for good (the right to erasure). Nothing happens until the
 * person types DELETE and, when the account has a password, enters it. The
 * screen says plainly what goes and what the law makes us keep.
 */
export default function DeleteAccountCard() {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function erase() {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(password || undefined);
      // The sessions are gone on the server; leave the signed-in pages.
      setSignedInHint(false);
      navigateTo("/login?deleted=1");
    } catch (e) {
      setError(displayMessage(e, "Something went wrong. Your account was not deleted."));
      setBusy(false);
    }
  }

  return (
    <div className="scroll-mt-28 rounded-2xl bg-[#fff3f2] px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-danger">Delete my account</p>
          <p className="text-[13px] text-muted">Permanently erase your account and your data. This cannot be undone.</p>
        </div>
        {open ? null : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center rounded-xl bg-white px-4 text-sm font-bold text-danger ring-1 ring-[#f5c6c2] hover:bg-[#fff8f7]"
          >
            Delete my account
          </button>
        )}
      </div>

      {open ? (
        <form
          aria-label="Confirm account deletion"
          className="mt-4 space-y-3 border-t border-[#f5c6c2] pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void erase();
          }}
        >
          <div className="space-y-2 text-[13px] leading-5 text-[#3b2a28]">
            <p className="font-semibold">What happens</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Your profile, education, work history, resume, posts, reviews, likes, connections, follows, alerts and settings are deleted.</li>
              <li>Notifications about you, and ones you caused for other people, are deleted.</li>
              <li>Any credits left on your account are lost.</li>
              <li>You are signed out everywhere and can never sign in to this account again.</li>
              <li>
                We must keep two records, with your name, email, mobile number, picture and date of birth removed: the
                record of credit movements (a financial record) and our security log.
              </li>
            </ul>
          </div>

          <div>
            <label htmlFor="delete-confirm" className="mb-1 block text-[13px] font-semibold text-slate-700">
              Type DELETE to confirm
            </label>
            <input
              id="delete-confirm"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="off"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-danger focus:ring-4 focus:ring-[#b3261e]/20"
            />
          </div>

          <div>
            <label htmlFor="delete-password" className="mb-1 block text-[13px] font-semibold text-slate-700">
              Your password <span className="font-normal text-slate-500">(leave empty if you sign in with Google)</span>
            </label>
            <input
              id="delete-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-danger focus:ring-4 focus:ring-[#b3261e]/20"
            />
          </div>

          {error ? (
            <p role="alert" className="text-sm font-medium text-rose-700">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy || confirm !== "DELETE"}
              className="min-h-[40px] cursor-pointer rounded-xl bg-danger px-5 text-sm font-bold text-white transition-colors hover:bg-[#8c1d17] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "Deleting…" : "Delete permanently"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setConfirm("");
                setPassword("");
                setError(null);
              }}
              className="min-h-[40px] cursor-pointer rounded-xl px-4 text-sm font-bold text-slate-700 hover:bg-white/70 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
